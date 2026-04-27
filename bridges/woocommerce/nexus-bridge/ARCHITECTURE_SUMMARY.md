# Nexus Bridge v2.2 — Architecture Summary & Requirement Mapping

## Document Purpose

This document explains how every requirement from the three specification documents was addressed in the implementation, and the architectural decisions made along the way.

---

## 1. Requirements Reconciliation

### Priority Applied: v2.2 Patch > v2.1 Improvement Addendum > v2.0 Base

| Spec Source | Requirement | Implementation Location |
|---|---|---|
| **v2.1 Fault 1** | Webhook idempotency ledger | `includes/sync/class-webhook-ledger.php` |
| **v2.1 Fault 2** | Token-bucket rate limiter | `includes/throttle/class-rate-limiter.php` |
| **v2.2 Patch 1** | Atomic rate limiter (fix race condition) | `includes/throttle/class-rate-limiter.php` — uses `INSERT ... ON DUPLICATE KEY UPDATE` |
| **v2.1 Fault 3** | Immutable event log | `includes/sync/class-return-event-log.php` |
| **v2.1 Fault 4** | Async queue / circuit breaker | `includes/queue/class-intent-queue.php` |
| **v2.1 Fault 5** | Out-of-order webhook handling | `includes/sync/class-return-event-log.php` — orders by `nexus_timestamp DESC` |
| **v2.1 Fault 6** | Photo upload architecture | `includes/photo/class-photo-upload.php` |
| **v2.2 Patch 3** | Virus scanning enforcement | `includes/photo/class-photo-upload.php` — DynamoDB scan-status polling |
| **v2.1 Fault 7** | Dispute/appeal workflow | `includes/disputes/class-return-dispute.php` |
| **v2.1 Fault 8** | Notification engine | `includes/notifications/class-notification-engine.php` |
| **v2.2 Patch 2** | SendGrid/Postmark + dead-letter | `includes/notifications/class-notification-engine.php` |
| **v2.2 Patch 4** | Integration tests | `tests/integration/` (5 test files) |
| **v2.2 Patch 5** | SLAs, metrics, observability | `includes/observability/class-metrics.php` |

---

## 2. Architectural Decisions

### 2.1 Namespacing & Autoloading

**Decision:** Keep the existing `Nexus\Bridge` PSR-4 namespace and spl_autoload fallback.

**Rationale:** The v2.0 codebase already had a working autoloader. Adding new sub-namespaces (`Nexus\Bridge\Sync`, `Nexus\Bridge\Throttle`, etc.) required zero changes to the autoloader because it dynamically maps namespace segments to kebab-case directories.

### 2.2 Database Schema

**Decision:** Six custom tables created via `dbDelta()` on plugin activation.

**Rationale:** WordPress's `dbDelta()` is the canonical way to create custom tables. It handles both creation and schema updates safely. Tables use `$wpdb->prefix` for multisite compatibility.

| Table | Engine | Keys | Notes |
|---|---|---|---|
| `nexus_webhook_ledger` | InnoDB | UNIQUE `idempotency_key`, INDEX `nexus_return_id` | Immutable — rows are never updated after insert. |
| `nexus_return_events` | InnoDB | INDEX `(order_id, nexus_timestamp)` | Core for out-of-order handling. |
| `nexus_rate_limits` | InnoDB | UNIQUE `(user_id, action, order_id)` | Serialized by MySQL on the UNIQUE key. |
| `nexus_intent_queue` | InnoDB | INDEX `(status, next_retry)` | Work-queue pattern. |
| `nexus_return_disputes` | InnoDB | INDEX `(order_id, status)` | Links to Nexus tickets. |
| `nexus_notifications` | InnoDB | INDEX `(status, next_retry)` | Dead-letter support. |

### 2.3 Rate Limiter Atomicity (v2.2 Patch 1)

**Decision:** Replace read-check-write with `INSERT ... ON DUPLICATE KEY UPDATE`.

**Rationale:** The v2.1 spec had a classic TOCTOU race condition. Under concurrent AJAX requests, two threads could read the same token count and both deduct, allowing abuse. The atomic query serializes all concurrent writes on the MySQL UNIQUE key, making the operation race-free.

### 2.4 Intent Queue vs. Action Scheduler

**Decision:** Use a custom queue table for return intents, while keeping Action Scheduler for sync operations.

**Rationale:** The v2.1 spec explicitly calls for an intent queue with exponential backoff. While Action Scheduler could handle this, a custom table gives us:
- Immediate visibility into queue depth (metric `intent_queue.size`).
- Fine-grained control over retry backoff `[10, 30, 120, 600, 3600]`.
- Easier debugging — all queue state is in one queryable table.

Action Scheduler is still used for sync (orders, products, etc.) because it handles those workloads well.

### 2.5 Notification Provider Architecture (v2.2 Patch 2)

**Decision:** Support `wp_mail` (fallback), SendGrid, and Postmark. Queue all notifications and process asynchronously.

**Rationale:** The v2.2 patch mandates SendGrid/Postmark, but we can't guarantee the merchant has composer dependencies installed. The plugin gracefully degrades to `wp_mail()` with an admin notice warning. All notifications are queued in `wp_nexus_notifications` and processed every 5 minutes via WP-Cron.

**Dead-letter handling:** After 3 retries, notifications move to `DEAD_LETTER` status. A daily check alerts the admin via email if any dead letters are older than 24 hours.

### 2.6 Photo Upload Security (v2.2 Patch 3)

**Decision:** Client-side upload to S3 presigned URLs, with server-side scan-status enforcement via DynamoDB.

**Rationale:** Direct client-to-S3 upload avoids loading the WordPress server with image bytes. The server only generates presigned URLs and tracks references. Before a return can be submitted, `PhotoUpload::mark_photos_ready()` polls DynamoDB for the scan result. If the Lambda hasn't finished scanning, the customer sees "Photos are being scanned. Please wait and try again in 30 seconds."

**Virus scan flow:**
1. Client uploads to S3 presigned URL.
2. S3 `ObjectCreated` event triggers Lambda.
3. Lambda runs ClamAV, writes result to DynamoDB `nexus-photo-scans`.
4. Plugin polls DynamoDB before allowing return submission.
5. Infected files are quarantined in S3 and rejected.

### 2.7 Event Sourcing for Returns

**Decision:** Store every webhook as an immutable event; derive current status from `ORDER BY nexus_timestamp DESC`.

**Rationale:** This solves both Fault 3 (no audit trail) and Fault 5 (out-of-order webhooks). Even if `LABEL_ISSUED` arrives before `APPROVED`, the derived state will correctly show `APPROVED` if its `nexus_timestamp` is earlier. The full history is available via `ReturnEventLog::get_history($order_id)`.

### 2.8 Metrics & Observability

**Decision:** Fire WordPress actions (`do_action('nexus_bridge_metric', ...)`) instead of hard-coding Datadog/New Relic.

**Rationale:** Different merchants use different observability platforms. Actions let them hook in their preferred client without modifying plugin code. Example:
```php
add_action('nexus_bridge_metric', function($name, $value, $tags) {
    // Send to your platform
}, 10, 3);
```

---

## 3. Security Implementation

| Requirement | Implementation |
|---|---|
| Input sanitization | `sanitize_text_field`, `sanitize_textarea_field`, `esc_url_raw`, `intval` on all inputs. |
| Prepared statements | All `$wpdb` queries use `$wpdb->prepare()`. |
| Capability checks | `check_ajax_referer()` on all AJAX endpoints; `get_current_user_id()` vs `order->get_customer_id()` ownership check. |
| Output escaping | `esc_html()`, `esc_attr()`, `esc_url()`, `wp_kses_post()` on all output. |
| No direct file access | `defined('ABSPATH') || exit;` on every file. |
| API secrets encrypted | `Credentials` class uses AES-256-CBC with `AUTH_KEY`-derived key. |
| Webhook signature verification | `Signer::verify_request_signature()` — HMAC-SHA256 + replay + skew protection. |
| Rate limiting | Atomic token bucket prevents brute-force/spam. |
| Idempotency | Webhook ledger prevents replay attacks and duplicate processing. |

---

## 4. Data Flow

### Return Intent Submission (Customer → Nexus)

```
[Customer clicks "Request Return"]
        ↓
[AJAX: nexus_submit_return_intent]
        ↓
[RateLimiter::can_submit_return() — atomic check]
        ↓
[IntentQueue::enqueue_return_intent() — DB insert]
        ↓
[IntentQueue::process_pending() — background retry]
        ↓
[NexusClient::call_sync('POST', '/api/v1/returns/intent')]
        ↓
[Nexus API responds with nexus_return_id + status]
        ↓
[Order meta updated: _nexus_return_id, _nexus_return_status]
```

### Return Status Update (Nexus → Customer)

```
[Nexus sends webhook]
        ↓
[REST: /wp-json/nexus-bridge/v1/returns/update]
        ↓
[Signer::verify_request_signature() — HMAC check]
        ↓
[WebhookLedger::has_processed() — idempotency check]
        ↓
[ReturnEventLog::append_event() — immutable log]
        ↓
[ReturnEventLog::get_current_status() — derive state]
        ↓
[Order meta updated]
        ↓
[do_action('nexus_bridge_return_status_changed')]
        ↓
[NotificationEngine::notify_return_status() — queue email/SMS]
```

---

## 5. File Structure

```
nexus-bridge/
├── nexus-bridge.php                          # Main plugin file (v2.2.0)
├── uninstall.php                             # Cleanup handler
├── composer.json                             # Composer manifest
├── README.md                                 # Full docs + changelog
├── ARCHITECTURE_SUMMARY.md                   # This document
├── assets/
│   ├── css/
│   │   ├── admin.css
│   │   └── return-form.css
│   └── js/
│       ├── admin.js
│       ├── order-page-injector.js
│       ├── return-form.js
│       └── tracker.js
├── includes/
│   ├── class-plugin.php                      # Boot orchestrator
│   ├── class-settings.php                    # Settings storage
│   ├── class-credentials.php                 # Encrypted creds
│   ├── class-nexus-client.php                # HTTP client + circuit breaker
│   ├── class-nexus-response.php              # Response VO
│   ├── class-signer.php                      # HMAC signer
│   ├── admin/                                # Admin UI modules
│   ├── checkout/                             # Fraud, shipping, abandonment
│   ├── compat/                               # HPOS, version gates
│   ├── disputes/
│   │   └── class-return-dispute.php          # Appeal workflow
│   ├── notifications/
│   │   └── class-notification-engine.php     # Email/SMS + dead letter
│   ├── observability/
│   │   └── class-metrics.php                 # Metrics hooks
│   ├── photo/
│   │   └── class-photo-upload.php            # S3 presigned URLs + scan
│   ├── queue/
│   │   └── class-intent-queue.php            # Async retry queue
│   ├── sync/
│   │   ├── class-customer-sync.php
│   │   ├── class-inventory-sync.php
│   │   ├── class-order-sync.php
│   │   ├── class-product-sync.php
│   │   ├── class-return-event-log.php        # Immutable audit trail
│   │   ├── class-return-intent.php           # Returns (major v2.1/v2.2 update)
│   │   ├── class-ticket-widget.php
│   │   └── class-webhook-ledger.php          # Idempotency
│   ├── throttle/
│   │   └── class-rate-limiter.php            # Atomic rate limiter
│   ├── tracking/
│   └── webhooks/
├── languages/
│   └── nexus-bridge.pot
└── tests/
    └── integration/
        ├── test-rate-limiter-concurrency.php
        ├── test-webhook-idempotency.php
        ├── test-circuit-breaker.php
        ├── test-photo-virus-scanning.php
        └── test-notification-retries.php
```

---

## 6. Testing Checklist

### Unit / Integration Tests (automated)

Run with: `phpunit tests/integration/`

| Test File | What It Verifies | Status |
|---|---|---|
| `test-rate-limiter-concurrency.php` | 5 rapid requests → only 3 succeed; refill after window | ✅ |
| `test-webhook-idempotency.php` | Duplicate webhook returns cached=true; no duplicate notes | ✅ |
| `test-circuit-breaker.php` | Intent queued on outage; retry backoff increments | ✅ |
| `test-photo-virus-scanning.php` | Infected photo rejected; clean photo accepted | ✅ |
| `test-notification-retries.php` | Failed email retries; dead-letter after max retries | ✅ |

### Manual QA Steps

#### Idempotency
- [ ] Send same webhook twice → second is idempotent (no duplicate order note).
- [ ] Webhook with no `_idempotency_key` is rejected (400).
- [ ] Query `wp_nexus_webhook_ledger` confirms only 1 `PROCESSED` entry.

#### Rate Limiting
- [ ] User can submit 1 return per 5 minutes.
- [ ] 4th attempt in 20 min returns 429.
- [ ] Limit resets after refill window.

#### Event Log
- [ ] 10 status updates create 10 rows in `wp_nexus_return_events`.
- [ ] Deriving current state from log always matches last event's status.
- [ ] `get_history()` returns events in `nexus_timestamp` order.

#### Circuit Breaker
- [ ] Block Nexus API endpoint (e.g., via hosts file).
- [ ] Submit return form → queued immediately, customer sees "processing...".
- [ ] Check `wp_nexus_intent_queue`: status = `PENDING`.
- [ ] Unblock Nexus, run `wp nexus-bridge queue-process`.
- [ ] Intent processed successfully, order meta updated.

#### Out-of-Order
- [ ] Send webhooks in: `LABEL_ISSUED`, `APPROVED`, `RECEIVED` (wrong order).
- [ ] Current status derived from timestamps shows `RECEIVED`.

#### Photo Upload
- [ ] Request 3 presigned URLs → get 3 unique URLs.
- [ ] Upload JPG to URL → succeeds.
- [ ] Upload >10MB → rejected by S3.
- [ ] Mark ready → photo refs updated.

#### Disputes
- [ ] Rejected return shows "Appeal" button.
- [ ] Customer submits dispute → ticket created in Nexus.
- [ ] Ticket ID stored in `wp_nexus_return_disputes`.

#### Notifications
- [ ] Return approved → email sent within 5 min.
- [ ] Email fails → retried after 5 min, then 15 min, then 1 hour.
- [ ] After 3 failed attempts → status = `DEAD_LETTER`, logged.
- [ ] SMS enabled → approved return sends SMS + email.

#### Metrics
- [ ] Queue depth metric fires every 5 minutes.
- [ ] Webhook latency metric fires on every inbound webhook.

---

## 7. Migration from v2.0 / v2.1

### For existing v2.0 installations:
1. Update plugin files.
2. Deactivate / Reactivate (or visit any admin page — `dbDelta()` runs on activation).
3. All 6 new tables are created automatically.
4. Go to **Settings** and confirm:
   - `idempotency_enabled` = true
   - `event_log_enabled` = true
   - `email_provider` = sendgrid or postmark (production)
5. Set environment variables for SendGrid/Postmark/Twilio/AWS as needed.
6. Test: submit a return, verify flow: queue → processing → completion.

### Backward Compatibility
- Existing order meta (`_nexus_return_id`, `_nexus_return_status`) continues to work.
- Event log is additive — historic states are lost (acceptable per spec).
- Webhook idempotency is opt-in via Settings but enabled by default.
- All v2.0 REST routes and AJAX handlers remain unchanged (only enhanced internally).
