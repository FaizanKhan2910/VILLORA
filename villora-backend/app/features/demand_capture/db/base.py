"""
Abstract Repository Interface for Demand Capture (Feature 2).

Why this exists:
- Your project currently uses SQLite + FTS5 for ultra-fast local search & testing.
- If your project manager later switches to PostgreSQL (pg_trgm/tsvector), MySQL,
  or another SQL engine, they only need to implement this `DemandRepository` class
  without changing the FastAPI router, LangChain extractor, or frontend.
"""

from abc import ABC, abstractmethod
from typing import List, Optional, Tuple

from ..models import (
    ConfirmedOrderRecord,
    EnrichedMatch,
    HouseholdSummary,
    NewProductRequest,
    OrderLineInput,
    PoolSummary,
    ProductCard,
)


class DemandRepository(ABC):
    """Database-agnostic interface for Feature 2 operations."""

    @abstractmethod
    def init_schema(self) -> None:
        """Initialize tables, indexes, and search structures."""

    @abstractmethod
    def list_catalogue_brief(self) -> List[dict]:
        """Return lightweight product records for LLM grounding & fuzzy matching."""

    @abstractmethod
    def search_enriched(
        self,
        query: str,
        village: str = "Chinnapura",
        brand: Optional[str] = None,
        requested_qty: float = 1.0,
        limit: int = 5,
    ) -> Tuple[List[EnrichedMatch], float]:
        """
        Fast search returning matched products enriched with:
        - current open pool status & tier pricing
        - different brands of the same product_group
        - related products in the same category
        Returns (matches, latency_ms).
        """

    @abstractmethod
    def get_catalogue(self, village: str = "Chinnapura", category: Optional[str] = None) -> List[ProductCard]:
        """Return all products with their active pool summary for the tap/icon grid."""

    @abstractmethod
    def add_product(self, req: NewProductRequest) -> ProductCard:
        """Insert a new product (and optionally an open pool) into the SQL database."""

    @abstractmethod
    def confirm_orders(
        self,
        household_id: str,
        village: str,
        items: List[OrderLineInput],
    ) -> List[ConfirmedOrderRecord]:
        """Commit confirmed order lines into `orders`, update pool counters, and append to `ledger`."""

    @abstractmethod
    def get_pool_summary(self, pool_id: str) -> Optional[PoolSummary]:
        """Return current pooled quantity, participating families, and tier prices for a pool."""

    @abstractmethod
    def list_households(self, village: Optional[str] = None, limit: int = 20) -> List[HouseholdSummary]:
        """Return households (for demo selector / verification)."""
