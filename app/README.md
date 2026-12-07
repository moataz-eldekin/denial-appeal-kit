# Denial Appeals app

The Next.js app for the [Denial Appeal Kit](../README.md).

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Without a Sully key the app runs in **demo mode**: the 8 sample denials replay a recorded live run, and no Sully request is sent.

| Variable | What it does |
|---|---|
| `SULLY_ACCOUNT_ID`, `SULLY_API_KEY` | Your Sully API credentials from [dashboard.api.sully.ai](https://dashboard.api.sully.ai). Leave the key empty for demo mode. |
| `SULLY_API_BASE_URL` | `https://api.sully.ai` |
| `SESSION_SECRET` | Signs the staff session cookie. Use `openssl rand -hex 32`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The admin account created on first run. |

The practice letterhead (name, address, phone and fax) is in [`config/clinic.json`](config/clinic.json). The reason codes, remark codes and default appeal windows are in [`config/denial-reasons.json`](config/denial-reasons.json). The sample policies are in [`config/payer-criteria.json`](config/payer-criteria.json). All three are written for this kit; have your billing team and a clinician review them.

## Logins

| Role | Default login | Can do |
|---|---|---|
| Admin | `admin@example.com` / `change-me` | Manage provider accounts, view every denial (read only) |
| Provider | `dr.rivera@example.com` / `change-me` | Add denials, read them, write, edit and sign appeals, print packets and worksheets |

Change both passwords before anyone else can reach the app.

## Where things are

| Path | What it is |
|---|---|
| `lib/extract.ts` | Step 2: the Text to JSON schema for the denial, the policy and the note, and the numbered facts, each quote checked against its own document |
| `lib/triage.ts`, `config/denial-reasons.json` | Step 3: the next move from the reason code and the criteria, the deadline, and the billed codes against the policy's covered list |
| `lib/dates.ts` | Date helpers shared with the browser (days left, soon, expired) |
| `lib/criteria.ts`, `config/payer-criteria.json` | The policy criteria engine: met, not met or not documented, from the note's facts only |
| `lib/letter.ts` | Step 4: the M1 system prompt, the request and the sentence validation |
| `lib/checks.ts` | Step 5: the plain-code checks (coverage, numbers, sides, medicines, negatives, added conclusions, codes, quotations and citations, criteria claims, deadline, claim form) |
| `lib/claim.ts` | The claim form: reason code, remark code and code formats, and the NPI check digit |
| `lib/sections.ts` | Letter sections, the opening, the claim block, the signature and the plain-text packet |
| `lib/pipeline.ts` | The run: read, triage, criteria, write (appeal only), check, one rewrite, save |
| `lib/demo.ts`, `lib/samples.ts` | Demo mode and the sample denials |
| `app/(staff)/visits/[id]` | Review screen; `app/(letter)/packet/[id]` is the printable packet or worksheet |
| `test-data/denials/` | 8 synthetic denials (denial letter, note, optional policy, claim) with the expected next move, criteria and what each letter must and must not say |
| `scripts/eval.py` | The live eval (needs keys and a running app) |
| `docs-sully/` | The Sully docs pages this app was built from |

## Eval

```bash
npm run dev                      # in one terminal, with your keys in .env.local
python3 scripts/eval.py          # all 8 denials; --only 01,05 for some; --record-demo to save demo runs
```

It needs Python 3 with `certifi` (`pip install certifi`). Results go to `eval/RESULTS.md`. For a "don't appeal yet" sample the eval also asks for the letter anyway and checks it.
