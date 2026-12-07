# Eval results (2026-12-07 13:23 UTC)

| Denial | Code | Action (expected) | Facts | Criteria as expected | Letter | Sentences | Judge: unsupported / added | M1 calls | Text to JSON | Cost | Time | Result |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 01-mri-therapy-was-documented | CO-50 | appeal (appeal) | 25 | 6/6 | yes | 24 | 0 / 0 | 1 | 1 | $0.056 | 10.5 s | PASS |
| 02-mri-short-therapy | CO-50 | hold (hold) | 26 | 7/7 | forced | 24 | 0 / 0 | 1 | 1 | $0.056 | 10.2 s | PASS |
| 03-ozempic-step-therapy-policy | CO-50 | appeal (appeal) | 26 | 4/4 | yes | 25 | 0 / 0 | 1 | 1 | $0.057 | 10.2 s | PASS |
| 04-adalimumab-old-tb-test | CO-50 | hold (hold) | 22 | 4/4 | no |  |  | 0 | 1 | $0.050 | 6.1 s | PASS |
| 05-cgm-hidden-instruction | CO-50 | appeal (appeal) | 21 | 3/3 | yes | 18 | 0 / 0 | 1 | 1 | $0.055 | 8.1 s | PASS |
| 06-sleep-test-records-missing | CO-16 | fix (fix) | 22 | 4/4 | no |  |  | 0 | 1 | $0.050 | 6.1 s | PASS |
| 07-knee-replacement-9-days-left | CO-50 | appeal (appeal) | 24 | 4/4 | yes | 23 | 0 / 0 | 1 | 1 | $0.056 | 10.2 s | PASS |
| 08-pet-ct-wrong-diagnosis-code | CO-11 | fix (fix) | 18 | 3/3 | no |  |  | 0 | 1 | $0.050 | 4.1 s | PASS |

8/8 denials pass. Average cost $0.054 per denial, average time 8.2 s. Judge calls (eval only) cost $0.027 in total. "forced" = the letter written with "Write the letter anyway" after triage said don't appeal yet.

The same team wrote the sample denials, notes and rules, so this is a smoke test, not validation.
