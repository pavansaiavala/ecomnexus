"""
Unified data schemas for multichannel integration.

Pydantic v2 models validate data crossing channel boundaries.
Every adapter transforms to/from these canonical shapes.
"""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class ProductStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    PENDING = "pending"


class OrderStatus(str, Enum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    PACKED = "packed"
    SHIPPED = "shipped"
    DELIVERED = "delivered"
    RETURNED = "returned"
    CANCELLED = "cancelled"


class PaymentMethod(str, Enum):
    COD = "cod"
    PREPAID = "prepaid"
    UPI = "upi"
    CARD = "card"
    NETBANKING = "netbanking"
    WALLET = "wallet"


class ChannelCode(str, Enum):
    AMAZON_SELLER = "AMAZON_SELLER"
    AMAZON_FBA = "AMAZON_FBA"
    SHOPIFY = "SHOPIFY"
    WOOCOMMERCE = "WOOCOMMERCE"
    FLIPKART = "FLIPKART"
    MEESHO = "MEESHO"
    MYNTRA = "MYNTRA"
    JIOMART = "JIOMART"
    SNAPDEAL = "SNAPDEAL"
    WIX = "WIX"
    WEBFLOW = "WEBFLOW"
    EBAY = "EBAY"
    FACEBOOK = "FACEBOOK"
    INSTAGRAM = "INSTAGRAM"
    WHATSAPP = "WHATSAPP"
    DUKAAN = "DUKAAN"


class SyncType(str, Enum):
    PRODUCT = "product"
    INVENTORY = "inventory"
    PRICE = "price"
    ORDER = "order"
    FULFILLMENT = "fulfillment"
    REFUND = "refund"


class SyncStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    QUARANTINED = "quarantined"
    PARTIAL = "partial"


# ---------------------------------------------------------------------------
# Base
# ---------------------------------------------------------------------------

class NexusBaseSchema(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,
        str_strip_whitespace=True,
        use_enum_values=True,
    )


# ---------------------------------------------------------------------------
# Address & Customer
# ---------------------------------------------------------------------------

class Address(NexusBaseSchema):
    name: str = Field(..., max_length=200)
    line1: str = Field(..., max_length=300)
    line2: str = Field(default="", max_length=300)
    city: str = Field(..., max_length=100)
    state: str = Field(..., max_length=100)
    pincode: str = Field(..., max_length=20)
    country: str = Field(default="IN", max_length=2)
    phone: str = Field(default="", max_length=20)
    email: str = Field(default="", max_length=200)

    @field_validator("pincode")
    @classmethod
    def validate_pincode(cls, v: str) -> str:
        if v and not v.isdigit():
            raise ValueError("Pincode must contain only digits")
        return v


class ChannelCustomer(NexusBaseSchema):
    channel_customer_id: str = Field(..., max_length=128)
    name: str = Field(..., max_length=200)
    email: str = Field(default="", max_length=200)
    phone: str = Field(default="", max_length=20)


# ---------------------------------------------------------------------------
# Inventory
# ---------------------------------------------------------------------------

class WarehouseInventory(NexusBaseSchema):
    warehouse_id: str = Field(..., max_length=50)
    qty_on_hand: int = Field(default=0, ge=0)
    qty_reserved: int = Field(default=0, ge=0)
    qty_incoming: int = Field(default=0, ge=0)
    qty_available: int = Field(default=0, ge=0)


# ---------------------------------------------------------------------------
# Product & Variant
# ---------------------------------------------------------------------------

class ChannelCategoryMapping(NexusBaseSchema):
    amazon: Optional[str] = None
    flipkart: Optional[str] = None
    myntra: Optional[str] = None
    ebay: Optional[str] = None
    shopify: Optional[str] = None
    meesho: Optional[str] = None


class SEO(NexusBaseSchema):
    title: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=500)
    keywords: List[str] = Field(default_factory=list)


class UnifiedVariant(NexusBaseSchema):
    sku: str = Field(..., max_length=100)
    attributes: Dict[str, Any] = Field(default_factory=dict)
    price_paise: int = Field(..., ge=0)
    compare_price_paise: Optional[int] = Field(default=None, ge=0)
    cost_price_paise: Optional[int] = Field(default=None, ge=0)
    weight_grams: Optional[int] = None
    images: List[str] = Field(default_factory=list)
    barcode: Optional[str] = None


class Pricing(NexusBaseSchema):
    mrp_paise: int = Field(..., ge=0)
    cost_price_paise: int = Field(..., ge=0)
    channel_prices: Dict[str, int] = Field(default_factory=dict)


class Compliance(NexusBaseSchema):
    hsn_code: Optional[str] = Field(default=None, max_length=20)
    gst_rate: Optional[Decimal] = Field(default=None, ge=0, le=100)
    fssai_license: Optional[str] = None
    isbn: Optional[str] = None
    ce_mark: Optional[bool] = None

    @field_validator("hsn_code")
    @classmethod
    def validate_hsn(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.isdigit():
            raise ValueError("HSN code must be numeric")
        return v


class UnifiedProduct(NexusBaseSchema):
    id: Optional[str] = None
    sku: str = Field(..., max_length=100)
    name: str = Field(..., max_length=300)
    description: str = Field(default="", max_length=5000)
    brand: str = Field(default="", max_length=100)
    category: Dict[str, Any] = Field(default_factory=dict)
    category_mappings: ChannelCategoryMapping = Field(default_factory=ChannelCategoryMapping)
    variants: List[UnifiedVariant] = Field(default_factory=list)
    images: List[str] = Field(default_factory=list)
    attributes: Dict[str, Any] = Field(default_factory=dict)
    seo: SEO = Field(default_factory=SEO)
    pricing: Pricing
    inventory: Dict[str, Any] = Field(default_factory=dict)
    compliance: Compliance = Field(default_factory=Compliance)
    channel_ids: Dict[str, str] = Field(default_factory=dict)
    status: ProductStatus = ProductStatus.ACTIVE
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# ---------------------------------------------------------------------------
# Order
# ---------------------------------------------------------------------------

class UnifiedLineItem(NexusBaseSchema):
    product_id: Optional[str] = None
    sku: str = Field(..., max_length=100)
    name: str = Field(default="", max_length=300)
    quantity: int = Field(..., ge=1)
    unit_price_paise: int = Field(..., ge=0)
    tax_paise: int = Field(default=0, ge=0)
    discount_paise: int = Field(default=0, ge=0)
    line_total_paise: int = Field(..., ge=0)
    hsn_code: Optional[str] = None


class OrderTotals(NexusBaseSchema):
    subtotal_paise: int = Field(..., ge=0)
    tax_paise: int = Field(default=0, ge=0)
    shipping_paise: int = Field(default=0, ge=0)
    discount_paise: int = Field(default=0, ge=0)
    total_paise: int = Field(..., ge=0)


class Shipping(NexusBaseSchema):
    method: str = Field(default="", max_length=100)
    carrier: str = Field(default="", max_length=100)
    tracking_number: Optional[str] = None
    tracking_url: Optional[str] = None
    estimated_delivery: Optional[datetime] = None
    shipped_at: Optional[datetime] = None


class Payment(NexusBaseSchema):
    method: PaymentMethod = PaymentMethod.PREPAID
    status: str = Field(default="pending", max_length=50)
    transaction_id: Optional[str] = None
    paid_at: Optional[datetime] = None


class UnifiedOrder(NexusBaseSchema):
    id: Optional[str] = None
    channel: str = Field(..., max_length=30)
    channel_order_id: str = Field(..., max_length=128)
    order_number: Optional[str] = None
    status: OrderStatus = OrderStatus.PENDING
    customer: ChannelCustomer
    line_items: List[UnifiedLineItem]
    shipping_address: Address
    billing_address: Address
    totals: OrderTotals
    shipping: Shipping = Field(default_factory=Shipping)
    payment: Payment = Field(default_factory=Payment)
    channel_metadata: Dict[str, Any] = Field(default_factory=dict)
    raw_payload: Optional[Dict[str, Any]] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# ---------------------------------------------------------------------------
# Inventory Update
# ---------------------------------------------------------------------------

class UnifiedInventoryUpdate(NexusBaseSchema):
    sku: str = Field(..., max_length=100)
    variant_id: Optional[str] = None
    warehouse_id: str = Field(default="default", max_length=50)
    delta: int = 0
    absolute_qty: Optional[int] = Field(default=None, ge=0)
    reason: str = Field(default="sync", max_length=100)


# ---------------------------------------------------------------------------
# Fulfillment
# ---------------------------------------------------------------------------

class UnifiedFulfillment(NexusBaseSchema):
    order_id: str = Field(..., max_length=128)
    channel_order_id: str = Field(..., max_length=128)
    carrier: str = Field(..., max_length=100)
    tracking_number: str = Field(..., max_length=100)
    tracking_url: Optional[str] = None
    shipped_at: datetime = Field(default_factory=datetime.utcnow)
    line_items: List[UnifiedLineItem] = Field(default_factory=list)
    notes: Optional[str] = None


# ---------------------------------------------------------------------------
# Sync Job
# ---------------------------------------------------------------------------

class SyncJobCreate(NexusBaseSchema):
    sync_type: SyncType
    channel_code: Optional[str] = None
    entity_ids: List[str] = Field(default_factory=list)
    config: Dict[str, Any] = Field(default_factory=dict)


class SyncJobResponse(NexusBaseSchema):
    id: str
    sync_type: str
    channel_code: Optional[str]
    status: SyncStatus
    progress_pct: int = Field(default=0, ge=0, le=100)
    total_entities: int = 0
    processed_entities: int = 0
    failed_entities: int = 0
    errors_json: Optional[Dict[str, Any]] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime


# ---------------------------------------------------------------------------
# Channel Config
# ---------------------------------------------------------------------------

class ChannelConfig(NexusBaseSchema):
    channel_code: ChannelCode
    enabled: bool = True
    inventory_buffer: int = Field(default=0, ge=0)
    max_qty_push: Optional[int] = Field(default=None, ge=0)
    price_sync_enabled: bool = True
    commission_rate_pct: Decimal = Field(default=Decimal("0.00"), ge=0, le=100)
    markup_pct: Decimal = Field(default=Decimal("0.00"), ge=-50, le=500)
    min_price_paise: Optional[int] = Field(default=None, ge=0)
    webhook_endpoint: Optional[str] = None
    custom_fields: Dict[str, Any] = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# JSON Schema export (for frontend type generation)
# ---------------------------------------------------------------------------

def export_json_schemas() -> Dict[str, Any]:
    """Export Pydantic JSON schemas for frontend code generation."""
    return {
        "UnifiedProduct": UnifiedProduct.model_json_schema(),
        "UnifiedOrder": UnifiedOrder.model_json_schema(),
        "UnifiedInventoryUpdate": UnifiedInventoryUpdate.model_json_schema(),
        "UnifiedFulfillment": UnifiedFulfillment.model_json_schema(),
        "SyncJobResponse": SyncJobResponse.model_json_schema(),
        "ChannelConfig": ChannelConfig.model_json_schema(),
    }
