/**
 * Sample denials in test-data/denials/<slug>/:
 *   visit.json         patient, visit date, setting, service, payer and the claim form staff fill in.
 *                      Optional visitDaysAgo, dosDaysAgo and denialDaysAgo set those dates relative
 *                      to the day the sample is loaded, so a sample's appeal deadline stays the
 *                      same distance away.
 *   denial.md          the synthetic denial letter
 *   note.md            the synthetic visit note
 *   policy.md          optional: the payer policy text staff pasted
 *   expected.json      what the eval checks (action, each criterion's status, must say, must not say)
 *   demo-results.json  a recorded live run, replayed in demo mode and when the live cap is used up
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { TEST_DATA_DIR } from "./config";
import { addDays, todayIso } from "./triage";
import type { Claim, Fact, Payer } from "./types";

export type SampleVisit = {
  slug: string;
  title: string;
  blurb: string;
  order: number;
  patient: { name: string; dob?: string; sex?: string };
  visitDate: string;
  setting: string;
  service: string;
  payer: Payer;
  claim: Claim;
  /** When set, these dates are this many days before today. */
  visitDaysAgo?: number;
  dosDaysAgo?: number;
  denialDaysAgo?: number;
};

export type DemoResults = {
  /** The facts a live run pulled out of the note (ids already assigned). */
  facts: Fact[];
  /** A live run's appeal letter, {sections: [{key, sentences: [{text, facts}]}]}, keyed by service. */
  letters: Record<string, unknown>;
};

const DIR = path.join(TEST_DATA_DIR, "denials");
const SAFE = /^[a-z0-9-]+$/;

export async function listSamples(): Promise<SampleVisit[]> {
  let slugs: string[] = [];
  try {
    slugs = await fs.readdir(DIR);
  } catch {
    return [];
  }
  const out: SampleVisit[] = [];
  for (const slug of slugs.filter((s) => SAFE.test(s))) {
    try {
      const v = JSON.parse(await fs.readFile(path.join(DIR, slug, "visit.json"), "utf8"));
      out.push({ ...v, slug });
    } catch {
      // not a sample folder
    }
  }
  return out.sort((a, b) => a.order - b.order);
}

/** The sample's visit date and claim, with relative dates resolved against today. */
export function sampleDates(v: SampleVisit, today = todayIso()): { visitDate: string; claim: Claim } {
  const ago = (n: number | undefined, fixed: string) => (typeof n === "number" ? addDays(today, -n) : fixed);
  return {
    visitDate: ago(v.visitDaysAgo, v.visitDate),
    claim: { ...v.claim, dateOfService: ago(v.dosDaysAgo, v.claim.dateOfService), denialDate: ago(v.denialDaysAgo, v.claim.denialDate) },
  };
}

export async function loadSample(slug: string): Promise<{ visit: SampleVisit; note: string; denial: string; policy?: string } | undefined> {
  if (!SAFE.test(slug)) return undefined;
  try {
    const visit = { ...JSON.parse(await fs.readFile(path.join(DIR, slug, "visit.json"), "utf8")), slug } as SampleVisit;
    const note = await fs.readFile(path.join(DIR, slug, "note.md"), "utf8");
    const denial = await fs.readFile(path.join(DIR, slug, "denial.md"), "utf8");
    const policy = await fs.readFile(path.join(DIR, slug, "policy.md"), "utf8").catch(() => undefined);
    return { visit, note: note.trim(), denial: denial.trim(), policy: policy?.trim() || undefined };
  } catch {
    return undefined;
  }
}

export async function demoResults(slug: string | undefined): Promise<DemoResults | undefined> {
  if (!slug || !SAFE.test(slug)) return undefined;
  try {
    return JSON.parse(await fs.readFile(path.join(DIR, slug, "demo-results.json"), "utf8")) as DemoResults;
  } catch {
    return undefined;
  }
}
