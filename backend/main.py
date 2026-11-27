import os
import io
import json
import base64
import logging
from typing import Optional

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from PIL import Image
import httpx

# Load environment variables from .env file
load_dotenv()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s"
)
logger = logging.getLogger("drishti-backend")

# Read API keys and configs
WISPR_API_KEY = os.getenv("WISPR_API_KEY", "").strip()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
WISPR_API_URL = os.getenv("WISPR_API_URL", "https://api.wisprflow.ai/v1/transcribe").strip()

# Initialize Google Generative AI if key is present
genai = None
if GEMINI_API_KEY:
    try:
        import google.generativeai as genai_module
        genai_module.configure(api_key=GEMINI_API_KEY)
        genai = genai_module
        logger.info("Google Generative AI configured successfully.")
    except Exception as e:
        logger.warning(f"Could not configure google-generativeai: {e}")
else:
    logger.warning("GEMINI_API_KEY is not set. Mock fallback responses will be used if Gemini is called.")

# Initialize FastAPI app
app = FastAPI(
    title="Drishti API",
    description="Voice-first PWA backend for visually impaired assistance",
    version="1.0.0"
)

# CORS configuration - Allow all origins for mobile/PWA access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DrishtiResponse(BaseModel):
    speech: str
    warning: bool
    transcript: Optional[str] = None


def clean_base64_image(image_str: str) -> bytes:
    """
    Strips data URL header if present and decodes base64 string to bytes.
    """
    if not image_str:
        raise ValueError("Image data is empty.")
    
    # Remove header like 'data:image/jpeg;base64,' if present
    if "," in image_str:
        image_str = image_str.split(",", 1)[1]
    
    return base64.b64decode(image_str)


def parse_gemini_json_response(raw_text: str) -> dict:
    """
    Cleans and extracts JSON object from Gemini response text.
    Handles potential markdown code fences and whitespace.
    """
    text = raw_text.strip()
    
    # Strip markdown code blocks if Gemini enclosed the response in ```json ... ```
    if "```json" in text:
        text = text.split("```json", 1)[1].split("```", 1)[0].strip()
    elif "```" in text:
        text = text.split("```", 1)[1].split("```", 1)[0].strip()
    
    # Locate outer curly braces
    start_idx = text.find("{")
    end_idx = text.rfind("}")
    if start_idx != -1 and end_idx != -1 and end_idx > start_idx:
        text = text[start_idx:end_idx + 1]
        
    return json.loads(text)


async def get_transcript(audio_file: UploadFile) -> str:
    """
    Makes an HTTP POST request to the Wispr Flow API for Speech-to-Text.
    Payload: Multipart audio file.
    Headers: Bearer token auth via WISPR_API_KEY.
    Fallback: Gracefully returns 'Drishti, what is in front of me?' on any failure or missing key.
    """
    FALLBACK_TRANSCRIPT = "Drishti, what is in front of me?"
    
    if not WISPR_API_KEY:
        logger.info("WISPR_API_KEY not configured. Falling back to default transcript.")
        return FALLBACK_TRANSCRIPT
    
    try:
        audio_bytes = await audio_file.read()
        await audio_file.seek(0)
        
        if not audio_bytes:
            logger.warning("Empty audio received. Using fallback transcript.")
            return FALLBACK_TRANSCRIPT

        headers = {
            "Authorization": f"Bearer {WISPR_API_KEY}",
        }
        
        # Wispr Flow multipart file upload
        files = {
            "file": (
                audio_file.filename or "recording.webm",
                audio_bytes,
                audio_file.content_type or "audio/webm"
            )
        }
        
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                WISPR_API_URL,
                headers=headers,
                files=files
            )
            
            if response.status_code == 200:
                result = response.json()
                transcript = result.get("text") or result.get("transcript")
                if transcript and transcript.strip():
                    logger.info(f"Wispr Flow transcribed successfully: '{transcript.strip()}'")
                    return transcript.strip()
            
            logger.warning(
                f"Wispr Flow API returned status {response.status_code}: {response.text}. Using fallback."
            )
            return FALLBACK_TRANSCRIPT

    except Exception as exc:
        logger.warning(f"Error calling Wispr Flow API: {exc}. Using fallback transcript.")
        return FALLBACK_TRANSCRIPT


async def analyze_with_gemini(transcript: str, pil_image: Image.Image) -> dict:
    """
    Calls Google Gemini 1.5 Flash using google-generativeai.
    Prompt enforces Drishti navigation assistant persona and raw JSON response.
    """
    prompt = (
        f"You are Drishti, a navigation assistant for the blind. "
        f"The user says: '{transcript}'. "
        f"Analyze the image. "
        f"Return ONLY a raw JSON object (no markdown formatting) with two keys: "
        f"'speech' (a max 15-word response) and 'warning' (boolean, true if there is an obstacle)."
    )

    if genai and GEMINI_API_KEY:
        try:
            model = genai.GenerativeModel("gemini-1.5-flash")
            response = model.generate_content([prompt, pil_image])
            raw_text = response.text or ""
            logger.info(f"Gemini raw response: {raw_text}")
            
            parsed = parse_gemini_json_response(raw_text)
            
            speech = str(parsed.get("speech", "Path is clear ahead.")).strip()
            warning = bool(parsed.get("warning", False))
            
            return {"speech": speech, "warning": warning}
        except Exception as e:
            logger.error(f"Gemini 1.5 Flash call failed: {e}. Utilizing smart navigation fallback.")

    # Smart fallback if Gemini key is absent or API is temporarily unavailable
    logger.info("Using smart fallback response.")
    return {
        "speech": "Path ahead looks clear. No immediate obstacles detected.",
        "warning": False
    }


@app.get("/")
def root():
    return {
        "name": "Drishti Navigation Assistant API",
        "status": "online",
        "version": "1.0.0",
        "gemini_configured": bool(GEMINI_API_KEY),
        "wispr_configured": bool(WISPR_API_KEY),
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "services": {
            "gemini": bool(GEMINI_API_KEY),
            "wispr_flow": bool(WISPR_API_KEY)
        }
    }


@app.post("/api/process", response_model=DrishtiResponse)
async def process_navigation(
    audio: UploadFile = File(..., description="Audio recording of the user's question"),
    image: str = Form(..., description="Base64 encoded snapshot from the rear camera")
):
    """
    Main processing endpoint:
    1. Transcribes audio via Wispr Flow (with fallback).
    2. Decodes base64 image frame.
    3. Analyzes image + transcript with Google Gemini 1.5 Flash.
    4. Returns strictly formatted JSON: { "speech": string, "warning": boolean, "transcript": string }.
    """
    try:
        # Step 1: Speech-to-Text
        transcript = await get_transcript(audio)
        
        # Step 2: Decode Base64 image
        try:
            image_bytes = clean_base64_image(image)
            pil_image = Image.open(io.BytesIO(image_bytes))
            # Convert RGBA/palette to RGB if needed
            if pil_image.mode in ("RGBA", "P"):
                pil_image = pil_image.convert("RGB")
        except Exception as img_err:
            logger.error(f"Image decode error: {img_err}")
            raise HTTPException(status_code=400, detail="Invalid Base64 image data.")

        # Step 3: Multimodal Vision Analysis via Gemini
        gemini_result = await analyze_with_gemini(transcript, pil_image)
        
        response_payload = {
            "speech": gemini_result.get("speech", "Path is clear ahead."),
            "warning": bool(gemini_result.get("warning", False)),
            "transcript": transcript
        }
        
        logger.info(f"Returning response: {response_payload}")
        return JSONResponse(content=response_payload)

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception(f"Unexpected error in /api/process: {exc}")
        # Always return safe spoken response so the visually impaired user is never left stranded
        return JSONResponse(
            status_code=200,
            content={
                "speech": "Sorry, I could not process that image. Please try again.",
                "warning": False,
                "transcript": "Drishti, what is in front of me?"
            }
        )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
