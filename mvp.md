# 📄 Product Requirements Document (PRD): Drishti

**Project Name:** Drishti (Sanskrit for "Sight")
**Hackathon:** Scaler x Wispr Flow Voice Hackathon
**Target Platform:** Progressive Web App (PWA) - Mobile Browser
**Version:** 1.0 (MVP)

## 1. Executive Summary
Drishti is a software-only, voice-first AI companion that acts as a "seeing-eye wand" for visually impaired individuals in India. By utilizing the smartphone they already own, combined with the Wispr Flow API and Multimodal LLMs, Drishti provides real-time environmental description, text reading, and obstacle detection through voice and haptics—completely hands-free.

## 2. Problem Statement
Over 5 million visually impaired Indians face severe daily challenges navigating public spaces. 
*   **Cost Barrier:** Existing solutions like smart glasses or smart canes cost upwards of ₹20,000.
*   **Screen Reliance:** Existing smartphone apps rely on screen readers (TalkBack/VoiceOver) and touch menus, which are dangerous to use while walking with a cane.
*   **Social Barrier:** Relying on strangers for navigation or reading labels strips individuals of their independence.

## 3. Target Audience & Personas
*   **Primary User:** Blind and visually impaired individuals in urban and semi-urban India.
*   **User Characteristics:** 
    *   Owns a basic or mid-range Android/iOS smartphone.
    *   Uses a white cane for mobility (occupies at least one hand).
    *   Speaks English, Hindi, or mixed Hinglish.
    *   Frequently navigates noisy, unpredictable outdoor environments.

## 4. Product Goals & Success Metrics (Hackathon MVP)
*   **Goal 1:** Prove the end-to-end voice pipeline (Audio -> Text -> Vision Analysis -> Voice Output) works in under 3 seconds.
*   **Goal 2:** Provide a 100% screen-free user experience after initial load.
*   **Success Metric:** A live, blindfolded demo on stage where the app successfully identifies an obstacle and vibrates to warn the user.

## 5. Functional Requirements

### 5.1 The "Push-to-Talk" Interface
*   **FR 1.1:** The UI must be a full-screen black `<div>` to save battery and prevent accidental touches.
*   **FR 1.2:** The entire screen acts as a single tactile button.
*   **FR 1.3:** `onTouchStart` triggers a short vibration (50ms) and starts audio recording.
*   **FR 1.4:** `onTouchEnd` triggers a double vibration and stops recording.

### 5.2 Voice-to-Voice Pipeline
*   **FR 2.1:** The app must capture a single frame from the rear camera upon releasing the button.
*   **FR 2.2:** Audio must be sent to the **Wispr Flow API** for high-accuracy transcription.
*   **FR 2.3:** The transcript and image must be sent to **Google Gemini 1.5 Flash** via a FastAPI backend.
*   **FR 2.4:** The LLM must return a strict JSON response: `{"speech": "string", "warning": boolean}`.
*   **FR 2.5:** The frontend must use the browser's native **Web Speech API** to speak the `speech` string out loud.

### 5.3 Haptic Feedback System
*   **FR 3.1:** If the LLM returns `warning: true` (e.g., "Chair ahead"), the phone must trigger an aggressive vibration pattern (`navigator.vibrate([200, 100, 200])`).

## 6. User Flow (The Happy Path)
1.  **Init:** User opens the web app. Camera permission is granted. Screen goes black.
2.  **Prompt:** User holds the phone forward, presses the screen, and says: *"Drishti, aage kya hai?"* (Drishti, what's ahead?)
3.  **Action:** User lifts thumb. (Phone vibrates twice).
4.  **Processing:** 
    *   React sends audio & image to FastAPI.
    *   FastAPI sends audio to Wispr Flow -> gets text.
    *   FastAPI sends text + image to Gemini -> gets JSON.
5.  **Output:** Phone speaker says: *"Rasta clear hai, par right side pe ek kursi hai."* (Path is clear, but there is a chair on the right). Phone vibrates aggressively to warn of the chair.

## 7. Edge Cases & Error Handling
*   **High Background Noise:** If Wispr Flow returns a low confidence score, the app responds: *"I couldn't hear you over the noise. Please try again."*
*   **Mixed Languages (Hinglish):** The Gemini system prompt is engineered to detect the language of the transcript and reply in the exact same language.
*   **Low Light:** If the camera frame is too dark, Gemini returns a specific error, and the app says: *"It is too dark to see. Please move to a brighter area."*
*   **Off-topic queries:** If the user asks to "Book an Uber," the LLM will reply: *"I can only help you see and navigate your surroundings."*

## 8. Technical Architecture & Stack

*   **Frontend:** React.js (PWA)
    *   *Libraries:* `MediaRecorder` (Audio), `<video>` element (Camera frame capture), `speechSynthesis` (TTS), `navigator.vibrate` (Haptics).
*   **Backend:** Python FastAPI
    *   *Role:* Secure API routing, handling file uploads (audio), and managing API keys.
*   **Third-Party APIs:**
    *   **Wispr Flow API:** State-of-the-art Speech-to-Text.
    *   **Google Gemini 1.5 Flash API:** Multimodal Vision analysis and instruction following.
    *   **Web Speech API:** Browser-native Text-to-Speech (Zero cost, zero latency).

## 9. Out of Scope (For the Hackathon)
*   **Continuous Background Video:** The camera will only trigger when the user presses the screen to save battery and processing power.
*   **Native Android/iOS Build:** Building a PWA is faster and more accessible for the demo.
*   **Offline Mode:** Requires internet for API calls.

## 10. Future Roadmap (Post-Hackathon)
*   Integrate live object tracking (YOLO) on-device for instant obstacle warnings without needing to press a button.
*   Build a native app utilizing Android Accessibility Services to map the physical volume buttons as the push-to-talk trigger.
*   Add voice cloning so users can change the AI's voice to sound like a trusted family member.