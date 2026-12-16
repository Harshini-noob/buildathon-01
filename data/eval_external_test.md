# Kavach on an independent public dataset

**Dataset:** Mishra, S. and Soni, D. (2022) *SMS Phishing Dataset for Machine Learning and Pattern Recognition*, Mendeley Data, V1, doi:10.17632/f45bkkt8pr.1. Licence: CC BY 4.0. Used unchanged except for dropping empty rows; the raw data is not redistributed in this repository.

**Part:** test (the untouched half: never read while changing rules). Messages: 3017 (2432 ham, 259 spam, 326 smishing).

**How to read this.** Positive = smishing, negative = ham (legitimate). Marketing spam is reported separately, because Kavach is designed to flag fraud, not advertising. None of these messages were used to write rules or train the model, so there is no train/test leakage. The dataset is mostly English and not specific to UPI (no QR codes, collect requests, Hindi or Hinglish), so it tests only Kavach's text path. Scores are heuristic risk scores, not calibrated probabilities.

## Results

| Setup | Counted as fraud | Precision | Recall | F1 | False-positive rate (ham) | False-negative rate | TP / FN / FP / TN |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Rules only | red | 99.0% | 31.3% | 0.476 | 0.0% | 68.7% | 102 / 224 / 1 / 2431 |
| Rules only | red or amber | 30.4% | 36.5% | 0.332 | 11.2% | 63.5% | 119 / 207 / 272 / 2160 |
| Model only (prob >= 0.5) | red | 16.3% | 74.8% | 0.267 | 51.6% | 25.2% | 244 / 82 / 1256 / 1176 |
| Rules + model (Kavach) | red | 99.1% | 34.0% | 0.507 | 0.0% | 66.0% | 111 / 215 / 1 / 2431 |
| Rules + model (Kavach) | red or amber | 30.8% | 45.4% | 0.367 | 13.7% | 54.6% | 148 / 178 / 333 / 2099 |

**Amber on legitimate messages:** 332 of 2432. Of these, 269 have no warning sign at all and are amber only because the message is too short or vague to judge ("not sure"), not because Kavach suspects them.

**Marketing spam (259 messages), Kavach bands:** red 5, amber 17, green 237.

## Latency (measured, this machine, single thread)

| Setup | p50 | p95 | p99 |
| --- | --- | --- | --- |
| Rules only | 0.20 ms | 0.54 ms | 0.88 ms |
| Model only (prob >= 0.5) | 4.36 ms | 6.60 ms | 9.51 ms |
| Rules + model (Kavach) | 4.66 ms | 7.17 ms | 9.71 ms |

## Scam types assigned to caught smishing (rules + model, red)

- Lottery / prize scam: 92
- Fake KYC / bank update: 14
- Suspicious link: 3
- Pressure tactic: 2

## Examples: smishing scored green (178 total, first 8)

- (green, 15) UR awarded a City Break and could WIN a £200 Summer Shopping spree every WK. Txt STORE to 88039 . SkilGme. TsCs087147403233
- (green, 14) Dear customer, Due to BVN system upgrade your ATM CARD has been De-activated, to re-activate, kindly call customer care on 08065635084 for help.
- (green, 13) Want a new Video Phone? 750 anytime any network mins? Half price line rental free text for 3 months? Reply or call 08000930705 for free delivery
- (green, 15) U have a secret admirer. REVEAL who thinks U R So special. Call 09065174042. To opt out Reply REVEAL STOP. 1.50 per msg recd. Cust care 07821230901
- (green, 17) We tried to contact you re your reply to our offer of 750 mins 150 textand a new video phone call 08002988890 now or reply for free delivery tomorrow
- (green, 20) Congratulations ur awarded either £500 of CD gift vouchers & Free entry 2 our £100 weekly draw txt MUSIC to 87066 TnCs www.Ldew.com
- (green, 21) FREE entry into our £250 weekly comp just send the word ENTER to 84128 NOW. 18 T&C www.textcomp.com cust care 08712405020.
- (green, 14) Thanks for your ringtone order, reference number X29. Your mobile will be charged 4.50. Should your tone not arrive please call customer services 0906

## Examples: legitimate messages scored red (1 total, first 8)

- (red, 75) Send me your id and password
