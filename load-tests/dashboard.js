/**
 * dashboard.js — Dashboard stats load test (most-hit endpoint)
 *
 * Usage:
 *   k6 run load-tests/dashboard.js
 *   k6 run --env BASE_URL=https://staging.api.com load-tests/dashboard.js
 *
 * Scenario: 200 VUs for 60 seconds, simulating 200 concurrent users
 *   all loading the dashboard simultaneously.
 *   Each iteration hits:
 *     GET /dashboard/stats/
 *     GET /orders/sla-alerts/
 *     GET /notifications/
 * Threshold: p95 < 800ms
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { BASE_URL, TEST_USER, THRESHOLDS } from './config.js';

const errorRate = new Rate('errors');
const dashboardLatency = new Trend('dashboard_latency');

export const options = {
  vus: 200,
  duration: '60s',
  thresholds: {
    http_req_duration: ['p(95)<800', 'p(99)<1500'],
    http_req_failed: THRESHOLDS.http_req_failed,
    errors: ['rate<0.01'],
    dashboard_latency: ['p(95)<800'],
  },
};

export function setup() {
  console.log(`Dashboard load test — target: ${BASE_URL}`);
  console.log('Config: 200 VUs x 60s (peak concurrency simulation)');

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

  console.log('Login OK — token acquired for 200 VUs.');
  return { token };
}

export default function (data) {
  const { token } = data;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  let allOk = true;

  group('Dashboard Stats', () => {
    const res = http.get(`${BASE_URL}/dashboard/stats/`, { headers });
    dashboardLatency.add(res.timings.duration);

    const ok = check(res, {
      'stats: status 200': (r) => r.status === 200,
      'stats: response time < 800ms': (r) => r.timings.duration < 800,
    });

    if (!ok) allOk = false;
    sleep(0.1);
  });

  group('SLA Alerts', () => {
    const res = http.get(`${BASE_URL}/orders/sla-alerts/`, { headers });
    dashboardLatency.add(res.timings.duration);

    const ok = check(res, {
      'sla-alerts: status 200': (r) => r.status === 200,
      'sla-alerts: response time < 800ms': (r) => r.timings.duration < 800,
    });

    if (!ok) allOk = false;
    sleep(0.1);
  });

  group('Notifications', () => {
    const res = http.get(`${BASE_URL}/notifications/`, { headers });
    dashboardLatency.add(res.timings.duration);

    const ok = check(res, {
      'notifications: status 200': (r) => r.status === 200,
      'notifications: response time < 800ms': (r) => r.timings.duration < 800,
    });

    if (!ok) allOk = false;
    sleep(0.1);
  });

  errorRate.add(!allOk);

  // Small think-time between dashboard refreshes
  sleep(0.5);
}

export function teardown() {
  console.log('Dashboard load test complete.');
}
