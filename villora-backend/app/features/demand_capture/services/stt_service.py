"""
Speech-to-Text (STT) Service supporting Kannada (kn), Hindi (hi), and English (en).
Uses Groq Whisper (`whisper-large-v3-turbo`) with `verbose_json` so Whisper
auto-detects the spoken language acoustically and returns `(transcript, detected_lang)`.
"""

from typing import Optional, Tuple
from groq import Groq

from ..config import settings

_LANG_MAP = {
    "kn": "kn",
    "kannada": "kn",
    "hi": "hi",
    "hindi": "hi",
    "en": "en",
    "english": "en",
}


def transcribe_audio(
    audio_bytes: bytes,
    filename: str = "audio.webm",
    language_hint: Optional[str] = None,
) -> Tuple[str, Optional[str]]:
    """
    Transcribe audio bytes to text using Groq Whisper.
    Returns `(transcript, detected_lang)` where `detected_lang` is 'kn', 'hi', 'en', or None.
    """
    if not settings.groq_api_key:
        if language_hint == "kn":
            return "ಎರಡು ಲೀಟರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ ಮತ್ತು ಐದು ಕೆಜಿ ರಾಗಿ ಬೀಜ", "kn"
        if language_hint == "hi":
            return "दो लीटर सूरजमुखी तेल और पांच किलो रागी बीज", "hi"
        return "2 litre Sunpure sunflower oil and 5 kg ragi seed", "en"

    client = Groq(api_key=settings.groq_api_key)
    resp = client.audio.transcriptions.create(
        file=(filename, audio_bytes),
        model=settings.groq_stt_model,
        response_format="verbose_json",
        temperature=.0,
        prompt="ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ, ರಾಗಿ ಬೀಜ, ತೊಗರಿ ಬೇಳೆ, ಅಕ್ಕಿ. सूरजमुखी तेल, रागी, तूर दाल, चावल. Sunflower oil, ragi seed, toor dal, rice.",
    )
    text = (getattr(resp, "text", None) or "").strip()
    raw_lang = (getattr(resp, "language", None) or "").strip().lower()
    detected = _LANG_MAP.get(raw_lang)
    print(f"[STT] file={filename} bytes={len(audio_bytes)} whisper_lang={raw_lang!r} -> {text!r}")
    return text, detected
