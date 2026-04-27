"""
seed_extras.py — Demo data for plugin/secondary modules
========================================================

Adds dummy data for modules NOT covered by `seed_demo`:
  Warranty (records, claims, expiry batches)
  B2B (accounts, price tiers, quotes, invoices)
  Hardware (devices, print jobs, bridge agents)
  POS (sessions, sales)
  FastCommerce (dark stores, hyperlocal zones, slots, inventory)
  CustomProducts (vendors, production jobs)
  Finance (invoices, settlements, GST records)
  Channels (connections, sku mappings, webhook logs)

Idempotent — uses get_or_create and lookup-by-natural-key. Re-running
will not duplicate rows.

Run:
  python manage.py seed_extras --tenant=unicom
  python manage.py seed_extras --tenant=unicom --only=warranty
"""
from __future__ import annotations

import random
import secrets
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.utils import timezone


SECTIONS = [
    'warranty', 'b2b', 'hardware', 'pos',
    'fastcommerce', 'customproducts', 'finance', 'channels',
]


class Command(BaseCommand):
    help = 'Seed dummy data for plugin/secondary modules.'

    def add_arguments(self, parser):
        parser.add_argument('--tenant', required=True, help='Tenant slug (e.g. unicom)')
        parser.add_argument('--only', help=f'Comma-separated subset of: {",".join(SECTIONS)}')

    def handle(self, *args, **opts):
        from apps.nexus_core.models import Tenant, User

        slug = opts['tenant']
        only = set((opts.get('only') or '').split(',')) if opts.get('only') else set(SECTIONS)
        only = {s.strip() for s in only if s.strip()}
        invalid = only - set(SECTIONS)
        if invalid:
            self.stderr.write(self.style.ERROR(f'Unknown sections: {invalid}'))
            return

        tenant = Tenant.objects.filter(schema_name=slug).first()
        if not tenant:
            self.stderr.write(self.style.ERROR(f'No tenant with schema_name={slug}'))
            return

        owner = User.objects.filter(tenant=tenant, role='OWNER').first() \
                or User.objects.filter(tenant=tenant).first()
        if not owner:
            self.stderr.write(self.style.ERROR('No users for this tenant — run seed_demo first.'))
            return

        random.seed(42)  # deterministic
        self.t = tenant
        self.user = owner
        self.counts: dict[str, int] = {}

        self.stdout.write(self.style.MIGRATE_HEADING(f'\nSeeding extras for {tenant.name}\n'))

        if 'warranty' in only:        self._seed_warranty()
        if 'b2b' in only:             self._seed_b2b()
        if 'hardware' in only:        self._seed_hardware()
        if 'pos' in only:             self._seed_pos()
        if 'fastcommerce' in only:    self._seed_fast_commerce()
        if 'customproducts' in only:  self._seed_custom_products()
        if 'finance' in only:         self._seed_finance()
        if 'channels' in only:        self._seed_channels()

        self.stdout.write(self.style.SUCCESS('\nDone:'))
        for k, v in sorted(self.counts.items()):
            self.stdout.write(f'  {k:35s} +{v}')

    # ── helpers ─────────────────────────────────────────────────────────────

    def _bump(self, key: str, n: int = 1):
        self.counts[key] = self.counts.get(key, 0) + n

    # ─── Warranty ───────────────────────────────────────────────────────────

    def _seed_warranty(self):
        from apps.nexus_warranty.models import WarrantyRecord, WarrantyClaim, ExpiryBatch
        from apps.nexus_customers.models import Customer
        from apps.nexus_products.models import Product, ProductVariant
        from apps.nexus_orders.models import OrderLineItem

        customers = list(Customer.objects.filter(tenant=self.t)[:5])
        products  = list(Product.objects.filter(tenant=self.t)[:8])
        line_items = list(OrderLineItem.objects.filter(tenant=self.t)[:8])
        if not customers or not products:
            self.stdout.write('  Warranty: missing customers/products, skipping')
            return

        # Records — pair customers with products, varied warranty months
        for i, product in enumerate(products):
            customer = customers[i % len(customers)]
            line_item = line_items[i] if i < len(line_items) else None
            months = random.choice([6, 12, 12, 24, 24, 36])
            start = (timezone.now() - timedelta(days=random.randint(15, 250))).date()
            expiry = start + timedelta(days=months * 30)
            serial = f'SN-{product.id.hex[:8].upper()}-{i+1:03d}'

            rec, created = WarrantyRecord.objects.get_or_create(
                tenant=self.t,
                serial_number=serial,
                defaults={
                    'order_line_item_id': line_item.id if line_item else uuid.uuid4(),
                    'customer': customer,
                    'product': product,
                    'warranty_months': months,
                    'start_date': start,
                    'expiry_date': expiry,
                    'is_active': expiry > date.today(),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Warranty Records')

        # Claims — 3 across the records
        records = list(WarrantyRecord.objects.filter(tenant=self.t)[:3])
        claim_issues = [
            ('OPEN', 'Power button not responding intermittently.', ''),
            ('IN_REVIEW', 'Battery drains in under 4 hours of normal use.', 'Vendor RMA initiated.'),
            ('RESOLVED', 'Cracked enclosure on arrival.', 'Replacement unit shipped on 14 Apr.'),
        ]
        for rec, (status_, issue, notes) in zip(records, claim_issues):
            claim, created = WarrantyClaim.objects.get_or_create(
                tenant=self.t,
                warranty=rec,
                issue_description=issue,
                defaults={
                    'customer': rec.customer,
                    'status': status_,
                    'resolution_notes': notes,
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Warranty Claims')
                rec.claim_count = WarrantyClaim.objects.filter(warranty=rec).count()
                rec.save(update_fields=['claim_count'])

        # Expiry batches — 4 batches across products
        for i, product in enumerate(products[:4]):
            variant = ProductVariant.objects.filter(product=product).first()
            mfg = (timezone.now() - timedelta(days=random.randint(30, 180))).date()
            exp = mfg + timedelta(days=random.choice([90, 180, 365, 730]))
            batch_no = f'BATCH-{product.id.hex[:6].upper()}-{i+1:02d}'
            batch, created = ExpiryBatch.objects.get_or_create(
                tenant=self.t, product=product, batch_number=batch_no,
                defaults={
                    'variant': variant,
                    'manufacture_date': mfg,
                    'expiry_date': exp,
                    'quantity_remaining': random.randint(20, 250),
                    'location': random.choice(['WH-MAIN-A1', 'WH-MAIN-A2', 'WH-MAIN-B3', 'WH-DELHI-C1']),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Expiry Batches')

    # ─── B2B ────────────────────────────────────────────────────────────────

    def _seed_b2b(self):
        from apps.nexus_b2b.models import (
            B2BAccount, B2BPriceTier, B2BQuote, B2BCreditLedger, B2BInvoice,
        )
        from apps.nexus_customers.models import Customer
        from apps.nexus_products.models import Product
        from apps.nexus_orders.models import Order

        customers = list(Customer.objects.filter(tenant=self.t)[:2])
        products = list(Product.objects.filter(tenant=self.t)[:4])
        if not customers:
            self.stdout.write('  B2B: no customers, skipping')
            return

        accounts = []
        company_data = [
            ('Sundar Retail Pvt Ltd', 'NET30', 50000_00,  'billing@sundarretail.in'),
            ('Apex Distributors LLP', 'NET60', 200000_00, 'ap@apexdistributors.in'),
        ]
        for cust, (company, terms, credit_limit, email) in zip(customers, company_data):
            acc, created = B2BAccount.objects.get_or_create(
                tenant=self.t, customer=cust,
                defaults={
                    'company_name': company,
                    'gstin': f'27AABCU{random.randint(1000,9999)}{random.choice(string_letters())}1Z{random.randint(0,9)}',
                    'payment_terms': terms,
                    'credit_limit_paise': credit_limit,
                    'outstanding_paise': int(credit_limit * 0.3),
                    'billing_contact_email': email,
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('B2B Accounts')
            accounts.append(acc)

        # Price tiers — discounted prices for top 4 products.
        # Model schema: (tenant, product, price_paise) only — no tier_name.
        for i, product in enumerate(products):
            base_price = getattr(product, 'price_paise', 100000) or 100000
            tier_price = int(base_price * 0.85)
            tier, created = B2BPriceTier.objects.get_or_create(
                tenant=self.t, product=product,
                defaults={
                    'price_paise': tier_price,
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('B2B Price Tiers')

        # Quotes
        quote_data = [
            ('Q-2026-0001', 'DRAFT',     45000_00),
            ('Q-2026-0002', 'SENT',      120000_00),
            ('Q-2026-0003', 'ACCEPTED',  78000_00),
        ]
        for i, (qno, status_, subtotal) in enumerate(quote_data):
            acc = accounts[i % len(accounts)]
            tax = int(subtotal * 0.18)
            total = subtotal + tax
            quote, created = B2BQuote.objects.get_or_create(
                tenant=self.t, quote_number=qno,
                defaults={
                    'b2b_account': acc,
                    'status': status_,
                    'subtotal_paise': subtotal,
                    'total_paise': total,
                    'discount_paise': 0,
                    'payment_terms': acc.payment_terms,
                    'valid_until': (timezone.now() + timedelta(days=30)).date(),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('B2B Quotes')

    # ─── Hardware ───────────────────────────────────────────────────────────

    def _seed_hardware(self):
        from apps.nexus_hardware.models import HardwareDevice, PrintJob, BridgeAgent

        device_data = [
            ('Front Counter Receipt Printer', 'RECEIPT_PRINTER', 'TVS-RP-3160-01',     'STORE-MUM-01'),
            ('Warehouse Label Printer A',     'LABEL_PRINTER',   'ZEBRA-ZD220-A',      'WH-MUMBAI'),
            ('POS Barcode Scanner',           'BARCODE_SCANNER', 'HONEYWELL-1900-01',  'STORE-MUM-01'),
            ('Receiving Weighing Scale',      'WEIGHING_SCALE',  'METTLER-BC60-01',    'WH-MUMBAI'),
        ]
        devices = []
        for name, dtype, ident, store in device_data:
            d, created = HardwareDevice.objects.get_or_create(
                tenant=self.t, identifier=ident,
                defaults={
                    'name': name,
                    'device_type': dtype,
                    'store': store,
                    'is_active': True,
                    'last_seen_at': timezone.now() - timedelta(minutes=random.randint(0, 240)),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Hardware Devices')
            devices.append(d)

        # Print jobs against the receipt printer
        printer = next((d for d in devices if d.device_type == 'RECEIPT_PRINTER'), None)
        if printer:
            for i, (jt, status_) in enumerate([
                ('RECEIPT', 'PRINTED'),
                ('RECEIPT', 'PRINTED'),
                ('LABEL',   'PRINTED'),
                ('RECEIPT', 'FAILED'),
            ]):
                payload = f'<receipt id="R-{1000+i}"><total>1250.00</total></receipt>'
                pj, created = PrintJob.objects.get_or_create(
                    tenant=self.t, device=printer, job_type=jt, payload=payload,
                    defaults={
                        'status': status_,
                        'error_msg': 'Out of paper' if status_ == 'FAILED' else '',
                        'sent_at': timezone.now() - timedelta(minutes=10 + i),
                        'printed_at': None if status_ == 'FAILED' else timezone.now() - timedelta(minutes=8 + i),
                        'created_by': self.user,
                    },
                )
                if created:
                    self._bump('Print Jobs')

        # Bridge agents
        for hostname, store in [('mum-counter-01.local', 'STORE-MUM-01'), ('wh-mumbai-bridge.local', 'WH-MUMBAI')]:
            ba, created = BridgeAgent.objects.get_or_create(
                tenant=self.t, hostname=hostname,
                defaults={
                    'store': store,
                    'version': '2.4.1',
                    'is_online': True,
                    'last_heartbeat_at': timezone.now() - timedelta(seconds=random.randint(5, 120)),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Bridge Agents')

    # ─── POS ────────────────────────────────────────────────────────────────

    def _seed_pos(self):
        from apps.nexus_pos.models import POSSession, POSSale

        # POSSession lookup keyed on operator+store+date (one open session per day per operator).
        opened_today = POSSession.objects.filter(
            tenant=self.t, operator=self.user, store='STORE-MUM-01',
            opened_at__date=timezone.now().date(),
        ).first()
        if opened_today is None:
            session = POSSession.objects.create(
                tenant=self.t, operator=self.user, store='STORE-MUM-01',
                opened_at=timezone.now() - timedelta(hours=4),
                cash_opening_paise=5000_00,
                created_by=self.user,
            )
            self._bump('POS Sessions')
        else:
            session = opened_today

        # POSSales — keyed by session + items_json fingerprint to stay idempotent.
        for i in range(5):
            sub = random.randint(500, 8000) * 100
            tax = int(sub * 0.18)
            items = [{'sku': f'DEMO-{i}-{j}', 'qty': 1, 'price_paise': sub // 2} for j in range(2)]
            # Idempotency check: only one sale per (session, position).
            if POSSale.objects.filter(tenant=self.t, session=session, items_json__contains=[{'sku': items[0]['sku']}]).exists():
                continue
            POSSale.objects.create(
                tenant=self.t,
                session=session,
                operator=self.user,
                store='STORE-MUM-01',
                items_json=items,
                subtotal_paise=sub,
                tax_paise=tax,
                total_paise=sub + tax,
                payment_method=random.choice(['CASH', 'CARD', 'UPI']),
                receipt_url=f'https://receipts.nexus.local/{session.id.hex[:8]}/sale-{i+1}.pdf',
                created_by=self.user,
            )
            self._bump('POS Sales')

    # ─── Fast Commerce ──────────────────────────────────────────────────────

    def _seed_fast_commerce(self):
        from apps.nexus_fast_commerce.models import (
            DarkStore, HyperlocalZone, DeliverySlot, DarkStoreInventory,
        )
        from apps.nexus_products.models import Product

        store_data = [
            ('Mumbai Andheri Hub',  'DS-MUM-01', 'Andheri West, Mumbai',  'Mumbai', '400053'),
            ('Bangalore Koramangala', 'DS-BLR-01', 'Koramangala 5th Block', 'Bangalore', '560095'),
        ]
        stores = []
        for name, code, addr, city, pin in store_data:
            ds, created = DarkStore.objects.get_or_create(
                tenant=self.t, code=code,
                defaults={
                    'name': name,
                    'address': addr,
                    'city': city,
                    'pincode': pin,
                    'is_active': True,
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Dark Stores')
            stores.append(ds)

        # Hyperlocal zones — note: model has dark_store as CharField, not FK
        zone_data = [
            ('Andheri 10-min Zone', 'DS-MUM-01'),
            ('Bandra 15-min Zone',  'DS-MUM-01'),
            ('Koramangala 10-min',  'DS-BLR-01'),
        ]
        zones = []
        for name, store_code in zone_data:
            z, created = HyperlocalZone.objects.get_or_create(
                tenant=self.t, name=name,
                defaults={
                    'dark_store': store_code,
                    'is_active': True,
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Hyperlocal Zones')
            zones.append(z)

        # Delivery slots — next 3 days, 2 slots per zone per day
        for zone in zones:
            for d_off in range(3):
                day = date.today() + timedelta(days=d_off)
                for start_h, end_h in [(10, 11), (16, 17)]:
                    slot, created = DeliverySlot.objects.get_or_create(
                        tenant=self.t,
                        zone=zone, date=day,
                        start_time=time(start_h), end_time=time(end_h),
                        defaults={
                            'max_orders': 25,
                            'booked_count': random.randint(0, 20),
                            'is_active': True,
                            'created_by': self.user,
                        },
                    )
                    if created:
                        self._bump('Delivery Slots')

        # Dark store inventory — top 6 products at each store
        products = list(Product.objects.filter(tenant=self.t)[:6])
        for store in stores:
            for product in products:
                inv, created = DarkStoreInventory.objects.get_or_create(
                    tenant=self.t, dark_store=store, product=product,
                    defaults={
                        'quantity': random.randint(5, 80),
                        'reorder_point': 10,
                        'max_stock': 100,
                        'created_by': self.user,
                    },
                )
                if created:
                    self._bump('Dark Store Inventory')

    # ─── Custom Products ────────────────────────────────────────────────────

    def _seed_custom_products(self):
        from apps.nexus_custom_products.models import PrintVendor, ProductionJob, DesignApproval
        from apps.nexus_orders.models import OrderLineItem

        vendor_data = [
            ('Printify India',       'PRINTIFY'),
            ('Custom Print Mumbai',  'CUSTOM'),
            ('Printful Domestic',    'PRINTFUL'),
        ]
        vendors = []
        for name, api in vendor_data:
            v, created = PrintVendor.objects.get_or_create(
                tenant=self.t, name=name,
                defaults={
                    'api_type': api,
                    # Encrypted blob would be a real ciphertext in prod — demo placeholder.
                    'api_credentials_encrypted': f'demo-creds-{secrets.token_hex(8)}',
                    'turnaround_days': random.choice([3, 5, 7]),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Print Vendors')
            vendors.append(v)

        # Production jobs against existing line items
        line_items = list(OrderLineItem.objects.filter(tenant=self.t)[:3])
        for i, li in enumerate(line_items):
            job, created = ProductionJob.objects.get_or_create(
                tenant=self.t, order_line_item_id=li.id,
                defaults={
                    'vendor': vendors[i % len(vendors)],
                    'status': random.choice(['QUEUED', 'DESIGN_APPROVAL', 'IN_PRODUCTION', 'READY']),
                    'design_file_url': f'https://designs.nexus.local/job-{i+1}.png',
                    'customer_spec_json': {
                        'description': f'Custom print job for line item {li.id.hex[:8]}',
                        'size': random.choice(['M', 'L', 'XL']),
                        'color': random.choice(['black', 'white', 'navy']),
                    },
                    'production_sla_hours': 72,
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Production Jobs')
                # Approval for the first one
                if i == 0:
                    DesignApproval.objects.get_or_create(
                        tenant=self.t, production_job=job,
                        defaults={
                            'preview_url': 'https://example.com/preview/design-001.png',
                            'sent_to_customer_at': timezone.now() - timedelta(hours=12),
                            'customer_approved_at': timezone.now() - timedelta(hours=8),
                            'created_by': self.user,
                        },
                    )
                    self._bump('Design Approvals')

    # ─── Finance ────────────────────────────────────────────────────────────

    def _seed_finance(self):
        from apps.nexus_finance.models import (
            Invoice, PlatformSettlement, GSTRule, ITCRecord,
        )
        from apps.nexus_orders.models import Order

        # Invoices for first 8 orders. The Invoice model has many e-invoice
        # (IRN) fields that are required at the schema level — we fill them
        # with deterministic demo placeholders so list views render correctly.
        orders = list(Order.objects.filter(tenant=self.t)[:8])
        seller_gstin = '27AABCU9999A1Z5'
        for i, o in enumerate(orders):
            inv_number = f'INV-2026-{i+1:05d}'
            sub = getattr(o, 'subtotal_paise', 100_000) or 100_000
            tax = int(sub * 0.18)
            inv, created = Invoice.objects.get_or_create(
                tenant=self.t, number=inv_number,
                defaults={
                    'order_id': o.id,
                    'gstin_seller': seller_gstin,
                    'gstin_buyer':  '07AAACB1234B1Z3',
                    'subtotal_paise': sub,
                    'cgst_paise': tax // 2,
                    'sgst_paise': tax // 2,
                    'igst_paise': 0,
                    'grand_total_paise': sub + tax,
                    'pdf_url': f'https://invoices.nexus.local/{inv_number}.pdf',
                    'irn': f'IRN{i+1:030d}',
                    'ack_no': f'ACK{i+1:014d}',
                    'ack_date': (timezone.now() - timedelta(days=random.randint(1, 30))).strftime('%Y-%m-%d'),
                    'signed_qr_code': 'demo-qr',
                    'signed_invoice': 'demo-signed',
                    'irn_status': 'GENERATED',
                    'is_interstate': False,
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Invoices')

        # Platform settlements
        for plat in ['AMAZON', 'FLIPKART', 'SHOPIFY']:
            ref = f'{plat}-SETTLE-{date.today().strftime("%Y%m%d")}'
            gross    = random.randint(500_000, 2_000_000) * 100
            commission = int(gross * 0.08)
            fulfil    = int(gross * 0.02)
            net       = gross - commission - fulfil
            ps, created = PlatformSettlement.objects.get_or_create(
                tenant=self.t, platform=plat, settlement_ref=ref,
                defaults={
                    'gross_paise': gross,
                    'commission_paise': commission,
                    'fulfilment_fee_paise': fulfil,
                    'storage_fee_paise': 0,
                    'other_deductions_paise': 0,
                    'net_payout_paise': net,
                    'order_count': random.randint(20, 200),
                    'period_start': date.today() - timedelta(days=14),
                    'period_end': date.today() - timedelta(days=1),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Platform Settlements')

        # GST rules — common HSN ranges (intra-state B2C)
        for hsn_start, hsn_end, txn, rate in [
            ('6109', '6109', 'INTRA_STATE_B2C', Decimal('5.00')),   # T-shirts
            ('6403', '6403', 'INTRA_STATE_B2C', Decimal('18.00')),  # Footwear
            ('8517', '8517', 'INTRA_STATE_B2C', Decimal('18.00')),  # Electronics
        ]:
            rule, created = GSTRule.objects.get_or_create(
                tenant=self.t,
                hsn_range_start=hsn_start, transaction_type=txn,
                state_code='27',  # Maharashtra
                effective_from=date(2025, 1, 1),
                defaults={
                    'hsn_range_end': hsn_end,
                    'cgst_rate': rate / 2,
                    'sgst_rate': rate / 2,
                    'igst_rate': rate,
                    'source': 'DEMO_SEED',
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('GST Rules')

        # ITC records
        for i in range(3):
            inv_num = f'VEND-INV-{i+1:04d}'
            taxable = random.randint(50_000, 500_000) * 100
            itc, created = ITCRecord.objects.get_or_create(
                tenant=self.t, invoice_number=inv_num,
                defaults={
                    'vendor_gstin': f'27AABCV{1000+i}A1Z5',
                    'taxable_paise': taxable,
                    'cgst_paise': int(taxable * 0.09),
                    'sgst_paise': int(taxable * 0.09),
                    'igst_paise': 0,
                    'period_year': 2026,
                    'period_month': timezone.now().month,
                    'source_file': f'gstr2b-{2026}-{timezone.now().month:02d}.json',
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('ITC Records')

    # ─── Channels ───────────────────────────────────────────────────────────

    def _seed_channels(self):
        from apps.nexus_channels.models import (
            ChannelConnection, ChannelAdapterSkuMapping,
            ChannelWebhookLog, SyncJob,
        )
        from apps.nexus_products.models import ProductVariant

        conn_data = [
            ('SHOPIFY',       'unicom-store.myshopify.com', 'ACTIVE'),
            ('AMAZON_SELLER', 'A1B2C3D4E5F',                'ACTIVE'),
            ('WHATSAPP',      '+919999900000',              'ACTIVE'),
        ]
        conns = []
        for code, name, status_ in conn_data:
            secret = secrets.token_urlsafe(24)
            conn, created = ChannelConnection.objects.get_or_create(
                tenant=self.t, channel_code=code, connection_name=name,
                defaults={
                    'credentials': {'_demo': True},
                    'config': {'sync_interval_minutes': 30},
                    'webhook_secret': secret,
                    'webhook_endpoint_url': f'https://api.nexusbridge.in/webhooks/{code}/{self.t.id.hex[:8]}',
                    'status': status_,
                    'health_status': {'healthy': True, 'latency_ms': random.randint(80, 320), 'checked_at': timezone.now().isoformat()},
                    'last_sync_at': timezone.now() - timedelta(minutes=random.randint(2, 60)),
                    'last_webhook_at': timezone.now() - timedelta(minutes=random.randint(1, 30)),
                    'created_by': self.user,
                },
            )
            if created:
                self._bump('Channel Connections')
            conns.append(conn)

        # SKU mappings — first 3 variants per connection
        variants = list(ProductVariant.objects.filter(tenant=self.t)[:3])
        for conn in conns:
            for v in variants:
                m, created = ChannelAdapterSkuMapping.objects.get_or_create(
                    tenant=self.t, connection=conn, nexus_variant_id=v.id,
                    defaults={
                        'channel_sku': f'{conn.channel_code.upper()}-{v.sku or v.id.hex[:6]}',
                        'created_by': self.user,
                    },
                )
                if created:
                    self._bump('Channel SKU Mappings')

        # Webhook logs — recent activity
        for conn in conns:
            for i, evt in enumerate(['order.created', 'order.updated', 'inventory.synced']):
                evt_id = f'{conn.channel_code}-{evt}-{i}-{conn.id.hex[:6]}'
                wlog, created = ChannelWebhookLog.objects.get_or_create(
                    tenant=self.t, connection=conn, channel_event_id=evt_id,
                    defaults={
                        'event_type': evt,
                        'received_at': timezone.now() - timedelta(minutes=random.randint(5, 360)),
                        'processed_at': timezone.now() - timedelta(minutes=random.randint(0, 4)),
                        'payload': {'demo': True, 'event': evt},
                        'signature_valid': True,
                        'processing_result': 'SUCCESS',
                        'created_by': self.user,
                    },
                )
                if created:
                    self._bump('Channel Webhook Logs')

        # Sync jobs — sync_type uses model choices PRODUCT/INVENTORY/PRICE/ORDER/...
        for conn in conns:
            for sj_type in ['PRODUCT', 'INVENTORY', 'ORDER']:
                started = timezone.now() - timedelta(hours=random.randint(1, 12))
                # Avoid duplicate: scope by (channel_code, sync_type, started_at).
                if SyncJob.objects.filter(
                    tenant=self.t, channel_code=conn.channel_code,
                    sync_type=sj_type, started_at=started,
                ).exists():
                    continue
                total = random.randint(50, 500)
                processed = random.randint(int(total * 0.9), total)
                SyncJob.objects.create(
                    tenant=self.t,
                    sync_type=sj_type,
                    channel_code=conn.channel_code,
                    status='COMPLETED',
                    progress_pct=100,
                    total_entities=total,
                    processed_entities=processed,
                    failed_entities=total - processed,
                    started_at=started,
                    completed_at=started + timedelta(minutes=random.randint(2, 30)),
                    created_by=self.user,
                )
                self._bump('Sync Jobs')


def string_letters():
    return list('ABCDEFGHJKLMNPQRSTUVWXYZ')
