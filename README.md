# 👁️ Drishti — Voice-First Scene Description Assistant for India

> **"Drishti"** (Sanskrit for *Sight*) is a mobile-first, voice-and-haptic Progressive Web App (PWA) for blind and low-vision users in India. Hold anywhere on the screen, ask a question in **Hindi, Hinglish, or English**, and release to capture one camera photo. **Google Gemini** (`gemini-3.5-flash-lite`) understands both your speech and the photo in a single request and responds in Hindi or English via voice and haptic alerts.

> **Important Safety & Privacy Notice:**
> - **Not a Mobility Aid Replacement:** Drishti is a scene description assistant and **does not replace a white cane, guide dog, or other mobility aid**. It never claims a path is safe.
> - **External Data Processing:** Audio recordings and camera photos are sent to **Google (Gemini Developer API)** for processing.
> - **How Wispr Flow Was Used:** Wispr Flow was used for voice dictation during development of this project; Google Gemini handles all in-app speech and image understanding.

---

## 🏗️ Architecture & Tech Stack

```
scaler-hackathon/
├── docker-compose.yml       # Single-command startup ("docker compose up")
├── .env.example             # Optional root env template for Docker Compose
├── backend/
│   ├── Dockerfile           # python:3.12-slim non-root FastAPI container
│   ├── main.py              # FastAPI server (Google GenAI SDK + structured JSON)
│   ├── test_backend.py      # Mocked unit tests (success, unclear audio, timeout, invalid JSON, missing key)
│   ├── verify_e2e.py        # Pipeline verification script
│   ├── requirements.txt     # Python dependencies (google-genai, fastapi, pillow, etc.)
│   └── .env.example         # Backend environment template
├── frontend/
│   ├── Dockerfile           # Multi-stage Node 20 -> Nginx 1.27 container
│   ├── nginx.conf           # SPA routing & /api reverse proxy to backend:8000
│   ├── src/
│   │   ├── utils/audioWav.js # Browser 16 kHz mono PCM WAV encoder
│   │   ├── App.jsx           # Tactile PWA UI (MediaRecorder, camera snapshot, speechSynthesis, haptics)
│   │   ├── index.css         # Minimalist high-contrast styling
│   │   └── main.jsx          # React entry & Service Worker registration
│   └── public/              # PWA manifest, service worker, icons
└── README.md
```

---

## 🚀 Quick Start Guide

### Option 1: Docker Compose (Recommended — Zero Local Setup)

`docker compose up` works from a fresh clone **even without a `.env` file or API keys** (missing keys return an explicit error message rather than crashing or faking results).

1. *(Optional)* Copy `.env.example` to `.env` at the repository root and add your Gemini API key:
   ```bash
   cp .env.example .env
   ```
   Variables:
   - `GEMINI_API_KEY`: Google Gemini API key (backend-only)
   - `GEMINI_MODEL`: Defaults to `gemini-3.5-flash-lite`
   - `GEMINI_TIMEOUT_SECONDS`: Defaults to `20`
   - `DEMO_MODE`: `false` by default (set to `true` only for clearly labeled offline UI demos)

2. Build and start:
   ```bash
   docker compose up
   ```
   - **App URL:** `http://localhost:5173`
   - **Health Check (via Nginx `/api` proxy):** `http://localhost:5173/api/health`

3. Stop:
   ```bash
   docker compose down
   ```

---

### Option 2: Manual Local Setup

#### Backend (`/backend`)
```bash
cd backend
venv\Scripts\activate      # Windows (or: source venv/bin/activate on macOS/Linux)
pip install -r requirements.txt
python test_backend.py     # Run mocked unit tests
uvicorn main:app --host 0.0.0.0 --port 8000
```

#### Frontend (`/frontend`)
```bash
cd frontend
npm install
npm run dev
```

---

## 📱 Testing on a Phone (HTTPS Required)

Mobile browsers block camera/microphone access (`getUserMedia`) and Service Workers on plain `http://<LOCAL_IP>:5173` URLs. Use HTTPS via a deployment or a secure tunnel:

```bash
npx cloudflared tunnel --url http://localhost:5173
# or: ngrok http 5173
```
Open the `https://...` URL on your phone, grant camera & microphone permissions, hold anywhere on the screen, speak in Hindi or English, and release.
