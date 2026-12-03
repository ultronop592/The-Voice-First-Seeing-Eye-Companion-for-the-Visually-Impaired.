# Drishti

**Voice-First Scene Description PWA for Blind and Low-Vision Users in India**

Drishti (Sanskrit for "Sight") is a mobile-first Progressive Web App built for the Scaler x Wispr Flow Hackathon. It turns any smartphone into a single-surface, voice-and-haptic scene description assistant that understands spoken queries in **Hindi, Hinglish, and English** alongside a single camera frame in one multimodal request.

> **Important Safety and Privacy Notices**
> - **Not a Mobility Aid Replacement:** Drishti is a scene description assistant and **does not replace a white cane, guide dog, or other mobility aid**. A `warning: false` response never guarantees a path is safe.
> - **External Data Processing:** User audio recordings and camera photos are transmitted to the **Google Gemini Developer API** for processing. Neither the frontend nor the backend persists audio or images to disk or logs.
> - **Development Tooling Note:** Wispr Flow was used for voice dictation during development of this project. All in-app speech and image understanding is handled directly by Google Gemini.

---

## Table of Contents

1. [Problem Statement and Impact](#problem-statement-and-impact)
2. [System Architecture](#system-architecture)
3. [Repository Structure](#repository-structure)
4. [API Reference](#api-reference)
5. [Configuration Reference](#configuration-reference)
6. [Running the Application](#running-the-application)
7. [Mobile Testing over HTTPS](#mobile-testing-over-https)
8. [Verification and Test Suite](#verification-and-test-suite)
9. [Accessibility and Safety Design](#accessibility-and-safety-design)

---

## Problem Statement and Impact

Over 5 million visually impaired individuals in India navigate dense, unpredictable environments daily. Dedicated assistive wearables and smart canes often cost upwards of INR 20,000, while conventional smartphone apps require multi-step screen-reader menus that are impractical when holding a white cane.

Drishti eliminates specialized hardware and visual menus:
- **Zero-Menu Tactile Surface:** The entire viewport acts as one control (Hold-to-Talk or Tap-to-Toggle), usable with TalkBack, VoiceOver, or keyboard (`Enter` / `Space`).
- **Multilingual India-First Interaction:** Understands English, Hindi, and Hinglish; replies in simple Hindi for Hindi/Hinglish queries and simple English for English queries.
- **Single-Request Multimodal Latency:** Audio and image are analyzed together in one Gemini API call, returning structured JSON for immediate speech synthesis and haptic alerts.

---

## System Architecture

```text
+-------------------------------------------------------------------+
|  Frontend: React 18 + Vite PWA (served by Nginx in Docker)        |
|                                                                   |
|  Pointer / Keyboard Input  -->  MediaRecorder + Camera Snapshot   |
|  Browser Audio Resampler   -->  16 kHz Mono 16-bit PCM WAV        |
|  Response Handler          -->  speechSynthesis + vibrate()       |
+---------------------------------+---------------------------------+
                                  |
                     POST /api/process (FormData: WAV + JPEG + lang)
                                  v
+-------------------------------------------------------------------+
|  Nginx Reverse Proxy (/api/* -> http://backend:8000/api/*)        |
|  - client_max_body_size 15M  - Cache-Control: no-store            |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  Backend: FastAPI + Google GenAI SDK (backend/main.py)            |
|                                                                   |
|  1. Per-IP sliding-window rate limiter (RATE_LIMIT_RPM)           |
|  2. WAV header/size validation + Pillow JPEG normalization        |
|  3. Single generate_content() call to GEMINI_MODEL                |
|     with Pydantic response_schema validation                      |
+---------------------------------+---------------------------------+
                                  |
                                  v
                    Google Gemini Developer API
                    (default: gemini-3.5-flash-lite)
```

---

## Repository Structure

```text
.
├── docker-compose.yml            # Single-command orchestration ("docker compose up")
├── .env.example                  # Optional root environment variables for Compose
├── .gitignore                    # Excludes .env, venv, node_modules, dist, caches
├── mvp.md                        # Initial product requirements document
├── README.md                     # Project documentation
├── backend/
│   ├── Dockerfile                # python:3.12-slim non-root container
│   ├── .dockerignore             # Excludes .env, venv, __pycache__, test scripts
│   ├── .env.example              # Backend environment template
│   ├── requirements.txt          # fastapi, uvicorn, google-genai, pillow, pydantic
│   ├── main.py                   # FastAPI application and Gemini multimodal client
│   ├── test_backend.py           # Mocked unit test suite (8 tests)
│   └── verify_e2e.py             # End-to-end pipeline verification script
└── frontend/
    ├── Dockerfile                # Multi-stage Node 20 -> Nginx 1.27 container
    ├── .dockerignore             # Excludes node_modules, dist, .env
    ├── nginx.conf                # SPA fallback and /api reverse proxy
    ├── package.json              # React 18, Vite 5, lucide-react
    ├── package-lock.json         # Deterministic dependency lockfile
    ├── vite.config.js            # Local dev server and /api proxy
    ├── index.html                # Mobile viewport and PWA metadata
    ├── public/
    │   ├── manifest.json         # Web App Manifest
    │   ├── sw.js                 # Service Worker (bypasses /api/ caching)
    │   ├── icon-192.png          # 192x192 app icon
    │   └── icon-512.png          # 512x512 app icon
    └── src/
        ├── main.jsx              # React entry point and Service Worker registration
        ├── App.jsx               # Tactile PWA interface and Web APIs
        ├── index.css             # High-contrast accessible stylesheet
        └── utils/
            └── audioWav.js       # In-browser 16 kHz mono PCM WAV encoder
```

---

## API Reference

### `GET /health` and `GET /api/health`
Returns service readiness and active model configuration without requiring API keys.

**Response (`200 OK`):**
```json
{
  "status": "ok",
  "gemini_model": "gemini-3.5-flash-lite",
  "demo_mode": false,
  "services": {
    "gemini": true
  }
}
```

### `POST /api/process`
Accepts `multipart/form-data` containing:
- `audio` (`file`, required): 16 kHz WAV audio recording (max 10 MB).
- `image` (`string`, required): Base64-encoded image snapshot (max 10 MB).
- `preferred_language` (`string`, optional, default `"en"`): `"en"` or `"hi"` for error messages.

**Response (`200 OK`):**
```json
{
  "transcript": "Aage kya hai?",
  "speech": "सामने एक कुर्सी रखी है।",
  "language": "hi",
  "warning": true,
  "audio_understood": true,
  "error": false,
  "demo_mode": false
}
```

**Error Responses:**
- `400 Bad Request`: Empty/non-WAV audio or invalid/oversized Base64 image.
- `429 Too Many Requests`: Per-IP rate limit exceeded (`RATE_LIMIT_RPM`).
- `200 OK` with `"error": true`: Returned when `GEMINI_API_KEY` is missing, Gemini times out, or Gemini returns invalid JSON (`speech` is `"I can't process this right now."` in English or `"मैं अभी इसे प्रोसेस नहीं कर सकता।"` in Hindi).

---

## Configuration Reference

| Variable | Default | Description |
|---|---|---|
| `GEMINI_API_KEY` | *(empty)* | Google Gemini API key (kept strictly on the backend). |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID used for multimodal analysis. |
| `GEMINI_TIMEOUT_SECONDS` | `20` | Request timeout in seconds for Gemini API calls. |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated CORS allowed origins. |
| `RATE_LIMIT_RPM` | `30` | Maximum `/api/process` requests per client IP per minute. |
| `DEMO_MODE` | `false` | When `true` and no API key is set, returns a labeled demo response. |

---

## Running the Application

### Option 1: Docker Compose (Recommended)

`docker compose up` builds and starts both containers from a fresh clone without requiring a `.env` file or pre-installed dependencies.

1. *(Optional)* Create a root `.env` file to enable live Gemini responses:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` inside `.env`.

2. Build and start the stack:
   ```bash
   docker compose up
   ```
   - **Application URL:** `http://localhost:5173`
   - **Proxied Health Check:** `http://localhost:5173/api/health`

3. Stop and remove containers:
   ```bash
   docker compose down
   ```

**Docker Troubleshooting:**
- **Port 5173 in use:** Stop any running local Vite server before executing `docker compose up`.
- **Docker daemon unavailable:** Ensure Docker Desktop is running before running Compose commands.
- **Clean rebuild:** Run `docker compose build --no-cache && docker compose up`.

### Option 2: Local Development (Without Docker)

**Backend:**
```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

**Frontend:**
```bash
cd frontend
npm ci
npm run dev
```

---

## Mobile Testing over HTTPS

Mobile browsers restrict `navigator.mediaDevices.getUserMedia` (camera and microphone) and Service Workers to secure contexts (`https://` or `localhost`). Plain `http://<LAN_IP>:5173` addresses will not receive sensor permissions on a phone.

To demo on a physical phone, expose port `5173` over HTTPS using a tunnel or deploy behind TLS:

```bash
npx cloudflared tunnel --url http://localhost:5173
# or: ngrok http 5173
```

Open the resulting `https://` URL on Chrome (Android) or Safari (iOS) and grant camera and microphone permissions when prompted.

---

## Verification and Test Suite

Run the backend unit tests (uses mocks for `google-genai`; does not rely on fake fallbacks):
```bash
cd backend
venv\Scripts\python test_backend.py
```

Run the frontend production build check:
```bash
cd frontend
npm run build
```

Continuous Integration is configured in `.github/workflows/ci.yml` to run backend unit tests, the frontend production build, and `docker compose config --quiet` on every push and pull request to `main`.

---

## Accessibility and Safety Design

- **Security and Observability Headers:** FastAPI attaches `X-Request-ID`, `X-Process-Time-Ms`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` on responses without logging secrets, audio, or images. Nginx serves compressed static assets with immutable asset caching and `no-store` on `/api/`.

- **Unified Pointer and Keyboard Input:** Uses Pointer Events (`onPointerDown`, `onPointerUp`, `onPointerCancel`) with pointer capture to prevent duplicate triggers and cleanly cancel interrupted touches. Supports `Enter` / `Space` keyboard activation and a **Tap Mode / Hold Mode** toggle for TalkBack and VoiceOver users.
- **Short-Press Protection:** Releases under 250 ms in Hold Mode prompt the user to hold while speaking rather than submitting empty audio.
- **Stale Response Prevention:** Uses `AbortController` and a monotonic request sequence ID so an older in-flight response is never spoken after a newer request starts.
- **Honest Uncertainty and Error Handling:** Unclear or silent audio sets `audio_understood: false` without inventing a question. Missing keys, timeouts, or invalid model outputs return explicit errors (`error: true`) in the selected language (`en` or `hi`).
- **Vibration Feature Detection:** Checks `navigator.vibrate` before triggering haptics and always pairs alerts with spoken feedback.
