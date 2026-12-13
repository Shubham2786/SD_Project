import fs from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

function loadRootEnv(): Record<string, string> {
  const result: Record<string, string> = {};
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (key.startsWith('NEXT_PUBLIC_') && !(key in result)) {
        result[key] = process.env[key] ?? val;
      }
    }
  }
  return result;
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: loadRootEnv(),
  transpilePackages: [
    '@smart-ambulance/types',
    '@smart-ambulance/contracts',
    '@smart-ambulance/validation',
  ],
};

export default nextConfig;

