# Nexus OMS Load Tests

k6 load testing scripts for the Nexus OMS API.

---

## Install k6

```bash
# macOS
brew install k6

# Windows (Chocolatey)
choco install k6

# Linux (Debian/Ubuntu)
sudo gpg -k
sudo gpg --no-default-keyring \
  --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
  --keyserver hkp://keyserver.ubuntu.com:80 \
  --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] \
  https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install k6

# Verify
k6 version
```

---

## Configuration

All scripts import shared defaults from `config.js`:

| Export | Default | Description |
|---|---|---|
| `BASE_URL` | `http://localhost:8000/api` | Override with `--env BASE_URL=...` |
| `TEST_USER` | `ops@unicom.test / Test1234!` | Credentials used by setup() functions |
| `THRESHOLDS` | p95 < 500ms, p99 < 1000ms, error rate < 1% | Shared baseline thresholds |

Override at runtime — no source edits needed:

```bash
k6 run --env BASE_URL=https://staging.api.example.com load-tests/orders.js
```

---

## Scripts

### smoke.js — Pre-deploy sanity check

Run before every deploy. 5 VUs for 10 seconds, hitting all critical endpoints once. Any failure means do not deploy.

```bash
k6 run load-tests/smoke.js
```

Endpoints checked: `POST /auth/login/`, `GET /orders/`, `GET /products/`, `GET /customers/`, `GET /inventory/stock-buckets/`, `GET /dashboard/stats/`

**Pass criteria:** all checks green, zero errors.

---

### auth.js — Login endpoint load test

50 VUs for 30 seconds. Each VU POSTs to `/auth/login/` and verifies a token is returned.

```bash
k6 run load-tests/auth.js
```

**Thresholds:** p95 < 300ms, error rate < 1%

---

### orders.js — Orders list + detail

100 VUs for 60 seconds. `setup()` logs in once to share a token. Each VU fetches `/orders/` then drills into a random order detail.

```bash
k6 run load-tests/orders.js
```

**Thresholds:** p95 < 500ms, p99 < 1000ms, error rate < 1%

---

### dashboard.js — Dashboard stats (most-hit endpoint)

200 VUs for 60 seconds, simulating peak concurrent dashboard loads. Each iteration hits three endpoints in sequence:

1. `GET /dashboard/stats/`
2. `GET /orders/sla-alerts/`
3. `GET /notifications/`

```bash
k6 run load-tests/dashboard.js
```

**Thresholds:** p95 < 800ms, p99 < 1500ms, error rate < 1%

---

### inventory.js — Inventory with search

50 VUs for 30 seconds. Each VU runs a stock-buckets search (rotating brand terms) followed by a stock-ledger fetch.

```bash
k6 run load-tests/inventory.js
```

**Thresholds:** p95 < 600ms, p99 < 1000ms, error rate < 1%

---

### stress.js — Find the breaking point

Ramps from 10 → 50 → 100 → 200 → 500 VUs over ~5 minutes, hammering `GET /orders/`. Watch the `http_req_failed` rate in the live output — the stage where it first exceeds 1% is your application's VU ceiling.

```bash
k6 run load-tests/stress.js
```

**Thresholds:** intentionally lenient — expect threshold failures at peak; the goal is to observe, not pass.

---

## Understanding Thresholds

Thresholds are pass/fail criteria evaluated at the end of the run. A threshold failure causes k6 to exit with a non-zero code (useful in CI).

| Threshold expression | Meaning |
|---|---|
| `p(95)<500` | 95th percentile response time must be under 500ms |
| `p(99)<1000` | 99th percentile must be under 1000ms |
| `rate<0.01` | Fewer than 1% of requests may fail |
| `rate==0` | Zero failures allowed (smoke test) |

**What "failed" means for `http_req_failed`:** k6 counts a request as failed when it gets a network error or a non-2xx/3xx status (configurable). A 401 counts as failed; a timeout counts as failed.

### Success targets

| Metric | Good | Investigate | Critical |
|---|---|---|---|
| p50 latency | < 150ms | 150–400ms | > 500ms |
| p95 latency | < 500ms | 500–900ms | > 1000ms |
| p99 latency | < 1000ms | 1–2s | > 2s |
| Error rate | < 0.1% | 0.1–1% | > 1% |

---

## Running against different environments

```bash
# Staging
k6 run --env BASE_URL=https://staging.api.example.com load-tests/orders.js

# Production (read-only smoke only — never run stress against prod)
k6 run --env BASE_URL=https://api.example.com load-tests/smoke.js

# Local with verbose output
k6 run --http-debug load-tests/smoke.js
```

---

## CI/CD Integration

Add this to your GitHub Actions workflow to gate deploys on smoke tests:

```yaml
- name: Install k6
  run: |
    sudo apt-get update
    sudo apt-get install -y gnupg
    curl -s https://dl.k6.io/key.gpg | sudo gpg --dearmor \
      -o /usr/share/keyrings/k6-archive-keyring.gpg
    echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] \
      https://dl.k6.io/deb stable main" \
      | sudo tee /etc/apt/sources.list.d/k6.list
    sudo apt-get update && sudo apt-get install k6

- name: Smoke test (deploy gate)
  run: |
    k6 run \
      --env BASE_URL=${{ secrets.NEXUS_STAGING_API_URL }} \
      load-tests/smoke.js
```

---

## Troubleshooting

**"connection refused"** — the API server is not running. Start it or check `BASE_URL`.

**"Login failed during setup"** — the test user `ops@unicom.test` doesn't exist in the target environment, or the password has changed. Create/reset the user in the target DB.

**High error rate on staging but not local** — check rate-limiting middleware, DB connection pool size, or missing environment variables on staging.

**Threshold failures on stress.js are expected** — that script is designed to exceed limits. Look at which VU stage caused the failure, not whether the test passed.
