# Notes for coding agents

- Read `../README.md` and `README.md` first. The Sully docs this app follows are in `docs-sully/`.
- Every Sully request is billable. Never retry one automatically, and keep the Text to JSON facts cached by the hash of the three documents (`lib/pipeline.ts`).
- M1 only ever sees the numbered facts, never the raw documents. Keep it that way: it is what keeps instructions inside a note or a denial away from the model.
- The next move and the criteria are plain code (`lib/triage.ts`, `lib/criteria.ts`). Never let the model decide whether to appeal, and never let denial (X) or policy (Q) facts satisfy a criterion.
- No M1 call unless the next move is appeal or the clinician asked for the letter anyway.
- The app never suggests a diagnosis or procedure code.
- `.env.local` and `data/` hold keys, accounts and visits. Never commit them.
- In development, Next.js may keep running old lib code inside `after()`. Restart the dev server after editing `lib/` before re-testing a run.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
