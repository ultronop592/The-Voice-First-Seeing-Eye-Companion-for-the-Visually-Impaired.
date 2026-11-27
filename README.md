# 👁️ Drishti - Voice-First AI Navigation Assistant for the Blind

> **"Drishti"** (Sanskrit for *Sight*) is a mobile-first, voice-and-haptic Progressive Web App (PWA) designed to act as a digital guide dog / seeing-eye wand for visually impaired individuals. It uses a single full-screen tactile push-to-talk surface, captures voice audio and rear-camera snapshot, transcribes speech via **Wispr Flow**, analyzes the visual environment with **Google Gemini 1.5 Flash**, and responds with synthetic speech and haptic vibration warnings.

Built for the **Scaler x Wispr Flow Voice Hackathon**.

---

## 🏗️ Architecture & Tech Stack

```
scaler-hackathon/
├── backend/
│   ├── main.py              # FastAPI server (CORS, Wispr Flow STT, Gemini 1.5 Flash Vision)
│   ├── test_backend.py      # Automated backend endpoint & pipeline test suite
│   ├── requirements.txt     # Python backend dependencies
│   ├── .env.example         # Template for WISPR_API_KEY & GEMINI_API_KEY
│   └── .env                 # Local environment file
├── frontend/
│   ├── src/
│   │   ├── App.jsx          # Mobile tactile PWA interface (MediaRecorder, Web APIs, Haptics)
│   │   ├── index.css        # Minimalist, accessible, premium dark/slate styling
│   │   └── main.jsx         # React DOM & Service Worker registration
│   ├── public/
│   │   ├── manifest.json    # PWA web manifest
│   │   ├── sw.js            # PWA Service Worker for mobile caching & installation
│   │   ├── icon-192.png     # 192x192 app icon
│   │   └── icon-512.png     # 512x512 app icon
│   ├── index.html           # Viewport & mobile meta tags
│   ├── vite.config.js       # Vite bundler & reverse proxy config (/api -> :8000)
│   └── package.json         # React 18, Vite, Lucide React
├── mvp.md                   # PRD specification
└── README.md                # Project documentation & run guide
```

---

## ⚡ Key Non-Negotiable Features

| Feature | Implementation |
|---|---|
| **Full-Screen Tactile Surface** | Whole screen behaves as a single tactile button (`onTouchStart` / `onTouchEnd` on mobile, `onMouseDown` / `onMouseUp` on desktop). |
| **Push-to-Talk Haptics** | `onTouchStart` triggers a **50ms** vibration (`navigator.vibrate(50)`), starts microphone `MediaRecorder`, and powers up the rear camera. |
| **Snap & Release** | `onTouchEnd` triggers a **double vibration** (`navigator.vibrate([50, 50, 50])`), grabs a snapshot JPEG frame onto a hidden `<canvas>`, and packages audio + image into `FormData`. |
| **Wispr Flow STT** | Streams audio to Wispr Flow API with automatic fallback to `"Drishti, what is in front of me?"` if keys or connection are unavailable. |
| **Gemini 1.5 Flash Vision** | Multimodal analysis using Google Gemini 1.5 Flash with prompt returning raw JSON: `{"speech": "max 15 words", "warning": boolean}`. |
| **Voice Output & Danger Alert** | Speaks the result using browser-native `window.speechSynthesis`. If `warning === true`, triggers an aggressive haptic alert (`navigator.vibrate([200, 100, 200])`). |
| **Clean, Premium UI** | Minimalist slate/dark theme, crisp high-readability typography, zero gimmicky neon glows or floating buttons. |

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- **Python 3.10+** (tested on Python 3.14)
- **Node.js 18+** and **npm**

---

### 2. Backend Setup (`/backend`)

1. Open a terminal and navigate to the backend folder:
   ```bash
   cd backend
   ```

2. (Optional but recommended) Create a virtual environment:
   ```bash
   python -m venv venv
   # On Windows:
   venv\Scripts\activate
   # On macOS/Linux:
   source venv/bin/activate
   ```

3. Install backend dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Configure your API keys in `backend/.env`:
   ```bash
   # Copy example template
   copy .env.example .env
   ```
   Open `backend/.env` and add:
   ```env
   WISPR_API_KEY=your_wispr_flow_api_key_here
   GEMINI_API_KEY=your_gemini_api_key_here
   WISPR_API_URL=https://api.wisprflow.ai/v1/transcribe
   ```
   > **Note:** If you don't have keys yet, the backend includes an intelligent fallback mechanism so the app can be fully tested and demonstrated offline or during dry runs without crashing.

5. Run the automated backend tests:
   ```bash
   python test_backend.py
   ```

6. Start the FastAPI server:
   ```bash
   uvicorn main:app --host 0.0.0.0 --port 8000 --reload
   ```
   The backend will be live at: `http://localhost:8000` (API documentation at `http://localhost:8000/docs`).

---

### 3. Frontend Setup (`/frontend`)

1. In a separate terminal, navigate to the frontend folder:
   ```bash
   cd frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the Vite development server:
   ```bash
   npm run dev
   ```
   The frontend will be live at: `http://localhost:5173`.

---

## 📱 Testing on Mobile (The Live Hackathon Demo)

For the blindfolded stage demonstration, connect your phone to the same Wi-Fi network as your computer:

1. Find your computer's local network IP:
   - On Windows: Run `ipconfig` (look for `IPv4 Address`, e.g. `192.168.1.45`).
   - On Mac/Linux: Run `ifconfig` or `ip a`.
2. Open your mobile browser (Chrome on Android or Safari on iOS) and navigate to:
   ```
   http://<YOUR_COMPUTER_IP>:5173
   ```
3. Tap **"Grant Camera & Mic Access"** when prompted.
4. **Demonstration Flow**:
   - Hold your thumb anywhere on the screen (phone vibrates once: 50ms).
   - Ask: *"What is in front of me?"* or *"Drishti, aage kya hai?"*
   - Lift your thumb (phone vibrates twice).
   - Drishti captures the camera frame, transcribes your voice, analyzes obstacles, speaks the answer aloud, and aggressively vibrates if there's an obstacle in your path!
