import { NextResponse } from "next/server";
import { requireVisitAccess } from "@/lib/auth";
import { parseClaimBody } from "@/lib/claim";
import { errorResponse, readJsonBody } from "@/lib/http";
import { recheck } from "@/lib/pipeline";
import { updateVisit } from "@/lib/store";

/**
 * PATCH /api/visits/[id]/claim: staff edit the claim form (plan, member ID, appeals
 * fax, claim number, dates, codes, reason codes, plan type, appeal level). Triage
 * and the checks run again (plain code, free) and any signature is cleared.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/visits/[id]/claim">) {
  const access = await requireVisitAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  if (access.visit.draft.status === "running") return errorResponse({ title: "Busy", message: "Wait for the run to finish." }, 409);
  const body = await readJsonBody(request);
  if (!body) return errorResponse({ title: "Check the form", message: "Send the claim as JSON." });
  const { payer, claim } = parseClaimBody(body);
  const visit = await updateVisit(access.visit.id, (v) => {
    v.payer = payer;
    v.claim = claim;
    if (v.draft.result) v.draft.result = recheck(v, v.draft.result.sections);
    v.approved = undefined;
  });
  return NextResponse.json({ visit });
}
