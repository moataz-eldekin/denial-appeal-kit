import { after, NextResponse } from "next/server";
import { requireVisitAccess } from "@/lib/auth";
import { isService } from "@/lib/criteria";
import { errorResponse, readJsonBody } from "@/lib/http";
import { claimRun, runLetter } from "@/lib/pipeline";
import { getVisit, updateVisit } from "@/lib/store";

export const maxDuration = 120;

/**
 * POST /api/visits/[id]/write: read the denial, the note and the policy (Text to JSON,
 * once per set of documents), judge the policy criteria and triage the denial (plain
 * code), and write the appeal letter (M1) only when triage says appeal.
 *   {service?}        check against another policy first
 *   {mode: "force"}   write the letter although triage says don't appeal yet
 * Returns at once; the page polls GET /api/visits/[id]. Owner only. A second
 * request while one is running gets 409.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/visits/[id]/write">) {
  const access = await requireVisitAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  const body = (await readJsonBody(request)) ?? {};
  const service = typeof body.service === "string" && isService(body.service) ? body.service : undefined;
  const mode = body.mode === "force" ? "force" : "auto";
  if (!(await claimRun(access.visit.id))) return errorResponse({ title: "Already running", message: "This denial is already being read." }, 409);
  if (service) await updateVisit(access.visit.id, (v) => void (v.service = service));
  after(() => runLetter(access.visit.id, { mode }));
  return NextResponse.json({ visit: await getVisit(access.visit.id) });
}
