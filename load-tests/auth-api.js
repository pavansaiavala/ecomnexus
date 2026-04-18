import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate } from 'k6/metrics';

/**
 * k6 Load Test Script for Auth API
 * Tests authentication endpoints under load
 */

const errorRate = new Rate('errors');
const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';

export const options = {
  stages: [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 100 },
    { duration: '30s', target: 200 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.01'],
    errors: ['rate<0.05'],
  },
};

const headers = {
  'Content-Type': 'application/json',
};

export default function () {
  group('Auth API - Login', () => {
    const credentials = {
      email: `test-${__VU}@nexus.dev`,
      password: 'Test@1234',
    };
    
    const response = http.post(
      `${BASE_URL}/api/auth/login/`,
      JSON.stringify(credentials),
      { headers }
    );
    
    // Note: This will mostly fail with invalid credentials, but tests endpoint resilience
    check(response, {
      'response received': (r) => r.status !== 0,
      'responds in time': (r) => r.timings.duration < 500,
    });
    
    errorRate.add(response.status >= 500);
    
    sleep(1);
  });
  
  group('Auth API - Token Refresh', () => {
    // Simulate token refresh with random tokens (will fail but tests endpoint)
    const refreshData = {
      refresh: `invalid-token-${__VU}-${__ITER}`,
    };
    
    const response = http.post(
      `${BASE_URL}/api/auth/refresh/`,
      JSON.stringify(refreshData),
      { headers }
    );
    
    check(response, {
      'endpoint responds': (r) => r.status !== 0,
    });
    
    sleep(0.5);
  });
  
  group('Auth API - Health Check', () => {
    const response = http.get(`${BASE_URL}/api/health/`);
    
    check(response, {
      'health check passes': (r) => r.status === 200,
    });
    
    sleep(0.5);
  });
}

export function setup() {
  console.log('Auth API Load Test Starting');
  console.log(`Target: ${BASE_URL}`);
}
