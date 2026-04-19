"""
seed_demo.py — Comprehensive demo seed for EcomNexus OMS
=========================================================

DEMO CREDENTIALS
----------------
Tenant slug  : unicom
Admin URL    : http://localhost:8000/admin/

Users (all password: Test1234!)
  owner@unicom.test       — OWNER
  admin@unicom.test       — SUPER_ADMIN
  ops@unicom.test         — OPS_MANAGER
  warehouse@unicom.test   — WAREHOUSE_OPERATOR
  csr@unicom.test         — CSR
  finance@unicom.test     — FINANCE_MANAGER
  marketing@unicom.test   — MARKETING
  itadmin@unicom.test     — IT_ADMIN
  readonly@unicom.test    — READ_ONLY

Run:
  python manage.py seed_demo --tenant=unicom
  python manage.py seed_demo --tenant=unicom --flush   (wipe first)
"""

import hashlib
import random
import secrets
import string
import uuid
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone


# ─── helpers ─────────────────────────────────────────────────────────────────

def _rand_awb(prefix="AWB"):
    return f"{prefix}{''.join(random.choices(string.digits, k=12))}"


def _rand_phone():
    return f"+91{''.join(random.choices(string.digits, k=10))}"


def _days_ago(n):
    return timezone.now() - timedelta(days=n)


def _hours_ago(n):
    return timezone.now() - timedelta(hours=n)


def _hours_from_now(n):
    return timezone.now() + timedelta(hours=n)


CITIES = [
    {"city": "Mumbai",    "state": "Maharashtra",  "pincode": "400001", "state_code": "MH"},
    {"city": "Delhi",     "state": "Delhi",         "pincode": "110001", "state_code": "DL"},
    {"city": "Bangalore", "state": "Karnataka",     "pincode": "560001", "state_code": "KA"},
    {"city": "Hyderabad", "state": "Telangana",     "pincode": "500001", "state_code": "TS"},
    {"city": "Chennai",   "state": "Tamil Nadu",    "pincode": "600001", "state_code": "TN"},
]

CHANNELS = ["WEBSITE", "AMAZON", "FLIPKART", "APP", "WHATSAPP", "B2B_PORTAL", "MANUAL"]
PAYMENT_METHODS = ["COD", "UPI", "CARD", "NET_BANKING", "WALLET", "PREPAID"]


class Command(BaseCommand):
    help = "Seed the database with comprehensive demo data for UniCom Nexus tenant"

    def add_arguments(self, parser):
        parser.add_argument("--tenant", required=True, help="Tenant slug (e.g. unicom)")
        parser.add_argument("--flush",  action="store_true", help="Delete all existing tenant data first")

    # ── main handle ──────────────────────────────────────────────────────────

    def handle(self, *args, **options):
        slug   = options["tenant"]
        flush  = options["flush"]

        self.stdout.write(self.style.MIGRATE_HEADING(f"\n{'='*60}"))
        self.stdout.write(self.style.MIGRATE_HEADING("  EcomNexus Demo Seed Data"))
        self.stdout.write(self.style.MIGRATE_HEADING(f"{'='*60}\n"))

        # ── imports (done here to avoid circular import at module load) ──────
        from apps.nexus_core.models import (
            Tenant, Domain, User, AuditLog, ApiKey,
            WebhookEndpoint, WebhookDeliveryLog, WorkflowRule,
        )

        # ── get or create tenant ─────────────────────────────────────────────
        tenant, created = Tenant.objects.get_or_create(
            schema_name=slug,
            defaults={
                "name": "UniCom Nexus",
                "currency": "INR",
                "timezone": "Asia/Kolkata",
                "plan": "ENTERPRISE",
                "region": "INDIA",
                "is_active": True,
                "max_users": 100,
                "max_skus": 5000,
                "max_orders_per_month": 50000,
            },
        )
        if created:
            self.stdout.write(self.style.SUCCESS(f"  Created tenant: {tenant.name}"))
        else:
            self.stdout.write(f"  Using existing tenant: {tenant.name}")

        # Ensure domain exists
        Domain.objects.get_or_create(domain=f"{slug}.localhost", tenant=tenant, defaults={"is_primary": True})

        if flush:
            self._flush(tenant)

        # ── counters for summary ─────────────────────────────────────────────
        self.counts = {}

        # ── seed each section ────────────────────────────────────────────────
        users        = self._seed_users(tenant)
        categories   = self._seed_categories(tenant, users)
        products, variants = self._seed_products(tenant, users, categories)
        warehouses   = self._seed_warehouses(tenant, users)
        self._seed_stock(tenant, users, products, variants, warehouses)
        customers    = self._seed_customers(tenant, users)
        orders, line_items = self._seed_orders(tenant, users, customers, products, variants, warehouses)
        self._seed_pick_tasks(tenant, users, orders)
        returns      = self._seed_returns(tenant, users, orders, customers, line_items)
        self._seed_loyalty(tenant, users, customers, orders)
        self._seed_campaigns(tenant, users)
        self._seed_automation_flow(tenant, users)
        vendors      = self._seed_vendors(tenant, users)
        self._seed_purchase_orders(tenant, users, vendors, products, variants)
        self._seed_workflow_rules(tenant, users)
        self._seed_api_keys(tenant, users)
        self._seed_webhooks(tenant, users)
        self._seed_audit_logs(tenant, users, orders)
        self._seed_shipments(tenant, users, orders)
        self._seed_ndrs(tenant, users, orders)
        self._seed_report_templates(tenant, users)
        self._seed_tax_rules(tenant, users)
        self._seed_notification_templates(tenant, users)
        self._seed_tickets(tenant, users, orders)
        self._seed_coupons(tenant, users)

        self._print_summary()

    # ─────────────────────────────────────────────────────────────────────────
    # FLUSH
    # ─────────────────────────────────────────────────────────────────────────

    def _flush(self, tenant):
        self.stdout.write(self.style.WARNING("  Flushing existing tenant data…"))
        from apps.nexus_core.models import (
            User, ApiKey, WebhookEndpoint, WebhookDeliveryLog,
            WorkflowRule, WorkflowRuleVersion,
        )
        from apps.nexus_products.models import ProductCategory, Product, ProductVariant
        from apps.nexus_customers.models import Customer
        from apps.nexus_orders.models import Order, OrderLineItem, OrderStatusHistory
        from apps.nexus_inventory.models import StockBalance, StockLedger
        from apps.nexus_wms.models import Warehouse, WarehouseZone, BinLocation, PickTask
        from apps.nexus_logistics.models import Carrier, Shipment, ShipmentEvent, NDR
        from apps.nexus_returns.models import Return
        from apps.nexus_engagement.models import LoyaltyProgram, CustomerLoyalty, Campaign, AutomationFlow
        from apps.nexus_vendors.models import Vendor, PurchaseOrder, GRN
        from apps.nexus_finance.models import TaxRule, ReportTemplate
        from apps.nexus_notifications.models import NotificationTemplate
        from apps.nexus_tickets.models import Ticket

        models_to_flush = [
            Ticket, NotificationTemplate, ReportTemplate, TaxRule,
            NDR, ShipmentEvent, Shipment, Carrier,
            Return, PickTask, BinLocation, WarehouseZone, Warehouse,
            GRN, PurchaseOrder, Vendor,
            AutomationFlow, Campaign, CustomerLoyalty, LoyaltyProgram,
            OrderStatusHistory, OrderLineItem, Order, Customer,
            StockLedger, StockBalance,
            ProductVariant, Product, ProductCategory,
            WorkflowRuleVersion, WorkflowRule,
            WebhookDeliveryLog, WebhookEndpoint, ApiKey,
            User,
        ]
        for m in models_to_flush:
            try:
                deleted, _ = m.objects.filter(tenant=tenant).delete()
                if deleted:
                    self.stdout.write(f"    Deleted {deleted} {m.__name__} rows")
            except Exception:
                pass
        self.stdout.write(self.style.SUCCESS("  Flush complete.\n"))

    # ─────────────────────────────────────────────────────────────────────────
    # USERS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_users(self, tenant):
        from apps.nexus_core.models import User

        role_map = {
            "owner@unicom.test":     ("OWNER",               "Vikram",    "Mehta"),
            "admin@unicom.test":     ("SUPER_ADMIN",          "Priya",     "Sharma"),
            "ops@unicom.test":       ("OPS_MANAGER",          "Rahul",     "Gupta"),
            "warehouse@unicom.test": ("WAREHOUSE_OPERATOR",   "Suresh",    "Kumar"),
            "csr@unicom.test":       ("CSR",                  "Anjali",    "Singh"),
            "finance@unicom.test":   ("FINANCE_MANAGER",      "Deepak",    "Joshi"),
            "marketing@unicom.test": ("MARKETING",            "Nisha",     "Patel"),
            "itadmin@unicom.test":   ("IT_ADMIN",             "Arjun",     "Nair"),
            "readonly@unicom.test":  ("READ_ONLY",            "Kavita",    "Rao"),
        }

        users = {}
        count = 0
        for email, (role, first, last) in role_map.items():
            u, created = User.objects.get_or_create(
                email=email,
                defaults={
                    "tenant": tenant,
                    "role": role,
                    "first_name": first,
                    "last_name": last,
                    "is_active": True,
                    "status": "ACTIVE",
                },
            )
            if created:
                u.set_password("Test1234!")
                u.save()
                count += 1
            users[role] = u

        self.counts["Users"] = count
        return users

    # ─────────────────────────────────────────────────────────────────────────
    # PRODUCT CATEGORIES
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_categories(self, tenant, users):
        from apps.nexus_products.models import ProductCategory

        owner = users.get("OWNER")
        cats = {}
        count = 0

        # Parent categories
        for name, slug in [("Footwear", "footwear"), ("Apparel", "apparel"), ("Electronics", "electronics")]:
            c, created = ProductCategory.objects.get_or_create(
                tenant=tenant, slug=slug,
                defaults={"name": name, "parent": None, "created_by": owner},
            )
            cats[name] = c
            if created:
                count += 1

        # Children
        children = [
            ("Running Shoes", "running-shoes",  "Footwear"),
            ("T-Shirts",      "t-shirts",        "Apparel"),
            ("Accessories",   "accessories-elec","Electronics"),
        ]
        for name, slug, parent_name in children:
            c, created = ProductCategory.objects.get_or_create(
                tenant=tenant, slug=slug,
                defaults={"name": name, "parent": cats[parent_name], "created_by": owner},
            )
            cats[name] = c
            if created:
                count += 1

        self.counts["ProductCategories"] = count
        return cats

    # ─────────────────────────────────────────────────────────────────────────
    # PRODUCTS + VARIANTS (15 products)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_products(self, tenant, users, categories):
        from apps.nexus_products.models import Product, ProductVariant

        owner = users.get("OWNER")

        PRODUCT_DEFS = [
            # Footwear — Running Shoes
            {"sku": "RUN-001", "name": "AeroStride Pro Runner", "cat": "Running Shoes",
             "hsn": "64041190", "status": "ACTIVE", "brand": "AeroStride",
             "variants": [
                 {"sku": "RUN-001-BK-40", "attrs": {"color": "Black", "size": "40"}, "price": 249900, "cost": 149900},
                 {"sku": "RUN-001-BK-42", "attrs": {"color": "Black", "size": "42"}, "price": 249900, "cost": 149900},
                 {"sku": "RUN-001-WH-41", "attrs": {"color": "White", "size": "41"}, "price": 269900, "cost": 159900},
             ]},
            {"sku": "RUN-002", "name": "TrailBlaze X2 Shoe", "cat": "Running Shoes",
             "hsn": "64041190", "status": "ACTIVE", "brand": "TrailBlaze",
             "variants": [
                 {"sku": "RUN-002-GR-41", "attrs": {"color": "Grey", "size": "41"}, "price": 199900, "cost": 119900},
                 {"sku": "RUN-002-GR-43", "attrs": {"color": "Grey", "size": "43"}, "price": 199900, "cost": 119900},
             ]},
            {"sku": "RUN-003", "name": "SpeedFlex Lite Runner", "cat": "Running Shoes",
             "hsn": "64041190", "status": "ACTIVE", "brand": "SpeedFlex",
             "variants": [
                 {"sku": "RUN-003-BL-40", "attrs": {"color": "Blue", "size": "40"}, "price": 179900, "cost": 99900},
                 {"sku": "RUN-003-BL-42", "attrs": {"color": "Blue", "size": "42"}, "price": 179900, "cost": 99900},
                 {"sku": "RUN-003-RD-41", "attrs": {"color": "Red", "size": "41"},  "price": 189900, "cost": 109900},
             ]},
            {"sku": "RUN-004", "name": "CloudStep Marathon", "cat": "Running Shoes",
             "hsn": "64041190", "status": "DRAFT", "brand": "CloudStep",
             "variants": [
                 {"sku": "RUN-004-BK-42", "attrs": {"color": "Black", "size": "42"}, "price": 299900, "cost": 179900},
                 {"sku": "RUN-004-WH-43", "attrs": {"color": "White", "size": "43"}, "price": 299900, "cost": 179900},
             ]},
            {"sku": "RUN-005", "name": "GripMaster Trail Boot", "cat": "Running Shoes",
             "hsn": "64041190", "status": "ARCHIVED", "brand": "GripMaster",
             "variants": [
                 {"sku": "RUN-005-BK-41", "attrs": {"color": "Black", "size": "41"}, "price": 349900, "cost": 199900},
             ]},
            # Apparel — T-Shirts
            {"sku": "TEE-001", "name": "CoreDry Performance Tee", "cat": "T-Shirts",
             "hsn": "61099090", "status": "ACTIVE", "brand": "CoreDry",
             "variants": [
                 {"sku": "TEE-001-WH-S",  "attrs": {"color": "White", "size": "S"},  "price": 79900, "cost": 39900},
                 {"sku": "TEE-001-WH-M",  "attrs": {"color": "White", "size": "M"},  "price": 79900, "cost": 39900},
                 {"sku": "TEE-001-BK-L",  "attrs": {"color": "Black", "size": "L"},  "price": 79900, "cost": 39900},
                 {"sku": "TEE-001-BK-XL", "attrs": {"color": "Black", "size": "XL"}, "price": 89900, "cost": 44900},
             ]},
            {"sku": "TEE-002", "name": "UrbanFlex Graphic Tee", "cat": "T-Shirts",
             "hsn": "61099090", "status": "ACTIVE", "brand": "UrbanFlex",
             "variants": [
                 {"sku": "TEE-002-GR-M",  "attrs": {"color": "Green", "size": "M"},  "price": 89900, "cost": 44900},
                 {"sku": "TEE-002-GR-L",  "attrs": {"color": "Green", "size": "L"},  "price": 89900, "cost": 44900},
                 {"sku": "TEE-002-NV-XL", "attrs": {"color": "Navy",  "size": "XL"}, "price": 94900, "cost": 49900},
             ]},
            {"sku": "TEE-003", "name": "PremiumCotton Classic Tee", "cat": "T-Shirts",
             "hsn": "61099090", "status": "ACTIVE", "brand": "PremiumCotton",
             "variants": [
                 {"sku": "TEE-003-WH-S", "attrs": {"color": "White", "size": "S"}, "price": 119900, "cost": 59900},
                 {"sku": "TEE-003-WH-M", "attrs": {"color": "White", "size": "M"}, "price": 119900, "cost": 59900},
             ]},
            {"sku": "TEE-004", "name": "EcoWear Bamboo Tee", "cat": "T-Shirts",
             "hsn": "61099090", "status": "OUT_OF_STOCK", "brand": "EcoWear",
             "variants": [
                 {"sku": "TEE-004-GY-M", "attrs": {"color": "Grey", "size": "M"}, "price": 149900, "cost": 74900},
                 {"sku": "TEE-004-GY-L", "attrs": {"color": "Grey", "size": "L"}, "price": 149900, "cost": 74900},
             ]},
            {"sku": "TEE-005", "name": "SportVibe Polo Shirt", "cat": "T-Shirts",
             "hsn": "61099090", "status": "ACTIVE", "brand": "SportVibe",
             "variants": [
                 {"sku": "TEE-005-WH-M",  "attrs": {"color": "White", "size": "M"},  "price": 169900, "cost": 84900},
                 {"sku": "TEE-005-BL-L",  "attrs": {"color": "Blue",  "size": "L"},  "price": 169900, "cost": 84900},
                 {"sku": "TEE-005-BL-XL", "attrs": {"color": "Blue",  "size": "XL"}, "price": 179900, "cost": 89900},
             ]},
            # Electronics — Accessories
            {"sku": "EAC-001", "name": "SnapCharge 20W USB-C Adapter", "cat": "Accessories",
             "hsn": "85044090", "status": "ACTIVE", "brand": "SnapCharge",
             "variants": [
                 {"sku": "EAC-001-WH", "attrs": {"color": "White"}, "price": 149900, "cost": 74900},
                 {"sku": "EAC-001-BK", "attrs": {"color": "Black"}, "price": 149900, "cost": 74900},
             ]},
            {"sku": "EAC-002", "name": "SoundSphere TWS Earbuds", "cat": "Accessories",
             "hsn": "85183000", "status": "ACTIVE", "brand": "SoundSphere",
             "variants": [
                 {"sku": "EAC-002-BK", "attrs": {"color": "Black"}, "price": 299900, "cost": 149900},
                 {"sku": "EAC-002-WH", "attrs": {"color": "White"}, "price": 299900, "cost": 149900},
                 {"sku": "EAC-002-RD", "attrs": {"color": "Red"},   "price": 319900, "cost": 159900},
             ]},
            {"sku": "EAC-003", "name": "PowerVault 10000mAh Bank", "cat": "Accessories",
             "hsn": "85076000", "status": "ACTIVE", "brand": "PowerVault",
             "variants": [
                 {"sku": "EAC-003-BK", "attrs": {"color": "Black"}, "price": 249900, "cost": 124900},
                 {"sku": "EAC-003-WH", "attrs": {"color": "White"}, "price": 249900, "cost": 124900},
             ]},
            {"sku": "EAC-004", "name": "TechShield Tempered Glass", "cat": "Accessories",
             "hsn": "70071100", "status": "ACTIVE", "brand": "TechShield",
             "variants": [
                 {"sku": "EAC-004-CL", "attrs": {"type": "Clear"},       "price": 49900, "cost": 19900},
                 {"sku": "EAC-004-PV", "attrs": {"type": "PrivacyGuard"},"price": 74900, "cost": 29900},
             ]},
            {"sku": "EAC-005", "name": "FlexGrip Phone Stand", "cat": "Accessories",
             "hsn": "39269099", "status": "ACTIVE", "brand": "FlexGrip",
             "variants": [
                 {"sku": "EAC-005-BK", "attrs": {"color": "Black"}, "price": 39900, "cost": 14900},
                 {"sku": "EAC-005-WH", "attrs": {"color": "White"}, "price": 39900, "cost": 14900},
                 {"sku": "EAC-005-BL", "attrs": {"color": "Blue"},  "price": 44900, "cost": 17900},
             ]},
        ]

        products  = {}
        variants  = {}
        p_count   = 0
        v_count   = 0

        for pdef in PRODUCT_DEFS:
            cat = categories.get(pdef["cat"])
            prod, created = Product.objects.get_or_create(
                tenant=tenant, sku=pdef["sku"],
                defaults={
                    "name": pdef["name"],
                    "category": cat,
                    "hsn_code": pdef["hsn"],
                    "status": pdef["status"],
                    "brand": pdef["brand"],
                    "weight": round(random.uniform(0.2, 2.0), 2),
                    "created_by": owner,
                },
            )
            if created:
                p_count += 1
            products[pdef["sku"]] = prod

            for vdef in pdef["variants"]:
                v, vcreated = ProductVariant.objects.get_or_create(
                    tenant=tenant, sku=vdef["sku"],
                    defaults={
                        "product": prod,
                        "attributes_json": vdef["attrs"],
                        "price": vdef["price"],
                        "compare_price": int(vdef["price"] * 1.2),
                        "cost_price": vdef["cost"],
                        "stock_status": "IN_STOCK" if pdef["status"] == "ACTIVE" else "OUT_OF_STOCK",
                        "created_by": owner,
                    },
                )
                if vcreated:
                    v_count += 1
                variants[vdef["sku"]] = v

        self.counts["Products"]        = p_count
        self.counts["ProductVariants"] = v_count

        owner = users.get("OWNER")
        return products, variants

    # ─────────────────────────────────────────────────────────────────────────
    # WAREHOUSES + ZONES + BINS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_warehouses(self, tenant, users):
        from apps.nexus_wms.models import Warehouse, WarehouseZone, BinLocation

        owner = users.get("OWNER")

        WH_DEFS = [
            {"code": "MUM-MAIN",  "name": "Mumbai Main",      "lat": 19.0760, "lng": 72.8777, "address": "Andheri East, Mumbai 400059"},
            {"code": "DEL-SAT",   "name": "Delhi Satellite",  "lat": 28.7041, "lng": 77.1025, "address": "Okhla Phase II, New Delhi 110020"},
        ]
        ZONE_TYPES = ["RECEIVE", "STORAGE", "DISPATCH"]

        warehouses = {}
        wh_count   = 0
        zone_count = 0
        bin_count  = 0

        for wdef in WH_DEFS:
            wh, created = Warehouse.objects.get_or_create(
                tenant=tenant, code=wdef["code"],
                defaults={
                    "name": wdef["name"], "lat": wdef["lat"], "lng": wdef["lng"],
                    "address": wdef["address"], "is_active": True, "created_by": owner,
                },
            )
            if created:
                wh_count += 1
            warehouses[wdef["code"]] = wh

            for ztype in ZONE_TYPES:
                zone_name = f"{ztype.title()} Zone"
                zone, zcreated = WarehouseZone.objects.get_or_create(
                    tenant=tenant, warehouse=wdef["code"], name=zone_name,
                    defaults={"zone_type": ztype, "is_active": True, "created_by": owner},
                )
                if zcreated:
                    zone_count += 1

                # 20 bins per zone
                for i in range(1, 21):
                    row   = chr(64 + ((i - 1) // 5) + 1)  # A, B, C, D
                    shelf = str(((i - 1) % 5) + 1)
                    pos_n = random.randint(1, 4)
                    pos   = str(pos_n)
                    code  = f"{wdef['code'][:3]}-{ztype[:3]}-{row}{shelf}-{pos_n:02d}"
                    _, bcreated = BinLocation.objects.get_or_create(
                        tenant=tenant, zone=zone, code=code,
                        defaults={
                            "row": row, "shelf": shelf, "position": pos,
                            "max_capacity_units": 100, "created_by": owner,
                        },
                    )
                    if bcreated:
                        bin_count += 1

        self.counts["Warehouses"]     = wh_count
        self.counts["WarehouseZones"] = zone_count
        self.counts["BinLocations"]   = bin_count
        return warehouses

    # ─────────────────────────────────────────────────────────────────────────
    # STOCK BALANCES
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_stock(self, tenant, users, products, variants, warehouses):
        from apps.nexus_inventory.models import StockBalance

        owner   = users.get("OWNER")
        wh_ids  = list(warehouses.keys())
        count   = 0

        active_variants = [v for v in variants.values() if v.stock_status == "IN_STOCK"]

        for v in active_variants:
            for wh_code in wh_ids:
                # Create some low-stock situations
                if random.random() < 0.15:
                    qty = random.randint(1, 9)
                else:
                    qty = random.randint(30, 300)

                _, created = StockBalance.objects.get_or_create(
                    tenant=tenant, product=v.product, variant=v, warehouse_id=wh_code,
                    defaults={
                        "qty_on_hand": qty,
                        "qty_reserved": max(0, qty - random.randint(0, min(5, qty))),
                        "qty_incoming": random.randint(0, 50),
                        "qty_quarantine": random.randint(0, 3),
                        "created_by": owner,
                    },
                )
                if created:
                    count += 1

        self.counts["StockBalances"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # CUSTOMERS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_customers(self, tenant, users):
        from apps.nexus_customers.models import Customer, CustomerAddress

        owner = users.get("OWNER")

        CUST_DEFS = [
            {"name": "Aryan Kapoor",    "phone": "+919876543201", "email": "aryan.k@email.com",   **CITIES[0]},
            {"name": "Meera Reddy",     "phone": "+919876543202", "email": "meera.r@email.com",   **CITIES[1]},
            {"name": "Sameer Iyer",     "phone": "+919876543203", "email": "sameer.i@email.com",  **CITIES[2]},
            {"name": "Pooja Verma",     "phone": "+919876543204", "email": "pooja.v@email.com",   **CITIES[3]},
            {"name": "Kiran Nambiar",   "phone": "+919876543205", "email": "kiran.n@email.com",   **CITIES[4]},
        ]

        customers = []
        count     = 0

        for cdef in CUST_DEFS:
            cust, created = Customer.objects.get_or_create(
                tenant=tenant, phone=cdef["phone"],
                defaults={
                    "name": cdef["name"], "email": cdef["email"],
                    "rfm_segment": random.choice(["CHAMPION", "LOYAL", "POTENTIAL", "NEW"]),
                    "lifetime_value": random.randint(50000, 2000000),
                    "source_channel": random.choice(["WEBSITE", "APP", "WHATSAPP"]),
                    "created_by": owner,
                },
            )
            if created:
                count += 1
                CustomerAddress.objects.get_or_create(
                    tenant=tenant, customer=cust,
                    line1=f"{random.randint(1,999)} Test Street",
                    defaults={
                        "city": cdef["city"], "state": cdef["state"],
                        "pincode": cdef["pincode"], "is_default": True,
                        "label": "HOME", "created_by": owner,
                    },
                )
            customers.append(cust)

        self.counts["Customers"] = count
        return customers

    # ─────────────────────────────────────────────────────────────────────────
    # ORDERS (100 across all 16 statuses)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_orders(self, tenant, users, customers, products, variants, warehouses):
        from apps.nexus_orders.models import Order, OrderLineItem, OrderStatusHistory, OrderStatus

        ops     = users.get("OPS_MANAGER")
        wh_list = list(warehouses.keys())

        # Distribution: spec says 20 DELIVERED, 10 SHIPPED, 10 IN_LOGISTICS, 5 OUT_FOR_DELIVERY,
        # 15 PROCESSING, 5 PACKED, 5 CONFIRMED, 5 PENDING_PAYMENT, 5 ON_HOLD,
        # 5 UNDER_REVIEW, 5 CANCELLED, 5 RTO_INITIATED, 5 RTO_IN_TRANSIT, remaining fill with others
        status_dist = {
            "DELIVERED":         20,
            "SHIPPED":           10,
            "IN_LOGISTICS":      10,
            "OUT_FOR_DELIVERY":   5,
            "PROCESSING":        15,
            "PACKED":             5,
            "CONFIRMED":          5,
            "PENDING_PAYMENT":    5,
            "ON_HOLD":            5,
            "UNDER_REVIEW":       5,
            "CANCELLED":          5,
            "RTO_INITIATED":      5,
            "RTO_IN_TRANSIT":     3,
            "RTO_DELIVERED":      1,
            "LOST_IN_TRANSIT":    1,
            "RETURN_INITIATED":   1,  # we'll map this to UNDER_REVIEW in order status
        }

        # Build flat list of statuses
        status_list = []
        for status, qty in status_dist.items():
            actual_status = status if status != "RETURN_INITIATED" else "UNDER_REVIEW"
            status_list.extend([actual_status] * qty)

        # Keep reference to active variants for line items
        active_v = [v for v in variants.values() if v.stock_status == "IN_STOCK"]
        if not active_v:
            active_v = list(variants.values())[:5]

        orders     = []
        line_items = []
        count      = 0
        li_count   = 0

        # Assign orders to customers, distributing evenly (3-8 each)
        customer_order_map = {c.id: [] for c in customers}

        for idx, status in enumerate(status_list):
            cust = customers[idx % len(customers)]
            city = next((c for c in CITIES if c["city"] in cust.name or True), CITIES[idx % len(CITIES)])
            city = CITIES[idx % len(CITIES)]

            channel      = random.choice(CHANNELS)
            pay_method   = random.choice(PAYMENT_METHODS)
            is_cod       = pay_method == "COD"
            pay_status   = "PAID" if not is_cod and status not in ("PENDING_PAYMENT", "CANCELLED") else \
                           "UNPAID" if status == "PENDING_PAYMENT" else \
                           "REFUNDED" if status == "CANCELLED" else "UNPAID"

            # Pick 1-3 variants
            num_items  = random.randint(1, 3)
            order_variants = random.sample(active_v, min(num_items, len(active_v)))

            subtotal   = sum(v.price * random.randint(1, 2) for v in order_variants)
            shipping   = random.choice([0, 4900, 9900])
            tax        = int(subtotal * 0.18)
            cod_charge = 2900 if is_cod else 0
            grand_total = subtotal + shipping + tax + cod_charge

            days_back  = random.randint(1, 90)
            confirmed_at = _days_ago(days_back)

            # SLA deadlines
            sla_ship = None
            if status in ("CONFIRMED", "PROCESSING", "ON_HOLD", "UNDER_REVIEW"):
                # Some already breached, some approaching
                if idx < 5:   # breached
                    sla_ship = _hours_ago(random.randint(1, 48))
                elif idx < 10:  # approaching
                    sla_ship = _hours_from_now(random.randint(1, 2))
                else:
                    sla_ship = _hours_from_now(random.randint(3, 72))

            wh_id = random.choice(wh_list)

            order, created = Order.objects.get_or_create(
                tenant=tenant,
                order_number=f"NXS-2026-{100001 + idx:06d}",
                defaults={
                    "channel": channel,
                    "fulfilment_type": "SELF_SHIP",
                    "customer": cust,
                    "shipping_address": {
                        "name": cust.name,
                        "line1": f"{random.randint(1,999)} Demo Street",
                        "city": city["city"],
                        "state": city["state"],
                        "pincode": city["pincode"],
                        "phone": cust.phone,
                        "country": "IN",
                    },
                    "status": status,
                    "payment_method": pay_method,
                    "payment_status": pay_status,
                    "is_cod": is_cod,
                    "subtotal_paise": subtotal,
                    "shipping_paise": shipping,
                    "tax_paise": tax,
                    "cod_charge_paise": cod_charge,
                    "grand_total_paise": grand_total,
                    "currency": "INR",
                    "warehouse_id": uuid.uuid4(),
                    "seller_state_code": "MH",
                    "buyer_state_code": city["state_code"],
                    "is_interstate": city["state_code"] != "MH",
                    "confirmed_at": confirmed_at if status != "PENDING_PAYMENT" else None,
                    "packed_at": confirmed_at + timedelta(hours=2) if status in ("PACKED", "SHIPPED", "IN_LOGISTICS", "OUT_FOR_DELIVERY", "DELIVERED", "RTO_INITIATED", "RTO_IN_TRANSIT", "RTO_DELIVERED", "LOST_IN_TRANSIT") else None,
                    "dispatched_at": confirmed_at + timedelta(hours=6) if status in ("SHIPPED", "IN_LOGISTICS", "OUT_FOR_DELIVERY", "DELIVERED") else None,
                    "delivered_at": confirmed_at + timedelta(hours=30) if status == "DELIVERED" else None,
                    "sla_ship_deadline": sla_ship,
                    "sla_deliver_deadline": (sla_ship + timedelta(days=3)) if sla_ship else None,
                    "cancellation_reason": "CUSTOMER_REQUEST" if status == "CANCELLED" else "",
                    "cancelled_at": confirmed_at + timedelta(hours=1) if status == "CANCELLED" else None,
                    "created_by": ops,
                    "priority": random.choice(["NORMAL", "NORMAL", "HIGH", "LOW"]),
                },
            )

            if created:
                count += 1

                # Add line items
                for v in order_variants:
                    qty = random.randint(1, 2)
                    unit_price = v.price
                    li = OrderLineItem.objects.create(
                        tenant=tenant,
                        order=order,
                        product=v.product,
                        variant=v,
                        sku=v.sku,
                        product_name=v.product.name,
                        variant_name=str(v.attributes_json),
                        hsn_code=v.product.hsn_code,
                        quantity=qty,
                        unit_price_paise=unit_price,
                        line_total_paise=unit_price * qty,
                        cost_price_paise=v.cost_price or 0,
                        created_by=ops,
                    )
                    line_items.append(li)
                    li_count += 1

                # Status history entry
                OrderStatusHistory.objects.create(
                    tenant=tenant,
                    order=order,
                    from_status="",
                    to_status=status,
                    changed_by=ops,
                    reason="Seed data",
                    created_by=ops,
                )

            customer_order_map[cust.id].append(order)
            orders.append(order)

        self.counts["Orders"]         = count
        self.counts["OrderLineItems"] = li_count
        return orders, line_items

    # ─────────────────────────────────────────────────────────────────────────
    # PICK TASKS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_pick_tasks(self, tenant, users, orders):
        from apps.nexus_wms.models import PickTask

        wh_user   = users.get("WAREHOUSE_OPERATOR")
        pick_orders = [o for o in orders if o.status in ("PROCESSING", "PACKED")]
        count      = 0
        task_types = ["SINGLE", "BATCH", "ZONE"]

        for i, order in enumerate(pick_orders[:20]):
            _, created = PickTask.objects.get_or_create(
                tenant=tenant, order_id=order.id,
                defaults={
                    "operator": wh_user,
                    "status": random.choice(["ASSIGNED", "IN_PROGRESS"]),
                    "task_type": task_types[i % 3],
                    "pick_priority": random.choice(["NORMAL", "HIGH"]),
                    "pick_list": [],
                    "total_items": random.randint(1, 5),
                    "items_picked": 0,
                    "created_by": wh_user,
                },
            )
            if created:
                count += 1

        self.counts["PickTasks"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # RETURNS  (10 across stages)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_returns(self, tenant, users, orders, customers, line_items):
        from apps.nexus_returns.models import Return, ReturnLineItem

        csr   = users.get("CSR")
        wh    = users.get("WAREHOUSE_OPERATOR")

        # Use delivered orders for returns
        delivered = [o for o in orders if o.status == "DELIVERED"][:10]

        RETURN_STAGES = [
            ("REQUESTED",    None),
            ("REQUESTED",    None),
            ("REQUESTED",    None),
            ("APPROVED",     None),
            ("APPROVED",     None),
            ("RECEIVED",     None),
            ("RECEIVED",     None),
            ("QC_IN_PROGRESS", None),
            ("QC_PASSED",    "A"),
            ("REFUNDED",     "B"),
        ]

        returns = []
        count   = 0

        for i, (ret_status, grade) in enumerate(RETURN_STAGES):
            if i >= len(delivered):
                break
            order = delivered[i]

            # find a line item for this order
            order_lis = [li for li in line_items if li.order_id == order.id]
            if not order_lis:
                continue

            ret, created = Return.objects.get_or_create(
                tenant=tenant, order=order,
                defaults={
                    "customer": order.customer,
                    "reason": random.choice(["DAMAGED", "WRONG_PRODUCT", "SIZE_FIT", "QUALITY"]),
                    "status": ret_status,
                    "ai_verdict": "APPROVE" if ret_status not in ("REQUESTED",) else "",
                    "ai_confidence": random.randint(70, 95),
                    "approved_by": csr if ret_status not in ("REQUESTED",) else None,
                    "refund_amount_paise": order.grand_total_paise if ret_status == "REFUNDED" else 0,
                    "qc_result": "PASS" if grade else "",
                    "qc_grade": grade or "",
                    "qc_completed_by": wh if grade else None,
                    "created_by": csr,
                },
            )
            if created:
                count += 1
                # Add line items
                ReturnLineItem.objects.create(
                    tenant=tenant,
                    return_request=ret,
                    order_line_item=order_lis[0],
                    quantity=1,
                    created_by=csr,
                )
            returns.append(ret)

        self.counts["Returns"] = count
        return returns

    # ─────────────────────────────────────────────────────────────────────────
    # LOYALTY
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_loyalty(self, tenant, users, customers, orders):
        from apps.nexus_engagement.models import LoyaltyProgram, CustomerLoyalty, LoyaltyTransaction

        owner = users.get("OWNER")

        prog, _ = LoyaltyProgram.objects.get_or_create(
            tenant=tenant,
            defaults={
                "name": "UniCom Rewards",
                "points_per_100_rupees": 1,
                "redemption_rate_paise_per_point": 100,
                "tiers_json": [
                    {"name": "Bronze",   "min_points": 0,    "benefits": "5% extra discount"},
                    {"name": "Silver",   "min_points": 500,  "benefits": "10% extra + free shipping"},
                    {"name": "Gold",     "min_points": 2000, "benefits": "15% extra + priority support"},
                    {"name": "Platinum", "min_points": 5000, "benefits": "20% extra + dedicated CSR"},
                ],
                "is_active": True,
                "created_by": owner,
            },
        )

        count = 0
        for i, cust in enumerate(customers):
            pts = random.randint(100, 6000)
            tier = "Bronze"
            if pts >= 5000:
                tier = "Platinum"
            elif pts >= 2000:
                tier = "Gold"
            elif pts >= 500:
                tier = "Silver"

            cl, created = CustomerLoyalty.objects.get_or_create(
                tenant=tenant, customer=cust,
                defaults={
                    "program": prog,
                    "points_balance": pts,
                    "tier": tier,
                    "lifetime_points": pts + random.randint(0, 500),
                    "created_by": owner,
                },
            )
            if created:
                count += 1
                LoyaltyTransaction.objects.create(
                    tenant=tenant, customer=cust,
                    points=pts, type="EARN",
                    reference=f"Seed initial points", created_by=owner,
                )

        self.counts["LoyaltyPrograms"]  = 1
        self.counts["CustomerLoyalty"]  = count

    # ─────────────────────────────────────────────────────────────────────────
    # CAMPAIGNS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_campaigns(self, tenant, users):
        from apps.nexus_engagement.models import Campaign

        mkt   = users.get("MARKETING")
        count = 0

        CAMPS = [
            {
                "name": "Summer Sale Email Blast",
                "channel": "EMAIL",
                "status": "SENT",
                "subject": "Exclusive Summer Sale — Up to 40% Off!",
                "message_template": "Hi {{customer.name}}, Shop now and save big!",
                "sent_count": 5000,
                "open_count": 1600,   # 32% open rate
                "click_count": 320,
                "conversion_count": 64,
                "revenue_attributed_paise": 6400000,
            },
            {
                "name": "Monsoon SMS Campaign",
                "channel": "SMS",
                "status": "SENDING",   # spec calls this "RUNNING" — model value is SENDING
                "subject": "",
                "message_template": "Monsoon Special: Free shipping on orders above ₹999. Shop now!",
                "sent_count": 2500,
                "open_count": 0,
                "click_count": 0,
                "conversion_count": 0,
                "revenue_attributed_paise": 0,
            },
        ]

        for cdef in CAMPS:
            c, created = Campaign.objects.get_or_create(
                tenant=tenant, name=cdef["name"],
                defaults={
                    "channel": cdef["channel"],
                    "status": cdef["status"],
                    "subject": cdef["subject"],
                    "message_template": cdef["message_template"],
                    "sent_count": cdef["sent_count"],
                    "open_count": cdef["open_count"],
                    "click_count": cdef["click_count"],
                    "conversion_count": cdef["conversion_count"],
                    "revenue_attributed_paise": cdef["revenue_attributed_paise"],
                    "sent_at": _days_ago(7) if cdef["status"] == "SENT" else None,
                    "created_by": mkt,
                },
            )
            if created:
                count += 1

        self.counts["Campaigns"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # AUTOMATION FLOW
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_automation_flow(self, tenant, users):
        from apps.nexus_engagement.models import AutomationFlow

        mkt = users.get("MARKETING")
        _, created = AutomationFlow.objects.get_or_create(
            tenant=tenant, trigger_event="ORDER_DELIVERED",
            defaults={
                "name": "Post-Delivery Review Request",
                "steps_json": [
                    {"delay_hours": 24, "action": "send_review_request", "channel": "WHATSAPP", "template_id": "review_request"},
                    {"delay_hours": 72, "action": "send_loyalty_points_earned", "channel": "EMAIL", "template_id": "points_earned"},
                ],
                "is_active": True,
                "created_by": mkt,
            },
        )
        self.counts["AutomationFlows"] = 1 if created else 0

    # ─────────────────────────────────────────────────────────────────────────
    # VENDORS  (3)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_vendors(self, tenant, users):
        from apps.nexus_vendors.models import Vendor, VendorDocument

        owner = users.get("OWNER")

        VENDOR_DEFS = [
            {
                "code": "PRINTHUB",
                "name": "PrintHub India Pvt Ltd",
                "kyc_status": "APPROVED",
                "gstin": "27AABCP1234A1Z5",
                "contact_name": "Raghav Sinha",
                "contact_email": "ops@printhub.in",
                "contact_phone": "+919988776655",
                "business_type": "MANUFACTURER",
            },
            {
                "code": "EMBROIDCRAFT",
                "name": "EmbroidCraft Works",
                "kyc_status": "DOCUMENT_SUBMITTED",
                "gstin": "",
                "contact_name": "Sumita Dey",
                "contact_email": "sumita@embroidcraft.com",
                "contact_phone": "+919977665544",
                "business_type": "WHOLESALER",
            },
            {
                "code": "SUBLIMATECH",
                "name": "SublimaTech Solutions",
                "kyc_status": "UNDER_REVIEW",
                "gstin": "",
                "contact_name": "Pawan Bhatt",
                "contact_email": "pawan@sublimatech.co.in",
                "contact_phone": "+919966554433",
                "business_type": "DISTRIBUTOR",
            },
        ]

        vendors = {}
        count   = 0

        for vdef in VENDOR_DEFS:
            v, created = Vendor.objects.get_or_create(
                tenant=tenant, code=vdef["code"],
                defaults={
                    "name": vdef["name"],
                    "kyc_status": vdef["kyc_status"],
                    "gstin": vdef["gstin"],
                    "primary_contact_name":  vdef["contact_name"],
                    "primary_contact_email": vdef["contact_email"],
                    "primary_contact_phone": vdef["contact_phone"],
                    "business_type": vdef["business_type"],
                    "payment_terms": "NET30",
                    "is_active": True,
                    "created_by": owner,
                },
            )
            if created:
                count += 1
                # Add a GST document
                VendorDocument.objects.create(
                    tenant=tenant, vendor=v,
                    doc_type="GST_CERTIFICATE",
                    file_url=f"https://cdn.unicom.test/docs/{vdef['code'].lower()}_gst.pdf",
                    file_name=f"{vdef['code'].lower()}_gst.pdf",
                    status="APPROVED" if vdef["kyc_status"] == "APPROVED" else "PENDING",
                    created_by=owner,
                )
            vendors[vdef["code"]] = v

        self.counts["Vendors"] = count
        return vendors

    # ─────────────────────────────────────────────────────────────────────────
    # PURCHASE ORDERS + GRNs
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_purchase_orders(self, tenant, users, vendors, products, variants):
        from apps.nexus_vendors.models import PurchaseOrder, PurchaseOrderLineItem, GRN, GRNLineItem

        owner      = users.get("OWNER")
        wh_user    = users.get("WAREHOUSE_OPERATOR")
        v_approved = vendors.get("PRINTHUB")
        v_conf     = vendors.get("SUBLIMATECH")

        active_prods = [p for p in products.values() if p.status == "ACTIVE"][:5]

        PO_DEFS = [
            {"po_number": "PO-2026-0001", "vendor": v_approved, "status": "RECEIVED",  "qty": 100, "days_ago": 30},
            {"po_number": "PO-2026-0002", "vendor": v_approved, "status": "RECEIVED",  "qty": 200, "days_ago": 20},
            {"po_number": "PO-2026-0003", "vendor": v_conf,     "status": "CONFIRMED", "qty": 150, "days_ago": 10},
            {"po_number": "PO-2026-0004", "vendor": v_conf,     "status": "CONFIRMED", "qty": 75,  "days_ago":  5},
            {"po_number": "PO-2026-0005", "vendor": v_approved, "status": "DRAFT",     "qty": 50,  "days_ago":  1},
        ]

        po_count  = 0
        grn_count = 0

        for i, pdef in enumerate(PO_DEFS):
            if not pdef["vendor"]:
                continue
            prod = active_prods[i % len(active_prods)]
            var  = list(prod.variants.filter(is_deleted=False).all())
            if not var:
                continue
            var = var[0]

            unit_cost  = var.cost_price or 99900
            total      = unit_cost * pdef["qty"]

            po, created = PurchaseOrder.objects.get_or_create(
                tenant=tenant, po_number=pdef["po_number"],
                defaults={
                    "vendor": pdef["vendor"],
                    "status": pdef["status"],
                    "warehouse_id": "MUM-MAIN",
                    "total_paise": total,
                    "expected_delivery_date": (_days_ago(pdef["days_ago"] - 5)).date(),
                    "confirmed_at": _days_ago(pdef["days_ago"]) if pdef["status"] != "DRAFT" else None,
                    "received_at":  _days_ago(2) if pdef["status"] == "RECEIVED" else None,
                    "created_by": owner,
                },
            )
            if created:
                po_count += 1
                li = PurchaseOrderLineItem.objects.create(
                    tenant=tenant, purchase_order=po,
                    product=prod, variant=var,
                    sku=var.sku,
                    ordered_qty=pdef["qty"],
                    received_qty=pdef["qty"] if pdef["status"] == "RECEIVED" else 0,
                    unit_cost_paise=unit_cost,
                    hsn_code=prod.hsn_code,
                    created_by=owner,
                )

                if pdef["status"] == "RECEIVED":
                    grn, gcreated = GRN.objects.get_or_create(
                        tenant=tenant, grn_number=f"GRN-{pdef['po_number']}",
                        defaults={
                            "purchase_order": po,
                            "status": "COMPLETED",
                            "received_by": wh_user,
                            "notes": "All items received in good condition",
                            "received_at": _days_ago(2),
                            "created_by": wh_user,
                        },
                    )
                    if gcreated:
                        grn_count += 1
                        GRNLineItem.objects.create(
                            tenant=tenant, grn=grn, po_line=li,
                            received_qty=pdef["qty"],
                            rejected_qty=0,
                            qc_result="ACCEPTED",
                            unit_cost_paise=unit_cost,
                            created_by=wh_user,
                        )

        self.counts["PurchaseOrders"] = po_count
        self.counts["GRNs"]           = grn_count

    # ─────────────────────────────────────────────────────────────────────────
    # WORKFLOW RULES
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_workflow_rules(self, tenant, users):
        from apps.nexus_core.models import WorkflowRule

        owner = users.get("OWNER")
        count = 0

        RULES = [
            {
                "name": "High Value Order Approval Gate",
                "description": "Hold orders above ₹1000 for manager approval",
                "trigger_event": "order.confirmed",
                "conditions": [{"field": "grand_total_paise", "operator": "gt", "value": 100000}],
                "actions": [{"type": "set_order_status", "params": {"status": "ON_HOLD"}},
                            {"type": "notify_role", "params": {"role": "OPS_MANAGER", "message": "High value order needs approval"}}],
                "is_active": True,
                "priority": 10,
            },
            {
                "name": "Low Stock Email Alert",
                "description": "Email purchasing team when SKU stock falls below 10 units",
                "trigger_event": "inventory.low_stock",
                "conditions": [{"field": "qty_available", "operator": "lt", "value": 10}],
                "actions": [{"type": "send_email", "params": {"to": "ops@unicom.test", "template": "low_stock_alert"}}],
                "is_active": True,
                "priority": 20,
            },
            {
                "name": "Fraud Risk Auto-Cancel",
                "description": "Auto-cancel orders with risk score above 80",
                "trigger_event": "order.created",
                "conditions": [{"field": "ai_risk_score", "operator": "gt", "value": 80}],
                "actions": [{"type": "cancel_order", "params": {"reason": "FRAUD_DETECTED"}},
                            {"type": "create_ticket", "params": {"type": "FRAUD", "priority": "HIGH"}}],
                "is_active": False,  # DISABLED per spec
                "priority": 5,
            },
        ]

        for rdef in RULES:
            _, created = WorkflowRule.objects.get_or_create(
                tenant=tenant, name=rdef["name"],
                defaults={
                    "description": rdef["description"],
                    "trigger_event": rdef["trigger_event"],
                    "conditions": rdef["conditions"],
                    "condition_logic": "AND",
                    "actions": rdef["actions"],
                    "is_active": rdef["is_active"],
                    "priority": rdef["priority"],
                    "created_by": owner,
                },
            )
            if created:
                count += 1

        self.counts["WorkflowRules"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # API KEYS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_api_keys(self, tenant, users):
        from apps.nexus_core.models import ApiKey

        owner = users.get("OWNER")
        it    = users.get("IT_ADMIN")
        count = 0

        KEY_DEFS = [
            {"name": "Shopify Integration Key",      "scopes": ["orders:read", "inventory:write"], "created_by": it},
            {"name": "Analytics Dashboard Key",       "scopes": ["orders:read", "reports:read"],    "created_by": owner},
            {"name": "Warehouse Mobile App Key",      "scopes": ["wms:read", "wms:write"],          "created_by": it},
        ]

        for kdef in KEY_DEFS:
            # Use generate class method — store dummy hash for seed
            raw = f"nxk_seed_{secrets.token_urlsafe(16)}"
            key_hash   = hashlib.sha256(raw.encode()).hexdigest()
            key_prefix = raw[:8]

            _, created = ApiKey.objects.get_or_create(
                tenant=tenant, name=kdef["name"],
                defaults={
                    "key_prefix": key_prefix,
                    "key_hash": key_hash,
                    "scopes": kdef["scopes"],
                    "rate_limit_rpm": 200,
                    "is_active": True,
                    "last_used_at": _hours_ago(random.randint(1, 24)),
                    "created_by": kdef["created_by"],
                },
            )
            if created:
                count += 1

        self.counts["ApiKeys"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # WEBHOOK ENDPOINTS + DELIVERY LOGS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_webhooks(self, tenant, users):
        from apps.nexus_core.models import WebhookEndpoint, WebhookDeliveryLog

        it    = users.get("IT_ADMIN")
        count = 0
        log_count = 0

        WH_DEFS = [
            {
                "name": "Shopify Order Sync",
                "url": "https://hooks.shopify.com/nexus/unicom/orders",
                "events": ["order.confirmed", "order.shipped", "order.delivered"],
            },
            {
                "name": "ERP Finance Webhook",
                "url": "https://erp.unicom.internal/nexus-webhooks",
                "events": ["order.delivered", "payment.captured", "payment.refund_processed"],
            },
        ]

        for wdef in WH_DEFS:
            secret     = secrets.token_urlsafe(32)
            secret_hash = hashlib.sha256(secret.encode()).hexdigest()

            wep, created = WebhookEndpoint.objects.get_or_create(
                tenant=tenant, name=wdef["name"],
                defaults={
                    "url": wdef["url"],
                    "secret_hash": secret_hash,
                    "subscribed_events": wdef["events"],
                    "is_active": True,
                    "last_success_at": _hours_ago(2),
                    "created_by": it,
                },
            )
            if created:
                count += 1

            # Add delivery logs
            for j in range(3):
                success   = random.random() > 0.2
                _, lcreated = WebhookDeliveryLog.objects.get_or_create(
                    tenant=tenant,
                    endpoint=wep,
                    event_type=random.choice(wdef["events"]),
                    attempt_number=j + 1,
                    defaults={
                        "payload_hash": hashlib.sha256(f"payload_{j}".encode()).hexdigest()[:64],
                        "http_status_code": 200 if success else 500,
                        "latency_ms": random.randint(50, 500),
                        "success": success,
                        "error_message": "" if success else "Connection timeout",
                        "created_by": it,
                    },
                )
                if lcreated:
                    log_count += 1

        self.counts["WebhookEndpoints"]   = count
        self.counts["WebhookDeliveryLogs"] = log_count

    # ─────────────────────────────────────────────────────────────────────────
    # AUDIT LOGS  (20 entries)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_audit_logs(self, tenant, users, orders):
        from apps.nexus_core.models import AuditLog

        entries = [
            (users.get("OWNER"),             "LOGIN",           "User",  "",                 "auth"),
            (users.get("SUPER_ADMIN"),        "CREATE",          "User",  "",                 "data"),
            (users.get("OPS_MANAGER"),        "UPDATE",          "Order", str(orders[0].id),  "data"),
            (users.get("WAREHOUSE_OPERATOR"), "LOGIN",           "User",  "",                 "auth"),
            (users.get("CSR"),                "UPDATE",          "Order", str(orders[1].id),  "data"),
            (users.get("FINANCE_MANAGER"),    "EXPORT_CREATED",  "Invoice","",               "financial"),
            (users.get("OPS_MANAGER"),        "UPDATE",          "Order", str(orders[2].id),  "data"),
            (users.get("IT_ADMIN"),           "API_KEY_CREATE",  "ApiKey","",                 "security"),
            (users.get("OPS_MANAGER"),        "UPDATE",          "Order", str(orders[3].id),  "data"),
            (users.get("OWNER"),              "SETTINGS_CHANGE", "Tenant","",                 "system"),
            (users.get("WAREHOUSE_OPERATOR"), "UPDATE",          "Stock", "",                 "inventory"),
            (users.get("FINANCE_MANAGER"),    "UPDATE",          "Invoice","",               "financial"),
            (users.get("OPS_MANAGER"),        "UPDATE",          "Order", str(orders[4].id),  "data"),
            (users.get("SUPER_ADMIN"),        "ROLE_CHANGE",     "User",  "",                 "access"),
            (users.get("CSR"),                "UPDATE",          "Return","",                 "data"),
            (users.get("IT_ADMIN"),           "WEBHOOK_CREATED", "Webhook","",               "system"),
            (users.get("OPS_MANAGER"),        "UPDATE",          "Order", str(orders[5].id),  "data"),
            (users.get("OWNER"),              "PLUGIN_ACTIVATE", "Plugin","",                 "system"),
            (users.get("WAREHOUSE_OPERATOR"), "UPDATE",          "Stock", "",                 "inventory"),
            (users.get("SUPER_ADMIN"),        "INVITE_CREATED",  "User",  "",                 "auth"),
        ]

        count = 0
        for user, action, model, obj_id, log_type in entries:
            AuditLog.objects.create(
                tenant=tenant, user=user,
                action=action, model_name=model,
                object_id=obj_id,
                log_type=log_type,
                actor_name=user.full_name if user else "",
                actor_role=user.role if user else "",
                resource_type=model,
                ip_address=f"192.168.1.{random.randint(1, 254)}",
            )
            count += 1

        self.counts["AuditLogs"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # SHIPMENTS (for SHIPPED, IN_LOGISTICS, OUT_FOR_DELIVERY, DELIVERED)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_shipments(self, tenant, users, orders):
        from apps.nexus_logistics.models import Carrier, Shipment, ShipmentEvent

        ops   = users.get("OPS_MANAGER")

        # Create a carrier first
        carrier, _ = Carrier.objects.get_or_create(
            tenant=tenant, code="DELHIVERY",
            defaults={
                "name": "Delhivery",
                "display_name": "Delhivery Express",
                "api_type": "DELHIVERY",
                "supports_cod": True,
                "supports_prepaid": True,
                "supports_reverse": True,
                "tracking_url_template": "https://www.delhivery.com/track/package/{awb}",
                "base_rate_paise": 4900,
                "weight_rate_per_500g_paise": 1500,
                "cod_charge_paise": 2900,
                "is_active": True,
                "is_default": True,
                "created_by": ops,
            },
        )

        ship_statuses = {
            "SHIPPED":           "IN_TRANSIT",
            "IN_LOGISTICS":      "IN_TRANSIT",
            "OUT_FOR_DELIVERY":  "OUT_FOR_DELIVERY",
            "DELIVERED":         "DELIVERED",
        }

        shipment_orders = [o for o in orders if o.status in ship_statuses]
        count      = 0
        event_count = 0

        # Track used AWBs to avoid duplicates
        used_awbs = set()

        for order in shipment_orders:
            ship_status = ship_statuses[order.status]
            awb = _rand_awb("DLV")
            # Ensure AWB is unique
            while awb in used_awbs:
                awb = _rand_awb("DLV")
            used_awbs.add(awb)

            # Check if shipment already exists for this order
            if Shipment.objects.filter(order=order).exists():
                continue

            shipment = Shipment.objects.create(
                tenant=tenant,
                order=order,
                carrier=carrier,
                awb=awb,
                shipment_type="FORWARD",
                status=ship_status,
                weight_declared_g=random.randint(200, 2000),
                item_count=order.line_items.count(),
                shipping_cost_estimated_paise=4900,
                picked_up_at=order.dispatched_at,
                delivered_at=order.delivered_at,
                pod_received=order.status == "DELIVERED",
                created_by=ops,
            )
            count += 1

            # Tracking events
            events = [("MANIFESTED", "Shipment manifested", order.dispatched_at or _days_ago(5))]
            if ship_status in ("IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"):
                events.append(("PICKUP",     "Picked up from warehouse", _days_ago(4)))
                events.append(("IN_TRANSIT", "In transit to destination",_days_ago(3)))
            if ship_status in ("OUT_FOR_DELIVERY", "DELIVERED"):
                events.append(("OUT_FOR_DELIVERY", "Out for delivery", _days_ago(1)))
            if ship_status == "DELIVERED":
                events.append(("DELIVERED", "Delivered to customer", order.delivered_at or _days_ago(0)))

            for ev_type, ev_desc, ev_time in events:
                ShipmentEvent.objects.create(
                    tenant=tenant,
                    shipment=shipment,
                    event_type=ev_type,
                    event_description=ev_desc,
                    location="Mumbai Hub",
                    city="Mumbai",
                    state="Maharashtra",
                    event_timestamp=ev_time,
                    created_by=ops,
                )
                event_count += 1

        self.counts["Carriers"]       = 1
        self.counts["Shipments"]      = count
        self.counts["ShipmentEvents"] = event_count

    # ─────────────────────────────────────────────────────────────────────────
    # NDRs  (5 in PENDING/OPEN)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_ndrs(self, tenant, users, orders):
        from apps.nexus_logistics.models import Shipment, NDR

        ops   = users.get("OPS_MANAGER")
        shipped = [o for o in orders if o.status == "SHIPPED"][:5]
        count   = 0

        for order in shipped:
            shipments = list(Shipment.objects.filter(tenant=tenant, order=order))
            if not shipments:
                continue
            shipment = shipments[0]

            _, created = NDR.objects.get_or_create(
                tenant=tenant, shipment=shipment, attempt_number=1,
                defaults={
                    "status": "OPEN",
                    "reason": random.choice(["CUSTOMER_NOT_AVAILABLE", "PHONE_NOT_REACHABLE", "ADDRESS_INCORRECT"]),
                    "reason_description": "Customer not reachable at time of delivery",
                    "ai_verdict": "REATTEMPT",
                    "ai_confidence": 0.75,
                    "ai_recommended_action": "REATTEMPT",
                    "created_by": ops,
                },
            )
            if created:
                count += 1

        self.counts["NDRs"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # REPORT TEMPLATES
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_report_templates(self, tenant, users):
        from apps.nexus_finance.models import ReportTemplate

        finance = users.get("FINANCE_MANAGER")
        count   = 0

        REPORTS = [
            {"name": "Daily Sales Report",       "domain": "SALES",     "fmt": "CSV"},
            {"name": "Inventory Status Report",  "domain": "INVENTORY", "fmt": "CSV"},
            {"name": "Finance Reconciliation",   "domain": "FINANCE",   "fmt": "PDF"},
            {"name": "Logistics Operations",     "domain": "OPERATIONS","fmt": "CSV"},
        ]

        for rdef in REPORTS:
            _, created = ReportTemplate.objects.get_or_create(
                tenant=tenant, name=rdef["name"],
                defaults={
                    "domain": rdef["domain"],
                    "description": f"Auto-generated {rdef['name'].lower()}",
                    "filters_json": {"date_range": "LAST_7_DAYS"},
                    "columns_json": [],
                    "output_format": rdef["fmt"],
                    "is_active": True,
                    "created_by": finance,
                },
            )
            if created:
                count += 1

        self.counts["ReportTemplates"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # TAX RULES
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_tax_rules(self, tenant, users):
        from apps.nexus_finance.models import TaxRule

        finance = users.get("FINANCE_MANAGER")
        count   = 0

        TAX_DEFS = [
            {"hsn": "21069099", "type": "Food/Necessities",         "intra":  5, "inter":  5},
            {"hsn": "61099090", "type": "Textiles/Apparel",         "intra": 12, "inter": 12},
            {"hsn": "85183000", "type": "Electronics/Footwear",     "intra": 18, "inter": 18},
            {"hsn": "64041190", "type": "Sports Footwear",          "intra": 18, "inter": 18},
            {"hsn": "71171900", "type": "Luxury/Imitation Jewellery","intra": 28, "inter": 28},
        ]
        from django.utils import timezone as tz
        eff_date = tz.now().date().replace(month=4, day=1, year=2024)

        for tdef in TAX_DEFS:
            _, created = TaxRule.objects.get_or_create(
                tenant=tenant, hsn_code=tdef["hsn"], effective_from=eff_date,
                defaults={
                    "product_type": tdef["type"],
                    "intra_state_rate": tdef["intra"],
                    "inter_state_rate": tdef["inter"],
                    "cess_rate": 0,
                    "created_by": finance,
                },
            )
            if created:
                count += 1

        self.counts["TaxRules"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # NOTIFICATION TEMPLATES
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_notification_templates(self, tenant, users):
        from apps.nexus_notifications.models import NotificationTemplate

        mkt   = users.get("MARKETING")
        count = 0

        TEMPLATE_DEFS = [
            ("ORDER_CONFIRMED",   "WHATSAPP", "Order Confirmed",     "Hi {{name}}, your order #{{order_number}} has been confirmed! Expected delivery: {{delivery_date}}."),
            ("ORDER_CONFIRMED",   "EMAIL",    "Order Confirmed — {{order_number}}", "Dear {{name}},\n\nYour order #{{order_number}} worth ₹{{amount}} has been confirmed.\n\nThank you!"),
            ("ORDER_SHIPPED",     "WHATSAPP", "Order Shipped",       "Great news {{name}}! Your order #{{order_number}} has been shipped. Track: {{tracking_url}}"),
            ("ORDER_SHIPPED",     "EMAIL",    "Your Order is Shipped", "Hi {{name}},\n\nOrder #{{order_number}} dispatched via {{carrier}}. AWB: {{awb}}."),
            ("ORDER_DELIVERED",   "WHATSAPP", "Order Delivered",     "Hi {{name}}! Your order #{{order_number}} has been delivered. Enjoy!"),
            ("ORDER_DELIVERED",   "EMAIL",    "Order Delivered Successfully", "Dear {{name}},\n\nWe hope you love your purchase!"),
            ("RETURN_INITIATED",  "WHATSAPP", "Return Initiated",    "Hi {{name}}, your return request for #{{order_number}} has been initiated."),
            ("RETURN_INITIATED",  "EMAIL",    "Return Request Received", "Dear {{name}},\n\nYour return request for order #{{order_number}} has been received."),
            ("RETURN_REFUNDED",   "WHATSAPP", "Refund Processed",    "Hi {{name}}, your refund of ₹{{amount}} for #{{order_number}} has been processed."),
            ("RETURN_REFUNDED",   "EMAIL",    "Refund Processed",    "Dear {{name}},\n\nYour refund of ₹{{amount}} has been credited to your original payment method."),
        ]

        for event_type, channel, subject, body in TEMPLATE_DEFS:
            _, created = NotificationTemplate.objects.get_or_create(
                tenant=tenant, event_type=event_type, channel=channel,
                defaults={
                    "subject": subject, "body_template": body,
                    "variables_json": ["name", "order_number", "amount"],
                    "is_active": True, "created_by": mkt,
                },
            )
            if created:
                count += 1

        self.counts["NotificationTemplates"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # TICKETS
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_tickets(self, tenant, users, orders):
        from apps.nexus_tickets.models import Ticket

        ops   = users.get("OPS_MANAGER")
        count = 0

        TICKET_DEFS = [
            {
                "type": "NDR",
                "priority": "HIGH",
                "status": "AI_PROCESSED",
                "ai_verdict": "REATTEMPT — Customer confirmed availability tomorrow 10am-12pm",
                "ai_confidence": 87,
                "ai_reasoning": "Customer was reachable on callback. Confirmed address correct. High probability of delivery on reattempt.",
            },
            {
                "type": "FRAUD",
                "priority": "CRITICAL",
                "status": "PENDING_REVIEW",
                "ai_verdict": "POSSIBLE_FRAUD — Multiple high-value orders from new device",
                "ai_confidence": 45,
                "ai_reasoning": "Low confidence due to mixed signals: new device but known billing address. Manual review recommended.",
            },
        ]

        for i, tdef in enumerate(TICKET_DEFS):
            ref_order = orders[i] if i < len(orders) else orders[0]
            _, created = Ticket.objects.get_or_create(
                tenant=tenant,
                type=tdef["type"],
                status=tdef["status"],
                defaults={
                    "priority": tdef["priority"],
                    "reference_id": str(ref_order.id),
                    "ai_verdict": tdef["ai_verdict"],
                    "ai_confidence": tdef["ai_confidence"],
                    "ai_reasoning": tdef["ai_reasoning"],
                    "ai_flags_json": [],
                    "created_by": ops,
                },
            )
            if created:
                count += 1

        self.counts["Tickets"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # COUPONS  (PROMPT-07 / PROMO-001..042)
    # ─────────────────────────────────────────────────────────────────────────

    def _seed_coupons(self, tenant, users):
        from apps.nexus_promotions.models import Coupon

        ops = users.get("ops")
        count = 0
        now = timezone.now()

        COUPON_DEFS = [
            {
                "code": "WELCOME10",
                "name": "Welcome — 10% off for new customers",
                "coupon_type": "PERCENTAGE",
                "value": "10.00",
                "min_order_value_paise": 0,
                "max_discount_paise": 50000,   # cap ₹500
                "valid_from": now - timedelta(days=1),
                "valid_until": now + timedelta(days=365),
                "max_uses_total": None,
                "max_uses_per_customer": 1,
                "new_customers_only": True,
                "stackable": False,
                "priority": 10,
                "applicable_channels": [],
                "applicable_customer_tiers": [],
            },
            {
                "code": "FREESHIP",
                "name": "Free Shipping on orders above ₹999",
                "coupon_type": "FREE_SHIPPING",
                "value": "0.00",
                "min_order_value_paise": 99900,   # ₹999
                "max_discount_paise": None,
                "valid_from": now - timedelta(days=1),
                "valid_until": now + timedelta(days=180),
                "max_uses_total": None,
                "max_uses_per_customer": 5,
                "new_customers_only": False,
                "stackable": True,
                "priority": 20,
                "applicable_channels": [],
                "applicable_customer_tiers": [],
            },
            {
                "code": "FLAT100",
                "name": "Flat ₹100 off on orders above ₹500",
                "coupon_type": "FIXED",
                "value": "100.00",
                "min_order_value_paise": 50000,   # ₹500
                "max_discount_paise": None,
                "valid_from": now - timedelta(days=1),
                "valid_until": now + timedelta(days=90),
                "max_uses_total": 10000,
                "max_uses_per_customer": 3,
                "new_customers_only": False,
                "stackable": True,
                "priority": 30,
                "applicable_channels": [],
                "applicable_customer_tiers": [],
            },
        ]

        for cdef in COUPON_DEFS:
            coupon, created = Coupon.objects.get_or_create(
                tenant=tenant,
                code=cdef["code"],
                defaults={
                    "name": cdef["name"],
                    "coupon_type": cdef["coupon_type"],
                    "value": cdef["value"],
                    "min_order_value_paise": cdef["min_order_value_paise"],
                    "max_discount_paise": cdef["max_discount_paise"],
                    "valid_from": cdef["valid_from"],
                    "valid_until": cdef["valid_until"],
                    "max_uses_total": cdef["max_uses_total"],
                    "max_uses_per_customer": cdef["max_uses_per_customer"],
                    "new_customers_only": cdef["new_customers_only"],
                    "stackable": cdef["stackable"],
                    "priority": cdef["priority"],
                    "applicable_channels": cdef["applicable_channels"],
                    "applicable_customer_tiers": cdef["applicable_customer_tiers"],
                    "is_active": True,
                    "created_by": ops,
                },
            )
            if created:
                count += 1
                self.stdout.write(f"    Created coupon: {coupon.code}")

        self.counts["Coupons"] = count

    # ─────────────────────────────────────────────────────────────────────────
    # SUMMARY
    # ─────────────────────────────────────────────────────────────────────────

    def _print_summary(self):
        self.stdout.write(self.style.MIGRATE_HEADING(f"\n{'='*60}"))
        self.stdout.write(self.style.MIGRATE_HEADING("  SEED COMPLETE — Records Created"))
        self.stdout.write(self.style.MIGRATE_HEADING(f"{'='*60}"))
        self.stdout.write(f"\n  {'Model':<30} {'Created':>10}")
        self.stdout.write(f"  {'-'*30} {'-'*10}")
        total = 0
        for model, cnt in sorted(self.counts.items()):
            self.stdout.write(f"  {model:<30} {cnt:>10}")
            total += cnt
        self.stdout.write(f"  {'-'*30} {'-'*10}")
        self.stdout.write(self.style.SUCCESS(f"  {'TOTAL':<30} {total:>10}"))
        self.stdout.write(f"\n  Tenant   : UniCom Nexus  (slug: unicom)")
        self.stdout.write(f"  Password : Test1234!  (all users)")
        self.stdout.write(f"  Admin    : http://localhost:8000/admin/")
        self.stdout.write(self.style.MIGRATE_HEADING(f"\n{'='*60}\n"))
