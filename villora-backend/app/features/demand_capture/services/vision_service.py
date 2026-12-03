"""
Vision Service for Product Picture Capture.
Extracts product name(s), brand, pack size/unit, and quantity from an uploaded photo
using Groq's multimodal vision model (`qwen/qwen3.8-27b`), then hands it off to
the LangChain LLM extractor (`openai/gpt-oss-120b`) and FTS5 search.
"""

import base64
from groq import Groq, NotFoundError

from ..config import settings

_FALLBACK_VISION_MODELS = [
    "qwen/qwen3.8-27b",
]


def extract_product_info_from_image(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    user_note: str = "",
) -> str:
    """
    Use Groq Vision model to identify product(s), brand, and quantity/unit in the image.
    Falls back to a helpful mock caption if GROQ_API_KEY is not set.
    """
    if not settings.groq_api_key:
        return user_note.strip() or "1 litre Sunpure Sunflower Oil pouch"

    b64 = base64.b64encode(image_bytes).decode("utf-8")
    data_url = f"data:{mime_type};base64,{b64}"

    prompt = (
        "You are inspecting a grocery or farm-input product photo from a village buyer. "
        "Identify every product visible in the image with its brand name (if visible), "
        "pack size/unit (e.g. 1 litre, 5 kg, 1 piece), and quantity. "
        "Reply ONLY with a concise comma-separated list, e.g.: '1 litre Sunpure Sunflower Oil, 1 kg Tata Sampann Toor Dal'."
    )
    if user_note.strip():
        prompt += f" User also noted: '{user_note.strip()}'."

    client = Groq(api_key=settings.groq_api_key)
    candidates = [settings.groq_vision_model] + [
        m for m in _FALLBACK_VISION_MODELS if m != settings.groq_vision_model
    ]

    last_err = None
    for model_id in candidates:
        try:
            resp = client.chat.completions.create(
                model=model_id,
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": prompt},
                            {"type": "image_url", "image_url": {"url": data_url}},
                        ],
                    }
                ],
                temperature=0.0,
                max_tokens=200,
            )
            content = (resp.choices[0].message.content or "").strip()
            if content:
                return content
        except NotFoundError as err:
            last_err = err
            continue

    if user_note.strip():
        return user_note.strip()
    if last_err is not None:
        raise last_err
    return "1 litre Sunflower Oil"
