import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PrintBar } from "@/components/visit/PrintBar";
import { canView, requirePageUser } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { serviceLabel } from "@/lib/criteria";
import { ACTION_LABELS, APPEAL_LEVEL_LABELS, appealName, claimLines, closing, CRITERION_LABELS, criteriaLine, longDay, opening, packetPlainText, reasonCode, sectionTitle, signature } from "@/lib/sections";
import { getVisit } from "@/lib/store";
import type { ReactNode } from "react";
import type { CriterionResult, Fact, Letter, Visit } from "@/lib/types";

/**
 * The appeal packet, print-ready (Print, or Save as PDF in the print dialog): fax
 * cover sheet, appeal letter, policy criteria table with the note's own words, the
 * visit note and a copy of the denial. A packet not yet signed carries a draft
 * banner. When triage said not to appeal, this page is the internal resubmission
 * worksheet instead.
 */
export default async function PacketPage({ params }: PageProps<"/packet/[id]">) {
  await connection();
  const user = await requirePageUser();
  const { id } = await params;
  const visit = await getVisit(id);
  if (!visit || !canView(user, visit) || !visit.draft.result) notFound();
  const d = visit.draft.result;
  const clinic = getClinic();
  const label = serviceLabel(d.service);
  const facts = new Map((visit.facts?.facts ?? []).map((f) => [f.id, f]));
  if (!d.written) return <Worksheet visit={visit} draft={d} label={label} facts={facts} clinic={clinic} />;

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-6 py-10 font-serif print:max-w-none print:px-0 print:py-0">
      <PrintBar text={packetPlainText(visit, d, clinic, label)} approved={Boolean(visit.approved)} backHref={`/visits/${visit.id}`} />
      {!visit.approved ? <p className="rounded-[16px] border border-ink p-4 font-sans text-[15px] font-medium">Draft: not signed yet. Do not send this packet.</p> : null}
      {d.forced ? <p className="rounded-[16px] border border-ink p-4 font-sans text-[15px]">Triage said don&apos;t appeal yet: the criteria table shows what the note does not document.</p> : null}

      {/* 1. Fax cover sheet */}
      <section className="flex flex-col gap-4 font-sans">
        <Letterhead clinic={clinic} />
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">Fax: appeal of a denied claim</h1>
        <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-[15px]">
          <dt className="text-graphite">To</dt>
          <dd>{visit.payer.name || "Health plan"}, appeals department</dd>
          <dt className="text-graphite">Fax</dt>
          <dd>{visit.payer.fax || "From the denial letter"}</dd>
          <dt className="text-graphite">From</dt>
          <dd>
            {visit.provider.name}
            {visit.provider.credentials ? `, ${visit.provider.credentials}` : ""}, {clinic.name}
          </dd>
          <dt className="text-graphite">Phone / fax</dt>
          <dd>{[clinic.phone, clinic.fax].filter(Boolean).join(" / ") || "Not set"}</dd>
          <dt className="text-graphite">Date</dt>
          <dd>{longDay((visit.approved?.at ?? new Date().toISOString()).slice(0, 10))}</dd>
          <dt className="text-graphite">Re</dt>
          <dd>
            {APPEAL_LEVEL_LABELS[visit.claim.appealLevel]} ({appealName(visit.claim.planType, visit.claim.appealLevel)}) of claim {visit.claim.claimNumber || "(number not entered)"} · member {visit.payer.memberId || "(member ID not entered)"} · {reasonCode(visit.claim.group, visit.claim.carc)}
          </dd>
          {d.triage.deadline.date ? (
            <>
              <dt className="text-graphite">Deadline</dt>
              <dd>Must be received by {longDay(d.triage.deadline.date)}</dd>
            </>
          ) : null}
          <dt className="text-graphite">Enclosed</dt>
          <dd>Claim summary and appeal letter, policy criteria table, visit note of {longDay(visit.visitDate)}, copy of the denial notice</dd>
        </dl>
        <p className="rounded-[16px] border border-fog p-4 text-[13px] text-graphite">
          Confidential health information. If you received this fax in error, notify the sender at the number above and destroy all pages.
        </p>
      </section>

      {/* 2. Claim summary and appeal letter */}
      <section className="flex flex-col gap-4 border-t border-ink pt-6 text-[16px] leading-relaxed break-before-page print:border-0 print:pt-0">
        <Letterhead clinic={clinic} />
        <p>{longDay((visit.approved?.at ?? new Date().toISOString()).slice(0, 10))}</p>
        <dl className="grid grid-cols-[160px_1fr] gap-y-1 font-sans text-[13px]">
          {claimLines(visit, label).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-graphite">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="font-sans text-[14px] font-semibold">
          Re: {APPEAL_LEVEL_LABELS[visit.claim.appealLevel]} of claim {visit.claim.claimNumber || "(number not entered)"} · {visit.patient.name}
        </p>
        <p>To the appeals department at {visit.payer.name || "the health plan"},</p>
        <p>{opening(visit, label)}</p>
        {d.sections
          .filter((s) => s.sentences.length)
          .map((s) => (
            <div key={s.key} className="flex flex-col gap-1 break-inside-avoid">
              <h3 className="font-sans text-[13px] font-semibold tracking-[0.04em] uppercase">{sectionTitle(s.key)}</h3>
              <p>{s.sentences.map((x) => x.text).join(" ")}</p>
            </div>
          ))}
        <p>{closing(clinic)}</p>
        <div className="flex flex-col pt-2">
          <p>Sincerely,</p>
          <div className="h-10" />
          {signature(visit).map((line, i) => (
            <p key={line} className={i === 0 ? "font-medium" : "text-[14px] text-graphite"}>
              {line}
            </p>
          ))}
        </div>
      </section>

      {/* 3. Criteria table */}
      {d.criteria.length ? (
      <section className="flex flex-col gap-4 border-t border-ink pt-6 font-sans break-before-page print:border-0 print:pt-0">
        <h2 className="text-[22px] font-medium tracking-[-0.02em]">Policy criteria: {criteriaLine(d.criteria).toLowerCase()}</h2>
        <p className="text-[13px] text-graphite">Each criterion of the policy for this service, with the words from the visit note that document it. &quot;Not documented&quot; means the note does not say; nothing was filled in.</p>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-ink text-left">
              <th className="py-2 pr-3 font-semibold">Criterion</th>
              <th className="py-2 pr-3 font-semibold">Status</th>
              <th className="py-2 font-semibold">From the note</th>
            </tr>
          </thead>
          <tbody>
            {d.criteria.flatMap((c) => rows(c, facts, 0))}
          </tbody>
        </table>
      </section>
      ) : null}

      {/* 4 and 5. Attachments */}
      <Attachment title={`Attachment: visit note of ${longDay(visit.visitDate)}`} text={visit.note} />
      <Attachment title="Attachment: copy of the denial notice" text={visit.denialText} />

      {visit.approved ? (
        <footer className="border-t border-fog pt-3 font-sans text-[12px] text-graphite">
          Reviewed and signed by {visit.approved.by} on {longDay(visit.approved.at.slice(0, 10))}. Drafted with Sully from the visit note and the denial letter.
        </footer>
      ) : null}
    </div>
  );
}

function rows(c: CriterionResult, facts: Map<string, Fact>, depth: number): ReactNode[] {
  const quotes = c.children ? [] : c.factIds.map((id) => facts.get(id)).filter((f): f is Fact => Boolean(f));
  return [
    <tr key={`${c.id}-${depth}`} className="border-b border-fog align-top break-inside-avoid">
      <td className="py-2 pr-3" style={{ paddingLeft: depth * 16 }}>
        {depth ? "· " : ""}
        {c.text}
      </td>
      <td className="py-2 pr-3 font-semibold whitespace-nowrap">{CRITERION_LABELS[c.status]}</td>
      <td className="py-2">
        <span className="text-graphite">{c.detail}</span>
        {quotes.map((f) => (
          <span key={f.id} className="mt-1 block font-serif">
            {f.quote ? `"${f.quote}"` : f.label}
          </span>
        ))}
      </td>
    </tr>,
    ...(c.children ?? []).flatMap((x) => rows(x, facts, depth + 1)),
  ];
}

function Letterhead({ clinic }: { clinic: ReturnType<typeof getClinic> }) {
  return (
    <header className="flex flex-col gap-1 border-b border-ink pb-3 font-sans">
      <p className="text-[20px] font-medium tracking-[-0.02em]">{clinic.name}</p>
      {clinic.address ? <p className="text-[13px] text-graphite">{clinic.address}</p> : null}
      <p className="text-[13px] text-graphite">{[clinic.phone && `Phone ${clinic.phone}`, clinic.fax && `Fax ${clinic.fax}`].filter(Boolean).join(" · ")}</p>
    </header>
  );
}

function Attachment({ title, text }: { title: string; text: string }) {
  return (
    <section className="flex flex-col gap-3 border-t border-ink pt-6 font-sans break-before-page print:border-0 print:pt-0">
      <h2 className="text-[18px] font-medium tracking-[-0.02em]">{title}</h2>
      <pre className="font-sans text-[13px] leading-relaxed whitespace-pre-wrap">{text}</pre>
    </section>
  );
}

/** For fix, coverage and no-appeal denials: an internal checklist, never faxed as is. */
function Worksheet({ visit, draft, label, facts, clinic }: { visit: Visit; draft: Letter; label: string; facts: Map<string, Fact>; clinic: ReturnType<typeof getClinic> }) {
  const t = draft.triage;
  const missing = t.missing.map((id) => facts.get(id)).filter((f): f is Fact => Boolean(f));
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-6 py-10 font-sans print:max-w-none print:px-0 print:py-0">
      <PrintBar text={[`Resubmission worksheet: ${ACTION_LABELS[t.action]}`, ...claimLines(visit, label).map(([k, v]) => `${k}: ${v}`), "", t.why, ...t.steps.map((s, i) => `${i + 1}. ${s}`)].join("\n")} approved backHref={`/visits/${visit.id}`} />
      <Letterhead clinic={clinic} />
      <p className="rounded-[16px] border border-ink p-4 text-[15px] font-medium">Internal worksheet. Not an appeal: do not fax this page to the plan.</p>
      <h1 className="text-[28px] font-medium tracking-[-0.02em]">
        {ACTION_LABELS[t.action]} · {t.code}
      </h1>
      <p className="text-[15px]">
        {t.reasonLabel}. {t.why}
      </p>
      <dl className="grid grid-cols-[160px_1fr] gap-y-1 text-[14px]">
        {claimLines(visit, label).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-graphite">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {t.deadline.date ? (
          <>
            <dt className="text-graphite">Appeal window ends</dt>
            <dd>{longDay(t.deadline.date)}</dd>
          </>
        ) : null}
      </dl>
      <section className="flex flex-col gap-2">
        <h2 className="text-[18px] font-medium">Checklist</h2>
        <ul className="flex flex-col gap-2 text-[15px]">
          {t.steps.map((s) => (
            <li key={s} className="flex gap-3">
              <span aria-hidden className="mt-1 h-4 w-4 shrink-0 rounded-[4px] border border-ink" />
              {s}
            </li>
          ))}
          {t.remarks.map((r) => (
            <li key={r.code} className="flex gap-3">
              <span aria-hidden className="mt-1 h-4 w-4 shrink-0 rounded-[4px] border border-ink" />
              Remark {r.code}: {r.label}
            </li>
          ))}
        </ul>
      </section>
      {missing.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[18px] font-medium">What the denial says is missing</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
            {missing.map((f) => (
              <li key={f.id}>{f.quote ? `"${f.quote}"` : f.label}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {t.codeFindings.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[18px] font-medium">Billed diagnosis codes</h2>
          <ul className="flex flex-col gap-1 text-[15px]">
            {t.codeFindings.map((c) => (
              <li key={c.code}>
                <span className="font-mono font-semibold">{c.code}</span> {c.display ?? ""}: {c.text}
              </li>
            ))}
            {[...facts.values()]
              .filter((f) => f.kind === "diagnosis")
              .map((f) => (
                <li key={f.id} className="text-graphite">
                  Note&apos;s assessment: {f.quote ? `"${f.quote}"` : f.label}
                </li>
              ))}
          </ul>
        </section>
      ) : null}
      {draft.criteria.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[18px] font-medium">Policy criteria: {criteriaLine(draft.criteria).toLowerCase()}</h2>
          <table className="w-full border-collapse text-[13px]">
            <tbody>{draft.criteria.flatMap((c) => rows(c, facts, 0))}</tbody>
          </table>
        </section>
      ) : null}
      <Attachment title={`Visit note of ${longDay(visit.visitDate)} (to attach if records were requested)`} text={visit.note} />
    </div>
  );
}
