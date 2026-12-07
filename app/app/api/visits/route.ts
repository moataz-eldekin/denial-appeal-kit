import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { parseClaimBody } from "@/lib/claim";
import { isDemoMode, MAX_NOTE_CHARS, MAX_POLICY_CHARS } from "@/lib/config";
import { isService } from "@/lib/criteria";
import { errorResponse, readJsonBody } from "@/lib/http";
import { loadSample, sampleDates } from "@/lib/samples";
import { getProvider, saveVisit } from "@/lib/store";
import type { Visit } from "@/lib/types";

const day = (v: unknown) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
};
const text = (v: unknown) => String(v ?? "").replace(/\r\n/g, "\n").trim();

/**
 * POST /api/visits: add a denied claim (providers only).
 *   {sample: "<slug>"}  loads a sample denial from test-data/denials/
 *   {patientName, dob?, sex?, visitDate, setting, service, payer: {name, memberId, fax, ...},
 *    claim: {claimNumber, dateOfService, denialDate, servicesText | services, serviceSystem,
 *            diagnosesText | diagnoses, reasonCode ("CO-50"), rarcText, planType, appealLevel, billedAmount?},
 *    denialText, note, policyText?}
 * Blanks in the claim form are allowed here: the checks flag them before signing.
 */
export async function POST(request: Request) {
  const user = await requireApiUser("provider");
  if (user instanceof NextResponse) return user;
  const provider = await getProvider(user.id);
  if (!provider) return errorResponse({ title: "Not allowed", message: "Only providers can add denials." }, 403);
  const body = await readJsonBody(request);
  if (!body) return errorResponse({ title: "Check the form", message: "Send the denial as JSON." });

  let fields: Pick<Visit, "patient" | "visitDate" | "setting" | "service" | "payer" | "claim" | "denialText" | "note" | "policyText" | "sample">;
  if (typeof body.sample === "string") {
    const loaded = await loadSample(body.sample);
    if (!loaded) return errorResponse({ title: "Not found", message: "That sample denial does not exist." }, 404);
    const v = loaded.visit;
    const dates = sampleDates(v);
    fields = { patient: v.patient, visitDate: dates.visitDate, setting: v.setting, service: v.service, payer: v.payer, claim: dates.claim, denialText: loaded.denial, note: loaded.note, policyText: loaded.policy, sample: v.slug };
  } else {
    const name = String(body.patientName ?? "").trim().slice(0, 120);
    const note = text(body.note);
    const denialText = text(body.denialText);
    const policyText = text(body.policyText);
    const visitDate = day(body.visitDate);
    const service = String(body.service ?? "");
    if (!name) return errorResponse({ title: "Check the form", message: "Add the patient's name." });
    if (!visitDate) return errorResponse({ title: "Check the form", message: "Add the visit date." });
    if (denialText.length < 40) return errorResponse({ title: "Check the form", message: "Paste the denial letter or the remittance text (at least a few lines)." });
    if (note.length < 40) return errorResponse({ title: "Check the form", message: "Paste the visit note (at least a few lines)." });
    if (note.length > MAX_NOTE_CHARS || denialText.length > MAX_NOTE_CHARS) return errorResponse({ title: "Too long", message: `The note and the denial letter can each be up to ${MAX_NOTE_CHARS.toLocaleString()} characters.` });
    if (policyText.length > MAX_POLICY_CHARS) return errorResponse({ title: "Policy too long", message: `Paste only the criteria section of the policy, up to ${MAX_POLICY_CHARS.toLocaleString()} characters.` });
    if (!isService(service)) return errorResponse({ title: "Check the form", message: "Choose the denied service." });
    const { payer, claim } = parseClaimBody(body);
    fields = {
      patient: { name, dob: day(body.dob), sex: String(body.sex ?? "").trim().slice(0, 20) || undefined },
      visitDate,
      setting: String(body.setting ?? "").trim().slice(0, 60) || "Clinic visit",
      service,
      payer,
      claim,
      denialText,
      note,
      policyText: policyText || undefined,
    };
  }
  const now = new Date().toISOString();
  const visit: Visit = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    demo: isDemoMode(),
    provider: { id: provider.id, name: provider.name, credentials: provider.credentials, specialty: provider.specialty, npi: provider.npi },
    ...fields,
    draft: { status: "idle" },
    calls: [],
  };
  await saveVisit(visit);
  return NextResponse.json({ id: visit.id }, { status: 201 });
}
