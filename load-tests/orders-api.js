import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

/**
 * k6 Load Test Script for Orders API
 * 
 * Usage:
 *   k6 run --env NEXUS_TOKEN=your_token orders-api.js
 *   k6 run --env NEXUS_TOKEN=your_token --env BASE_URL=https://api.nexus-staging.com orders-api.js
 */

// Custom metrics
const errorRate = new Rate('errors');
const apiLatency = new Trend('api_latency');
const successfulRequests = new Counter('successful_requests');

// Configuration
const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';
const AUTH_TOKEN = __ENV.NEXUS_TOKEN || '';

// Test configuration options
export const options = {
  // Staged load test
  stages: [
    { duration: '30s', target: 50 },    // Ramp up to 50 RPS
    { duration: '2m',  target: 50 },    // Steady state at 50 RPS
    { duration: '30s', target: 200 },   // Spike to 200 RPS
    { duration: '1m',  target: 200 },   // Sustained load at 200 RPS
    { duration: '30s', target: 0 },     // Ramp down
  ],
  
  // Thresholds
  thresholds: {
    http_req_duration: ['p(95)<500'],     // 95% under 500ms
    http_req_failed: ['rate<0.01'],        // <1% errors
    errors: ['rate<0.05'],                 // Custom error rate < 5%
  },
};

// Default headers
const headers = {
  'Authorization': `Bearer ${AUTH_TOKEN}`,
  'Content-Type': 'application/json',
  'Accept': 'application/json',
};

// Helper function to make requests
function makeRequest(method, endpoint, body = null) {
  const url = `${BASE_URL}/api${endpoint}`;
  const params = { headers };
  
  const start = new Date();
  let response;
  
  if (method === 'GET') {
    response = http.get(url, params);
  } else if (method === 'POST') {
    response = http.post(url, JSON.stringify(body), params);
  } else if (method === 'PATCH') {
    response = http.patch(url, JSON.stringify(body), params);
  } else if (method === 'DELETE') {
    response = http.del(url, null, params);
  }
  
  const latency = new Date() - start;
  apiLatency.add(latency);
  
  const success = check(response, {
    'status is 200/201': (r) => r.status === 200 || r.status === 201,
    'response time < 500ms': (r) => r.timings.duration < 500,
  });
  
  errorRate.add(!success);
  
  if (success) {
    successfulRequests.add(1);
  }
  
  return response;
}

// Main test scenario
export default function () {
  group('Orders API - List Orders', () => {
    const response = makeRequest('GET', '/orders/?page=1&page_size=20');
    
    check(response, {
      'list orders returns data': (r) => r.json('results') !== undefined || r.json('data') !== undefined,
    });
    
    sleep(1);
  });
  
  group('Orders API - Get Order Detail', () => {
    // First get list to have an order ID
    const listResponse = makeRequest('GET', '/orders/?page=1&page_size=1');
    const orders = listResponse.json('results') || listResponse.json('data') || [];
    
    if (orders.length > 0) {
      const orderId = orders[0].id;
      const detailResponse = makeRequest('GET', `/orders/${orderId}/`);
      
      check(detailResponse, {
        'order detail has id': (r) => r.json('id') !== undefined,
        'order detail has status': (r) => r.json('status') !== undefined,
      });
    }
    
    sleep(1);
  });
  
  group('Orders API - Create Order', () => {
    const newOrder = {
      customer: {
        name: `Test Customer ${__VU}-${__ITER}`,
        email: `test-${__VU}-${__ITER}@example.com`,
        phone: '9876543210',
      },
      items: [
        {
          sku: 'TEST-SKU-001',
          quantity: 1,
          price: 99900, // in paise
        }
      ],
      shipping_address: {
        line1: '123 Test Street',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
      },
      payment_method: 'PREPAID',
    };
    
    const response = makeRequest('POST', '/orders/', newOrder);
    
    check(response, {
      'create order returns id': (r) => r.json('id') !== undefined || r.json('order_id') !== undefined,
      'create order returns status': (r) => r.json('status') !== undefined,
    });
    
    sleep(2);
  });
  
  group('Orders API - Update Order Status', () => {
    // Get an order to update
    const listResponse = makeRequest('GET', '/orders/?status=CONFIRMED&page=1&page_size=1');
    const orders = listResponse.json('results') || listResponse.json('data') || [];
    
    if (orders.length > 0) {
      const orderId = orders[0].id;
      const updateResponse = makeRequest('PATCH', `/orders/${orderId}/`, {
        status: 'PROCESSING',
        note: 'Status updated via load test',
      });
      
      check(updateResponse, {
        'update returns success': (r) => r.status === 200,
      });
    }
    
    sleep(1);
  });
  
  group('Orders API - Search Orders', () => {
    const searchTerms = ['NXS', 'TEST', 'ORD'];
    const term = searchTerms[Math.floor(Math.random() * searchTerms.length)];
    
    const response = makeRequest('GET', `/orders/?search=${term}&page=1&page_size=10`);
    
    check(response, {
      'search returns results': (r) => r.status === 200,
    });
    
    sleep(1);
  });
}

// Setup function - runs once before test
export function setup() {
  console.log('Starting Orders API Load Test');
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Auth Token: ${AUTH_TOKEN ? 'Set' : 'NOT SET - Tests may fail!'}`);
  
  // Verify connection
  const response = http.get(`${BASE_URL}/api/health/`, { headers });
  
  if (response.status !== 200) {
    console.error('Health check failed!');
    console.error(`Status: ${response.status}`);
    console.error(`Body: ${response.body}`);
  } else {
    console.log('Health check passed!');
  }
  
  return { startTime: new Date() };
}

// Teardown function - runs once after test
export function teardown(data) {
  const duration = (new Date() - data.startTime) / 1000;
  console.log(`\nLoad test completed in ${duration}s`);
}
