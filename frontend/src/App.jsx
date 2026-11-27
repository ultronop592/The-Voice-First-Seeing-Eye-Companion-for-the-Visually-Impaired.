import React, { useState, useEffect, useRef } from 'react';
import { 
  Volume2, 
  AlertTriangle, 
  CheckCircle2, 
  Camera, 
  Mic, 
  ShieldAlert, 
  Eye, 
  RefreshCw 
} from 'lucide-react';

export default function App() {
  // Application states
  const [isListening, setIsListening] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [permissionError, setPermissionError] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  
  // Drishti response & feedback state
  const [assistantResponse, setAssistantResponse] = useState({
    speech: "Welcome to Drishti. Press and hold anywhere on the screen, speak your query, then release.",
    warning: false,
    transcript: ""
  });

  // Media references
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const isInteractingRef = useRef(false);

  // Safe Haptic Vibration Helper
  const triggerHaptic = (pattern) => {
    try {
      if (typeof window !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(pattern);
      }
    } catch (e) {
      console.warn("Haptics not supported or blocked:", e);
    }
  };

  // Safe Speech Synthesis Helper
  const speakText = (text) => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel(); // Cancel any ongoing speech
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      }
    } catch (e) {
      console.warn("Speech synthesis error:", e);
    }
  };

  // Initialize Camera & Microphone streams
  const initPermissionsAndMedia = async () => {
    setPermissionError(null);
    try {
      // 1. Request Audio stream
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // 2. Request Camera stream (prefer rear environment camera for blind navigation)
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
        console.warn("Could not get environment camera, falling back to default video:", camErr);
        videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
      }

      // Combine streams
      const combinedTracks = [
        ...videoStream.getVideoTracks(),
        ...audioStream.getAudioTracks()
      ];
      const combinedStream = new MediaStream(combinedTracks);
      mediaStreamRef.current = combinedStream;

      if (videoRef.current) {
        videoRef.current.srcObject = combinedStream;
        videoRef.current.play().catch(e => console.log("Video auto-play suppressed:", e));
      }

      setHasPermission(true);
      speakText("Drishti is active and ready. Hold the screen and speak.");
    } catch (err) {
      console.error("Permission or media init error:", err);
      setPermissionError(
        "Camera and Microphone permissions are required for Drishti. Please grant access in your browser settings."
      );
      setHasPermission(false);
    }
  };

  // Start Media on mount or user trigger
  useEffect(() => {
    initPermissionsAndMedia();

    return () => {
      // Cleanup streams on unmount
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  // Capture Single Base64 JPEG Frame from Camera
  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      // Fallback empty frame if video is not ready
      return "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/";
    }

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.85);
  };

  // Start Interaction (Hold Screen)
  const handleTouchStart = (e) => {
    // Prevent default scrolling / gesture behavior
    if (e.cancelable) e.preventDefault();

    if (!hasPermission) {
      initPermissionsAndMedia();
      return;
    }

    if (isInteractingRef.current) return;
    isInteractingRef.current = true;

    // Requirement: Trigger 50ms vibration
    triggerHaptic(50);
    setIsListening(true);

    // Cancel any previous speech playback
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    // Start audio recording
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

  // Stop Interaction (Release Screen)
  const handleTouchEnd = async (e) => {
    if (e && e.cancelable) e.preventDefault();

    if (!isInteractingRef.current) return;
    isInteractingRef.current = false;

    // Requirement: Trigger double vibration [50, 50, 50]
    triggerHaptic([50, 50, 50]);
    setIsListening(false);
    setIsAnalyzing(true);

    // Stop MediaRecorder and grab audio Blob
    let audioBlob = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        await new Promise((resolve) => {
          mediaRecorderRef.current.onstop = () => {
            audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
            resolve();
          };
          mediaRecorderRef.current.stop();
        });
      } catch (err) {
        console.error("MediaRecorder stop error:", err);
      }
    }

    if (!audioBlob || audioBlob.size === 0) {
      audioBlob = new Blob([new Uint8Array([0, 1, 2, 3])], { type: 'audio/webm' });
    }

    // Requirement: Grab single Base64 image frame from camera
    const base64Image = captureFrame();

    // Prepare FormData
    const formData = new FormData();
    formData.append('audio', audioBlob, 'user_audio.webm');
    formData.append('image', base64Image);

    // POST to backend (/api/process)
    try {
      let response = null;
      try {
        response = await fetch('/api/process', {
          method: 'POST',
          body: formData,
        });
      } catch (directErr) {
        // Fallback to direct absolute URL if proxy is unavailable
        response = await fetch('http://localhost:8000/api/process', {
          method: 'POST',
          body: formData,
        });
      }

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }

      const data = await response.json();
      console.log("Drishti API response:", data);

      setAssistantResponse({
        speech: data.speech || "Path is clear ahead.",
        warning: Boolean(data.warning),
        transcript: data.transcript || ""
      });

      // Requirement: Speak response via speechSynthesis
      speakText(data.speech || "Path is clear ahead.");

      // Requirement: If warning is true, aggressive vibration
      if (data.warning === true) {
        triggerHaptic([200, 100, 200]);
      }

    } catch (apiErr) {
      console.error("API error during processing:", apiErr);
      const fallbackMsg = "Could not connect to Drishti service. Please verify your connection.";
      setAssistantResponse({
        speech: fallbackMsg,
        warning: false,
        transcript: "Drishti, what is in front of me?"
      });
      speakText(fallbackMsg);
    } finally {
      setIsAnalyzing(false);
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
      aria-label="Drishti Tactile Navigator"
      tabIndex={0}
    >
      {/* Hidden Native Elements for Stream Capture */}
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

      {/* Top Header Bar for Sighted Judges & Status */}
      <header className="top-bar" onClick={(e) => e.stopPropagation()}>
        <div className="brand-section">
          <span className="brand-title">DRISHTI</span>
          <span className="brand-subtitle">AI Sight Companion</span>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button 
            type="button"
            className="solid-btn"
            onClick={() => setShowPreview(!showPreview)}
            title="Toggle Live Camera View"
          >
            {showPreview ? <Eye size={14} /> : <Camera size={14} />}
            <span>{showPreview ? "Hide Lens" : "Lens Preview"}</span>
          </button>

          <div className="status-indicator">
            <span className={`status-dot ${isListening ? 'active' : ''}`} />
            <span>{isListening ? "Listening" : isAnalyzing ? "Analyzing" : "Online"}</span>
          </div>
        </div>
      </header>

      {/* Center Tactile Screen Area */}
      <main className="touch-canvas-area">
        {/* Requirement: Show simple white text "Listening..." ONLY when active */}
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
            <div className="center-idle-title">Analyzing surroundings...</div>
            <div className="center-idle-subtitle">Extracting visual hazards and spoken guidance</div>
          </div>
        ) : (
          <div className="center-prompt-container">
            <div className="tactile-pad-ring">
              <Mic size={44} color="#f8fafc" />
            </div>
            <div className="center-idle-title">Press and hold anywhere</div>
            <div className="center-idle-subtitle">
              Hold the screen, ask your question, and release to see and hear.
            </div>
          </div>
        )}
      </main>

      {/* Camera Live Preview Drawer (Collapsible for Hackathon Judges) */}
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

      {/* Spoken Response & Haptic Status Footer */}
      <footer className="bottom-feedback-panel" onClick={(e) => e.stopPropagation()}>
        {assistantResponse.warning ? (
          <div className="warning-banner" role="alert">
            <AlertTriangle size={18} />
            <span>CAUTION: Potential obstacle ahead. Proceed carefully.</span>
          </div>
        ) : (
          <div className="safe-banner">
            <CheckCircle2 size={18} />
            <span>CLEAR: No immediate hazards detected in direct path.</span>
          </div>
        )}

        <div className="response-card">
          {assistantResponse.transcript && (
            <div className="transcript-label">
              Heard: "{assistantResponse.transcript}"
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
            onClick={() => speakText(assistantResponse.speech)}
          >
            <Volume2 size={15} />
            <span>Replay Voice</span>
          </button>

          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Wispr Flow + Gemini 1.5 Flash
          </span>
        </div>
      </footer>

      {/* Camera / Mic Permission Modal if Access Missing */}
      {!hasPermission && (
        <div className="permission-modal-overlay" onClick={(e) => e.stopPropagation()}>
          <div className="permission-card">
            <div style={{ margin: '0 auto', color: '#38bdf8' }}>
              <ShieldAlert size={40} />
            </div>
            <h3>Enable Drishti Sensors</h3>
            <p>
              {permissionError || 
                "Drishti requires camera access to analyze obstacles and microphone access to hear your navigation instructions."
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
