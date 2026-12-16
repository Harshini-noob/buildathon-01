# Kavach evaluation

Labelled set: 116 messages (60 scam, 56 legitimate). Held-out test split: 35 messages.

The set was written by the team from publicly reported scam patterns and real-format bank, OTP and merchant SMS. It is small and not independent of the rule authors, so treat these numbers as a sanity check, not a benchmark.

| Setup | Messages | Precision (red) | Recall (red) | Scams flagged red or amber | Legit wrongly red | Legit shown amber | p50 / p95 engine time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Rules only, all | 116 | 98% | 72% | 97% | 2% | 0% | 0.3 / 0.5 ms |
| Rules + model, test split | 35 | 100% | 100% | 100% | 0% | 0% | 4.9 / 16.9 ms |
| Rules only, test split | 35 | 100% | 76% | 100% | 0% | 0% | 0.2 / 0.3 ms |

## Mistakes on the test split (rules + model)

- None on this split.
