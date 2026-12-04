"""
FastAPI Router for Feature 2: Demand Capture (Voice, Image, Tap).

To merge into the main FastAPI project:
    from app.features.demand_capture.router import router as demand_router, init_feature
    init_feature()
    app.include_router(demand_router)
"""

from io import BytesIO
import json
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
import edge_tts

from .config import settings
from .db.base import DemandRepository
try:
    from .db.seed import seed_database
    from .db.sqlite_repo import SQLiteFTS5Repository
except ImportError:
    seed_database = None  # type: ignore[assignment]
    SQLiteFTS5Repository = None  # type: ignore[assignment,misc]
from .models import (
    ConfirmOrderRequest,
    ConfirmOrderResponse,
    DemandCaptureResponse,
    EnrichedMatch,
    HouseholdSummary,
    NewProductRequest,
    ProductCard,
)
from .services.llm_extractor import build_voice_reply, extract_demand_query
from .services.stt_service import transcribe_audio
from .services.vision_service import extract_product_info_from_image

router = APIRouter(prefix="/api/demand", tags=["demand-capture"])

# Default repository instance (can be overridden by the host project via set_repository)
_repo: Optional[DemandRepository] = None


def set_repository(repo: DemandRepository) -> None:
    """Allow the main project to inject a custom DemandRepository (e.g., PostgreSQL)."""
    global _repo
    _repo = repo


def _ensure_repository() -> DemandRepository:
    global _repo
    if _repo is None:
        if SQLiteFTS5Repository is None:
            raise RuntimeError("No DemandRepository configured and SQLiteFTS5Repository is unavailable.")
        _repo = SQLiteFTS5Repository(settings.sqlite_db_path)
    return _repo


async def get_repository() -> DemandRepository:
    return _ensure_repository()


def init_feature(seed: bool = True) -> None:
    """Initialize DB schema and optionally seed demo data (150 households, 5 suppliers, open pool)."""
    repo = _ensure_repository()
    repo.init_schema()
    if seed and SQLiteFTS5Repository is not None and seed_database is not None and isinstance(repo, SQLiteFTS5Repository):
        seed_database(repo)


def _parse_context(context_json: Optional[str]) -> Dict[str, Any]:
    if not context_json:
        return {}
    try:
        parsed = json.loads(context_json)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _run_extraction_and_search(
    repo: DemandRepository,
    source: str,
    raw_text: str,
    village: str,
    reply_lang: Optional[str] = None,
    ui_language: Optional[str] = None,
    context: Optional[Dict[str, Any]] = None,
) -> DemandCaptureResponse:
    ctx = context or {}
    catalogue_brief = repo.list_catalogue_brief()
    extracted = extract_demand_query(raw_text, catalogue_brief, context=ctx)

    all_matches: List[EnrichedMatch] = []
    remove_ids: List[str] = []
    unmatched: List[str] = []
    total_latency_ms = 0.0

    # Resolve contextual product when user says "add 2 kg" / "iske baare mein batao" without naming it
    context_product = ctx.get("current_product") or ctx.get("last_discussed_product")
    if extracted.intent in {"add", "product_info"} and not extracted.items and isinstance(context_product, dict):
        prod_name = context_product.get("name_en") or context_product.get("product_name")
        if prod_name:
            from .models import ExtractedDemandItem
            extracted.items = [
                ExtractedDemandItem(
                    product_query=str(prod_name),
                    brand=context_product.get("brand"),
                    quantity=extracted.items[0].quantity if extracted.items else 1.0,
                    quantity_specified=False,
                )
            ]

    if extracted.intent in {"add", "remove_item", "product_info"}:
        for item in extracted.items:
            query_str = item.product_query
            brand_str = item.brand
            if query_str.lower() in {"this", "it", "this product", "isse", "isko", "iske", "idhu", "idannu"} and isinstance(context_product, dict):
                query_str = str(context_product.get("name_en") or query_str)
                brand_str = brand_str or context_product.get("brand")

            matches, latency_ms = repo.search_enriched(
                query=query_str,
                village=village,
                brand=brand_str,
                requested_qty=item.quantity,
                limit=3,
            )
            total_latency_ms += latency_ms
            if matches:
                top = matches[0]
                top.quantity_specified = item.quantity_specified
                if extracted.intent == "remove_item":
                    remove_ids.append(top.product.id)
                all_matches.append(top)
            else:
                unmatched.append(query_str)

    # Reply in the language the user actually spoke/typed:
    # 1) Explicit Kannada/Hindi from Whisper acoustic detection or LLM/script detection wins
    # 2) For image/text inputs (where there is no acoustic speech), use the UI language_hint if set
    if reply_lang in {"kn", "hi"}:
        lang_for_reply = reply_lang
    elif extracted.detected_language in {"kn", "hi"}:
        lang_for_reply = extracted.detected_language
    elif ui_language in {"kn", "hi"} and extracted.detected_language == "en" and len(raw_text.split()) <= 5:
        lang_for_reply = ui_language
    else:
        lang_for_reply = "en"

    reply_text = build_voice_reply(
        lang_for_reply,
        raw_text,
        all_matches,
        unmatched,
        intent=extracted.intent,
        context=ctx,
    )
    print(f"[REPLY] source={source} intent={extracted.intent} stt/hint={reply_lang} llm={extracted.detected_language} -> final={lang_for_reply}")

    return DemandCaptureResponse(
        source=source,
        intent=extracted.intent,
        transcript_or_caption=raw_text,
        detected_language=lang_for_reply,
        search_latency_ms=round(total_latency_ms, 2),
        reply_text=reply_text,
        navigate_to=extracted.navigate_to,
        extracted_items=extracted.items if extracted.intent == "add" else [],
        remove_product_ids=remove_ids,
        matches=all_matches if extracted.intent in {"add", "product_info"} else [],
        unmatched_queries=unmatched,
    )


@router.post("/voice", response_model=DemandCaptureResponse)
async def capture_by_voice(
    audio: UploadFile = File(...),
    village: str = Form("Chinnapura"),
    language_hint: Optional[str] = Form(None),
    context_json: Optional[str] = Form(None),
    repo: DemandRepository = Depends(get_repository),
):
    """Voice -> Groq Whisper (kn/hi/en) -> LangChain (gpt-oss-120b) -> Fast Search."""
    audio_bytes = await audio.read()
    transcript, stt_lang = transcribe_audio(
        audio_bytes=audio_bytes,
        filename=audio.filename or "voice.webm",
        language_hint=language_hint,
    )
    return _run_extraction_and_search(
        repo,
        "voice",
        transcript,
        village,
        reply_lang=stt_lang,
        ui_language=language_hint,
        context=_parse_context(context_json),
    )


@router.post("/image", response_model=DemandCaptureResponse)
async def capture_by_image(
    image: UploadFile = File(...),
    village: str = Form("Chinnapura"),
    note: str = Form(""),
    language_hint: Optional[str] = Form(None),
    repo: DemandRepository = Depends(get_repository),
):
    """Product Photo -> Groq Vision -> LangChain (gpt-oss-120b) -> Fast FTS5 Search."""
    image_bytes = await image.read()
    caption = extract_product_info_from_image(
        image_bytes=image_bytes,
        mime_type=image.content_type or "image/jpeg",
        user_note=note,
    )
    return _run_extraction_and_search(
        repo,
        "image",
        caption,
        village,
        reply_lang=language_hint,
        ui_language=language_hint,
    )


@router.post("/parse-text", response_model=DemandCaptureResponse)
async def parse_text_demand(
    text: str = Form(...),
    village: str = Form("Chinnapura"),
    language_hint: Optional[str] = Form(None),
    context_json: Optional[str] = Form(None),
    repo: DemandRepository = Depends(get_repository),
):
    """Parse typed or browser-STT text via LangChain + Fast Search."""
    return _run_extraction_and_search(
        repo,
        "text",
        text,
        village,
        ui_language=language_hint,
        context=_parse_context(context_json),
    )


@router.get("/search", response_model=DemandCaptureResponse)
async def fast_search(
    q: str = Query(..., min_length=1),
    village: str = Query("Chinnapura"),
    brand: Optional[str] = Query(None),
    qty: float = Query(1.0, gt=0),
    repo: DemandRepository = Depends(get_repository),
):
    """Direct fast SQLite FTS5 search returning pool status, other brands, and related items."""
    matches, latency_ms = repo.search_enriched(
        query=q,
        village=village,
        brand=brand,
        requested_qty=qty,
        limit=5,
    )
    return DemandCaptureResponse(
        source="search",
        transcript_or_caption=q,
        detected_language="en",
        search_latency_ms=latency_ms,
        matches=matches,
        unmatched_queries=[] if matches else [q],
    )


@router.get("/catalogue", response_model=List[ProductCard])
async def get_catalogue(
    village: str = Query("Chinnapura"),
    category: Optional[str] = Query(None),
    repo: DemandRepository = Depends(get_repository),
):
    """Return full product catalogue with live pool info for the tap/icon grid fallback."""
    return repo.get_catalogue(village=village, category=category)


@router.post("/products", response_model=ProductCard)
async def add_new_product(
    req: NewProductRequest,
    repo: DemandRepository = Depends(get_repository),
):
    """Add a new product to the SQL database (FTS5 auto-indexes it) and open a pool."""
    return repo.add_product(req)


@router.post("/confirm", response_model=ConfirmOrderResponse)
async def confirm_order(
    req: ConfirmOrderRequest,
    repo: DemandRepository = Depends(get_repository),
):
    """Commit confirmed demand into `orders`, update pool counters, and write to `ledger`."""
    try:
        records = repo.confirm_orders(
            household_id=req.household_id,
            village=req.village,
            items=req.items,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    total_hold = round(sum(r.hold for r in records), 2)
    return ConfirmOrderResponse(
        confirmed=records,
        total_hold=total_hold,
        message=f"Confirmed {len(records)} item(s). Rs {total_hold} held safely in escrow.",
    )


# Locked mature Indian male neural voices for Babaji (no female fallback)
BABAJI_MALE_VOICES: Dict[str, str] = {
    "en": "en-IN-PrabhatNeural",
    "hi": "hi-IN-MadhurNeural",
    "kn": "kn-IN-GaganNeural",
}
BABAJI_VOICE_RATE = "-10%"
BABAJI_VOICE_PITCH = "-10Hz"


@router.get("/tts")
async def text_to_speech(
    text: str = Query(..., min_length=1, max_length=500),
    lang: str = Query("en"),
):
    """Generate MP3 speech in English (en), Hindi (hi), or Kannada (kn) using Babaji's locked male neural voice."""
    tts_lang = lang if lang in BABAJI_MALE_VOICES else "en"
    voice_id = BABAJI_MALE_VOICES[tts_lang]

    buf = BytesIO()
    try:
        communicate = edge_tts.Communicate(
            text=text,
            voice=voice_id,
            rate=BABAJI_VOICE_RATE,
            pitch=BABAJI_VOICE_PITCH,
        )
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                buf.write(chunk["data"])
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Babaji male voice synthesis unavailable ({voice_id}): {exc}",
        ) from exc

    if buf.tell() == 0:
        raise HTTPException(
            status_code=503,
            detail=f"Babaji male voice synthesis returned empty audio ({voice_id}).",
        )

    buf.seek(0)
    return StreamingResponse(buf, media_type="audio/mpeg")


@router.get("/households", response_model=List[HouseholdSummary])
async def list_households(
    village: str = Query("Chinnapura"),
    limit: int = Query(15, ge=1, le=150),
    repo: DemandRepository = Depends(get_repository),
):
    """List seeded verified households for testing/demo selection."""
    return repo.list_households(village=village, limit=limit)
