import React, { useState, useEffect, useRef } from 'react';
import {
  Volume2,
  AlertTriangle,
  Eye,
  Camera,
  Mic,
  ShieldAlert,
  RefreshCw,
  XCircle,
  Info
} from 'lucide-react';
import { convertBlobTo16kHzWav } from './utils/audioWav';

const CLIENT_ERROR_SPEECH = {
  en: "I can't process this right now.",
  hi: "मैं अभी इसे प्रोसेस नहीं कर सकता।",
};

const CLIENT_UNCLEAR_SPEECH = {
  en: "I couldn't hear you clearly. Please try again.",
  hi: "मुझे आपकी आवाज़ साफ़ नहीं सुनाई दी। कृपया फिर से बोलें।",
};

export default function App() {
  const [isListening, setIsListening] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [permissionError, setPermissionError] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [preferredLang, setPreferredLang] = useState('en');

  const [assistantResponse, setAssistantResponse] = useState({
    speech: "Welcome to Drishti. Press and hold anywhere on the screen, speak your question, then release.",
    status: "idle", // 'idle' | 'described' | 'warning' | 'unclear' | 'error'
    language: "en",
    transcript: "",
    demoMode: false
  });

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const isInteractingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef(null);

  const triggerHaptic = (pattern) => {
    try {
      if (typeof window !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(pattern);
      }
    } catch (e) {
      console.warn("Haptics not supported or blocked:", e);
    }
  };

  const speakText = (text, lang = preferredLang) => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      }
    } catch (e) {
      console.warn("Speech synthesis error:", e);
    }
  };

  const initPermissionsAndMedia = async () => {
    setPermissionError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPermissionError(
        "Camera and microphone access require a secure HTTPS connection (or localhost)."
      );
      setHasPermission(false);
      return;
    }

    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });

      let videoStream = null;
      try {
        videoStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        });
      } catch (camErr) {
        videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
      }

      const combinedTracks = [
        ...videoStream.getVideoTracks(),
        ...audioStream.getAudioTracks()
      ];
      const combinedStream = new MediaStream(combinedTracks);
      mediaStreamRef.current = combinedStream;

      if (videoRef.current) {
        videoRef.current.srcObject = combinedStream;
        videoRef.current.play().catch(() => {});
      }

      setHasPermission(true);
      speakText("Drishti is ready. Hold the screen and speak.", preferredLang);
    } catch (err) {
      setPermissionError(
        "Camera and Microphone permissions are required for Drishti. Ensure you are on HTTPS and grant access in browser settings."
      );
      setHasPermission(false);
    }
  };

  useEffect(() => {
    initPermissionsAndMedia();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  };

  const handleTouchStart = (e) => {
    if (e.cancelable) e.preventDefault();

    if (!hasPermission) {
      initPermissionsAndMedia();
      return;
    }

    if (isInteractingRef.current) return;
    isInteractingRef.current = true;

    // Cancel any in-flight request so old responses cannot interrupt
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    requestSeqRef.current += 1;

    triggerHaptic(50);
    setIsListening(true);

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    try {
      if (mediaStreamRef.current) {
        const audioTracks = mediaStreamRef.current.getAudioTracks();
        if (audioTracks.length > 0) {
          const audioStream = new MediaStream(audioTracks);
          const recorder = new MediaRecorder(audioStream);
          audioChunksRef.current = [];

          recorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) {
              audioChunksRef.current.push(event.data);
            }
          };

          mediaRecorderRef.current = recorder;
          recorder.start();
        }
      }
    } catch (err) {
      console.error("Audio recording start error:", err);
    }
  };

  const handleTouchEnd = async (e) => {
    if (e && e.cancelable) e.preventDefault();

    if (!isInteractingRef.current) return;
    isInteractingRef.current = false;

    const currentRequestId = requestSeqRef.current;
    triggerHaptic([50, 50, 50]);
    setIsListening(false);
    setIsAnalyzing(true);

    let rawAudioBlob = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        await new Promise((resolve) => {
          mediaRecorderRef.current.onstop = () => {
            const mimeType = mediaRecorderRef.current.mimeType || 'audio/webm';
            rawAudioBlob = new Blob(audioChunksRef.current, { type: mimeType });
            resolve();
          };
          mediaRecorderRef.current.stop();
        });
      } catch (err) {
        console.error("MediaRecorder stop error:", err);
      }
    }

    if (currentRequestId !== requestSeqRef.current) return;

    const base64Image = captureFrame();
    if (!base64Image) {
      const msg = CLIENT_ERROR_SPEECH[preferredLang];
      setAssistantResponse({
        speech: msg,
        status: "error",
        language: preferredLang,
        transcript: "",
        demoMode: false
      });
      speakText(msg, preferredLang);
      setIsAnalyzing(false);
      return;
    }

    let wavBlob = null;
    if (rawAudioBlob && rawAudioBlob.size > 0) {
      try {
        wavBlob = await convertBlobTo16kHzWav(rawAudioBlob);
      } catch (wavErr) {
        console.warn("Could not convert audio to 16 kHz WAV:", wavErr);
      }
    }

    if (!wavBlob || wavBlob.size === 0) {
      const msg = CLIENT_UNCLEAR_SPEECH[preferredLang];
      setAssistantResponse({
        speech: msg,
        status: "unclear",
        language: preferredLang,
        transcript: "",
        demoMode: false
      });
      speakText(msg, preferredLang);
      setIsAnalyzing(false);
      return;
    }

    const formData = new FormData();
    formData.append('audio', wavBlob, 'user_audio.wav');
    formData.append('image', base64Image);
    formData.append('preferred_language', preferredLang);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let response = null;
      try {
        response = await fetch('/api/process', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
      } catch (directErr) {
        if (directErr.name === 'AbortError') return;
        response = await fetch('http://localhost:8000/api/process', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
      }

      if (currentRequestId !== requestSeqRef.current) return;

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }

      const data = await response.json();
      if (currentRequestId !== requestSeqRef.current) return;

      const isError = Boolean(data.error);
      const isWarning = Boolean(data.warning);
      const audioUnderstood = data.audio_understood !== false;
      const respLang = data.language === 'hi' ? 'hi' : 'en';

      let nextStatus = "described";
      if (isError) {
        nextStatus = "error";
      } else if (!audioUnderstood) {
        nextStatus = "unclear";
      } else if (isWarning) {
        nextStatus = "warning";
      }

      const speechOutput = data.speech || CLIENT_ERROR_SPEECH[preferredLang];

      setAssistantResponse({
        speech: speechOutput,
        status: nextStatus,
        language: respLang,
        transcript: data.transcript || "",
        demoMode: Boolean(data.demo_mode)
      });

      speakText(speechOutput, respLang);

      if (!isError && audioUnderstood && isWarning) {
        triggerHaptic([200, 100, 200]);
      }

    } catch (apiErr) {
      if (apiErr.name === 'AbortError' || currentRequestId !== requestSeqRef.current) {
        return;
      }
      const errorMsg = CLIENT_ERROR_SPEECH[preferredLang];
      setAssistantResponse({
        speech: errorMsg,
        status: "error",
        language: preferredLang,
        transcript: "",
        demoMode: false
      });
      speakText(errorMsg, preferredLang);
    } finally {
      if (currentRequestId === requestSeqRef.current) {
        setIsAnalyzing(false);
      }
    }
  };

  return (
    <div
      className="drishti-viewport"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleTouchStart}
      onMouseUp={handleTouchEnd}
      role="button"
      aria-label="Drishti Tactile Scene Assistant"
      tabIndex={0}
    >
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="hidden-stream-element"
      />
      <canvas
        ref={canvasRef}
        className="hidden-stream-element"
      />

      {/* Top Header Bar */}
      <header className="top-bar" onClick={(e) => e.stopPropagation()}>
        <div className="brand-section">
          <span className="brand-title">DRISHTI</span>
          <span className="brand-subtitle">Scene Assistant</span>
          {assistantResponse.demoMode && (
            <span className="demo-badge">Demo Mode</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            className="solid-btn"
            onClick={() => setPreferredLang(prev => prev === 'en' ? 'hi' : 'en')}
            title="Switch error language (English / Hindi)"
          >
            <span>{preferredLang === 'en' ? 'EN' : 'हिन्दी'}</span>
          </button>

          <button
            type="button"
            className="solid-btn"
            onClick={() => setShowPreview(!showPreview)}
            title="Toggle Live Camera View"
          >
            {showPreview ? <Eye size={14} /> : <Camera size={14} />}
            <span>{showPreview ? "Hide Lens" : "Lens"}</span>
          </button>

          <div className="status-indicator">
            <span className={`status-dot ${isListening ? 'active' : ''}`} />
            <span>{isListening ? "Listening" : isAnalyzing ? "Analyzing" : "Online"}</span>
          </div>
        </div>
      </header>

      {/* Center Tactile Screen Area */}
      <main className="touch-canvas-area">
        {isListening ? (
          <div className="center-prompt-container">
            <div className="center-listening-text">Listening...</div>
            <div className="audio-bars-container">
              <div className="audio-bar" />
              <div className="audio-bar" />
              <div className="audio-bar" />
              <div className="audio-bar" />
              <div className="audio-bar" />
            </div>
          </div>
        ) : isAnalyzing ? (
          <div className="center-prompt-container">
            <div className="tactile-pad-ring">
              <RefreshCw size={44} color="#94a3b8" className="spin-icon" />
            </div>
            <div className="center-idle-title">Analyzing scene...</div>
            <div className="center-idle-subtitle">Sending audio & photo to Gemini</div>
          </div>
        ) : (
          <div className="center-prompt-container">
            <div className="tactile-pad-ring">
              <Mic size={44} color="#f8fafc" />
            </div>
            <div className="center-idle-title">Press and hold anywhere</div>
            <div className="center-idle-subtitle">
              Speak in Hindi or English, then release to hear a scene description.
            </div>
          </div>
        )}
      </main>

      {/* Camera Live Preview Drawer */}
      {showPreview && (
        <div className="preview-drawer" onClick={(e) => e.stopPropagation()}>
          <video
            ref={(el) => {
              if (el && mediaStreamRef.current) {
                el.srcObject = mediaStreamRef.current;
                el.play().catch(() => {});
              }
            }}
            playsInline
            muted
            autoPlay
          />
        </div>
      )}

      {/* Spoken Response & Status Footer */}
      <footer className="bottom-feedback-panel" onClick={(e) => e.stopPropagation()}>
        {assistantResponse.status === "warning" && (
          <div className="warning-banner" role="alert">
            <AlertTriangle size={18} />
            <span>CAUTION: Potential obstacle or hazard visible. Use your mobility aid.</span>
          </div>
        )}
        {assistantResponse.status === "described" && (
          <div className="neutral-banner">
            <Info size={18} />
            <span>SCENE DESCRIBED: No specific hazard flagged. Always use your white cane.</span>
          </div>
        )}
        {assistantResponse.status === "unclear" && (
          <div className="warning-banner" role="status">
            <AlertTriangle size={18} />
            <span>AUDIO UNCLEAR: Could not hear clearly. Hold and speak again.</span>
          </div>
        )}
        {assistantResponse.status === "error" && (
          <div className="error-banner" role="alert">
            <XCircle size={18} />
            <span>UNAVAILABLE: Could not process this right now.</span>
          </div>
        )}
        {assistantResponse.status === "idle" && (
          <div className="neutral-banner">
            <Info size={18} />
            <span>READY: Hold anywhere on the screen and ask about what is in front of you.</span>
          </div>
        )}

        <div className="response-card">
          {assistantResponse.transcript && (
            <div className="transcript-label">
              Heard ({assistantResponse.language.toUpperCase()}): "{assistantResponse.transcript}"
            </div>
          )}
          <div className="response-speech-text">
            "{assistantResponse.speech}"
          </div>
        </div>

        <div className="action-row">
          <button
            type="button"
            className="solid-btn"
            onClick={() => speakText(assistantResponse.speech, assistantResponse.language)}
          >
            <Volume2 size={15} />
            <span>Replay Voice</span>
          </button>

          <span style={{ fontSize: '0.7rem', color: '#64748b', textAlign: 'right' }}>
            Audio & photos sent to Google Gemini • Not a mobility aid replacement
          </span>
        </div>
      </footer>

      {/* Camera / Mic Permission Modal */}
      {!hasPermission && (
        <div className="permission-modal-overlay" onClick={(e) => e.stopPropagation()}>
          <div className="permission-card">
            <div style={{ margin: '0 auto', color: '#38bdf8' }}>
              <ShieldAlert size={40} />
            </div>
            <h3>Enable Drishti Sensors</h3>
            <p>
              {permissionError ||
                "Drishti needs camera and microphone access. Audio and photos are sent to Google Gemini for scene description."
              }
            </p>
            <button
              type="button"
              className="permission-btn"
              onClick={initPermissionsAndMedia}
            >
              Grant Camera & Mic Access
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
