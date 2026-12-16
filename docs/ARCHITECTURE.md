# Kavach (कवच) · Architecture

Team Binary Brains · PS-3 UPI Scam Shield · Hack4Hack Buildathon 1.0

## Live services

| Part | Where | Link |
| --- | --- | --- |
| Web app (PWA) | Next.js 16 on Vercel | https://kavach-upi.vercel.app |
| Backend API | FastAPI (Python 3.11) on Render, Singapore | https://kavach-api-jhzv.onrender.com |
| Health check | API status and AI model | https://kavach-api-jhzv.onrender.com/health |
| Database | Neon Postgres | community reports, check log, feedback |
| AI analyst | Gemini Flash-Lite (free tier) | runs after the verdict, never sets the score |

## System diagram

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


## Request flow

1. The user pastes, scans, speaks or shares a message on the phone. QR codes are decoded on the phone.
2. The web app sends the text, QR payload, UPI details or screenshot to the FastAPI backend.
3. Screenshots go through OCR. Everything is normalised and UPI IDs, links, amounts and phone numbers are extracted.
4. Rules, the intent firewall, UPI handle checks, the similarity model and community reports each add evidence.
5. Fusion gives a 0–100 score, a red / amber / green band, the scam type, and a Hindi + English verdict with the exact words as proof (about 10–20 ms on the server).
6. Only after the verdict is shown, the AI analyst can add a second opinion. Any AI point that does not quote the message word for word is dropped.
7. Checks, reports and feedback are stored in Postgres and shown on the live dashboard and the review screen.
