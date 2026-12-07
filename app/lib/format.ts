import type { Visit } from "./types";
import { blockingIssues } from "./issues";

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "2026-08-14" -> "Aug 14, 2026" (no time zone shift). */
export function formatDay(day: string): string {
  const m = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return day;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}


export type VisitStatus = "new" | "working" | "appeal" | "hold" | "fix" | "coverage" | "none" | "review" | "ready" | "approved" | "error";

export function visitStatus(v: Pick<Visit, "draft" | "approved">): VisitStatus {
  if (v.draft.status === "running") return "working";
  if (v.draft.status === "error") return "error";
  const r = v.draft.result;
  if (!r) return "new";
  if (v.approved) return "approved";
  if (!r.written) return r.triage.action;
  return blockingIssues(r.issues).length ? "review" : "ready";
}

export const STATUS_LABELS: Record<VisitStatus, string> = {
  new: "Not read yet",
  working: "Working",
  appeal: "Appeal: letter not written",
  hold: "Don't appeal yet",
  fix: "Fix and resubmit",
  coverage: "Check coverage",
  none: "Don't appeal",
  review: "Letter needs review",
  ready: "Letter ready to sign",
  approved: "Signed",
  error: "Needs attention",
};
