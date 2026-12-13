import * as fs from 'fs';
import * as path from 'path';
import { createPrismaClient } from '@smart-ambulance/database';
import { loadLocalEnv } from './env-loader';

loadLocalEnv();

async function main(): Promise<void> {
  const prisma = createPrismaClient(process.env.DATABASE_URL);
  await prisma.$connect();

  const sqlPath = path.resolve(__dirname, '../../packages/database/prisma/constraints.sql');
  const rawSql = fs.readFileSync(sqlPath, 'utf8');

  // Split statements cleanly on semicolon + newline while ignoring comment-only blocks
  const statements = rawSql
    .split(/;\s*\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.split('\n').every((line) => line.trim().startsWith('--') || line.trim() === ''));

  for (const stmt of statements) {
    await prisma.$executeRawUnsafe(stmt);
  }

  console.log(`Applied ${statements.length} PostgreSQL partial unique indexes & CHECK constraints.`);
  await prisma.$disconnect();
}

void main();
