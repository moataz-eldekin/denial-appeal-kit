/**
 * The whole pipeline for one denied claim:
 *   1. one Text to JSON request reads the denial letter, the note and the policy text
 *      (cached by a hash of all three)
 *   2. plain code judges every policy criterion from the note's facts, and triage decides
 *      the next move from the reason code: appeal, don't appeal yet, fix and resubmit,
 *      check coverage, or don't appeal
 *   3. only for an appeal (or when the clinician asks anyway): Sully M1 writes the letter
 *      from the facts only
 *   4. plain-code checks; if a fixable check fails, M1 gets one rewrite with the exact problems
 *   5. the packet is saved for the clinician to review and sign. Nothing is sent automatically.
 *
 * Never runs twice at once for the same denial, and never retries a billable request.
 */
import { rewritableIssues, runChecks } from "./checks";
import { isDemoMode } from "./config";
import { templateLetter } from "./demo";
import { toAppError } from "./errors";
import { extractFacts, factsInput, factsKey, FACTS_SCHEMA, type Docs } from "./extract";
import { runCriteria, serviceLabel } from "./criteria";
import { callWriter, factsMessage, letterRequest, rewriteMessage, systemPrompt, validateSections } from "./letter";
import { runTriage } from "./triage";
import { ageOn } from "./sections";
import { findQuote } from "./quote";
import { demoResults } from "./samples";
import { demoCall, SullyError, TEXT_TO_JSON_PATH, type ChatMessage } from "./sully";
import { getVisit, updateVisit } from "./store";
import type { ApiCall, CriterionResult, Fact, Letter, Section, Triage, Visit } from "./types";

const STALE_MS = 5 * 60_000;

export function docsOf(v: Pick<Visit, "denialText" | "note" | "policyText">): Docs {
  return { denial: v.denialText, note: v.note, policy: v.policyText };
}

/** Marks the draft as running. Returns false if a run is already in progress. */
export async function claimRun(id: string): Promise<boolean> {
  let claimed = false;
  await updateVisit(id, (v) => {
    const running = v.draft.status === "running" && v.draft.startedAt && Date.now() - new Date(v.draft.startedAt).getTime() < STALE_MS;
    if (running) return;
    const cached = v.facts?.textHash === factsKey(docsOf(v));
    v.draft = { ...v.draft, status: "running", startedAt: new Date().toISOString(), finishedAt: undefined, error: undefined, progress: cached ? "Checking the criteria" : "Reading the denial, the note and the policy" };
    claimed = true;
  });
  return claimed;
}

export type RunHooks = {
  /** Called before each billable call. Return false to stop (for example a daily cap). */
  allowCall?: () => Promise<boolean>;
  /** "force" writes the letter although triage says don't appeal yet (the clinician asked). */
  mode?: "auto" | "force";
};

export async function runLetter(id: string, hooks: RunHooks = {}): Promise<Visit | undefined> {
  const start = await getVisit(id);
  if (!start) return undefined;
  const demo = isDemoMode();
  const recorded = await demoResults(start.sample);
  const calls: ApiCall[] = [];
  let limited = false;
  const allow = async () => {
    if (demo) return false;
    if (!hooks.allowCall) return true;
    const ok = await hooks.allowCall();
    if (!ok) limited = true;
    return ok;
  };

  try {
    // 1. Facts
    let facts: Fact[];
    const docs = docsOf(start);
    const textHash = factsKey(docs);
    if (start.facts?.textHash === textHash) {
      facts = start.facts.facts;
    } else {
      let requestId: string | undefined;
      const body = { text: factsInput(docs, start.visitDate, start.setting), schema: FACTS_SCHEMA };
      if (await allow()) {
        try {
          const r = await extractFacts(docs, start.visitDate, start.setting);
          facts = r.facts;
          requestId = r.call.requestId;
          calls.push(r.call);
        } catch (err) {
          if (err instanceof SullyError) calls.push(err.call);
          throw err;
        }
      } else if (recorded) {
        const src = { denial: docs.denial, note: docs.note, policy: docs.policy ?? "" };
        facts = recorded.facts.map((f) => ({ ...f, found: Boolean(findQuote(src[f.kind === "denial" ? "denial" : f.kind === "policy" ? "policy" : "note"], f.quote)) }));
        calls.push(recordedCall("Read the denial, the note and the policy", body, recorded.facts, TEXT_TO_JSON_PATH, demo));
      } else if (limited) {
        throw limitError();
      } else {
        facts = [];
        const call = demoCall("Read the denial, the note and the policy", body, { data: {} }, TEXT_TO_JSON_PATH);
        call.note = "Demo mode: no recorded run for these documents, so no facts were pulled out. Add your Sully keys to read them.";
        calls.push(call);
      }
      await updateVisit(id, (v) => {
        v.facts = { facts, requestId, textHash, at: new Date().toISOString() };
        v.calls.push(...calls.splice(0));
        v.draft.progress = "Checking the criteria";
      });
    }

    // 2. Criteria and triage, in plain code
    const visit = (await getVisit(id))!;
    const label = serviceLabel(visit.service);
    const age = ageOn(visit.patient.dob, visit.visitDate);
    const criteria = runCriteria(visit.service, facts, visit.visitDate);
    const triage = runTriage(visit.claim, facts, criteria, visit.service);
    const write = triage.action === "appeal" || (hooks.mode === "force" && triage.action === "hold");
    if (!write) {
      return await updateVisit(id, (v) => {
        v.draft = { status: "done", startedAt: v.draft.startedAt, finishedAt: new Date().toISOString(), result: unwritten(v.service, triage, criteria) };
        v.approved = undefined;
        v.calls.push(...calls.splice(0));
      });
    }
    await updateVisit(id, (v) => void (v.draft.progress = "Writing the appeal letter"));

    // 3 and 4. Write, check, rewrite once
    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt(label) },
      { role: "user", content: factsMessage(facts, { age, sex: visit.patient.sex, visitDate: visit.visitDate, setting: visit.setting, serviceLabel: label }) },
    ];
    const evaluate = (raw: unknown) => {
      const { sections, dropped } = validateSections(raw, facts);
      const checked = runChecks({ sections, dropped, age, visitDate: visit.visitDate, criteria, payer: visit.payer, claim: visit.claim, npi: visit.provider.npi, deadline: triage.deadline }, facts);
      return { sections, dropped, ...checked };
    };

    let attempt;
    let attempts = 1;
    const key = visit.service;
    if (await allow()) {
      const first = await writeOnce(messages, "Write the letter", calls);
      attempt = evaluate(first.raw);
      const problems = rewritableIssues(attempt.issues);
      if (problems.length && (await allow())) {
        await updateVisit(id, (v) => {
          v.draft.progress = `Fixing ${problems.length} problem${problems.length === 1 ? "" : "s"} the checks found`;
          v.calls.push(...calls.splice(0));
        });
        const retry = [...messages, { role: "assistant" as const, content: first.content }, { role: "user" as const, content: rewriteMessage(problems) }];
        const second = await writeOnce(retry, "Rewrite to fix the checks", calls);
        const next = evaluate(second.raw);
        attempts = 2;
        if (rewritableIssues(next.issues).length <= problems.length) attempt = next;
      }
    } else if (recorded?.letters[key]) {
      attempt = evaluate(recorded.letters[key]);
      calls.push(recordedCall("Write the letter", letterRequest(messages), recorded.letters[key], undefined, demo));
    } else if (limited) {
      throw limitError();
    } else {
      attempt = evaluate(templateLetter(facts));
      calls.push(demoCall("Write the letter", letterRequest(messages), { note: "Built from the facts by plain templates in demo mode." }));
    }

    const letter: Letter = {
      service: visit.service,
      triage,
      written: true,
      forced: triage.action === "hold",
      sections: attempt.sections,
      dropped: attempt.dropped,
      checks: attempt.checks,
      issues: attempt.issues,
      criteria,
      attempts,
    };
    return await updateVisit(id, (v) => {
      v.draft = { status: "done", startedAt: v.draft.startedAt, finishedAt: new Date().toISOString(), result: letter };
      v.approved = undefined;
      v.calls.push(...calls.splice(0));
    });
  } catch (err) {
    return await updateVisit(id, (v) => {
      v.draft = { ...v.draft, status: "error", finishedAt: new Date().toISOString(), progress: undefined, error: toAppError(err) };
      v.calls.push(...calls.splice(0));
      if (err instanceof SullyError && !v.calls.some((c) => c.id === err.call.id)) v.calls.push(err.call);
    });
  }
}

async function writeOnce(messages: ChatMessage[], label: string, calls: ApiCall[]) {
  try {
    const r = await callWriter(messages, label);
    calls.push(r.call);
    return r;
  } catch (err) {
    if (err instanceof SullyError) calls.push(err.call);
    throw err;
  }
}

function recordedCall(label: string, body: unknown, response: unknown, path: string | undefined, demo: boolean): ApiCall {
  const call = demoCall(`${label}${demo ? "" : " (recorded)"}`, body, response, path);
  call.note = demo ? "Demo mode: this request was not sent. The response is a recorded live run." : "Today's live limit is used up, so this is a recorded live run. The request was not sent.";
  return call;
}

function limitError() {
  return new Error("Today's live limit for this demo is used up. Try a sample denial, which replays a recorded run, or come back tomorrow.");
}

function unwritten(service: string, triage: Triage, criteria: CriterionResult[]): Letter {
  return { service, triage, criteria, written: false, sections: [], dropped: [], checks: [], issues: [], attempts: 0 };
}

/** Re-checks after the clinician edits the letter or staff edit the claim form (plain code, free). */
export function recheck(visit: Visit, sections: Section[]): Letter {
  const prev = visit.draft.result!;
  const facts = visit.facts?.facts ?? [];
  const criteria = runCriteria(prev.service, facts, visit.visitDate);
  const triage = runTriage(visit.claim, facts, criteria, prev.service);
  if (!prev.written) return unwritten(prev.service, triage, criteria);
  const checked = runChecks({ sections, dropped: prev.dropped, age: ageOn(visit.patient.dob, visit.visitDate), visitDate: visit.visitDate, criteria, payer: visit.payer, claim: visit.claim, npi: visit.provider.npi, deadline: triage.deadline }, facts);
  return { ...prev, sections, criteria, triage, forced: triage.action === "hold", ...checked };
}
