/**
 * Step 2: triage. Plain code, no model.
 *
 * The reason code staff typed (CARC, from the remittance or the denial notice)
 * decides the next move, from config/denial-reasons.json:
 *
 *   appeal    medical necessity (CO-50) and the like: check the policy criteria
 *             against the note. Every criterion documented: write the appeal letter.
 *   hold      any criterion not met or not documented: don't appeal yet. The app
 *             shows what is missing; the clinician may still ask for the letter.
 *   fix       coding, modifier, missing records, timely filing, no authorization:
 *             fix the claim and resubmit. No letter, no M1 call.
 *   coverage  eligibility or benefits: check coverage first.
 *   none      duplicate claim: do not appeal.
 *
 * The appeal deadline is the denial date plus the window the letter states
 * ("within 60 days of the date of this notice"), parsed in plain code, or the
 * usual window for the plan type when the letter states none.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { getService } from "./criteria";
import { addDays, addMonths, daysBetween, deadlineState as stateOf, todayIso, type DeadlineState } from "./dates";

export { addDays, todayIso };
export function deadlineState(d: Deadline, today = todayIso()): DeadlineState {
  return stateOf(d, today, soonDays());
}
import type { Claim, CodeFinding, CriterionResult, Deadline, Fact, PlanType, Triage, TriageAction } from "./types";

type ReasonDef = { label: string; category: string; action: Exclude<TriageAction, "hold">; why: string; steps: string[] };
type ReasonsConfig = {
  carc: Record<string, ReasonDef>;
  groups: Record<string, string>;
  rarc: Record<string, string>;
  windows: Record<PlanType, number>;
  soonDays: number;
};

export const REASONS_FILE = path.join(process.cwd(), "config", "denial-reasons.json");

function load(): ReasonsConfig {
  try {
    const raw = JSON.parse(readFileSync(REASONS_FILE, "utf8"));
    const carc = Object.fromEntries(Object.entries(raw.carc ?? {}).filter(([k]) => !k.startsWith("_"))) as Record<string, ReasonDef>;
    const windows = Object.fromEntries(Object.entries(raw.windows ?? {}).filter(([k]) => !k.startsWith("_"))) as Record<PlanType, number>;
    return { carc, groups: raw.groups ?? {}, rarc: raw.rarc ?? {}, windows, soonDays: raw.soonDays ?? 14 };
  } catch {
    return { carc: {}, groups: {}, rarc: {}, windows: { commercial: 180, medicare: 120, medicare_advantage: 65, medicaid: 60 }, soonDays: 14 };
  }
}

export type ReasonOption = { code: string; label: string; action: string };
export function listReasons(): ReasonOption[] {
  return Object.entries(load().carc).map(([code, r]) => ({ code, label: r.label, action: r.action }));
}
export function isKnownCarc(code: string): boolean {
  return Boolean(load().carc[code]);
}
export function groupLabel(group: string): string {
  return load().groups[group] ?? "";
}
export function soonDays(): number {
  return load().soonDays;
}

// ---------- Dates ----------

const WORDS: Record<string, number> = { thirty: 30, forty: 40, "forty-five": 45, sixty: 60, "sixty-five": 65, ninety: 90, "one hundred twenty": 120, "one hundred eighty": 180 };
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "within 180 days", "sixty (60) calendar days", "6 months", "by January 15, 2027", "by 01/15/2027". */
export function parseWindow(text: string): { days?: number; months?: number; date?: string } {
  const t = text.toLowerCase();
  const full = t.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (full) return { date: `${full[3]}-${String(MONTHS.indexOf(full[1]) + 1).padStart(2, "0")}-${full[2].padStart(2, "0")}` };
  const slash = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (slash) return { date: `${slash[3]}-${slash[1].padStart(2, "0")}-${slash[2].padStart(2, "0")}` };
  const days = t.match(/(\d{1,3})\)?\s*(?:calendar\s+|business\s+)?days?\b/);
  if (days) return { days: Number(days[1]) };
  for (const [w, n] of Object.entries(WORDS).sort((a, b) => b[0].length - a[0].length)) if (new RegExp(`\\b${w}\\b[^.]{0,12}days?`).test(t)) return { days: n };
  const months = t.match(/(\d{1,2}|six|three|twelve)\s*\)?\s*months?\b/);
  if (months) return { months: { six: 6, three: 3, twelve: 12 }[months[1]] ?? Number(months[1]) };
  return {};
}

/** The appeal deadline: from the letter if it states one, else the plan type's usual window. */
export function deadlineFor(claim: Pick<Claim, "denialDate" | "planType">, facts: Fact[]): Deadline {
  const cfg = load();
  const stated = facts.find((f) => f.kind === "denial" && f.role === "deadline");
  if (stated && claim.denialDate) {
    const w = parseWindow(`${stated.when ?? ""} ${stated.quote ?? ""}`);
    if (w.date) return { date: w.date, windowDays: daysBetween(claim.denialDate, w.date), from: "letter", asWritten: stated.when ?? undefined, factId: stated.id };
    if (w.days) return { date: addDays(claim.denialDate, w.days), windowDays: w.days, from: "letter", asWritten: stated.when ?? undefined, factId: stated.id };
    if (w.months) {
      const date = addMonths(claim.denialDate, w.months);
      return { date, windowDays: daysBetween(claim.denialDate, date), from: "letter", asWritten: stated.when ?? undefined, factId: stated.id };
    }
  }
  const days = cfg.windows[claim.planType];
  if (!claim.denialDate || !days) return { date: null, windowDays: null, from: "none" };
  return { date: addDays(claim.denialDate, days), windowDays: days, from: "default" };
}

// ---------- Codes ----------

/** Each billed diagnosis code against the policy's covered list. Plain code; never a suggestion. */
export function codeFindings(claim: Pick<Claim, "diagnoses">, serviceKey: string): CodeFinding[] {
  const covered = getService(serviceKey)?.coveredDiagnoses;
  if (!covered?.length) return [];
  return claim.diagnoses.map((c) => {
    const hit = covered.find((x) => c.code.toUpperCase().startsWith(x.prefix.toUpperCase()));
    return {
      code: c.code,
      display: c.display,
      onPolicy: Boolean(hit),
      text: hit ? `On the policy's covered list (${hit.prefix}, ${hit.display}).` : "Not on the policy's covered list for this service.",
    };
  });
}

// ---------- Triage ----------

const STATUS_WORD = { met: "met", not_met: "not met", not_documented: "not documented" } as const;

export function runTriage(claim: Claim, facts: Fact[], criteria: CriterionResult[], serviceKey: string): Triage {
  const cfg = load();
  const def = cfg.carc[claim.carc];
  const code = `${claim.group}-${claim.carc || "?"}`;
  const remarks = claim.rarc.map((r) => ({ code: r, label: cfg.rarc[r] ?? "Not in config/denial-reasons.json. Look it up at x12.org/codes." }));
  const deadline = deadlineFor(claim, facts);
  const findings = codeFindings(claim, serviceKey);
  const missing = facts.filter((f) => f.kind === "denial" && f.role === "missing").map((f) => f.id);
  const open = criteria.filter((c) => c.status !== "met");
  const openLines = open.map((c) => `${c.text}: ${STATUS_WORD[c.status]}. ${c.detail}`);
  const base = { code, remarks, deadline, codeFindings: findings, missing };

  if (!def) {
    return {
      ...base,
      action: "fix",
      reasonLabel: claim.carc ? "Not in config/denial-reasons.json" : "No reason code entered",
      category: "Unknown",
      why: claim.carc ? "The app does not guess what an unknown reason code means. Look it up at x12.org/codes and add it to config/denial-reasons.json." : "Type the reason code from the remittance or the denial notice (for example CO-50).",
      steps: ["Find the reason code on the remittance (835) or the denial notice.", "Add it to the claim form, then read the denial again (free: the facts are cached)."],
    };
  }

  const steps = [...def.steps];
  if (def.action === "appeal") {
    if (!criteria.length) {
      return { ...base, action: "appeal", reasonLabel: def.label, category: def.category, why: `${def.why} This service has no criteria in config/payer-criteria.json, so the clinician judges the letter against the note alone.`, steps };
    }
    if (open.length) {
      return {
        ...base,
        action: "hold",
        reasonLabel: def.label,
        category: def.category,
        why: `The note does not document every criterion of the policy (${open.length} of ${criteria.length} open). An appeal sent now would likely be upheld. If the care was given, add it to the chart and read the denial again; otherwise close the denial.`,
        steps: openLines,
      };
    }
    return { ...base, action: "appeal", reasonLabel: def.label, category: def.category, why: `${def.why} Every criterion is documented in the note.`, steps };
  }

  if (def.action === "fix" && claim.carc === "11") {
    const off = findings.filter((f) => !f.onPolicy);
    if (off.length) steps.unshift(`Billed ${off.map((f) => f.code).join(", ")}: not on the policy's covered list for this service.`);
  }
  if (def.action === "fix" && open.length) {
    steps.push(`Before you resubmit: the note does not document ${open.map((c) => `"${c.text}"`).join("; ")}. The plan may deny for medical necessity next.`);
  }
  return { ...base, action: def.action, reasonLabel: def.label, category: def.category, why: def.why, steps };
}
