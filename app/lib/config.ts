import path from "node:path";

/** Local JSON store for accounts, denials and API call logs (gitignored). */
export const DATA_DIR = path.join(process.cwd(), "data");

/** Sample denials shipped with the kit. */
export const TEST_DATA_DIR = path.join(process.cwd(), "test-data");

/**
 * Text to JSON accepts up to 50,000 characters per request, and one request reads all
 * three documents, so together they must stay under that.
 */
export const MAX_NOTE_CHARS = 20_000;
export const MAX_POLICY_CHARS = 8_000;

/** The letterhead (fixed app text). */
export const CLINIC_FILE = path.join(process.cwd(), "config", "clinic.json");

export type SullyConfig = {
  accountId: string;
  apiKey: string;
  baseUrl: string;
  demo: boolean;
};

/** Reads Sully settings from .env.local. Without an API key the app runs in demo mode. */
export function getSullyConfig(): SullyConfig {
  const apiKey = (process.env.SULLY_API_KEY ?? "").trim();
  const accountId = (process.env.SULLY_ACCOUNT_ID ?? "").trim();
  const baseUrl = ((process.env.SULLY_API_BASE_URL ?? "").trim() || "https://api.sully.ai").replace(/\/+$/, "");
  return { accountId, apiKey, baseUrl, demo: apiKey === "" };
}

export function isDemoMode(): boolean {
  return getSullyConfig().demo;
}

