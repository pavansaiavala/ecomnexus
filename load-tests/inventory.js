/**
 * inventory.js — Inventory with search load test
 *
 * Usage:
 *   k6 run load-tests/inventory.js
 *   k6 run --env BASE_URL=https://staging.api.com load-tests/inventory.js
 *
 * Scenario: 50 VUs for 30 seconds.
 *   Each iteration:
 *     GET /inventory/stock-buckets/?search=Nike
 *     GET /inventory/stock-ledger/
 * Threshold: p95 < 600ms
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate } from 'k6/metrics';
import { BASE_URL, TEST_USER, THRESHOLDS } from './config.js';

const errorRate = new Rate('errors');

// Rotate search terms to avoid query caching masking real latency
const SEARCH_TERMS = ['Nike', 'Adidas', 'Puma', 'Reebok', 'Under Armour'];

export const options = {
  vus: 50,
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<600', 'p(99)<1000'],
    http_req_failed: THRESHOLDS.http_req_failed,
    errors: ['rate<0.01'],
  },
};

export function setup() {
  console.log(`Inventory load test — target: ${BASE_URL}`);
  console.log('Config: 50 VUs x 30s');

  const res = http.post(
    `${BASE_URL}/auth/login/`,
    JSON.stringify(TEST_USER),
    { headers: { 'Content-Type': 'application/json' } }
  );

  if (res.status !== 200) {
    throw new Error(`Login failed during setup (${res.status}): ${res.body}`);
  }

  const body = res.json();
  const token = body.access || body.token;
  if (!token) {
    throw new Error('No token in login response: ' + res.body);
  }

  console.log('Login OK — token acquired.');
  return { token };
}

export default function (data) {
  const { token } = data;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // Rotate search term per VU so requests vary
  const term = SEARCH_TERMS[__VU % SEARCH_TERMS.length];
  let allOk = true;

  group('Stock Buckets Search', () => {
    const res = http.get(
      `${BASE_URL}/inventory/stock-buckets/?search=${encodeURIComponent(term)}`,
      { headers }
    );

    const ok = check(res, {
      'stock-buckets: status 200': (r) => r.status === 200,
      'stock-buckets: response time < 600ms': (r) => r.timings.duration < 600,
    });

    if (!ok) allOk = false;
    sleep(0.3);
  });

  group('Stock Ledger', () => {
    const res = http.get(`${BASE_URL}/inventory/stock-ledger/`, { headers });

    const ok = check(res, {
      'stock-ledger: status 200': (r) => r.status === 200,
      'stock-ledger: response time < 600ms': (r) => r.timings.duration < 600,
    });

    if (!ok) allOk = false;
    sleep(0.3);
  });

  errorRate.add(!allOk);
  sleep(0.2);
}

export function teardown() {
  console.log('Inventory load test complete.');
}
