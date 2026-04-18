/**
 * orders.js — Orders list + detail load test
 *
 * Usage:
 *   k6 run load-tests/orders.js
 *   k6 run --env BASE_URL=https://staging.api.com load-tests/orders.js
 *
 * Scenario: 100 VUs for 60 seconds.
 *   setup()  — logs in once, shares token with all VUs
 *   default  — each VU: GET /orders/, then GET /orders/{random_id}/
 * Threshold: p95 < 500ms
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';
import { BASE_URL, TEST_USER, THRESHOLDS } from './config.js';

const errorRate = new Rate('errors');

export const options = {
  vus: 100,
  duration: '60s',
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: THRESHOLDS.http_req_failed,
    errors: ['rate<0.01'],
  },
};

/** Runs once before VUs start. Returns shared data passed to default(). */
export function setup() {
  console.log(`Orders load test — target: ${BASE_URL}`);
  console.log('Logging in to obtain shared token...');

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

  // Pre-fetch a page of orders so VUs have real IDs to drill into
  const ordersRes = http.get(`${BASE_URL}/orders/?page=1&page_size=50`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  let orderIds = [];
  if (ordersRes.status === 200) {
    const data = ordersRes.json();
    const results = data.results || data.data || [];
    orderIds = results.map((o) => o.id).filter(Boolean);
  }

  console.log(`Seeded ${orderIds.length} order IDs for detail requests.`);
  return { token, orderIds };
}

export default function (data) {
  const { token, orderIds } = data;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // --- GET /orders/ ---
  const listRes = http.get(`${BASE_URL}/orders/?page=1&page_size=20`, { headers });

  const listOk = check(listRes, {
    'list: status 200': (r) => r.status === 200,
    'list: has results array': (r) => {
      const body = r.json();
      return Array.isArray(body.results) || Array.isArray(body.data);
    },
    'list: response time < 500ms': (r) => r.timings.duration < 500,
  });

  errorRate.add(!listOk);
  sleep(0.3);

  // --- GET /orders/{id}/ ---
  // Pick a random ID from the seeded list; fall back to a fixed sentinel if empty
  let orderId;
  if (orderIds && orderIds.length > 0) {
    orderId = orderIds[Math.floor(Math.random() * orderIds.length)];
  } else {
    // No seeded IDs — still exercise the endpoint (expect 404, not 5xx)
    orderId = 1;
  }

  const detailRes = http.get(`${BASE_URL}/orders/${orderId}/`, { headers });

  const detailOk = check(detailRes, {
    'detail: status 200 or 404': (r) => r.status === 200 || r.status === 404,
    'detail: not a server error': (r) => r.status < 500,
    'detail: response time < 500ms': (r) => r.timings.duration < 500,
  });

  errorRate.add(!detailOk);
  sleep(0.5);
}

export function teardown(data) {
  console.log('Orders load test complete.');
}
