import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend } from 'k6/metrics';

/**
 * k6 Load Test Script for Inventory API
 */

const errorRate = new Rate('errors');
const apiLatency = new Trend('api_latency');

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';
const AUTH_TOKEN = __ENV.NEXUS_TOKEN || '';

export const options = {
  stages: [
    { duration: '1m', target: 100 },
    { duration: '3m', target: 100 },
    { duration: '1m', target: 300 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<400'],
    http_req_failed: ['rate<0.01'],
  },
};

const headers = {
  'Authorization': `Bearer ${AUTH_TOKEN}`,
  'Content-Type': 'application/json',
};

export default function () {
  group('Inventory API - List Products', () => {
    const response = http.get(`${BASE_URL}/api/products/?page=1&page_size=50`, { headers });
    
    check(response, {
      'status is 200': (r) => r.status === 200,
      'has results': (r) => r.json('results') !== undefined || r.json('data') !== undefined,
    });
    
    errorRate.add(response.status !== 200);
    apiLatency.add(response.timings.duration);
    
    sleep(0.5);
  });
  
  group('Inventory API - Get Stock Levels', () => {
    const response = http.get(`${BASE_URL}/api/inventory/stock/`, { headers });
    
    check(response, {
      'status is 200': (r) => r.status === 200,
    });
    
    errorRate.add(response.status !== 200);
    apiLatency.add(response.timings.duration);
    
    sleep(0.5);
  });
  
  group('Inventory API - Update Stock', () => {
    // Get a product first
    const listResponse = http.get(`${BASE_URL}/api/products/?page=1&page_size=1`, { headers });
    const products = listResponse.json('results') || listResponse.json('data') || [];
    
    if (products.length > 0) {
      const productId = products[0].id;
      const sku = products[0].sku;
      
      const updateData = {
        sku: sku,
        quantity: Math.floor(Math.random() * 100) + 1,
        warehouse_id: 'WH001',
        reason: 'Load test adjustment',
      };
      
      const response = http.post(
        `${BASE_URL}/api/inventory/adjust/`,
        JSON.stringify(updateData),
        { headers }
      );
      
      check(response, {
        'update successful': (r) => r.status === 200 || r.status === 201,
      });
      
      errorRate.add(!(response.status === 200 || response.status === 201));
      apiLatency.add(response.timings.duration);
    }
    
    sleep(1);
  });
  
  group('Inventory API - Check Low Stock', () => {
    const response = http.get(`${BASE_URL}/api/inventory/low-stock/`, { headers });
    
    check(response, {
      'status is 200': (r) => r.status === 200,
    });
    
    errorRate.add(response.status !== 200);
    apiLatency.add(response.timings.duration);
    
    sleep(0.5);
  });
}
