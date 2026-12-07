/** Date helpers shared by the server and the browser. All dates are YYYY-MM-DD, in UTC. */
import type { Deadline } from "./types";

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function addMonths(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type DeadlineState = { daysLeft: number | null; state: "ok" | "soon" | "expired" | "unknown" };

/** Days left to the appeal deadline, and whether it is close (within `soon` days) or past. */
export function deadlineState(d: Deadline, today = todayIso(), soon = 14): DeadlineState {
  if (!d.date) return { daysLeft: null, state: "unknown" };
  const daysLeft = daysBetween(today, d.date);
  return { daysLeft, state: daysLeft < 0 ? "expired" : daysLeft <= soon ? "soon" : "ok" };
}
