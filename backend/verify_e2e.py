import io
import json
import base64
from PIL import Image
from fastapi.testclient import TestClient
from main import app

def run_e2e_verification():
    print("=" * 60)
    print("DRISHTI MVP - COMPREHENSIVE PIPELINE VERIFICATION")
    print("=" * 60)

    client = TestClient(app)

    # 1. Test Root
    res = client.get("/")
    assert res.status_code == 200
    print("[1] Root status:", res.json())

    # 2. Test Health Check
    res = client.get("/api/health")
    assert res.status_code == 200
    print("[2] Health check:", res.json())

    # 3. Create simulated realistic JPEG snapshot (obstacle scene simulation)
    img = Image.new("RGB", (640, 480), color=(30, 40, 60))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    b64_img = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

    # 4. Create mock audio chunk representing user speech
    mock_audio = b"MOCK_USER_SPEECH_STREAM_WEBM_CHUNK"

    # 5. POST to /api/process
    print("[3] Submitting simulated Push-to-Talk FormData payload...")
    res = client.post(
        "/api/process",
        data={"image": b64_img},
        files={"audio": ("speech.webm", io.BytesIO(mock_audio), "audio/webm")}
    )

    assert res.status_code == 200, f"Error {res.status_code}: {res.text}"
    result = res.json()
    print("[4] Received Response Payload:")
    print(json.dumps(result, indent=2))

    # Assert schema
    assert "speech" in result, "Missing speech field"
    assert "warning" in result, "Missing warning field"
    assert isinstance(result["warning"], bool), "Warning must be boolean"
    assert isinstance(result["speech"], str), "Speech must be string"
    assert len(result["speech"].split()) <= 20, "Speech length within reasonable assistive limits"

    print("\n✓ ALL INTEGRATION CHECKS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    run_e2e_verification()
