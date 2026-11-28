import io
import json
import wave
import base64
from PIL import Image, ImageDraw
from fastapi.testclient import TestClient
from main import app


def make_1s_silent_wav() -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(b"\x00\x00" * 16000)
    return buf.getvalue()


def run_e2e_verification():
    print("=" * 60)
    print("DRISHTI - PIPELINE VERIFICATION")
    print("=" * 60)

    client = TestClient(app)

    res = client.get("/")
    assert res.status_code == 200
    root_info = res.json()
    print("[1] Root status:", root_info)

    res = client.get("/health")
    assert res.status_code == 200
    print("[2] Health check:", res.json())

    img = Image.new("RGB", (640, 480), color=(30, 40, 60))
    draw = ImageDraw.Draw(img)
    draw.rectangle([200, 180, 440, 300], fill=(220, 220, 220))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    b64_img = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

    wav_bytes = make_1s_silent_wav()

    res = client.post(
        "/api/process",
        data={"image": b64_img, "preferred_language": "en"},
        files={"audio": ("speech.wav", io.BytesIO(wav_bytes), "audio/wav")},
    )
    assert res.status_code == 200, f"Error {res.status_code}: {res.text}"
    result = res.json()
    print("[3] Silent WAV Response Payload:", json.dumps(result, indent=2, ensure_ascii=False))

    if not root_info["gemini_configured"] and not root_info["demo_mode"]:
        assert result["error"] is True
        assert result["speech"] == "I can't process this right now."
        print("✓ Verified: unconfigured backend refuses to fake results.")
    else:
        assert result["error"] is False, f"Unexpected error: {result}"
        assert result["audio_understood"] is False, f"Expected audio_understood=False for silent WAV: {result}"
        print("✓ Verified: live Gemini detected silent audio (audio_understood=False) without inventing a question.")


if __name__ == "__main__":
    run_e2e_verification()
