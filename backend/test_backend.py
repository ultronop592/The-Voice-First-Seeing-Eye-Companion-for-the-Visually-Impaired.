import io
import base64
from unittest.mock import patch, MagicMock
from PIL import Image
from fastapi.testclient import TestClient
import main

client = TestClient(main.app)

SAMPLE_WAV = (
    b"RIFF$\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00"
    b"\x80>\x00\x00\x00}\x00\x00\x02\x00\x10\x00data\x00\x00\x00\x00"
)


def _make_test_image_b64():
    img = Image.new("RGB", (64, 64), color=(73, 109, 137))
    buffer = io.BytesIO()
    img.save(buffer, format="JPEG")
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("utf-8")


def _post_sample(preferred_language="en"):
    return client.post(
        "/api/process",
        data={"image": _make_test_image_b64(), "preferred_language": preferred_language},
        files={"audio": ("test.wav", io.BytesIO(SAMPLE_WAV), "audio/wav")},
    )


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["gemini_model"] == main.GEMINI_MODEL
    print("✓ Health check PASSED:", data)


def test_missing_key_returns_error():
    with patch.object(main, "GEMINI_API_KEY", ""), \
         patch.object(main, "genai_client", None), \
         patch.object(main, "DEMO_MODE", False):
        resp_en = _post_sample("en")
        resp_hi = _post_sample("hi")

    assert resp_en.status_code == 200
    d_en = resp_en.json()
    assert d_en["error"] is True
    assert d_en["speech"] == "I can't process this right now."
    assert d_en["warning"] is False

    d_hi = resp_hi.json()
    assert d_hi["error"] is True
    assert d_hi["language"] == "hi"
    assert d_hi["speech"] == main.ERROR_SPEECH["hi"]
    print("✓ Missing key error (EN & HI) PASSED")


def test_success_scene_description():
    mock_resp = MagicMock()
    mock_resp.parsed = main.GeminiSceneOutput(
        transcript="Aage kya hai?",
        speech="सामने एक कुर्सी रखी है।",
        language="hi",
        warning=True,
        audio_understood=True,
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = mock_resp

    with patch.object(main, "GEMINI_API_KEY", "test-key"), \
         patch.object(main, "genai_client", mock_client), \
         patch.object(main, "DEMO_MODE", False):
        resp = _post_sample("hi")

    assert resp.status_code == 200
    data = resp.json()
    assert data["error"] is False
    assert data["audio_understood"] is True
    assert data["language"] == "hi"
    assert data["warning"] is True
    assert data["transcript"] == "Aage kya hai?"
    assert data["speech"] == "सामने एक कुर्सी रखी है।"
    mock_client.models.generate_content.assert_called_once()
    print("✓ Success (audio + photo in one Gemini request) PASSED")


def test_unclear_audio():
    mock_resp = MagicMock()
    mock_resp.parsed = main.GeminiSceneOutput(
        transcript="",
        speech="I couldn't hear you clearly. Please try again.",
        language="en",
        warning=False,
        audio_understood=False,
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = mock_resp

    with patch.object(main, "GEMINI_API_KEY", "test-key"), \
         patch.object(main, "genai_client", mock_client), \
         patch.object(main, "DEMO_MODE", False):
        resp = _post_sample("en")

    assert resp.status_code == 200
    data = resp.json()
    assert data["error"] is False
    assert data["audio_understood"] is False
    assert data["transcript"] == ""
    assert data["warning"] is False
    print("✓ Unclear audio PASSED")


def test_invalid_json():
    mock_resp = MagicMock()
    mock_resp.parsed = None
    mock_resp.text = "not valid json {{"
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = mock_resp

    with patch.object(main, "GEMINI_API_KEY", "test-key"), \
         patch.object(main, "genai_client", mock_client), \
         patch.object(main, "DEMO_MODE", False):
        resp = _post_sample("en")

    assert resp.status_code == 200
    data = resp.json()
    assert data["error"] is True
    assert data["speech"] == "I can't process this right now."
    print("✓ Invalid JSON handling PASSED")


def test_timeout():
    import time

    def _slow_call(*args, **kwargs):
        time.sleep(0.3)
        return MagicMock()

    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = _slow_call

    with patch.object(main, "GEMINI_API_KEY", "test-key"), \
         patch.object(main, "genai_client", mock_client), \
         patch.object(main, "GEMINI_TIMEOUT_SECONDS", 0.05), \
         patch.object(main, "DEMO_MODE", False):
        resp = _post_sample("en")

    assert resp.status_code == 200
    data = resp.json()
    assert data["error"] is True
    assert data["speech"] == "I can't process this right now."
    print("✓ Timeout handling PASSED")


def test_invalid_audio_rejected():
    resp = client.post(
        "/api/process",
        data={"image": _make_test_image_b64(), "preferred_language": "en"},
        files={"audio": ("bad.txt", io.BytesIO(b"not-a-wav"), "text/plain")},
    )
    assert resp.status_code == 400
    print("✓ Invalid audio rejection PASSED")


def test_rate_limit_enforced():
    main._rate_limit_buckets.clear()
    with patch.object(main, "RATE_LIMIT_RPM", 2), \
         patch.object(main, "GEMINI_API_KEY", ""), \
         patch.object(main, "genai_client", None), \
         patch.object(main, "DEMO_MODE", False):
        r1 = _post_sample("en")
        r2 = _post_sample("en")
        r3 = _post_sample("en")

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
    main._rate_limit_buckets.clear()
    print("✓ Rate limiting (429) PASSED")


def test_security_headers_and_invalid_image():
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert resp.headers.get("X-Request-ID")
    assert resp.headers.get("X-Process-Time-Ms")

    bad_img_resp = client.post(
        "/api/process",
        data={"image": "not-valid-base64-image", "preferred_language": "en"},
        files={"audio": ("test.wav", io.BytesIO(SAMPLE_WAV), "audio/wav")},
    )
    assert bad_img_resp.status_code == 400
    print("✓ Security headers and invalid image rejection PASSED")


if __name__ == "__main__":
    print("Running Drishti backend tests...")
    test_health()
    test_missing_key_returns_error()
    test_success_scene_description()
    test_unclear_audio()
    test_invalid_json()
    test_timeout()
    test_invalid_audio_rejected()
    test_rate_limit_enforced()
    test_security_headers_and_invalid_image()
    print("All 9 backend tests PASSED!")
