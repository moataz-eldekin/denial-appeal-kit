// Shared types used by the server and the browser.

export type Credential = "MD" | "DO" | "NP" | "PA";

export type Role = "admin" | "provider";

export type ProviderProfile = {
  credentials: Credential;
  specialty: string;
  npi?: string;
};

/** A logged-in account as the app sees it (never includes the password hash). */
export type User = {
  id: string;
  role: Role;
  email: string;
  name: string;
  createdAt: string;
} & Partial<ProviderProfile>;

/** A provider account: a user with a clinical profile. */
export type Provider = User & ProviderProfile & { role: "provider" };

/** What is saved in data/accounts.json. */
export type StoredAccount = User & { passwordHash: string };

/** A friendly error that is safe to show in the UI. */
export type AppError = {
  title: string;
  message: string;
  status?: number | null;
  code?: string;
  requestId?: string;
};

/** One request made to Sully, recorded for the developer panel. */
export type ApiCall = {
  id: string;
  label: string;
  method: string;
  path: string;
  requestHeaders: Record<string, string>;
  requestBody?: string; // truncated for display
  status: number | null;
  ok: boolean;
  latencyMs: number;
  requestId?: string;
  responsePreview?: string;
  error?: string;
  curl: string;
  demo: boolean;
  note?: string;
  usage?: { promptTokens: number; completionTokens: number };
  at: string;
};

// ---------- What Text to JSON pulls out of the denial, the note and the policy ----------

/**
 * Fact kinds and the id prefix the letter cites them by ("T2" = second treatment tried).
 * X facts come from the denial letter, Q facts from the payer policy text staff pasted,
 * every other kind from the visit note.
 */
export type FactKind = "denial" | "policy" | "request" | "diagnosis" | "history" | "exam" | "result" | "negative" | "tried" | "medicine" | "allergy" | "plan";
export const FACT_PREFIX: Record<FactKind, string> = {
  denial: "X",
  policy: "Q",
  request: "R",
  diagnosis: "D",
  history: "H",
  exam: "E",
  result: "L",
  negative: "N",
  tried: "T",
  medicine: "M",
  allergy: "Y",
  plan: "P",
};
export type FactSource = "denial" | "note" | "policy";
export const FACT_SOURCE = (kind: FactKind): FactSource => (kind === "denial" ? "denial" : kind === "policy" ? "policy" : "note");

/** What a denial-letter fact says. */
export type DenialRole = "reason" | "missing" | "policy_cited" | "deadline";

export type MedAction = "current" | "start" | "stop" | "change";
/** Why a treatment that was tried ended. side_effects and contraindicated count as tried in most payer policies. */
export type StopReason = "ineffective" | "side_effects" | "contraindicated" | "completed" | "ongoing" | "other";

/** One fact. `quote` is copied from its document and checked by the server. */
export type Fact = {
  id: string; // X1, R1, D1, T2, Q1 ...
  kind: FactKind;
  /** Short label shown in chips and checks, e.g. "Physical therapy, 3 weeks, no improvement". */
  label: string;
  quote: string | null;
  /** True when the quote was found word for word in its own document. */
  found: boolean;
  role?: DenialRole;
  name?: string;
  // medicine
  dose?: string | null;
  frequency?: string | null;
  action?: MedAction;
  previousDose?: string | null;
  // result
  value?: string | null;
  date?: string | null; // YYYY-MM-DD when the document gives a full date
  when?: string | null; // as written
  // tried
  duration?: string | null; // as written, e.g. "3 weeks"
  start?: string | null; // YYYY-MM-DD
  end?: string | null; // YYYY-MM-DD
  /** Weeks worked out by the app from the duration or the dates. Never by the model. */
  weeks?: number | null;
  outcome?: string | null;
  stopReason?: StopReason | null;
  // allergy
  reaction?: string | null;
};

export type VisitFacts = { facts: Fact[]; requestId?: string; textHash: string; at: string };

// ---------- The denied claim, typed by staff from the remittance or denial notice ----------

export type CodeSystem = "CPT" | "HCPCS" | "NDC" | "ICD-10-CM";
export type Code = { system: CodeSystem; code: string; display?: string };
/** fax is the plan's appeals fax. */
export type Payer = { name: string; memberId: string; groupId?: string; phone?: string; fax?: string };
/** Claim adjustment group code: CO contractual obligation, PR patient responsibility, OA other, PI payer initiated. */
export type GroupCode = "CO" | "PR" | "OA" | "PI";
export type PlanType = "commercial" | "medicare" | "medicare_advantage" | "medicaid";
export type AppealLevel = "first" | "second" | "external";

/** The administrative block. Typed by staff, checked by plain code. The model never writes a code. */
export type Claim = {
  claimNumber: string;
  dateOfService: string; // YYYY-MM-DD
  /** The date on the denial notice or remittance. The appeal clock starts here. */
  denialDate: string; // YYYY-MM-DD
  /** Billed CPT, HCPCS or NDC. */
  services: Code[];
  /** Billed ICD-10-CM. */
  diagnoses: Code[];
  billedAmount?: string;
  group: GroupCode;
  /** Claim adjustment reason code (CARC), digits only, e.g. "50". */
  carc: string;
  /** Remittance advice remark codes (RARC), e.g. ["M127"]. */
  rarc: string[];
  planType: PlanType;
  appealLevel: AppealLevel;
};

// ---------- Payer criteria (config/payer-criteria.json, judged by plain code) ----------

export type CriterionStatus = "met" | "not_met" | "not_documented";
export type CriterionResult = {
  id: string;
  text: string;
  status: CriterionStatus;
  /** What plain code found, in words, e.g. "3 weeks documented (T1). The policy asks for at least 6." */
  detail: string;
  factIds: string[];
  /** For "any of" and "all of" groups. */
  logic?: "anyOf" | "allOf";
  children?: CriterionResult[];
};

// ---------- Triage: what to do with this denial (plain code, config/denial-reasons.json) ----------

/**
 * appeal          write the appeal letter
 * hold            don't appeal yet: the note does not support the service on the policy's terms
 * fix             fix the claim and resubmit (coding, modifier, missing records): no letter
 * coverage        check eligibility or benefits first
 * none            not worth appealing (duplicate claim, patient responsibility)
 */
export type TriageAction = "appeal" | "hold" | "fix" | "coverage" | "none";

export type Deadline = {
  /** YYYY-MM-DD, or null when no window is known. */
  date: string | null;
  windowDays: number | null;
  /** letter = the window the denial letter states; default = the usual window for this plan type. */
  from: "letter" | "default" | "none";
  asWritten?: string;
  factId?: string;
};

export type CodeFinding = { code: string; display?: string; onPolicy: boolean; text: string };

export type Triage = {
  action: TriageAction;
  /** "CO-50" */
  code: string;
  /** Plain-words label of the reason code. */
  reasonLabel: string;
  category: string;
  /** Why this action, in plain words. */
  why: string;
  /** What staff do next. */
  steps: string[];
  /** RARC codes with their plain-words labels. */
  remarks: Array<{ code: string; label: string }>;
  deadline: Deadline;
  /** Billed diagnosis codes checked against the policy's covered list (plain code). */
  codeFindings: CodeFinding[];
  /** Facts the denial says are missing (X ids). */
  missing: string[];
};

// ---------- The appeal letter M1 writes ----------

export type SectionKey = "denial" | "request" | "history" | "findings" | "tried" | "medicines" | "plan";

export type Sentence = {
  id: string; // s1, s2, ...
  text: string;
  facts: string[]; // fact ids it states
  edited?: boolean; // changed by the clinician
};
export type Section = { key: SectionKey; sentences: Sentence[] };

export type CheckId = "cited" | "coverage" | "numbers" | "sides" | "medicines" | "negatives" | "added" | "codes" | "sources" | "criteria" | "deadline" | "claim";
export type Issue = {
  check: CheckId;
  text: string; // what is wrong, in plain words
  sentenceId?: string;
  factId?: string;
  /** True when a rewrite cannot fix it (the note or the claim form lacks something). The clinician still has to read it. */
  noRewrite?: boolean;
};
export type CheckResult = {
  id: CheckId;
  label: string;
  pass: boolean;
  detail: string;
};

/** The result of one run: triage and criteria always; the letter only when one was written. */
export type Letter = {
  service: string;
  triage: Triage;
  /** Each policy criterion judged by plain code from the facts. */
  criteria: CriterionResult[];
  /** False when triage said not to write a letter (fix, hold, coverage, none). */
  written: boolean;
  /** True when the clinician asked for the letter although triage said hold. */
  forced?: boolean;
  sections: Section[];
  /** Sentences M1 wrote that cite no fact. Not shown in the letter. */
  dropped: Array<{ text: string; why: string }>;
  checks: CheckResult[];
  issues: Issue[];
  /** 0 = no letter, 1 = first try passed, 2 = after the one rewrite. */
  attempts: number;
};

export type Step<T> = {
  status: "idle" | "running" | "done" | "error";
  startedAt?: string;
  finishedAt?: string;
  progress?: string;
  result?: T;
  error?: AppError;
};

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

// ---------- Denials (one denied claim each; called Visit inside the code) ----------

export type Visit = {
  id: string;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
  provider: Pick<Provider, "id" | "name" | "credentials" | "specialty" | "npi">;
  patient: { name: string; dob?: string; sex?: string };
  /** The date of the visit the note documents (usually the date of service). */
  visitDate: string; // YYYY-MM-DD
  setting: string; // "Clinic visit", "Telehealth visit", ...
  /** Which policy the service is checked against (config/payer-criteria.json). */
  service: string;
  payer: Payer;
  claim: Claim;
  /** The denial letter, EOB or remittance text. */
  denialText: string;
  /** The visit note. */
  note: string;
  /** The payer policy text, if staff have it. */
  policyText?: string;
  sample?: string;
  facts?: VisitFacts;
  draft: Step<Letter>;
  approved?: { by: string; at: string; acknowledgedIssues: number };
  calls: ApiCall[];
};
