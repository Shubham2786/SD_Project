import { io as ioClient } from 'socket.io-client';
import { randomUUID } from 'crypto';
import { loadLocalEnv } from '../seed/env-loader';

loadLocalEnv();

const API_URL = process.env.API_URL ?? 'http://localhost:4000/api/v1';
const WS_URL = process.env.WS_URL ?? 'http://localhost:4000';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function login(email: string): Promise<string> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'DemoPass123!', clientType: 'mobile' }),
  });
  const body = (await res.json()) as { accessToken: string };
  return body.accessToken;
}

async function main(): Promise<void> {
  const [dispatcherToken, crewToken] = await Promise.all([
    login('dispatcher@demo.local'),
    login('crew1@demo.local'),
  ]);

  const ambRes = await fetch(`${API_URL}/ambulances?page=1&pageSize=10`, {
    headers: { Authorization: `Bearer ${crewToken}` },
  });
  const ambJson = (await ambRes.json()) as { items: Array<{ id: string; callSign: string }> };
  const amb = ambJson.items.find((a) => a.callSign === 'AMB-ALPHA-01') ?? ambJson.items[0];
  if (!amb) throw new Error('No seeded ambulance found');

  const socket = ioClient(WS_URL, {
    transports: ['websocket'],
    auth: { token: dispatcherToken },
  });

  await new Promise<void>((resolve, reject) => {
    socket.on('connect', () => resolve());
    socket.on('connect_error', (e: Error) => reject(e));
  });
  await new Promise<void>((resolve) => {
    socket.emit('room:subscribe', { room: 'dispatcher:DEFAULT' }, () => resolve());
  });

  const sentAtBySeq = new Map<number, number>();
  const wsLatenciesMs: number[] = [];
  socket.on('ambulance.location', (evt: { payload?: { sequenceNumber?: number } }) => {
    const seq = evt?.payload?.sequenceNumber;
    if (typeof seq === 'number' && sentAtBySeq.has(seq)) {
      wsLatenciesMs.push(Date.now() - sentAtBySeq.get(seq)!);
    }
  });

  const totalPackets = 100;
  const sessionId = `bench-${randomUUID()}`;
  const httpLatenciesMs: number[] = [];
  const benchStart = Date.now();

  for (let seq = 1; seq <= totalPackets; seq++) {
    const t0 = Date.now();
    sentAtBySeq.set(seq, t0);
    const r = await fetch(`${API_URL}/ambulances/${amb.id}/location`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${crewToken}`,
      },
      body: JSON.stringify({
        trackingSessionId: sessionId,
        sequenceNumber: seq,
        latitude: 12.9716 + seq * 0.0001,
        longitude: 77.5946 + seq * 0.0001,
        accuracyMeters: 5,
        deviceTimestamp: new Date().toISOString(),
      }),
    });
    if (r.ok) {
      httpLatenciesMs.push(Date.now() - t0);
    }
  }

  // Allow trailing WS frames to arrive
  await new Promise((r) => setTimeout(r, 500));
  const totalElapsedMs = Date.now() - benchStart;
  socket.disconnect();

  httpLatenciesMs.sort((a, b) => a - b);
  wsLatenciesMs.sort((a, b) => a - b);

  console.log(
    JSON.stringify(
      {
        totalPackets,
        httpAccepted: httpLatenciesMs.length,
        wsDelivered: wsLatenciesMs.length,
        totalElapsedMs,
        throughputPacketsPerSec: Number(((httpLatenciesMs.length / totalElapsedMs) * 1000).toFixed(2)),
        httpLatencyMs: {
          p50: percentile(httpLatenciesMs, 50),
          p95: percentile(httpLatenciesMs, 95),
          p99: percentile(httpLatenciesMs, 99),
        },
        wsEndToEndDeliveryMs: {
          p50: percentile(wsLatenciesMs, 50),
          p95: percentile(wsLatenciesMs, 95),
          p99: percentile(wsLatenciesMs, 99),
        },
      },
      null,
      2,
    ),
  );
}

void main();

