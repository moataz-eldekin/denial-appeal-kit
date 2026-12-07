/**
 * The claim form: plan, member ID, claim number, dates, billed codes, reason
 * codes and appeal level. Staff type it from the remittance or the denial
 * notice; plain code checks it. The model never writes or suggests a code.
 * Shared by the server and the browser.
 */
import type { AppealLevel, Claim, Code, CodeSystem, GroupCode, Payer, PlanType } from "./types";

export const CODE_SYSTEMS: CodeSystem[] = ["CPT", "HCPCS", "NDC", "ICD-10-CM"];

const FORMATS: Record<CodeSystem, { re: RegExp; example: string }> = {
  CPT: { re: /^\d{4}[0-9FTU]$/, example: "72148" },
  HCPCS: { re: /^[A-V]\d{4}$/, example: "E2103" },
  NDC: { re: /^(\d{4}-\d{4}-\d{2}|\d{5}-\d{3}-\d{2}|\d{5}-\d{4}-\d{1}|\d{5}-\d{4}-\d{2}|\d{11})$/, example: "0169-4181-13" },
  "ICD-10-CM": { re: /^[A-TV-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/, example: "M54.16" },
};

export function codeProblem(c: Code): string | null {
  const f = FORMATS[c.system];
  return f.re.test(c.code) ? null : `${c.system} code "${c.code}" is not in the right format (for example ${f.example}).`;
}

/** NPI check digit: Luhn over "80840" + the first 9 digits. */
export function validNpi(npi: string | undefined): boolean {
  if (!npi || !/^\d{10}$/.test(npi)) return false;
  const digits = `80840${npi.slice(0, 9)}`.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = digits[digits.length - 1 - i];
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10 === Number(npi[9]);
}

export const GROUP_CODES: GroupCode[] = ["CO", "PR", "OA", "PI"];
export const PLAN_TYPES: PlanType[] = ["commercial", "medicare", "medicare_advantage", "medicaid"];
export const APPEAL_LEVELS: AppealLevel[] = ["first", "second", "external"];

/** "CO-50", "co 50", "50" -> {group, carc}. */
export function parseReasonCode(text: string): { group?: GroupCode; carc: string } {
  const m = text.trim().toUpperCase().match(/^(?:(CO|PR|OA|PI)\s*-?\s*)?([A-Z]?\d{1,3})$/);
  return m ? { group: m[1] as GroupCode | undefined, carc: m[2] } : { carc: "" };
}

/** Everything missing or malformed in the claim form, in plain words. */
export function claimProblems(payer: Payer, claim: Claim, npi: string | undefined, knownCarc: (code: string) => boolean): string[] {
  const out: string[] = [];
  if (!payer.name.trim()) out.push("Add the health plan.");
  if (!payer.memberId.trim()) out.push("Add the member ID.");
  if (!payer.fax?.trim()) out.push("Add the plan's appeals fax number (it is on the denial letter).");
  if (!claim.claimNumber.trim()) out.push("Add the claim number.");
  if (!claim.dateOfService) out.push("Add the date of service.");
  if (!claim.denialDate) out.push("Add the date on the denial notice.");
  if (claim.denialDate && claim.dateOfService && claim.denialDate < claim.dateOfService) out.push("The denial date is before the date of service.");
  if (!claim.services.length) out.push("Add the billed CPT, HCPCS or NDC code.");
  if (claim.services.some((c) => c.system === "ICD-10-CM")) out.push("Service codes must be CPT, HCPCS or NDC. ICD-10-CM codes go with the diagnoses.");
  if (!claim.diagnoses.length) out.push("Add at least one billed ICD-10-CM diagnosis code.");
  if (claim.diagnoses.some((c) => c.system !== "ICD-10-CM")) out.push("Diagnosis codes must be ICD-10-CM.");
  for (const c of [...claim.services, ...claim.diagnoses]) {
    const p = codeProblem(c);
    if (p) out.push(p);
  }
  if (!claim.carc) out.push("Add the reason code (CARC) from the remittance, for example CO-50.");
  else if (!knownCarc(claim.carc)) out.push(`Reason code ${claim.group}-${claim.carc} is not in config/denial-reasons.json.`);
  for (const r of claim.rarc) if (!/^(M|N|MA)\d{1,3}$/.test(r)) out.push(`Remark code "${r}" is not in the RARC format (for example M127 or N386).`);
  if (!npi) out.push("Add the clinician's NPI to their profile.");
  else if (!validNpi(npi)) out.push(`NPI ${npi} fails the NPI check digit.`);
  return out;
}

// ---------- Parsing what staff typed ----------

/** "M54.16 Radiculopathy, lumbar region" per line -> codes. The system is given; the rest of the line is the description. */
export function parseCodes(text: string, system: CodeSystem): Code[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((line) => {
      const [code, ...rest] = line.split(/\s+/);
      return { system, code: code.toUpperCase().replace(/[,;]$/, "").slice(0, 20), ...(rest.length ? { display: rest.join(" ").replace(/^[-:,\s]+/, "").slice(0, 120) } : {}) };
    });
}

export function codesText(codes: Code[]): string {
  return codes.map((c) => `${c.code}${c.display ? ` ${c.display}` : ""}`).join("\n");
}

const day = (v: unknown) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
};
const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
const codeList = (v: unknown, text: unknown, system: CodeSystem | "service"): Code[] => {
  if (Array.isArray(v)) {
    return (v as Code[])
      .filter((c) => c && CODE_SYSTEMS.includes(c.system) && (system === "service" ? c.system !== "ICD-10-CM" : c.system === system))
      .map((c) => ({ system: c.system, code: str(c.code, 20).toUpperCase(), ...(c.display ? { display: str(c.display, 120) } : {}) }));
  }
  return parseCodes(String(text ?? ""), system === "service" ? "CPT" : system);
};

/** Reads {payer, claim} from a JSON body. Missing values stay empty: the checks flag them. */
export function parseClaimBody(body: Record<string, unknown>): { payer: Payer; claim: Claim } {
  const p = (body.payer ?? {}) as Record<string, unknown>;
  const c = (body.claim ?? {}) as Record<string, unknown>;
  const serviceSystem = CODE_SYSTEMS.includes(c.serviceSystem as CodeSystem) && c.serviceSystem !== "ICD-10-CM" ? (c.serviceSystem as CodeSystem) : "CPT";
  const services = Array.isArray(c.services) ? codeList(c.services, null, "service") : parseCodes(String(c.servicesText ?? ""), serviceSystem);
  const reason = typeof c.reasonCode === "string" ? parseReasonCode(c.reasonCode) : { group: c.group as GroupCode | undefined, carc: str(c.carc, 4).toUpperCase() };
  const rarc = (Array.isArray(c.rarc) ? (c.rarc as unknown[]).map(String) : String(c.rarcText ?? "").split(/[\s,;]+/))
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 6);
  return {
    payer: {
      name: str(p.name, 120),
      memberId: str(p.memberId, 40),
      ...(str(p.groupId, 40) ? { groupId: str(p.groupId, 40) } : {}),
      ...(str(p.phone, 40) ? { phone: str(p.phone, 40) } : {}),
      ...(str(p.fax, 40) ? { fax: str(p.fax, 40) } : {}),
    },
    claim: {
      claimNumber: str(c.claimNumber, 40),
      dateOfService: day(c.dateOfService) ?? "",
      denialDate: day(c.denialDate) ?? "",
      services: services.slice(0, 6),
      diagnoses: codeList(c.diagnoses, c.diagnosesText, "ICD-10-CM").slice(0, 6),
      ...(str(c.billedAmount, 20) ? { billedAmount: str(c.billedAmount, 20) } : {}),
      group: pick(reason.group ?? c.group, GROUP_CODES, "CO"),
      carc: reason.carc,
      rarc,
      planType: pick(c.planType, PLAN_TYPES, "commercial"),
      appealLevel: pick(c.appealLevel, APPEAL_LEVELS, "first"),
    },
  };
}
