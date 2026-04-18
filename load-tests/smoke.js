/**
 * smoke.js — Quick smoke test hitting all critical endpoints
 *
 * Usage:
 *   k6 run load-tests/smoke.js
 *   k6 run --env BASE_URL=https://staging.api.com load-tests/smoke.js
 *
 * Scenario: 5 VUs for 10 seconds.
 *   Run this before every deploy to confirm all major endpoints respond 200.
 *   Endpoints covered:
 *     POST /auth/login/
 *     GET  /orders/
 *     GET  /products/
 *     GET  /customers/
 *     GET  /inventory/stock-buckets/
 *     GET  /dashboard/stats/
 *
 * All checks must pass — any failure aborts the deploy gate.
 */

import http from 'k6/http';
import { check, group } from 'k6';
import { Rate } from 'k6/metrics';
import { BASE_URL, TEST_USER } from './config.js';

const errorRate = new Rate('errors');

export const options = {
  vus: 5,
  duration: '10s',
  // Smoke test is strict — zero tolerance for errors
  thresholds: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
    errors: ['rate==0'],
  },
};

export function setup() {
  console.log('=== SMOKE TEST ===');
  console.log(`Target: ${BASE_URL}`);
  console.log('Config: 5 VUs x 10s — all endpoints must return 200');

  const res = http.post(
    `${BASE_URL}/auth/login/`,
    JSON.stringify(TEST_USER),
    { headers: { 'Content-Type': 'application/json' } }
  );

  if (res.status !== 200) {
    throw new Error(`Smoke test setup failed: login returned ${res.status}`);
  }

  const body = res.json();
  const token = body.access || body.token;
  if (!token) {
    throw new Error('Smoke test setup failed: no token in login response');
  }

  console.log('Login OK — proceeding with smoke checks.');
  return { token };
}

export default function (data) {
  const { token } = data;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  let allOk = true;

  // 1. Auth login (re-verify in VU context)
  group('POST /auth/login/', () => {
    const res = http.post(
      `${BASE_URL}/auth/login/`,
      JSON.stringify(TEST_USER),
      { headers: { 'Content-Type': 'application/json' } }
    );
    const ok = check(res, { 'auth/login: 200': (r) => r.status === 200 });
    if (!ok) allOk = false;
  });

  // 2. Orders list
  group('GET /orders/', () => {
    const res = http.get(`${BASE_URL}/orders/`, { headers });
    const ok = check(res, { 'orders: 200': (r) => r.status === 200 });
    if (!ok) allOk = false;
  });

  // 3. Products list
  group('GET /products/', () => {
    const res = http.get(`${BASE_URL}/products/`, { headers });
    const ok = check(res, { 'products: 200': (r) => r.status === 200 });
    if (!ok) allOk = false;
  });

  // 4. Customers list
  group('GET /customers/', () => {
    const res = http.get(`${BASE_URL}/customers/`, { headers });
    const ok = check(res, { 'customers: 200': (r) => r.status === 200 });
    if (!ok) allOk = false;
  });

  // 5. Inventory stock buckets
  group('GET /inventory/stock-buckets/', () => {
    const res = http.get(`${BASE_URL}/inventory/stock-buckets/`, { headers });
    const ok = check(res, { 'stock-buckets: 200': (r) => r.status === 200 });
    if (!ok) allOk = false;
  });

  // 6. Dashboard stats
  group('GET /dashboard/stats/', () => {
    const res = http.get(`${BASE_URL}/dashboard/stats/`, { headers });
    const ok = check(res, { 'dashboard/stats: 200': (r) => r.status === 200 });
    if (!ok) allOk = false;
  });

  errorRate.add(!allOk);
}

export function teardown(data) {
  console.log('Smoke test complete. Check output above for any failures.');
}
