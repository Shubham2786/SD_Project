import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    sos_burst: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '10s', target: 25 },
        { duration: '20s', target: 50 },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.05'],
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';
const TOKEN = __ENV.ACCESS_TOKEN || '';

export default function () {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${TOKEN}`,
  };

  const payload = JSON.stringify({
    emergencyType: 'CARDIAC',
    latitude: 12.9716 + (Math.random() - 0.5) * 0.02,
    longitude: 77.5946 + (Math.random() - 0.5) * 0.02,
    locationSource: 'GPS',
    requiredCapabilities: [],
    idempotencyKey: `k6-${__VU}-${__ITER}-${Date.now()}`,
  });

  const res = http.post(`${BASE_URL}/emergencies`, payload, { headers });
  check(res, {
    'SOS status is 201 or 200': (r) => r.status === 201 || r.status === 200,
  });
  sleep(0.5);
}

