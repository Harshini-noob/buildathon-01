# Kavach evaluation

Labelled set: 116 messages (60 scam, 56 legitimate). Held-out test split: 35 messages.

The set was written by the team from publicly reported scam patterns and real-format bank, OTP and merchant SMS. It is small and not independent of the rule authors, so treat these numbers as a sanity check, not a benchmark.

| Setup | Messages | Precision (red) | Recall (red) | Scams flagged red or amber | Legit wrongly red | Legit shown amber | p50 / p95 engine time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Rules only, all | 116 | 98% | 67% | 93% | 2% | 0% | 0.3 / 0.6 ms |
| Rules + model, test split | 35 | 100% | 90% | 100% | 0% | 0% | 8.0 / 34.3 ms |
| Rules only, test split | 35 | 100% | 67% | 95% | 0% | 0% | 0.2 / 0.4 ms |

## Mistakes on the test split (rules + model)

- **missed scam** (amber, 54): Dear user your UPI ID will be deactivated today. Verify now by calling 9090909090
- **missed scam** (amber, 57): Gas connection will be disconnected today due to pending KYC. Call 8765432109 now.
