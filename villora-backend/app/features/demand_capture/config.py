"""
Configuration for Feature 2 (Demand Capture).
Reads from environment variables / `.env` so the team can easily plug in
their Groq API key or swap database backends.
"""

import os
from pathlib import Path
from pydantic import BaseModel

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[3] / ".env")
    load_dotenv()
except ImportError:
    pass


class DemandCaptureSettings(BaseModel):
    groq_api_key: str = os.getenv("GROQ_API_KEY", "")
    groq_llm_model: str = os.getenv("GROQ_LLM_MODEL", "openai/gpt-oss-120b")
    groq_stt_model: str = os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo")
    groq_vision_model: str = os.getenv(
        "GROQ_VISION_MODEL", "qwen/qwen3.8-27b"
    )
    db_backend: str = os.getenv("DB_BACKEND", "sqlite")
    sqlite_db_path: str = os.getenv(
        "SQLITE_DB_PATH",
        str(Path(__file__).resolve().parents[3] / "data" / "halli_santhe.db"),
    )


settings = DemandCaptureSettings()
