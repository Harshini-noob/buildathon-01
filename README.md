# Kavach (कवच): UPI Scam Shield

**Hack4Hack Buildathon 1.0 · Problem statement PS-3: UPI Scam Shield (FinTech)**

Kavach checks a suspicious SMS, WhatsApp message, QR code, screenshot or UPI collect request and answers in under a second, in Hindi and English, with the exact words that make it a scam.

| | |
| --- | --- |
| **Live app** | https://kavach-upi.vercel.app (installable on Android: open in Chrome, tap **Install app**) |
| **API** | https://kavach-api-jhzv.onrender.com/health |
| **Live dashboard** | https://kavach-upi.vercel.app/dashboard |

> The API runs on Render's free plan, which sleeps after 15 minutes without traffic. The first check after that can take about 50 seconds; every check after it takes milliseconds.

---

## The problem, in one person

Meena (54) gets three messages in one evening:

1. *"Your electricity will be disconnected tonight at 9:30 PM. Contact our officer 98765xxxxx."*
2. *"Sir aapka ₹2000 refund pending hai. Refund receive karne ke liye QR scan karke UPI PIN daalo."*
3. A UPI collect request from **`sbi-kyc-update@ybl`** for ₹4,999 with the note "KYC update refund".

Each one looks official. The one fact that exposes all three: **scanning a QR or approving a collect request always sends money out. It never brings money in.** Kavach is built around catching the moment the message and the payment disagree.

## What Kavach does

1. **Paste, upload, speak or share** the message, QR, screenshot or UPI request.
2. **Instant verdict (milliseconds):** a 0–100 risk score, red, amber or green, the scam type, and one clear action in Hindi and English. Read aloud on request.
3. **Proof, not vibes:** every warning shows the exact words from the message that triggered it, highlighted.
4. **AI second opinion:** Gemini re-reads the message and adds warning signs the rules missed. Every AI point must quote the message word for word, or it is thrown away. The AI never sets the score.
5. **What to do now:** warn family on WhatsApp in one tap, call 1930, or generate a ready-to-file police complaint.
6. **Community:** report a scam UPI ID or number. A live dashboard shows today's scam types and the most-reported handles.

## Problem statement coverage

### Must-haves

| # | Must-have | Status | How |
| --- | --- | --- | --- |
| 1 | Accept SMS / WhatsApp text, screenshots, QR codes and UPI requests | ✅ Done | One screen with three tabs: message, QR or screenshot, UPI ID / request. QR is decoded on the phone (jsQR); screenshots are read on the server (RapidOCR). Voice input in Hindi and English. |
| 2 | Risk score with scam type and red flags | ✅ Done | 0–100 score, scam type, every flag with its points and the exact matched words. 20 text and link rules, 5 UPI-handle checks, a similarity model, community reports. |
| 3 | Simple verdict in Hindi and English | ✅ Done | Big red / amber / green card, one action sentence in both languages, from fixed templates (instant, never invented). Read aloud in Hindi; 30-second mode reads it automatically. |
| 4 | Catch "scan to receive money" / collect-request fraud | ✅ Done | **Intent firewall:** decodes `upi://pay` QR and collect requests. If the text promises money *in* (refund, cashback, *paise milenge*) but the QR or request sends money *out*, the score is forced to 92+. Look-alike handles (`sbi-kyc-update@ybl`, digit swaps, unknown bank suffixes) are flagged. |
| 5 | Community reporting and a live view | ✅ Done | Report a UPI ID or number (normalised, rate-limited, one vote per device). A handle shows as flagged only after 3 different reporters. Live dashboard refreshes every 3 seconds. |

### Stretch goals

| Stretch goal | Status | How |
| --- | --- | --- |
| Voice input and read-out | ✅ Done | Web Speech API, Hindi and English, plus 30-second mode for first-time smartphone users. |
| Share from other apps | ✅ Partly | Installable PWA registered as an Android share target for text, links and images. Works from SMS and Chrome. WhatsApp does not offer Kavach for plain text on our test phone; use **Paste & check** (one tap) instead. |
| Explainability and false-positive review | ✅ Done | Each rule's points are shown. "This was safe, wrong warning" sends the case to a review screen with per-rule hit and false-alarm counts. |

### Our extras

| Extra | What it adds |
| --- | --- |
| **Live call guard** (`/call`) | Put a "bank officer" call on speaker. Kavach turns speech into text, checks it every second, and shows **HANG UP NOW / फ़ोन काट दें** with a Hindi voice warning the moment the caller asks for an OTP, PIN, a remote-access app or a payment. A sample call is built in for noisy rooms. |
| **What to do now** | One tap sends the verdict and evidence to family on WhatsApp. "Call 1930" (national cyber-fraud helpline). A complaint kit fills in the scammer's UPI IDs, numbers and links, the amount, the UTR and the evidence, ready to paste into cybercrime.gov.in. Nothing is sent anywhere. |
| **Linked incident view** | Several checks in one session are shown as one story: Scare → Bait → Payment trap. |
| **Evaluation harness** | 116 labelled messages, a fixed train/test split and a script that reports precision, recall and latency (see below). |
| **Speed shown on screen** | Every verdict shows server time per stage (rules, community lookup, model, OCR). |

## Architecture

```mermaid
flowchart LR
    U["Phone / browser<br/>Next.js PWA on Vercel"] -->|"text, QR payload, UPI form"| A["FastAPI on Render<br/>(Singapore)"]
    U -->|"screenshot"| A
    U -. "QR decoded on the phone (jsQR)<br/>voice via Web Speech API" .-> U

    subgraph FAST["Fast path: decides the score (ms)"]
        N["Normalise + extract<br/>UPI IDs, upi:// links, amounts,<br/>phones, URLs, Devanagari digits"]
        R["Rules with evidence spans<br/>(20 text + link rules)"]
        F["Intent firewall<br/>money-in claim vs money-out action"]
        H["UPI handle checks<br/>look-alikes, brand words, unknown PSP"]
        M["Similarity model<br/>char TF-IDF + logistic regression"]
        C["Community lookup"]
        V["Fusion + verdict<br/>noisy-OR, hard floors, bands,<br/>Hindi + English templates"]
        N --> R & F & H & M & C --> V
    end

    A --> O["OCR (RapidOCR)<br/>screenshots only"] --> N
    A --> N
    V -->|"verdict"| U

    U -->|"after the verdict:<br/>unclear, long, or 'Ask AI'"| AI["AI analyst<br/>Gemini Flash-Lite (free tier)"]
    AI --> Q["Quote check: every flag must quote<br/>the input word for word"] --> U

    A <--> DB[("Neon Postgres<br/>reports, checks, feedback")]
    DB --> D["Live dashboard + review screen"]
```

**Why this shape:** the score comes only from deterministic, explainable parts that run in milliseconds and keep working if the AI is slow or out of quota. The AI adds depth after the verdict is already on screen, and cannot invent evidence.

### Detection engine (`api/app/engine/`)

| Part | File | What it does |
| --- | --- | --- |
| Extract | `extract.py` | Finds UPI IDs, `upi://pay` links, amounts (₹, Rs, rupaye, रुपये), phone numbers, URLs and raw IP links; converts Devanagari digits. |
| Rules | `rules.py` | 15 text rules (threats, KYC, OTP/PIN asks, remote apps, lottery, "sent by mistake", job and investment scams, urgency, fake authority…) and 4 link rules, in English, Hindi and Hinglish. A combination signal catches "threat + call this personal mobile number". Advice such as "never share your OTP" is recognised and not flagged. |
| Intent firewall | `intent.py` | Detects a money-in claim in the text and money-out instructions (QR, collect, link). A mismatch forces a score of 92 or more. Also flags collect requests and amount mismatches. |
| Handles | `handles.py` | Brand names inside handles, look-alike letters and digit swaps, official-sounding words (`kyc`, `refund`, `support`), unknown bank suffixes, payee name that doesn't match the handle. |
| Fusion | `verdict.py` | Noisy-OR over rule weights, mixed with the model probability, then hard floors for unambiguous patterns. Red ≥ 60, amber 30–59 or too little text, green below 30. |
| Model | `app/model.py`, `scripts/train.py` | Character n-gram TF-IDF + logistic regression (59 KB). Catches wording the rules don't know. |
| AI analyst | `app/llm.py` | Gemini Flash-Lite with a fixed JSON schema, 10 s timeout, answer cache. Quotes not found in the input are dropped and counted. |

## Evaluation

### 1. Independent public dataset (main result)

We tested on a dataset we did not write: **Mishra, S. & Soni, D. (2022), "SMS Phishing Dataset for Machine Learning and Pattern Recognition", Mendeley Data V1, doi:10.17632/f45bkkt8pr.1, licence CC BY 4.0.** It has 5,971 real SMS labelled ham, spam or smishing. We count smishing as "scam" and ham as "legitimate". Spam (ads) is reported separately, not counted as right or wrong. The raw file is not in this repo; download it from Mendeley and run:

```bash
python scripts/eval_external.py path/to/Dataset_5971.zip test
```

**Method.** Each message goes to a fixed *tune* or *test* half by a hash of its text. We recorded the test-half score first. We then read mistakes **only from the tune half** and added general rules (prize + claim, account-verify + link, reward + link, more URL shorteners). We did not add rules for UK premium-rate scams, which make up most of the misses but are not a UPI threat. The test half was scored once more at the end.

Test half: 3,017 messages (326 scam, 2,432 legitimate, 259 spam). Red = "Scam likely".

| Kavach (rules + model), test half | Before | After |
| --- | --- | --- |
| Precision when we say red | 90.8% | **99.1%** |
| Scams caught as red (recall) | 18.1% | **34.0%** |
| Legitimate messages wrongly red | 0.2% (6) | **0.04% (1 of 2,432)** |
| Scams caught as red or amber | 36.5% | 45.4% |
| Legitimate messages shown amber or red | 13.9% | 13.7% |
| Engine time p50 / p95 per message | | 4.7 ms / 7.2 ms |

**What this means.** When Kavach says red, it is almost always right, and it almost never calls a genuine message a scam. Recall is modest: this dataset is mostly UK and international SMS (premium-rate numbers, "txt STOP"), which our rules for Indian UPI scams do not target. Most amber on legitimate messages is short, vague text where the app says "not enough to judge" rather than raising an alarm. Full report: `data/eval_external_test.md`.

For comparison, the TF-IDF model alone catches 74.8% of scams but flags 51.6% of legitimate messages. This is why Kavach never lets the model decide by itself.

### 2. Our own Indian scam set

`scripts/eval.py` writes `data/eval_report.md`. The set has **116 messages (60 scam, 56 legitimate)**. We wrote them ourselves from publicly reported Indian scam scripts and real-format bank, OTP and merchant SMS. It uses a fixed 70/30 split by hash, and the model trains only on the training part.

| Setup | Messages | Precision (red) | Recall (red) | Legit wrongly red |
| --- | --- | --- | --- | --- |
| Rules only, all messages | 116 | 97.9% | 78.3% | 1.8% |
| Rules + model, held-out test split | 35 | 100% | 100% | 0% |

The people who wrote this set also wrote the rules, and we fixed rules after seeing test-split mistakes. Treat these numbers as a check of Indian coverage (Hindi, Hinglish, UPI collect, KYC, screen-share). They are not an accuracy claim. Section 1 is the claim.

**Live speed:** a warm check takes about 10–20 ms on the server and well under half a second end to end on a phone. The AI second opinion takes 2–6 seconds and arrives after the verdict.

## What works and what doesn't yet

**Works (tested on the live deployment):** text, QR, screenshot (OCR) and UPI-request checks; Hindi and English verdicts and read-out; voice input; AI second opinion with quote check; community reports and live dashboard; review screen; call guard with the built-in sample call; WhatsApp family alert; complaint kit; install as an app; share from SMS and Chrome.

**Not yet, or limited:**

- **WhatsApp text share:** WhatsApp does not list Kavach when sharing a text message on our test phone. Paste & check is the workaround. Shared images are supported in code but not yet confirmed on a phone.
- **Call guard with a live microphone** depends on the browser's speech recognition (Chrome sends audio to Google's speech service). It is unreliable in noisy rooms; the demo uses the sample call.
- **Recall on non-Indian scams is low** (34% red on the public dataset, see Evaluation). The rules target Indian UPI scam scripts in English, Hindi and Hinglish. Other languages and premium-rate SMS scams are not covered. No large public *Indian* labelled scam set was available to us.
- **OCR on handwritten or very low-quality screenshots** can miss words; the app says when the text was hard to read and lets the user correct it.
- **Free tiers:** Render sleeps when idle; Gemini's free tier has per-minute and per-day limits, and Google may use free-tier inputs to improve its products. A paid tier is needed before real users.
- **Community reports** are anonymous (one hashed device ID per report). They can be gamed by someone with many devices, which is why a handle needs 3 reporters and is shown as "reported by users", not as proof.
- Rate limits are in memory on a single instance; a shared store (Redis) is needed to scale out.

## Run it locally

Requirements: Python 3.11+, Node.js 20+.

```bash
# API
python -m venv .venv
.venv/Scripts/activate            # Windows; on macOS/Linux: source .venv/bin/activate
pip install -r api/requirements.txt
cd api && uvicorn app.main:app --port 8000
# → http://localhost:8000/health   (uses SQLite when DATABASE_URL is not set)

# Web (second terminal)
cd web
npm install
echo NEXT_PUBLIC_API_URL=http://localhost:8000 > .env.local
npm run dev
# → http://localhost:3000

# Train the model and run the evaluation
python scripts/train.py
python scripts/eval.py            # writes data/eval_report.md
```

### Environment variables

| Where | Variable | Required | Purpose |
| --- | --- | --- | --- |
| API | `DATABASE_URL` | No | Postgres connection string (Neon). SQLite is used when unset. |
| API | `GEMINI_API_KEY` | No | Turns on the AI second opinion. Without it, everything else works. |
| API | `GEMINI_MODEL` | No | Default `gemini-flash-lite-latest`. |
| API | `CORS_ORIGINS` | No | Comma-separated origins; default `*`. |
| API | `REVIEW_TOKEN` | No | When set, the review screen asks for it before changing a case's status. |
| Web | `NEXT_PUBLIC_API_URL` | Yes | URL of the API. |

### Deploy

- **API:** Render web service, root `api`, Python 3.11 (see `render.yaml` for the build and start commands; the build swaps in the headless OpenCV package).
- **Database:** Neon Postgres (AWS Singapore). Tables are created on first start.
- **Web:** Vercel, root directory `web`, with `NEXT_PUBLIC_API_URL` set to the Render URL.

## Repository layout

```
api/
  app/
    engine/        extract, rules, intent firewall, handles, fusion and verdict
    main.py        FastAPI routes: /analyze, /analyze/image, /ai, /report, /lookup, /stats, /feedback
    llm.py         AI analyst (Gemini) with quote check and cache
    ocr.py         screenshot text reading (RapidOCR)
    model.py       similarity model loader
    store.py       Postgres / SQLite storage, dashboard stats
  models/          trained similarity model (scam_clf.joblib)
web/
  src/app/         check screen, /call (call guard), /dashboard, /review, PWA manifest
  src/components/  verdict card, what-to-do-now panel, install button
  public/          service worker (offline shell + share target), icons
data/              labelled messages, evaluation report
scripts/           train.py, eval.py
render.yaml        Render blueprint
```

## Privacy and safety

- Messages are checked and not stored, except: a short log of the verdict (score, scam type, rule IDs, timing) for the dashboard, and the text of a case only when the user taps "This was safe" for review. Long digit runs (account, card and phone numbers) are masked on the review screen.
- When the AI second opinion runs, the message text (and, for hard-to-read screenshots, the image) is sent to Google's Gemini API.
- Reporter identities are random per-device IDs, hashed on the server.
- The complaint kit and family alert are built on the phone and leave it only when the user sends them.
- Rate limits protect the API and the free AI quota.

**Helpline:** if you have lost money to a cyber fraud in India, call **1930** immediately and report at **cybercrime.gov.in**.
