import io
import base64
from PIL import Image
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)

def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert data["status"] == "ok"
    print("✓ Health check endpoint PASSED:", data)

def test_process_endpoint():
    # 1. Create a 64x64 solid color test image
    img = Image.new("RGB", (64, 64), color=(73, 109, 137))
    buffer = io.BytesIO()
    img.save(buffer, format="JPEG")
    b64_image = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("utf-8")

    # 2. Create mock audio file
    mock_audio_content = b"RIFF....WAVEfmt ....data...."
    
    # 3. Post to /api/process
    response = client.post(
        "/api/process",
        data={"image": b64_image},
        files={"audio": ("test_mic.webm", io.BytesIO(mock_audio_content), "audio/webm")}
    )
    
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    print("✓ Process endpoint response:", data)
    assert "speech" in data, "Missing 'speech' field in response"
    assert "warning" in data, "Missing 'warning' field in response"
    assert isinstance(data["warning"], bool), "'warning' must be a boolean"
    assert isinstance(data["speech"], str), "'speech' must be a string"
    assert len(data["speech"]) > 0, "'speech' must not be empty"
    print("✓ Process endpoint verification PASSED successfully!")

if __name__ == "__main__":
    print("Running backend tests...")
    test_health()
    test_process_endpoint()
    print("All backend tests completed successfully!")
