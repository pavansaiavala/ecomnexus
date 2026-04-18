/**
 * Shared configuration for all k6 load test scripts.
 * Override BASE_URL at runtime:
 *   k6 run --env BASE_URL=https://staging.api.com script.js
 */

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000/api';

export const TEST_USER = { email: 'ops@unicom.test', password: 'Test1234!' };

export const THRESHOLDS = {
  http_req_duration: ['p(95)<500', 'p(99)<1000'],
  http_req_failed: ['rate<0.01'],
};
