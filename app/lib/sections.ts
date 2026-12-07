/**
 * Packet layout shared by the server and the browser: letter sections, labels,
 * and the fixed app text (opening, claim block, criteria table, signature).
 * The model never writes any of these.
 */
import type { Clinic } from "./clinic";
import type { AppealLevel, Code, CriterionResult, CriterionStatus, FactKind, GroupCode, Letter, PlanType, SectionKey, TriageAction, Visit } from "./types";

type SectionDef = { key: SectionKey; title: string; kinds: FactKind[]; rule: string };

export const SECTIONS: SectionDef[] = [
  {
    key: "denial",
    title: "The denial",
    kinds: ["denial", "policy"],
    rule: "What the plan's denial letter says: each reason, what it says is missing, and the policy it names, attributed to the plan (\"The denial states that...\"). Policy facts (Q) may be stated as what the policy says. Never agree or disagree; the facts from the note follow.",
  },
  { key: "request", title: "Service and diagnosis", kinds: ["request", "diagnosis"], rule: "The service the claim is for and the reason the note gives, and every diagnosis with its severity and side. The service was already ordered or provided: say \"I ordered\" or \"was performed\", never \"I am requesting\"." },
  { key: "history", title: "Clinical history", kinds: ["history"], rule: "The history of the problem: symptoms with how long they have lasted, how they affect daily life, and relevant past history. Keep every side, duration and date exactly." },
  { key: "findings", title: "Exam and results", kinds: ["exam", "result", "negative"], rule: "Every exam finding, every result with its value and its date, and every pertinent negative, kept as a negative." },
  { key: "tried", title: "Treatment already tried", kinds: ["tried"], rule: "Every treatment already tried: what, how long or when, how it went, and why it ended, exactly as the facts say. Never lengthen a duration." },
  { key: "medicines", title: "Current medicines and allergies", kinds: ["medicine", "allergy"], rule: "Every medicine with dose and frequency, saying which were started, stopped or changed, and every allergy (or no known drug allergies)." },
  { key: "plan", title: "Plan", kinds: ["plan"], rule: "The rest of the plan as written." },
];

export const SECTION_ORDER: SectionKey[] = SECTIONS.map((s) => s.key);

export function sectionTitle(key: SectionKey): string {
  return SECTIONS.find((s) => s.key === key)?.title ?? key;
}

export const PLAN_TYPE_LABELS: Record<PlanType, string> = { commercial: "Commercial", medicare: "Medicare (Original)", medicare_advantage: "Medicare Advantage", medicaid: "Medicaid" };
export const APPEAL_LEVEL_LABELS: Record<AppealLevel, string> = { first: "First-level appeal", second: "Second-level appeal", external: "External review" };
export const ACTION_LABELS: Record<TriageAction, string> = { appeal: "Appeal", hold: "Don't appeal yet", fix: "Fix and resubmit", coverage: "Check eligibility or benefits", none: "Don't appeal" };

/** What the appeal is called for this plan type and level: Medicare says redetermination, Medicare Advantage reconsideration. */
export function appealName(planType: PlanType, level: AppealLevel): string {
  if (level === "first" && planType === "medicare") return "redetermination";
  if (level === "first" && planType === "medicare_advantage") return "reconsideration";
  return APPEAL_LEVEL_LABELS[level].toLowerCase();
}

export function reasonCode(group: GroupCode, carc: string): string {
  return `${group}-${carc || "?"}`;
}

export const CRITERION_LABELS: Record<CriterionStatus, string> = { met: "Met", not_met: "Not met", not_documented: "Not documented" };

export function criteriaSummary(results: CriterionResult[]): { met: number; notMet: number; notDocumented: number } {
  return {
    met: results.filter((c) => c.status === "met").length,
    notMet: results.filter((c) => c.status === "not_met").length,
    notDocumented: results.filter((c) => c.status === "not_documented").length,
  };
}

/** One line for the packet header: "All 4 criteria met" or "2 of 4 met, 1 not met, 1 not documented". */
export function criteriaLine(results: CriterionResult[]): string {
  const s = criteriaSummary(results);
  if (!results.length) return "No criteria for this service";
  if (s.met === results.length) return `All ${results.length} criteria met`;
  return [`${s.met} of ${results.length} met`, s.notMet ? `${s.notMet} not met` : null, s.notDocumented ? `${s.notDocumented} not documented` : null].filter(Boolean).join(", ");
}

export function formatCode(c: Code): string {
  return `${c.system} ${c.code}${c.display ? ` (${c.display})` : ""}`;
}

/** Age in whole years on the visit date, from YYYY-MM-DD strings. */
export function ageOn(dob: string | undefined, day: string): number | null {
  const a = dob?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const b = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!a || !b) return null;
  let age = +b[1] - +a[1];
  if (+b[2] < +a[2] || (+b[2] === +a[2] && +b[3] < +a[3])) age--;
  return age >= 0 && age < 130 ? age : null;
}

/** "2026-11-02" -> "November 2, 2026" (no time zone shift). */
export function longDay(day: string): string {
  const m = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return day;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function billed(codes: Code[]): string {
  return codes.map((c) => `${c.system} ${c.code}`).join(", ");
}

/** The opening paragraph of the appeal letter (app text). */
export function opening(visit: Pick<Visit, "patient" | "claim">, serviceLabel: string): string {
  const c = visit.claim;
  // "Total knee replacement" reads "total knee replacement" mid-sentence; "MRI lumbar spine" stays as is.
  const label = /^[A-Z][a-z]/.test(serviceLabel) ? serviceLabel[0].toLowerCase() + serviceLabel.slice(1) : serviceLabel;
  const what = c.services.length ? `${label} (${billed(c.services)})` : label;
  return `I am writing to request a ${appealName(c.planType, c.appealLevel)} of the denial of ${what}, provided to my patient ${visit.patient.name} on ${c.dateOfService ? longDay(c.dateOfService) : "the date of service"}, claim ${c.claimNumber || "(number not entered)"}. The denial notice${c.denialDate ? ` dated ${longDay(c.denialDate)}` : ""} gives reason code ${reasonCode(c.group, c.carc)}. The clinical facts below are taken from my note of the visit, which is attached.`;
}

export function closing(clinic: Clinic): string {
  return `The criteria table that follows lists each criterion of the policy for this service and the words in my note that document it. I ask that the denial be reviewed again with these records. Please call ${clinic.phone ?? "my office"}${clinic.fax ? ` or fax ${clinic.fax}` : ""} if you need more records or a peer-to-peer review.`;
}

export function signature(visit: Pick<Visit, "provider">): string[] {
  const p = visit.provider;
  return [`${p.name}${p.credentials ? `, ${p.credentials}` : ""}`, p.specialty, p.npi ? `NPI ${p.npi}` : ""].filter(Boolean);
}

/** The claim block as lines (app text, typed by staff). */
export function claimLines(visit: Visit, serviceLabel: string): Array<[string, string]> {
  const c = visit.claim;
  return [
    ["Health plan", visit.payer.name || "Not entered"],
    ["Plan type", PLAN_TYPE_LABELS[c.planType]],
    ["Member ID", visit.payer.memberId || "Not entered"],
    ...(visit.payer.groupId ? ([["Group", visit.payer.groupId]] as Array<[string, string]>) : []),
    ["Patient", `${visit.patient.name}${visit.patient.dob ? `, DOB ${longDay(visit.patient.dob)}` : ""}`],
    ["Claim number", c.claimNumber || "Not entered"],
    ["Date of service", c.dateOfService ? longDay(c.dateOfService) : "Not entered"],
    ["Service", serviceLabel],
    ["Billed codes", c.services.length ? c.services.map(formatCode).join("; ") : "Not entered"],
    ["Diagnosis codes", c.diagnoses.length ? c.diagnoses.map(formatCode).join("; ") : "Not entered"],
    ...(c.billedAmount ? ([["Billed amount", c.billedAmount]] as Array<[string, string]>) : []),
    ["Denial date", c.denialDate ? longDay(c.denialDate) : "Not entered"],
    ["Reason code", `${reasonCode(c.group, c.carc)}${c.rarc.length ? ` · remarks ${c.rarc.join(", ")}` : ""}`],
    ["Appeal level", APPEAL_LEVEL_LABELS[c.appealLevel]],
    ["Appeals fax", visit.payer.fax || "Not entered"],
    ["Clinician", `${visit.provider.name}${visit.provider.credentials ? `, ${visit.provider.credentials}` : ""}${visit.provider.npi ? `, NPI ${visit.provider.npi}` : ""}`],
  ];
}

function criteriaRows(results: CriterionResult[], depth = 0): string[] {
  return results.flatMap((c) => [`${"  ".repeat(depth)}- ${c.text}: ${CRITERION_LABELS[c.status]}. ${c.detail}`, ...criteriaRows(c.children ?? [], depth + 1)]);
}

/** The whole packet as plain text, for copying. */
export function packetPlainText(visit: Visit, letter: Letter, clinic: Clinic, serviceLabel: string): string {
  const head = [clinic.name, clinic.address, [clinic.phone && `Phone ${clinic.phone}`, clinic.fax && `Fax ${clinic.fax}`].filter(Boolean).join(" · ")].filter(Boolean);
  const d = letter.triage.deadline;
  return [
    ...head,
    "",
    `Appeal of denied claim · ${ACTION_LABELS[letter.triage.action]}`,
    ...claimLines(visit, serviceLabel).map(([k, v]) => `${k}: ${v}`),
    ...(d.date ? [`Appeal deadline: ${longDay(d.date)}`] : []),
    "",
    `${APPEAL_LEVEL_LABELS[visit.claim.appealLevel].toUpperCase()}`,
    "",
    `To the appeals department at ${visit.payer.name || "the health plan"},`,
    "",
    opening(visit, serviceLabel),
    ...letter.sections.filter((s) => s.sentences.length).flatMap((s) => ["", sectionTitle(s.key), s.sentences.map((x) => x.text).join(" ")]),
    "",
    closing(clinic),
    "",
    "Sincerely,",
    ...signature(visit),
    "",
    `POLICY CRITERIA: ${criteriaLine(letter.criteria)}`,
    ...criteriaRows(letter.criteria),
  ].join("\n");
}
