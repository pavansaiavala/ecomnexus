+:---------------------------------------------------------------:+
| **ECOM NEXUS**                                                  |
|                                                                 |
| Platform Architecture & Technical Specification                 |
|                                                                 |
| Version 1.0 · April 2026 · CONFIDENTIAL                         |
|                                                                 |
| *Ecom Nexus Pvt Ltd*                                            |
+-----------------------------------------------------------------+

  -------- ----------------------- ---------------------------------------
  **\#**   **Section**             **Key coverage**

  1        Company & Product       Two products, Zeron AI, SaaS model,
           Vision                  Freshworks parallel

  2        Architecture Principles Modular monolith, reusable apps, plugin
                                   system, SaaS tenancy

  3        Complete Tech Stack     Django, Flutter, Celery, Kafka, Ollama,
                                   Flowise, PostgreSQL

  4        Django App Catalogue    All 20 apps --- core, feature, plugin
                                   --- models and APIs

  5        Database Architecture   Schema design, tenancy, RLS,
                                   migrations, scalability

  6        Order Pipelines         Self-ship vs platform-fulfilled ---
                                   completely separate

  7        Logistics Module        Independent engine, carriers, NDR,
                                   manifests, tracking

  8        Finance & Tax Engine    GST/VAT, COD reconciliation,
                                   settlements, ERP sync

  9        AI Architecture         Zeron, Ollama, LangChain, Flowise ---
                                   natively integrated

  10       Plugin System           WMS, POS, Warranty, Custom Products,
                                   B2B, Hardware

  11       Settings & Admin Panel  Microsoft-style admin, roles,
                                   integrations, automation config

  12       Server & Infrastructure India + ME regions, server plan,
                                   Kubernetes, CI/CD

  13       Ecom Build              WordPress + Nexus layer, Flutter app,
                                   Build Console

  14       SaaS & Tenancy Model    Plans, isolation, feature flags,
                                   onboarding

  15       Build Sequence          20-week phased delivery plan
  -------- ----------------------- ---------------------------------------

+-----------------------------------------------------------------+
| **SECTION 1**                                                   |
|                                                                 |
| **Company & Product Vision**                                    |
|                                                                 |
| *What Ecom Nexus is, what it builds toward, and how Zeron runs  |
| through everything*                                             |
+-----------------------------------------------------------------+

**1.1 The Company**

Ecom Nexus Pvt Ltd builds commerce intelligence infrastructure for
Indian and Middle East ecommerce businesses. The model mirrors
Freshworks --- multiple products sharing one AI (Zeron), one data layer,
and one platform --- delivered as fully managed SaaS. Clients never
host, never maintain servers, never configure infrastructure.

**1.2 Two Products**

  ------------- ------------------------------- --------------- -----------
  **Product**   **What it is**                  **Target        **Entry
                                                customer**      price**

  Ecom Nexus    Commerce operations and         Sellers with    ₹4,999/mo
                intelligence platform. OMS, AI  50+ orders/day  Starter
                Bot & Workflows, Engagement &   who need full   
                Retention, WMS, Store           operations      
                Fulfilment & POS, Warranty &    management      
                Expiry, Marketplace Hub,                        
                Finance & Reconciliation,                       
                Custom Products.                                

  Ecom Build    Commerce presence platform.     Any seller      ₹1,999/mo
                Website builder (WordPress +    needing a       Launch
                Nexus layer), Mobile App        professional    
                builder (Flutter + Build        storefront,     
                Console), Fast Commerce add-on. mobile app, or  
                                                quick commerce  
                                                presence        
  ------------- ------------------------------- --------------- -----------

**1.3 Zeron --- The AI Across Everything**

Zeron is not a chatbot. It is the intelligence service that runs inside
every module of both products. Like Freddy in Freshworks --- same AI
brand, different context per surface. Zeron is a Django service with its
own API. Every other app calls it. Clients see \'Powered by Zeron\' in
every intelligent feature.

  -------------- ---------------- ------------------------------------
  **Surface**    **Zeron role**   **What it does**

  OMS dashboard  Operations AI    Pre-analyses every ticket, flags
                                  fraud, suggests carrier, answers
                                  operator questions in natural
                                  language

  Ecom Build     Content AI       Product descriptions, SEO titles,
  (web)                           banner copy, launch assistant, meta
                                  tag writer

  Ecom App       Shopping AI      Natural language search, size
  (Flutter)                       recommendations, post-order support
                                  without human

  WhatsApp Bot   Conversational   Intent detection, full checkout,
                 AI               post-order tracking, return
                                  initiation

  Engagement     Campaign AI      Writes campaign copy, picks best
  module                          send channel, predicts win-back
                                  product per customer

  Finance module Reconciliation   Detects anomalies, explains
                 AI               discrepancies, auto-drafts carrier
                                  claim reports

  Marketplace    Commerce AI      Dead stock alerts, replenishment
  Hub                             formula, true margin per SKU per
                                  platform
  -------------- ---------------- ------------------------------------

+-----------------------------------------------------------------+
| **SECTION 2**                                                   |
|                                                                 |
| **Architecture Principles**                                     |
|                                                                 |
| *The decisions that shape every module, every model, every API* |
+-----------------------------------------------------------------+

**2.1 Modular Monolith**

One Django project per product. Multiple Django apps within it. Each app
owns its models, serializers, views, signals, Celery tasks, and admin
registrations. Apps communicate internally via Django signals.
Cross-product events use Kafka. No microservices at this stage ---
premature decomposition is the most common early-stage mistake.

> *Shopify ran on a Rails monolith through \$197B GMV. Architecture
> decisions matter more than framework. The monolith is written with
> strict boundaries --- extracting a specific app when a genuine
> bottleneck emerges is a refactor, not a rewrite.*

**2.2 Independent Reusable Django Apps**

Every nexus\_\* app is packaged as a Python package (pyproject.toml).
Apps can be installed in any Django project via pip from a private
registry. This enables native reuse in Nearpik --- pip install
nexus_customers, nexus_payments, nexus_notifications --- same models,
same API patterns, different database and tenant space.

**2.3 Plugin Architecture**

Plugins are Django apps installed in the project but activated per
tenant via PluginConfig in the database. The PluginRegistry (nexus_core)
checks active plugins for the current tenant on every request. Plugin
routes, models, and admin views register at startup --- activation
controls tenant access, not code loading.

**2.4 SaaS-First Tenancy**

Every database table has a tenant_id column. django-tenants creates a
dedicated PostgreSQL schema per tenant for complete data isolation.
TenantMiddleware resolves tenant from JWT or API key on every request
and sets it in thread-local storage. Custom Django ORM manager
auto-scopes every query. PostgreSQL Row Level Security adds a third
enforcement layer at the database itself.

**2.5 AI Natively Integrated at Core**

AI is not a bolt-on feature. nexus_zeron is a core app loaded on every
request. It provides the AI router, async Celery inference task queue,
usage logger, and per-tenant rate limiter. Every other app imports from
nexus_zeron.tasks. Ollama runs locally --- zero API cost for 80% of
operations. Three-model stack (Ollama → Gemini → Claude) selected
automatically.

**2.6 Maximum Configuration Flexibility**

Every business rule is a database record. COD limit, NDR max attempts,
SLA thresholds, return window days, carrier priority, tax rates,
notification templates --- all stored in PostgreSQL, editable via the
Settings panel, effective immediately without a deployment. This is the
WordPress admin philosophy applied to ecommerce operations.

**2.7 Scale Like Freshworks**

- Shared compute infrastructure across all tenants --- one Kubernetes
  cluster per region serves all tenants

- Isolated data per tenant --- PostgreSQL schema isolation, Redis key
  prefix, Kafka topic prefix, S3 folder prefix

- Independent service scaling --- app pods scale horizontally, AI server
  scales with GPU nodes, DB scales with read replicas

- Enterprise tenants get dedicated database clusters --- same pattern
  Freshworks uses for large accounts

- Canary deployments --- 10% of traffic tests new code before full
  rollout. Automatic rollback on degradation

+-----------------------------------------------------------------+
| **SECTION 3**                                                   |
|                                                                 |
| **Complete Technology Stack**                                   |
|                                                                 |
| *Every tool, every library, every service --- and why each was  |
| chosen*                                                         |
+-----------------------------------------------------------------+

**3.1 Backend**

  ---------------- ------------------------------- ------------- -----------------------
  **Component**    **Technology**                  **Version**   **Purpose**

  Web framework    Django                          5.1.x         Core framework ---
                                                                 modular, battle-tested,
                                                                 ERPNext-compatible
                                                                 Python

  REST API         Django REST Framework           3.15.x        All API endpoints,
                                                                 serializers, viewsets,
                                                                 permissions

  Authentication   djangorestframework-simplejwt   5.x           JWT tokens, refresh
                                                                 tokens, per-tenant
                                                                 claims in payload

  Multi-tenancy    django-tenants                  3.7.x         PostgreSQL schema per
                                                                 tenant, URL routing,
                                                                 shared apps

  Async tasks      Celery                          5.4.x         All background jobs: AI
                                                                 inference, PDF
                                                                 generation,
                                                                 notifications, sync

  Task broker      Redis 7                         7.x           Celery broker + result
                                                                 backend + application
                                                                 cache + rate limiting

  Event bus        Kafka (KRaft mode)              3.7.x         Cross-module events,
                                                                 carrier webhook
                                                                 fan-out, audit
                                                                 streaming

  Job scheduling   Celery Beat                     5.4.x         Cron jobs: daily RFM
                                                                 scoring, platform sync,
                                                                 SLA checks, fee accrual

  WebSockets       Django Channels                 4.x           Real-time dashboard:
                                                                 live order status,
                                                                 ticket count badge
                                                                 updates

  File storage     MinIO (self-hosted) / AWS S3    ---           Invoices PDF, shipping
                                                                 labels, design files,
                                                                 settlement CSVs

  Full-text search PostgreSQL FTS                  16.x          Order search, product
                                                                 search, customer lookup
                                                                 --- no Elasticsearch
                                                                 needed initially

  PDF generation   ReportLab + WeasyPrint          ---           GST invoices,
                                                                 manifests, claim
                                                                 reports, packing slips

  WSGI server      Gunicorn                        21.x          Production HTTP server
                                                                 --- sync Django views

  ASGI server      Uvicorn                         0.30.x        Django Channels
                                                                 WebSocket handling

  Reverse proxy    Nginx                           1.26.x        SSL termination, static
                                                                 files, upstream load
                                                                 balancing
  ---------------- ------------------------------- ------------- -----------------------

**3.2 AI Stack**

  --------------- ------------------- ------------------------------
  **Component**   **Technology**      **Purpose**

  Local LLM       Ollama              Qwen2.5:7B + Llama3.1:8B on
  server                              GPU. Zero cost for 80% of
                                      inference.

  AI              LangChain +         Python-native --- direct
  orchestration   LangGraph           import, no HTTP bridge. Prompt
                                      templates, output parsers, RAG
                                      chains, multi-step agents.

  Vector store    ChromaDB            Semantic search over business
                                      data --- powers Zeron answers
                                      from real records

  Embeddings      nomic-embed-text    Converts text to vectors.
                  via Ollama          Stored in Chroma. Local, free.

  Bot flows       Flowise             Visual builder for WhatsApp
                                      bot flows only. Calls Ollama
                                      on same server.

  Content         Gemini Flash 2.0    Product descriptions, campaign
  generation      API                 copy, SEO titles --- better
                                      creative quality

  Complex         Claude Haiku 4.5    Fraud analysis, reconciliation
  reasoning       API                 root cause, complex return
                                      reasoning
  --------------- ------------------- ------------------------------

**3.3 Frontend**

  ---------------- --------------------- ---------------------------
  **Surface**      **Technology**        **Notes**

  OMS dashboard    React 18 + Vite +     SPA calling Django REST
                   TypeScript + Tailwind API. Real-time via Django
                                         Channels.

  Admin/Settings   React 18 (embedded in Separate route (/settings)
  panel            OMS)                  with RBAC guards. Microsoft
                                         Admin Center layout.

  Ecom Build       WordPress 6.x +       PHP --- Nexus plugins
  storefront       WooCommerce + 8 Nexus override WC checkout,
                   plugins               products, orders, payments.

  Mobile app       Flutter 3.x + Dart    Single codebase → iOS +
                                         Android. Nexus widget
                                         library + plugin system.

  Django Admin     Django built-in       Internal Nexus team ops
                                         panel --- tenant
                                         management, support
                                         tooling.
  ---------------- --------------------- ---------------------------

+-----------------------------------------------------------------+
| **SECTION 4**                                                   |
|                                                                 |
| **Django App Catalogue**                                        |
|                                                                 |
| *Every app, its responsibility, models, and APIs*               |
+-----------------------------------------------------------------+

**4.1 Core Apps --- Always Loaded**

**nexus_core --- Foundation**

The foundation everything else depends on. Tenant resolution, user
management, JWT auth, plugin registry, feature flags, global settings
store, request middleware, audit logging.

  ---------------- ------------------------- --------------------------
  **Model**        **Key fields**            **Purpose**

  Tenant           schema_name, name, plan,  One row per organisation.
                   region, is_active         django-tenants routes DB
                                             by schema_name.

  TenantSettings   tenant, key, value,       Key-value config store.
                   data_type, is_sensitive   300+ configurable business
                                             rules per tenant.

  User             tenant, email, phone,     Platform user. Role
                   role, is_active,          controls all module and
                   last_login                settings access.

  ApiKey           tenant, key_hash, name,   For external integrations.
                   scopes_json,              Scoped to specific API
                   rate_limit_rpm            endpoints.

  PluginConfig     tenant, plugin_name,      Which plugins active per
                   is_active, config_json    tenant. Checked by
                                             PluginRegistry.

  FeatureFlag      tenant, flag_name,        Per-tenant feature
                   is_enabled, rollout_pct   toggles. Changed without
                                             deployment.

  AuditLog         tenant, user, action,     Immutable change log.
                   model_name, object_id,    Compliance requirement for
                   before_json, after_json,  enterprise.
                   ip                        
  ---------------- ------------------------- --------------------------

**nexus_products --- Single SKU Master**

One product record across all surfaces. Changes in OMS propagate to
storefront, app, WhatsApp catalog, and marketplace listings
automatically.

- Product: sku, name, description, category, hsn_code, tax_class, brand,
  weight, dimensions, status, is_custom_product, production_sla_hours

- ProductVariant: product, sku, attributes_json (size/colour/etc.),
  price, compare_price, cost_price, weight_override, stock_status

- ProductCategory: name, parent, slug, meta_title, meta_description ---
  nested tree (mptt)

- ProductAttribute: name, values_json, is_variant_attribute,
  display_order

- ProductImage: product, variant, url, alt_text, display_order,
  is_primary

**nexus_inventory --- Stock Bucket Architecture**

All stock exists in StockBucket records with explicit bucket types.
Never stored as a product field. The complete picture: self-owned
buckets (your warehouse) and platform-owned buckets (FBA/Blinkit etc.).

- StockBucket: product, variant, warehouse, bucket_type
  (AVAILABLE/SOFT_RESERVED/HARD_RESERVED/IN_TRANSFER_PREP/DAMAGED/QUARANTINE),
  quantity

- PlatformInventory: product, variant, platform, confirmed_qty,
  in_transit_qty, reorder_point, safety_stock, min_transfer_qty,
  max_stock, sales_velocity_7d, sales_velocity_30d, days_of_supply,
  last_synced_at

- InventoryTransaction: product, variant, from_bucket, to_bucket,
  quantity, reason, reference_type, reference_id, created_by --- every
  movement logged

- TransferOrder: from_warehouse, to_platform, sku_list_json, qty_sent,
  qty_confirmed, status, carrier_awb, discrepancy_qty, claim_ticket

- PlatformThreshold: product, platform, reorder_point, min_transfer_qty,
  max_stock, safety_stock, lead_time_days --- editable per SKU per
  platform

**nexus_customers --- Unified Identity**

Phone-first customer identity. One record regardless of channel ---
website, app, WhatsApp, POS, marketplace. RFM scored daily by Celery
Beat.

- Customer: phone, email, name, tenant_id, rfm_score, rfm_segment
  (CHAMPION/LOYAL/AT_RISK/LOST/NEW), cod_refused_count, cod_rto_count,
  lifetime_value, first_order_at, last_order_at, source_channel

- CustomerAddress: customer, line1, line2, city, state, pincode,
  country, is_default, label (HOME/WORK/OTHER)

- CustomerSegment: name, description, rules_json, member_count,
  last_computed_at --- dynamic, Celery Beat recomputes daily

**nexus_payments --- Immutable Ledger**

Every payment event stored permanently. Gateway-agnostic. Razorpay,
PhonePe, Cashfree all normalised to the same Payment model.

- Payment: order, amount_paise, currency, method
  (UPI/CARD/NET_BANKING/WALLET/COD), gateway, gateway_ref, status,
  captured_at, webhook_payload

- Refund: payment, amount_paise, reason, gateway_ref, status
  (INITIATED/PROCESSING/COMPLETED/FAILED), initiated_at, completed_at

- PaymentLink: order, url, amount_paise, gateway, expires_at, paid_at,
  reminder_sent_at

- CODRemittance: carrier, awb, order, expected_paise, received_paise,
  remittance_date, remittance_ref, status, discrepancy_paise

**nexus_notifications --- Multi-Channel Dispatch**

Template-based notification system. Channel routing controlled by
order.comm_channel flag. All sends logged with full payload for audit
and retry.

- NotificationTemplate: tenant, event_type, channel
  (EMAIL/SMS/WHATSAPP/PUSH), subject, body_template, variables_json,
  is_active

- NotificationLog: recipient_phone, recipient_email, template, channel,
  status (SENT/FAILED/DELIVERED), provider, error_msg, sent_at

- NotificationPreference: customer, channel, event_type, is_enabled ---
  per-customer opt-in/out

**nexus_zeron --- AI Gateway**

The AI service for the entire platform. Routes to Ollama/Gemini/Claude
based on task type. All inference is async Celery tasks. Rate limiting,
usage logging, prompt versioning.

- ZeronTask: task_type, input_json, output_json, provider
  (OLLAMA/GEMINI/CLAUDE), model, tokens_in, tokens_out, latency_ms,
  tenant_id, created_at

- ZeronRateLimit: tenant, window_start, request_count, token_count ---
  per-tenant quota enforcement

- ZeronPrompt: task_type, version, system_prompt, user_template,
  output_schema_json, is_active --- versioned prompt management

**4.2 Feature Modules**

**nexus_orders --- Order Lifecycle**

The heart of the OMS. Complete lifecycle management for B2C and B2B
self-ship orders. Status transitions are Django signals triggering
Celery tasks. Platform-fulfilled orders are handled by nexus_marketplace
--- they never enter this pipeline.

- Order: tenant, order_number (NXS-2026-XXXXX), channel, source,
  customer, status, fulfilment_type (SELF_SHIP/PLATFORM_FULFILLED),
  payment_method, payment_status, comm_channel (EMAIL_SMS/WHATSAPP),
  grand_total_paise, ai_risk_score, checkout_token,
  selected_carrier_code, carrier_recommendation_note

- OrderLineItem: order, product, variant, sku, name, quantity,
  unit_price_paise, line_total_paise, cancelled_qty, production_job (FK
  nullable --- custom products)

- OrderStatusHistory: order, from_status, to_status, changed_by, reason,
  automation_trigger, created_at --- full audit trail

**nexus_logistics --- Independent Logistics Engine**

Manages all carrier operations independently. Can be called by any
surface. OMS uses it for fulfilment. Checkout Intelligence uses it for
delivery estimates. WhatsApp bot uses it for tracking queries.

- Carrier: code, name, is_active, supports_cod, api_type,
  api_credentials_encrypted, tracking_url_template, ndr_max_attempts,
  ndr_auto_retry, supported_region

- Shipment: order, carrier, awb, status, label_url, weight_declared_g,
  weight_billed_g, cost_paise, picked_up_at, delivered_at, pod_verified

- Manifest: carrier, status (OPEN/PRINTED/CLOSED), manifest_date,
  shipment_count, total_cod_value, printed_at, printed_by

- ShipmentEvent: shipment, event_type, location, timestamp, raw_payload
  --- every carrier webhook event stored

- NDR: shipment, attempt_number, reason, customer_response, ai_verdict,
  ai_confidence, resolution, resolved_at

- CarrierRoutingRule: tenant, priority, conditions_json, carrier_code
  --- configurable per-tenant routing rules

**nexus_finance --- Financial Operations**

Invoice generation, carrier reconciliation, platform settlement
processing, GST/VAT compliance, ERP sync. The complete financial layer.

- Invoice: order, number, gstin_seller, gstin_buyer, line_items_json,
  subtotal_paise, cgst_paise, sgst_paise, igst_paise, cess_paise,
  grand_total_paise, pdf_url, irn (e-invoice), is_cancelled

- CarrierReconciliation: carrier, shipment, type
  (COD_REMITTANCE/RTO_CHARGE/WEIGHT_DISPUTE/NDR_DISPUTE/POD_DISPUTE/LOST_SHIPMENT),
  expected_paise, actual_paise, difference_paise, status
  (PENDING/CLAIMED/SETTLED/WRITTEN_OFF), claim_pdf_url

- SettlementFile: carrier, upload_url, period_start, period_end,
  processed_at, total_rows, matched_count, discrepancy_count,
  parsed_data_json

- TaxRule: tenant, hsn_code, product_type, intra_state_rate,
  inter_state_rate, cess_rate, effective_from, effective_to

- PlatformSettlement: platform, settlement_ref, gross_paise,
  commission_paise, fulfilment_fee_paise, storage_fee_paise,
  other_deductions_paise, net_payout_paise, order_count, period_start,
  period_end

**nexus_engagement --- Customer Retention**

Loyalty engine, campaign builder, automated journeys. Zeron writes all
copy. Celery Beat executes scheduled campaigns and automation triggers.

- LoyaltyProgram: tenant, name, points_per_100_rupees,
  redemption_rate_paise_per_point, tiers_json (name/min_points/benefits
  per tier)

- CustomerLoyalty: customer, points_balance, tier, lifetime_points,
  joined_at, tier_achieved_at

- LoyaltyTransaction: customer, points, type (EARN/REDEEM/EXPIRE/BONUS),
  order, reference

- Campaign: tenant, name, target_segment, channel, subject,
  message_template, status, scheduled_at, sent_count, open_count,
  click_count, conversion_count, revenue_attributed_paise

- AutomationFlow: tenant, trigger_event
  (CART_ABANDONED/ORDER_DELIVERED/INACTIVE_30D/INACTIVE_60D/BIRTHDAY/etc.),
  steps_json (delay_hours + action + channel), is_active

- ReferralCode: customer, code, uses_count, total_reward_paise_given

**nexus_marketplace --- Platform-Fulfilled Segment**

Completely separate from self-ship pipeline. Tracks FBA/Flipkart
FF/Blinkit/Zepto/Swiggy/BB Now orders for analytics, fee calculation,
and financial reconciliation. Operators never see these in OMS Ongoing
Orders.

- MarketplaceOrder: platform, external_order_id, sku, variant, qty,
  selling_price_paise, commission_paise, fulfilment_fee_paise,
  storage_fee_paise, net_payout_paise, status, order_date, tenant_id

- PlatformFee: platform, sku, date, storage_fee_paise,
  positioning_fee_paise, other_fees_paise --- daily fee accrual

- MarketplacePnL: platform, sku, period, revenue_paise, cogs_paise,
  commission_paise, fulfilment_fee_paise, storage_fee_paise,
  inbound_cost_paise, return_cost_paise, true_margin_paise,
  true_margin_pct --- daily Celery Beat calculation

**nexus_returns --- Returns & QC**

Return requests from any channel, AI analysis via Zeron, QC workflow,
refund trigger, inventory restock. Returns Intelligence powered natively
by LangChain.

- Return: order, customer, reason, status
  (REQUESTED/APPROVED/REJECTED/PICKUP_SCHEDULED/IN_TRANSIT/RECEIVED/QC_PASS/QC_FAIL/REFUNDED),
  images_json, ai_verdict, ai_confidence, ai_reasoning, approved_by,
  refund_amount_paise, qc_result, qc_photos_json

- ReturnShipment: return_request, carrier, awb, pickup_scheduled_at,
  received_at, qc_completed_at

**nexus_tickets --- AI Ticket Intelligence**

Every operational exception becomes a pre-analysed ticket. Human
confirms --- never investigates. Override logged for continuous prompt
improvement.

- Ticket: tenant, type
  (NDR/RETURN/FRAUD/INVENTORY/RECONCILIATION/SLA/COMPLAINT/QUALITY),
  priority, status
  (AI_PROCESSED/PENDING_REVIEW/CONFIRMED/OVERRIDDEN/ESCALATED/RESOLVED),
  reference_id, ai_verdict, ai_confidence, ai_reasoning, ai_flags_json,
  operator_action, override_reason, resolved_at

- TicketContext: ticket, context_json --- rich data snapshot fed to AI:
  order details, customer history, policy rules, similar past tickets

- AIOverride: ticket, original_verdict, operator_choice, reason ---
  learning dataset for prompt improvement

**4.3 Plugin Apps**

**nexus_wms --- Warehouse Management System**

Advanced warehouse operations. Zones, bins, barcode-based pick tasks,
cycle count. Activated only for tenants with WMS plugin enabled in
PluginConfig.

- WarehouseZone: warehouse, name, zone_type
  (RECEIVE/STORAGE/PACK/DISPATCH/RETURN), is_active,
  temperature_controlled

- BinLocation: zone, code, row, shelf, position, max_capacity_units,
  current_sku_count

- PickTask: order, operator, bin_locations_json, status
  (ASSIGNED/IN_PROGRESS/COMPLETED), started_at, completed_at

- CycleCount: warehouse, initiated_by, status, discrepancies_json,
  completed_at

**nexus_pos --- Store Fulfilment & POS**

- POSSale: store, operator, items_json, subtotal_paise, tax_paise,
  total_paise, payment_method, receipt_url, session

- ClickCollectOrder: order, store, ready_at, collected_at,
  collection_otp

- POSSession: operator, store, opened_at, closed_at, cash_opening_paise,
  cash_closing_paise, sales_total_paise, discrepancy_paise

**nexus_warranty --- Warranty & Expiry Management**

- WarrantyRecord: order_line_item, customer, product, serial_number,
  warranty_months, start_date, expiry_date, is_active, claim_count

- WarrantyClaim: warranty, customer, issue_description, images_json,
  status (OPEN/IN_REVIEW/APPROVED/REJECTED/RESOLVED), resolution_notes

- ExpiryBatch: product, variant, batch_number, manufacture_date,
  expiry_date, quantity_remaining, location --- FEFO tracking

**nexus_custom_products --- Custom & On-Demand**

- ProductionJob: order_line_item, status
  (QUEUED/DESIGN_APPROVAL/IN_PRODUCTION/QC/READY/DISPATCHED), vendor,
  design_file_url, customer_spec_json, production_sla_hours, started_at,
  completed_at

- DesignApproval: production_job, preview_url, sent_to_customer_at,
  customer_approved_at, changes_requested_json

- PrintVendor: name, api_type (PRINTFUL/PRINTIFY/CUSTOM),
  api_credentials_encrypted, supported_product_types_json,
  turnaround_days

**nexus_erp --- ERPNext Bridge**

- ERPSyncLog: direction (TO_ERP/FROM_ERP), entity_type
  (SALES_INVOICE/CREDIT_NOTE/PAYMENT_ENTRY/PURCHASE_ORDER/JOURNAL_ENTRY),
  nexus_id, erp_doctype, erp_name, status, error_msg, synced_at

- ERPMapping: nexus_model, nexus_id, erp_doctype, erp_name ---
  bidirectional ID mapping table

**nexus_b2b --- B2B Portal**

- B2BAccount: customer, company_name, gstin, credit_limit_paise,
  payment_terms (NET30/NET60/NET90/PREPAID), account_manager,
  outstanding_paise

- B2BPurchaseOrder: b2b_account, po_number, items_json, total_paise,
  status (PENDING/CREDIT_APPROVED/REJECTED/FULFILLED),
  credit_check_passed

- B2BPriceTier: product, b2b_account, min_quantity, price_paise ---
  volume and account-specific pricing

+-----------------------------------------------------------------+
| **SECTION 5**                                                   |
|                                                                 |
| **Database Architecture**                                       |
|                                                                 |
| *Schema design, isolation, migrations, and scalability path*    |
+-----------------------------------------------------------------+

**5.1 Tenancy Model**

  ----------------------- ----------------------------------- ----------------
  **Schema**              **Contents**                        **Isolation
                                                              level**

  public                  Tenant, User (platform-level),      Accessible to
                          ApiKey --- routing and auth only    Nexus platform
                                                              only

  tenant\_{schema_name}   All business models: orders,        Accessible only
                          products, inventory, customers,     to that tenant
                          payments, tickets, etc.             ---
                                                              django-tenants
                                                              routes the DB
                                                              connection

  shared                  Global lookup tables: countries,    All tenants
                          pincodes, HSN codes, carrier codes  read-only
                          --- read-only reference data        
  ----------------------- ----------------------------------- ----------------

**5.2 Universal Model Fields**

Every business model in every app includes: id (UUID, primary key),
tenant_id (FK to Tenant, indexed), created_at (timestamptz UTC),
updated_at (timestamptz UTC), created_by (FK to User nullable),
is_deleted (boolean, soft delete). These are enforced via a
NexusBaseModel abstract class that all models inherit.

**5.3 Financial Data Rules**

- All monetary values stored as Integer in smallest currency unit (paise
  for INR, fils for AED). Never floats.

- Display layer divides by 100 and formats with locale. Calculation
  layer uses integers throughout.

- Tax amounts stored separately (cgst_paise, sgst_paise, igst_paise,
  vat_paise) --- never combined.

**5.4 Data Protection**

- Soft deletes on all critical models --- is_deleted=True + deleted_at
  timestamp. No hard deletes on Orders, Customers, Products, Payments.

- Sensitive fields (carrier API credentials, payment gateway secrets)
  encrypted at rest via django-cryptography.

- PII fields (customer name, phone, email, address) in tenant schema ---
  data residency enforced at infrastructure level.

**5.5 Migration Discipline**

Every schema change is a Django migration file. Zero manual ALTER TABLE
in production. Expand-contract pattern for zero-downtime: add nullable
column → deploy code supporting both → backfill → make non-null in next
release. Every PR includes migrations alongside code. Migration review
is mandatory.

**5.6 Scalability Path**

  ------------ ------------------ ------------------------- -------------
  **Stage**    **Volume**         **DB action**             **Trigger**

  1 --- Launch 0-10K orders/day   Single primary + 1 read   Now
                                  replica per region        

  2 --- Growth 10K-100K           Add read replicas.        Primary CPU
               orders/day         PgBouncer connection      \>60%
                                  pooling.                  sustained

  3 --- Scale  100K-500K          Reporting replicas.       Read replica
               orders/day         Archive old orders to     lag \>1
                                  cold schema.              second

  4 ---        500K+/day          Tenant sharding by        Single
  Enterprise                      tenant_id range. Hot      cluster
                                  tenants on dedicated      ceiling
                                  clusters.                 reached
  ------------ ------------------ ------------------------- -------------

+-----------------------------------------------------------------+
| **SECTION 6**                                                   |
|                                                                 |
| **Order Pipelines**                                             |
|                                                                 |
| *Self-ship and platform-fulfilled --- completely separate       |
| flows*                                                          |
+-----------------------------------------------------------------+

**6.1 Self-Ship Pipeline**

  ------------------ ------------------- -----------------------------
  **Status**         **Who triggers**    **Automated actions**

  PENDING_PAYMENT    Channel webhook /   Fraud score, inventory soft
                     API                 reserve, customer upsert,
                                         payment link sent

  CONFIRMED          Payment webhook     Invoice generated, inventory
                     (HMAC verified) or  hard-reserved, carrier
                     COD submit          auto-selected, customer
                                         notified

  PROCESSING         Operator or WMS     Pick task created if WMS
                     pick task           active, packing slip
                                         available for print

  PACKED             Operator prints     AWB via carrier API,
                     label               inventory decremented, label
                                         URL saved

  READY_FOR_PICKUP   Operator generates  Manifest PDF created, carrier
                     manifest            pickup scheduled via API

  SHIPPED            Operator prints     All manifest orders SHIPPED,
                     manifest            dispatch WhatsApp+SMS,
                                         marketplace AWB push

  IN_LOGISTICS       Carrier pickup      Tracking active, OFD
                     webhook             notification when carrier
                                         marks Out for Delivery

  DELIVERED          Carrier delivery    POD verification WhatsApp,
                     webhook             return window timer starts,
                                         warranty record if applicable

  ON_HOLD            Inventory conflict  Customer delay notification,
                     or manual           ops team alerted, AI ticket
                                         if automated

  UNDER_REVIEW       Fraud score above   Fraud ticket raised, AI
                     threshold           analysis, no customer
                                         notification

  CANCELLED          Manual / RTO /      Inventory released, refund
                     fraud / timeout     triggered if prepaid,
                                         cancellation comms
  ------------------ ------------------- -----------------------------

> *B2B orders follow the identical pipeline but require a credit check
> gate before CONFIRMED status. The nexus_b2b plugin adds this gate ---
> the core order engine is unchanged.*

**6.2 Platform-Fulfilled --- Completely Separate**

Orders fulfilled by Amazon FBA, Flipkart FF, Blinkit, Zepto, Swiggy, BB
Now never enter the self-ship pipeline. They live exclusively in
nexus_marketplace. Operators never see them in OMS Ongoing Orders. The
separation is architectural --- different models, different Celery
tasks, different admin views.

  ------------------- ----------------------- -----------------------
  **Capability**      **Self-ship             **Platform-fulfilled
                      (nexus_orders)**        (nexus_marketplace)**

  OMS Ongoing Orders  Yes --- operator works  Never appears here
  list                these daily             

  Label printing      Yes --- Nexus generates No --- platform handles
                      via carrier API         

  Manifest generation Yes --- Nexus creates   No --- platform manages
                      and manages             pickup

  NDR handling        Yes --- Nexus           No --- platform
                      processes, operator     resolves internally
                      decides                 

  Carrier webhooks    Yes --- Nexus receives  No --- platform
                      and acts on all         receives

  Inventory tracking  nexus_inventory         nexus_marketplace
                      StockBucket             PlatformInventory
                      (self-owned)            (platform-owned)

  Revenue event       On payment capture      On platform settlement
                                              file upload

  Returns pipeline    Full nexus_returns QC   Tracked for
                      workflow                reconciliation only ---
                                              platform handles
                                              physical return
  ------------------- ----------------------- -----------------------

+-----------------------------------------------------------------+
| **SECTION 7**                                                   |
|                                                                 |
| **Logistics Module**                                            |
|                                                                 |
| *Independent engine --- callable by any surface*                |
+-----------------------------------------------------------------+

**7.1 Independence**

nexus_logistics exposes standalone API endpoints at /api/logistics/. Any
surface --- OMS, Checkout Intelligence, Ecom Build, third-party
integrations --- can call it directly. The OMS uses it for fulfilment
dispatch. Checkout Intelligence uses it for real-time delivery
estimates. The WhatsApp bot uses it for order tracking queries.

**7.2 Carrier Integration**

  ------------- ------------ ------------------------ -----------------
  **Carrier**   **Region**   **Capabilities**         **Integration**

  Shiprocket    India        AWB, label, manifest,    REST API +
                             tracking, NDR, COD, RTO  webhook

  Delhivery     India        AWB, label, manifest,    REST API +
                             tracking, NDR, COD, RTO, webhook
                             weight dispute           

  Ekart         India        AWB, label, tracking,    REST API +
                             NDR, COD                 webhook

  NimbusPost    India        Rate shop, AWB,          REST API +
                             tracking, COD            webhook

  Blue Dart     India        Premium, tracking,       REST API +
                             non-COD                  webhook

  DTDC          India        Wide pincode coverage,   REST API +
                             COD                      webhook

  Shadowfax     India        Same-day, hyperlocal,    REST API +
                             COD                      webhook

  Aramex        Middle East  Cross-border, premium,   REST API +
                             tracking                 webhook

  SMSA          Saudi Arabia Saudi primary carrier,   REST API +
                             COD                      webhook

  Fetchr        UAE          UAE primary, COD,        REST API +
                             doorstep collection      webhook

  Generic       Any          Manual AWB entry,        Webhook receiver
  adapter                    webhook status           only
  ------------- ------------ ------------------------ -----------------

**7.3 Carrier Routing Rules**

Rules stored in CarrierRoutingRule, evaluated in priority order. Match
conditions: payment_method (COD), weight_range_grams,
declared_value_range_paise, pincode_prefix, product_category, channel,
is_b2b. First match wins. If no match --- cheapest serviceable carrier
selected by rate shop API call.

**7.4 NDR Intelligence**

Every failed delivery creates an NDR record. Zeron (Qwen2.5:7B via
Ollama) analyses: attempt count, NDR reason, customer COD history,
declared value, pincode fraud patterns, time since last attempt. Returns
structured verdict with confidence score. Operator confirms in one
click. Fake NDR pattern detection runs hourly via Celery Beat.

+-----------------------------------------------------------------+
| **SECTION 8**                                                   |
|                                                                 |
| **Finance & Tax Engine**                                        |
|                                                                 |
| *GST, VAT, reconciliation, settlements, and ERP sync*           |
+-----------------------------------------------------------------+

**8.1 Tax Engine**

  ------------------- ------------------------- ---------------------
  **Scenario**        **Tax logic**             **Storage**

  India ---           CGST + SGST (equal halves cgst_paise +
  intra-state sale    of GST rate)              sgst_paise on Invoice

  India ---           IGST (full GST rate)      igst_paise on Invoice
  inter-state sale                              

  India ---           Zero rate (books,         All tax fields = 0,
  GST-exempt products unprocessed food, etc.)   tax_exempt=True

  UAE --- standard    VAT 5% flat               vat_paise on Invoice
  supply                                        

  B2B --- reverse     Buyer liable for tax      reverse_charge=True
  charge                                        flag on Invoice

  Composite dealer    Composition tax rate flat composition_rate
                                                applied, no input tax
                                                credit
  ------------------- ------------------------- ---------------------

**8.2 Invoice Generation**

GST/VAT-compliant invoice auto-generated on order CONFIRMED (prepaid) or
on dispatch (COD). ReportLab generates the PDF in the tenant\'s
configured format. Stored in MinIO/S3. E-invoice IRN generated for
tenants above the threshold via IRP API integration in nexus_erp.

**8.3 Finance Module Structure**

- Invoices tab: all invoices with download, email, bulk ZIP export,
  GSTR-1 JSON export

- Payments tab: payment ledger, COD remittance tracking per carrier,
  remittance dashboard (expected vs received)

- Reconciliation tab --- four sub-tabs:

  - COD sub-tab: upload carrier settlement CSV, AWB-by-AWB matching,
    discrepancy list with one-click claim

  - POD Disputes sub-tab: fake delivery claims, GPS evidence, photo
    proof management

  - RTO + Weight sub-tab: RTO overcharges, weight dispute claims per
    carrier

  - NDR sub-tab: NDR charge disputes, fake NDR evidence, bulk claim
    generation

- Settlements tab: platform settlement files, commission reconciliation,
  net payout tracking

**8.4 ERPNext Integration**

  --------------------- ------------------------ ------------------------------
  **Nexus event**       **ERPNext action**       **Method**

  Order CONFIRMED +     Create Sales Invoice in  Celery task:
  payment captured      ERPNext                  frappe.client.insert(\'Sales
                                                 Invoice\', {\...})

  Refund processed      Create Credit Note       Celery task on
                        against original invoice refund_completed signal

  Low stock alert       Create Purchase Order in Celery task on ticket
  approved by operator  ERPNext                  confirmation

  GRN received in       Increment                Frappe webhook → POST
  ERPNext               nexus_inventory          /api/inventory/grn-received
                        StockBucket              

  COD remittance        Create Payment Entry in  Celery task on remittance
  confirmed             ERPNext                  confirmation

  Platform settlement   Create Journal Entry:    Celery task on settlement
  confirmed             commission/fees/payout   confirmation
  --------------------- ------------------------ ------------------------------

+-----------------------------------------------------------------+
| **SECTION 9**                                                   |
|                                                                 |
| **AI Architecture**                                             |
|                                                                 |
| *Zeron --- natively integrated into core via Python LangChain*  |
+-----------------------------------------------------------------+

**9.1 Three-Model Routing Stack**

  ------------------- -------------- --------------------------- ------------------
  **Task category**   **Provider**   **Model**                   **Rationale**

  NDR, SLA alerts,    Ollama (local) Qwen2.5:7B                  Free, local, fast.
  inventory alerts,                                              Structured JSON
  Zeron chat, intent                                             output. Handles
  classification                                                 80% of all AI
                                                                 volume.

  Fraud verdict,      Claude API     claude-haiku-4-5-20251001   Best reasoning
  return analysis,                                               quality for
  reconciliation root                                            financial and
  cause, complex                                                 fraud analysis.
  reasoning                                                      Low latency.

  Product             Gemini API     gemini-2.0-flash            Better creative
  descriptions,                                                  quality than local
  campaign copy, SEO                                             models.
  meta, WhatsApp                                                 Cost-effective for
  message drafts                                                 content.

  Image-based QC      Gemini API     gemini-2.0-flash (vision)   Local Ollama
  (return photos,                                                models are
  custom product                                                 text-only. Gemini
  preview validation)                                            handles multimodal
                                                                 natively.
  ------------------- -------------- --------------------------- ------------------

**9.2 Ollama Server**

- Hardware per region: NVIDIA RTX 4090 (24GB VRAM), 128GB system RAM,
  16-core CPU, 2TB NVMe

- Models resident in VRAM: Qwen2.5:7B (4.4GB) + Llama3.1:8B (4.7GB) +
  nomic-embed-text (0.3GB) = \~9.4GB. 14GB headroom.

- Both models stay loaded --- zero cold start. Inference 1 is as fast as
  inference 100.

- OLLAMA_NUM_PARALLEL=4. Beyond 4 concurrent → Redis Celery queue.
  Requests wait, nothing crashes.

- Internal network only. Ollama port 11434 is not exposed to the
  internet. Only app servers on the private network reach it.

**9.3 Flowise --- WhatsApp Bot Flows Only**

Flowise runs on the AI server alongside Ollama. It manages WhatsApp bot
conversation flows only --- multi-turn dialogue, session state, and
intent routing. All other AI work (ticket analysis, content generation,
Zeron assistant) is direct Python LangChain in Celery tasks. Flowise
talks to Ollama on localhost --- zero network hop.

**9.4 RAG --- Grounded Answers from Real Data**

ChromaDB stores embeddings of: order summaries, product descriptions,
reconciliation records, ticket resolutions, tenant policy documents.
When operator asks Zeron a question, semantic search retrieves relevant
records. Llama3.1:8B synthesises a grounded answer. \'Which SKU is
unprofitable on Blinkit?\' → retrieves PlatformPnL records → synthesises
with reasoning → answers in 2 seconds.

**9.5 AI Guardrails --- Non-Negotiable**

- Every AI verdict requires human one-click confirmation before any
  action executes. Nexus never autonomously executes based on AI output
  alone.

- Confidence \< 60% → ticket automatically escalated to senior operator.
  Low-confidence verdicts are never the primary suggested action.

- All AI verdicts, confidence scores, reasoning, and flags stored
  permanently on ticket records.

- All operator overrides logged to AIOverride table. Aggregated weekly →
  prompt engineering improvements.

- Per-tenant AI rate limit: 200 requests/hour, 500K tokens/day enforced
  in Redis. Enterprise: custom limits.

+-----------------------------------------------------------------+
| **SECTION 10**                                                  |
|                                                                 |
| **Plugin System**                                               |
|                                                                 |
| *WMS, POS, Warranty, Custom Products, B2B, Hardware*            |
+-----------------------------------------------------------------+

**10.1 Plugin Architecture**

Plugins are Django apps registered in INSTALLED_APPS (always
code-present) but activated per tenant via PluginConfig. The
PluginRegistry checks active plugins per tenant on each request. A
PluginPermission class at the DRF view level returns 403 for
inactive-plugin endpoints. Plugin admin views are hidden in Django Admin
for tenants where the plugin is inactive.

**10.2 Plugin Catalogue**

  --------------- ----------------------- ------------------ --------------------
  **Plugin**      **App name**            **Target tenants** **Core
                                                             capabilities**

  Warehouse       nexus_wms               Merchants with     Zones, bins, pick
  Management                              physical           tasks, cycle count,
                                          warehouse +        barcode scan API
                                          scanners           

  Store           nexus_pos               Merchants with     In-store sales,
  Fulfilment &                            physical retail    click-and-collect,
  POS                                     stores             thermal receipt,
                                                             card terminal

  Warranty &      nexus_warranty          Electronics,       Warranty records,
  Expiry                                  appliances, FMCG   expiry FEFO
                                          with expiry dates  tracking, claim
                                                             workflow, customer
                                                             portal

  Custom Products nexus_custom_products   Print-on-demand,   Production jobs,
                                          made-to-order,     design files, design
                                          personalised       approval, QC gate,
                                          products           vendor API routing

  B2B Portal      nexus_b2b               Wholesalers,       Buyer accounts,
                                          distributors, B2B  credit limits, PO
                                          sellers            ordering, tiered
                                                             pricing, account
                                                             statements

  ERPNext         nexus_erp               Tenants using      Bidirectional sync:
  Integration                             ERPNext/Frappe for invoices, credit
                                          accounting         notes, POs, GRN,
                                                             payment entries

  Hardware        nexus_hardware          Any tenant with    Thermal printers
  Peripherals                             physical hardware  (USB/LAN), barcode
                                          connected          scanners, weighing
                                                             scales, customer
                                                             display

  Fast Commerce   nexus_fast_commerce     Quick commerce     Hyperlocal inventory
                                          sellers targeting  zones, delivery slot
                                          10-min delivery    booking, dark store
                                                             management
  --------------- ----------------------- ------------------ --------------------

**10.3 Hardware Bridge**

nexus_hardware provides a hardware abstraction layer. A lightweight
Python bridge agent runs on the operator\'s local machine (installed via
one-line script). The bridge exposes a local WebSocket server on port
9001. The Nexus React dashboard sends commands to the bridge via
WebSocket. Bridge interfaces with physical devices: ZPL for label
printers, ESC/POS for receipt printers, HID for barcode scanners, Serial
for weighing scales.

+-----------------------------------------------------------------+
| **SECTION 11**                                                  |
|                                                                 |
| **Settings & Admin Panel**                                      |
|                                                                 |
| *Microsoft Admin Center philosophy --- separated, permissioned, |
| complete*                                                       |
+-----------------------------------------------------------------+

**11.1 Design Philosophy**

The Settings panel is architecturally separate from the OMS operations
panel. It lives at a dedicated route (/settings) with its own permission
guards. Only users with explicit SETTINGS_ACCESS permission can see the
Settings link in the sidebar. Operations staff (warehouse operators,
CSR, finance) never see it. This prevents accidental misconfiguration
and enforces least-privilege.

**11.2 Settings Panel Sections**

  ---------------------- ------------------------------- ---------------
  **Section**            **Contents**                    **Min role
                                                         required**

  Organisation           Business name, logo, timezone,  Owner
                         currency, region, GST/VAT       
                         registration, address, MSME     
                         details                         

  Users & Roles          User list, invite user, assign  Owner, Super
                         roles, deactivate user, role    Admin
                         definition matrix, permission   
                         editor                          

  Integrations           Carrier API keys (encrypted     Super Admin, IT
                         storage), payment gateway       Admin
                         config, marketplace API         
                         connections, ERP connection,    
                         webhook endpoints               

  Tax Engine             GST rates per HSN code, VAT     Owner, Finance
                         configuration, tax class        Admin
                         product mapping, e-invoice      
                         threshold, reverse charge       
                         rules, composition scheme       
                         toggle                          

  Logistics Rules        Carrier routing rule builder    Ops Admin
                         (visual), NDR settings per      
                         carrier (max attempts,          
                         auto-retry), COD limits per     
                         pincode, weight-based carrier   
                         selection                       

  Order Settings         Return window days per          Ops Admin
                         category, payment link expiry,  
                         COD order auto-cancel timeout,  
                         fraud score thresholds          
                         (block/review/allow)            

  SLA Rules              Processing SLA hours, dispatch  Ops Admin
                         SLA hours, transit SLA days,    
                         breach alert recipients,        
                         escalation path per stage       

  Notifications          Template editor per event per   Ops Admin,
                         channel, preview, send test,    Marketing
                         brand name variables, opt-out   
                         management                      

  Payment Settings       Active gateways, gateway-level  Finance Admin
                         COD enable/disable, max COD     
                         order value, payment method     
                         restrictions by channel         

  Plugins                Plugin activation per           Super Admin
                         organisation, per-plugin        
                         configuration (e.g. WMS:        
                         warehouse zones, POS: store     
                         locations)                      

  Automation Flows       Engagement automation builder:  Marketing Admin
                         trigger + delay + action per    
                         flow, activate/deactivate per   
                         flow                            

  AI Settings            Zeron model tier selection      Super Admin
                         (Ollama/Gemini/Claude per task  
                         type), monthly AI budget cap,   
                         task-level toggle               

  API & Webhooks         Public API key management,      IT Admin
                         outbound webhook URL            
                         registration, event             
                         subscription selection, webhook 
                         delivery log                    

  Billing                Current plan details, usage     Owner
                         metrics, invoice history,       
                         upgrade/downgrade, payment      
                         method update                   

  Audit Logs             Read-only log of all settings   Owner, Super
                         changes: field, before value,   Admin
                         after value, changed by,        
                         timestamp, IP                   
  ---------------------- ------------------------------- ---------------

**11.3 Role & Permission Matrix**

  ------------ ------------------------ ------------------- ----------------
  **Role**     **Modules accessible**   **Settings access** **Use case**

  Owner        All --- full control     All settings        Business owner
                                        including billing   

  Super Admin  All modules              All settings except Operations head,
                                        billing             tech lead

  Ops Manager  Orders, Logistics,       Logistics Rules,    Day-to-day
               Tickets, Inventory,      SLA Rules, Order    operations
               Reports                  Settings            management

  Warehouse    Orders                   None                Pick, pack,
  Operator     (processing/packed view                      label, manifest
               only), WMS                                   

  CSR          Orders (read + limited   None                Customer
               actions), Tickets,                           support, NDR
               Returns, Customers                           resolution

  Finance      Finance, Reconciliation, Tax Engine, Payment Accounts and
  Manager      Invoices, Payments,      Settings            reconciliation
               Reports                                      

  Marketing    Engagement, CMS, Reports Automation Flows,   Campaign
               (marketing metrics)      Notification        management
                                        Templates           

  IT Admin     Integrations view, API   Integrations, API & Technical
               key management           Webhooks, Plugins   configuration

  Read Only    All modules ---          Audit Logs (view    Auditor,
               view/export only, no     only)               investor,
               create/edit/delete                           observer
  ------------ ------------------------ ------------------- ----------------

+-----------------------------------------------------------------+
| **SECTION 12**                                                  |
|                                                                 |
| **Server & Infrastructure**                                     |
|                                                                 |
| *India + Middle East --- clean, scalable, production-ready*     |
+-----------------------------------------------------------------+

**12.1 Server Plan Per Region**

  ---------------- ---------------------- ---------------------- ------------
  **Server**       **Spec**               **Runs**               **Count**

  App cluster node 8-core CPU / 32GB RAM  Django (Gunicorn),     2 nodes ---
                   / 500GB SSD            Celery workers, Django auto-scale
                                          Channels (Uvicorn),    to 8 via k3s
                                          Nginx reverse proxy    HPA

  AI server        16-core CPU / 128GB    Ollama (Qwen2.5:7B +   1 per region
                   RAM / NVIDIA RTX 4090  Llama3.1:8B), Flowise, --- add 2nd
                   24GB / 2TB NVMe        Celery AI worker       when GPU
                                                                 \>70%

  Data cluster --- 8-core CPU / 64GB RAM  PostgreSQL 16 primary, 1 per region
  primary          / 2TB NVMe SSD         Redis 7 (primary),     
                   (IOPS-optimised)       Kafka broker, MinIO    

  Data cluster --- 8-core CPU / 64GB RAM  PostgreSQL 16 read     1 per region
  replica          / 2TB NVMe SSD         replica, Redis 7       
                                          (replica), Kafka       
                                          broker                 
  ---------------- ---------------------- ---------------------- ------------

**12.2 Regional Configuration**

  --------------- ------------------------- -------------------------
  **Aspect**      **India (Mumbai           **Middle East (Dubai
                  primary)**                primary)**

  Data law        DPDPA --- data never      UAE PDPL --- data never
                  leaves India              leaves UAE

  Currency        INR --- paise (integer    AED, SAR --- fils/halalah
                  storage)                  (integer storage)

  Tax             GST (CGST+SGST/IGST+cess) VAT 5%

  Payment         Razorpay, PhonePe,        Telr, PayTabs, Stripe ME,
  gateways        Cashfree                  COD

  Carriers        Shiprocket, Delhivery,    Aramex, SMSA, Fetchr,
                  Ekart, NimbusPost, Blue   Naqel
                  Dart, DTDC, Shadowfax     

  Marketplaces    Amazon India, Flipkart,   Amazon.ae, Noon, Talabat,
                  Blinkit, Zepto, Swiggy    Careem Now
                  Instamart, BB Now         

  Language        English + Hindi           English + Arabic
  defaults                                  

  Backup region   Hyderabad (ap-south-2)    Bahrain (me-south-1)
  --------------- ------------------------- -------------------------

**12.3 Deployment Pipeline**

1.  Dev pushes to feature branch → PR → mandatory code review → merge to
    main

2.  GitHub Actions: pytest (100% pass required) → mypy type check → ruff
    lint → Docker image build → push to private registry

3.  Auto-deploy to staging: full stack, anonymised production data
    clone, smoke tests

4.  Canary release: 10% of production traffic on new version. Datadog
    monitors error rate, p99 latency, DB query time for 15 minutes

5.  Auto-promote (metrics healthy) or auto-rollback (any metric
    degrades) --- under 90 seconds rollback time

6.  Database migrations run before application deploy in a separate step
    --- expand-contract pattern ensures zero table locks

+-----------------------------------------------------------------+
| **SECTION 13**                                                  |
|                                                                 |
| **Ecom Build**                                                  |
|                                                                 |
| *WordPress + Nexus layer + Flutter app builder*                 |
+-----------------------------------------------------------------+

**13.1 Web Storefront Architecture**

WordPress multisite as the structural base. Each merchant storefront is
one site in the network. Eight Nexus plugins form the intelligence
layer. Merchant sees the Ecom Build dashboard --- not WordPress admin.
WordPress admin is blocked and redirected.

  ----------------- ---------------------------------------- ---------------- --------------------------
  **Plugin**        **WP hook(s)**                           **Replaces**     **Nexus Django API
                                                                              called**

  nexus-core (PHP)  admin_init, login_url                    wp-admin         Auth JWT validation
                                                             entirely,        
                                                             wp-login.php     

  nexus-checkout    woocommerce_available_payment_gateways   WooCommerce      POST /api/checkout/assess
                                                             checkout UI +    
                                                             all WC payment   
                                                             gateways         

  nexus-products    woocommerce_product_data,                WC product       GET /api/products (one-way
                    save_post_product                        creation UI      sync from Nexus)

  nexus-orders      woocommerce_checkout_order_created       WC order         POST /api/orders/ingest
                                                             management, all  
                                                             WC emails        

  nexus-payments    ---                                      All WC payment   POST /api/payments/link
                                                             gateway plugins  

  nexus-inventory   woocommerce_is_purchasable,              WC stock         GET
                    get_stock_quantity                       management       /api/inventory/available

  nexus-zeron       register_block_type,                     Yoast SEO,       POST /api/zeron/generate
                    enqueue_block_editor_assets              manual product   
                                                             copy             

  nexus-seo         wp_head, save_post_product               Yoast/RankMath   GET /api/seo/schema
                                                             entirely         
  ----------------- ---------------------------------------- ---------------- --------------------------

**13.2 Flutter Mobile App**

One Flutter codebase generating iOS and Android apps. The Nexus widget
library provides 40+ pre-built themeable components. Plugin system
extends the app per merchant. Nexus Studio configures appearance. Build
Console handles signing and store submission.

  -------------- ---------------------------- -----------------------
  **Layer**      **Contents**                 **Configurable**

  NexusCore      NexusApp root, NexusTheme    Not configurable ---
  (Dart package) system (60+ tokens),         shared foundation
                 NexusRouter, NexusApiClient, 
                 auth state manager           

  Widget library NxProductCard,               Theme tokens applied
                 NxCheckoutFlow,              globally
                 NxCartDrawer, NxOrderCard,   
                 NxTrackingTimeline,          
                 NxZeronChat, NxReturnFlow,   
                 35+ more                     

  Plugin system  nexus_checkout,              Active plugins selected
                 nexus_loyalty, nexus_zeron,  per merchant in Build
                 nexus_reviews, nexus_social, Console
                 nexus_video, nexus_whatsapp  

  Nexus Studio   Theme JSON (colours, fonts,  100% visual --- no code
  config         radius, spacing), screen     needed
                 layout JSON, navigation      
                 config, brand kit            

  Build Console  Sign (keystore +             App metadata, store
                 certificates), cloud build,  listing, screenshots
                 automated test on real       
                 devices, submit to Play      
                 Store + App Store            
  -------------- ---------------------------- -----------------------

+-----------------------------------------------------------------+
| **SECTION 14**                                                  |
|                                                                 |
| **SaaS & Tenancy Model**                                        |
|                                                                 |
| *Plans, isolation, onboarding, and the growth path*             |
+-----------------------------------------------------------------+

**14.1 Plan Structure --- Ecom Nexus**

  ------------ ------------ --------------- ----------- ------------ --------------- ---------
  **Plan**     **India      **Orders/mo**   **Users**   **AI         **DB            **SLA**
               price**                                  access**     isolation**     

  Starter      ₹4,999/mo    Up to 2,000     3           Ollama only  Shared schema   99.5%

  Growth       ₹12,999/mo   Up to 10,000    10          Ollama +     Shared schema   99.9%
                                                        Gemini                       

  Business     ₹29,999/mo   Up to 50,000    25          All three    Dedicated       99.9%
                                                        models       schema, shared  
                                                                     cluster         

  Enterprise   Custom       Unlimited       Unlimited   Custom model Dedicated       99.99%
                                                        config       Aurora cluster  
  ------------ ------------ --------------- ----------- ------------ --------------- ---------

**14.2 Tenant Isolation Layers**

- Layer 1 --- Application: TenantMiddleware extracts tenant from JWT,
  sets in thread-local. Every view receives tenant context.

- Layer 2 --- ORM: Custom NexusTenantManager auto-filters every queryset
  by current tenant. Developer cannot accidentally query another tenant.

- Layer 3 --- Database: PostgreSQL schema per tenant (django-tenants).
  Schema-level isolation enforced by PostgreSQL connection routing.

- Layer 4 --- RLS: PostgreSQL Row Level Security policies on every
  table. Last-line defence --- database rejects cross-tenant access even
  if application layer fails.

- Layer 5 --- Storage: MinIO/S3 paths prefixed by tenant_id. IAM bucket
  policies restrict service access to tenant folder.

- Layer 6 --- Cache: Redis keys prefixed by tenant_id. Namespace
  prevents key collision and cross-tenant cache reads.

- Layer 7 --- Events: Kafka topics prefixed by tenant_id. Consumers
  subscribe only to their tenant namespace.

**14.3 Feature Flags**

Every new feature ships behind a FeatureFlag (in nexus_core).
Engineering enables per tenant before general availability. If a bug is
found --- flag disabled instantly without deployment. Flags checked in
views via \@require_feature(\'feature_name\') decorator. Unlocked
features visible in Django Admin feature flag management.

**14.4 Onboarding Flow**

7.  Signup → country selection (determines region + tax regime) → plan
    selection → payment

8.  Control plane creates Tenant record, provisions PostgreSQL schema,
    seeds 300+ default TenantSettings

9.  Zeron setup wizard launches on first login: product type →
    auto-configure HSN codes, tax rates, COD rules, carrier suggestions

10. Merchant adds products → Zeron writes descriptions → live preview →
    first order received

+-----------------------------------------------------------------+
| **SECTION 15**                                                  |
|                                                                 |
| **Build Sequence**                                              |
|                                                                 |
| *20-week phased delivery --- each phase ships independently*    |
+-----------------------------------------------------------------+

**Phase 1 --- Foundation (Weeks 1-3)**

Django project scaffold. docker-compose.yml with PostgreSQL, Redis,
Kafka, MinIO, Ollama. django-tenants configuration. nexus_core app
complete: Tenant, User, TenantSettings, ApiKey, PluginConfig,
FeatureFlag, AuditLog, NexusBaseModel abstract class. JWT auth via
simplejwt. Django Admin with staff access. GitHub Actions CI. Celery +
Celery Beat working. Sentry error tracking connected. All tests green.

**Phase 2 --- Core Data Models (Weeks 4-6)**

nexus_products: Product, Variant, Category, Image --- full CRUD API.
nexus_inventory: StockBucket, InventoryTransaction, PlatformInventory,
TransferOrder --- all bucket operations. nexus_customers: Customer
(phone-first), Address, Segment --- phone lookup API. nexus_payments:
Payment, Refund, PaymentLink, CODRemittance --- webhook receivers for
Razorpay + PhonePe + Cashfree with HMAC verification.
nexus_notifications: Template, Log, Preference --- Celery tasks for all
three channels.

**Phase 3 --- Orders & Logistics (Weeks 7-10)**

nexus_orders: Order, OrderLineItem, OrderStatusHistory. Status
transition engine via Django signals + Celery. All channel order
creation (WooCommerce webhook, WhatsApp API, marketplace API, POS).
nexus_logistics: Shiprocket + Delhivery + Ekart carrier adapters.
Manifest management. All carrier webhook receivers. NDR handling. React
OMS frontend wired to Django API. Ongoing/Completed orders split
implemented correctly.

**Phase 4 --- Zeron AI & Ticket Intelligence (Weeks 11-13)**

nexus_zeron: Ollama direct Python integration via LangChain. Celery AI
task queue with Redis. Three-model router. Gemini SDK + Anthropic SDK
integrated. ChromaDB vector store for RAG. nexus_tickets: Ticket model,
AI pre-analysis Celery task for all 7 types
(NDR/Return/Fraud/Inventory/Reconciliation/SLA/Complaint), system
prompts with structured JSON output. Flowise setup on AI server for
WhatsApp bot flows. AI usage logging with rate limiting.

**Phase 5 --- Finance & Marketplace (Weeks 14-16)**

nexus_finance: GST invoice generation (ReportLab). COD remittance
AWB-by-AWB reconciliation. Per-carrier settlement file parsers
(Shiprocket, Delhivery, Ekart, Ecom Express, Blue Dart CSV formats).
GSTR-1 JSON export. nexus_marketplace: Platform inventory buckets,
transfer orders, daily platform sync Celery Beat tasks, fee accrual,
true margin P&L. nexus_erp: Frappe client setup, all bidirectional sync
signals and Celery tasks.

**Phase 6 --- Plugins (Weeks 17-18)**

nexus_wms: Warehouse zones, bins, pick tasks, cycle count, barcode scan
API. nexus_pos: POS sales, click-and-collect, receipt printing.
nexus_warranty: Warranty records, expiry FEFO tracking, claim workflow.
nexus_custom_products: Production jobs, design file management, design
approval, QC gate with Zeron photo validation. nexus_b2b: B2B accounts,
credit check, PO ordering, tiered pricing. nexus_hardware: Hardware
bridge agent, thermal printer commands, barcode scanner input handler.

**Phase 7 --- Engagement, Ecom Build, Production (Weeks 19-20)**

nexus_engagement: Loyalty engine (points/tiers), campaign builder,
abandoned cart Celery flow, win-back automation, referral codes.
WordPress multisite setup. Eight Nexus WP plugins developed and tested.
Flutter app project scaffold with Nexus widget library (15 core widgets
for MVP). Build Console basics for app submission. Production k3s
deployment on India region servers. Cloudflare CDN + WAF configured.
Load testing to 5,000 concurrent users. Security audit. First real
tenant onboarded.

+:---------------------------------------------------------------:+
| **Architecture locked. Build starts now.**                      |
|                                                                 |
| *Every decision documented. Every module defined. Every phase   |
| sequenced. This is the complete specification.*                 |
|                                                                 |
| Ecom Nexus Pvt Ltd · Version 1.0 · April 2026 · CONFIDENTIAL    |
+-----------------------------------------------------------------+
