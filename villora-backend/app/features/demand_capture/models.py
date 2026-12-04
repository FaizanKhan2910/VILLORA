"""
Pydantic schemas for Demand Capture (Feature 2).
Shared across LangChain structured extraction, repository layer, and FastAPI endpoints.
"""

from typing import List, Optional
from pydantic import BaseModel, Field


class ExtractedDemandItem(BaseModel):
    """Single item extracted by the LLM from voice transcript or image text."""

    product_query: str = Field(
        ...,
        description="Product name in English, Kannada, or Hindi (e.g. 'sunflower oil', 'ragi seed', 'toor dal').",
    )
    brand: Optional[str] = Field(
        default=None,
        description="Brand name if mentioned or visible on packaging (e.g. 'Sunpure', 'Gold Winner', 'Tata').",
    )
    quantity: float = Field(
        default=1.0,
        ge=0.1,
        description="Requested numeric quantity (default 1.0 if unspecified).",
    )
    quantity_specified: bool = Field(
        default=True,
        description="True if the user explicitly stated a quantity; False if omitted.",
    )
    unit: Optional[str] = Field(
        default=None,
        description="Unit such as 'litre', 'kg', 'packet', 'piece'.",
    )


class DemandExtractionResult(BaseModel):
    """Structured output returned by LangChain ChatGroq."""

    intent: str = Field(
        default="add",
        description="One of: 'add', 'remove_item', 'clear_cart', 'confirm_order', 'cart_query', 'product_info', 'navigate', 'chat'.",
    )
    items: List[ExtractedDemandItem] = Field(default_factory=list)
    navigate_to: Optional[str] = Field(
        default=None,
        description="Target app route when intent=='navigate' (e.g. '/dashboard', '/catalog', '/farmers-market', '/pool/1', '/supplier', '/verifier', '/admin', '/login', '/register', '/').",
    )
    detected_language: str = Field(
        default="en",
        description="Primary language detected: 'kn', 'hi', or 'en'.",
    )


class PriceTier(BaseModel):
    min_qty: float
    unit_price: float


class PoolSummary(BaseModel):
    pool_id: str
    village: str
    product_id: str
    state: str
    shop_price: float
    current_unit_price: float
    total_qty: float
    households_count: int
    total_village_households: int = 150
    next_tier_qty: Optional[float] = None
    next_tier_price: Optional[float] = None
    qty_to_next_tier: Optional[float] = None
    tiers: List[PriceTier] = Field(default_factory=list)


class ProductCard(BaseModel):
    id: str
    name_en: str
    name_kn: str
    name_hi: str = ""
    unit: str
    shop_price: float
    brand: str
    category: str
    product_group: str
    photo_url: str = ""
    pool: Optional[PoolSummary] = None


class EnrichedMatch(BaseModel):
    """A matched product along with its current pool, other brands, and related products."""

    requested_qty: float = 1.0
    quantity_specified: bool = True
    quantity_options: List[float] = Field(default_factory=lambda: [1.0, 2.0, 5.0, 10.0])
    requested_brand: Optional[str] = None
    match_score: float = 1.0
    product: ProductCard
    other_brands: List[ProductCard] = Field(default_factory=list)
    related_products: List[ProductCard] = Field(default_factory=list)


class DemandCaptureResponse(BaseModel):
    source: str  # 'voice' | 'image' | 'text'
    intent: str = "add"  # 'add' | 'remove_item' | 'clear_cart' | 'confirm_order' | 'navigate' | 'chat'
    transcript_or_caption: str
    detected_language: str = "en"
    search_latency_ms: float
    reply_text: str = ""
    navigate_to: Optional[str] = None
    extracted_items: List[ExtractedDemandItem] = Field(default_factory=list)
    remove_product_ids: List[str] = Field(default_factory=list)
    matches: List[EnrichedMatch] = Field(default_factory=list)
    unmatched_queries: List[str] = Field(default_factory=list)


class OrderLineInput(BaseModel):
    product_id: str
    qty: float = Field(..., gt=0)
    limit_price: Optional[float] = Field(
        default=None,
        description="Defaults to product's shop_price if omitted.",
    )


class ConfirmOrderRequest(BaseModel):
    household_id: str
    village: str = "Chinnapura"
    items: List[OrderLineInput]


class ConfirmedOrderRecord(BaseModel):
    order_id: str
    pool_id: str
    product_id: str
    product_name_en: str
    qty: float
    limit_price: float
    hold: float
    status: str
    pool_summary: PoolSummary
    ledger_hash: str


class ConfirmOrderResponse(BaseModel):
    confirmed: List[ConfirmedOrderRecord]
    total_hold: float
    message: str


class NewProductRequest(BaseModel):
    name_en: str = Field(..., min_length=1)
    name_kn: str = Field(default="")
    name_hi: str = Field(default="")
    unit: str = Field(..., min_length=1)
    shop_price: float = Field(..., gt=0)
    brand: str = Field(default="Local")
    category: str = Field(default="Staples")
    product_group: Optional[str] = None
    photo_url: str = Field(default="")
    village: str = Field(default="Chinnapura")
    create_open_pool: bool = Field(default=True)


class HouseholdSummary(BaseModel):
    id: str
    village: str
    name: str
    shg_code: str
    status: str
