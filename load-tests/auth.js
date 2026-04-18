/**
 * auth.js — Login endpoint load test
 *
 * Usage:
 *   k6 run load-tests/auth.js
 *   k6 run --env BASE_URL=https://staging.api.com load-tests/auth.js
 *
 * Scenario: 50 VUs hammer POST /auth/login/ for 30 seconds.
 * Each iteration logs in with the shared test user and verifies a 200 + token.
 * Threshold: p95 < 300ms.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';
import { BASE_URL, TEST_USER, THRESHOLDS } from './config.js';

const errorRate = new Rate('errors');

export const options = {
  vus: 50,
  duration: '30s',
  thresholds: {
    // Stricter than global — auth must be fast
    http_req_duration: ['p(95)<300', 'p(99)<600'],
    http_req_failed: THRESHOLDS.http_req_failed,
    errors: ['rate<0.01'],
  },
};

const HEADERS = { 'Content-Type': 'application/json' };

export default function () {
  const res = http.post(
    `${BASE_URL}/auth/login/`,
    JSON.stringify(TEST_USER),
    { headers: HEADERS }
  );

  const ok = check(res, {
    'status is 200': (r) => r.status === 200,
    'token returned': (r) => {
      const body = r.json();
      return !!(body && (body.access || body.token));
    },
    'response time < 300ms': (r) => r.timings.duration < 300,
  });

  errorRate.add(!ok);
  sleep(0.5);
}

export function setup() {
  console.log(`Auth load test — target: ${BASE_URL}/auth/login/`);
  console.log(`Config: 50 VUs x 30s`);
}
