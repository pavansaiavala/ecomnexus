/**
 * stress.js — Find the breaking point
 *
 * Usage:
 *   k6 run load-tests/stress.js
 *   k6 run --env BASE_URL=https://staging.api.com load-tests/stress.js
 *
 * Scenario: Ramps VUs from 10 → 50 → 100 → 200 → 500 over ~5 minutes,
 *   hitting GET /orders/ at each step. Watch the k6 output to see at
 *   which stage http_req_failed rate first crosses 1%.
 *
 * Ramp schedule:
 *   0:00 –  0:30  ramp  10 →  50 VUs
 *   0:30 –  1:00  hold  50 VUs
 *   1:00 –  1:30  ramp  50 → 100 VUs
 *   1:30 –  2:00  hold 100 VUs
 *   2:00 –  2:30  ramp 100 → 200 VUs
 *   2:30 –  3:00  hold 200 VUs
 *   3:00 –  3:30  ramp 200 → 500 VUs
 *   3:30 –  4:30  hold 500 VUs  ← likely breaking point
 *   4:30 –  5:00  ramp 500 →   0 VUs (cool-down)
 *
 * After the run, check the per-stage error rates in the output.
 * The stage where http_req_failed rate first exceeds 1% is your ceiling.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Counter } from 'k6/metrics';
import { BASE_URL, TEST_USER, THRESHOLDS } from './config.js';

const errorRate = new Rate('errors');
const requestCount = new Counter('total_requests');

export const options = {
  stages: [
    // Step 1: warm up to 10 VUs
    { duration: '30s', target: 10  },
    // Step 2: ramp to 50
    { duration: '30s', target: 50  },
    { duration: '30s', target: 50  },
    // Step 3: ramp to 100
    { duration: '30s', target: 100 },
    { duration: '30s', target: 100 },
    // Step 4: ramp to 200
    { duration: '30s', target: 200 },
    { duration: '30s', target: 200 },
    // Step 5: ramp to 500 — find the wall
    { duration: '30s', target: 500 },
    { duration: '60s', target: 500 },
    // Cool-down
    { duration: '30s', target: 0   },
  ],
  // Intentionally lenient — we WANT to exceed these to find the limit.
  // k6 will mark the test as failed once error rate > 1%, which is the signal.
  thresholds: {
    http_req_duration: ['p(95)<2000'],   // generous ceiling during stress
    http_req_failed: ['rate<0.01'],       // this WILL trip — note at which stage
    errors: ['rate<0.05'],
  },
};

export function setup() {
  console.log(`Stress test — target: ${BASE_URL}/orders/`);
  console.log('Ramping: 10 → 50 → 100 → 200 → 500 VUs over 5 minutes');
  console.log('Watch http_req_failed rate — first stage it crosses 1% is your ceiling.');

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

  const res = http.get(`${BASE_URL}/orders/?page=1&page_size=20`, { headers });
  requestCount.add(1);

  const ok = check(res, {
    'status 200': (r) => r.status === 200,
    'not a server error': (r) => r.status < 500,
  });

  errorRate.add(!ok);

  // Minimal think-time to keep pressure high
  sleep(0.1);
}

export function teardown() {
  console.log('Stress test complete.');
  console.log('Review the per-stage http_req_failed rate in the output above.');
  console.log('The first stage where rate > 1% is your application breaking point.');
}
