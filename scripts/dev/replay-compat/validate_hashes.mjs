#!/usr/bin/env node
/**
 * Validate SHA256 of eligible migration files against docs/dev/replay-compat/manifest.v1.json
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../../..');
const MANIFEST = path.join(REPO, 'docs/dev/replay-compat/manifest.v1.json');
const MIG = path.join(REPO, 'supabase/migrations');

const m = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
let ok = 0;
let fail = 0;
for (const item of m.eligible_migrations) {
  const file = path.join(MIG, item.filename);
  if (!fs.existsSync(file)) {
    console.error(`MISSING ${item.filename}`);
    fail++;
    continue;
  }
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
  if (hash !== item.sha256.toUpperCase()) {
    console.error(`HASH_MISMATCH ${item.number} expected=${item.sha256} got=${hash}`);
    fail++;
  } else {
    ok++;
  }
}
const m158 = m.eligible_migrations.find((x) => x.number === 158);
if (!m158 || m158.sha256.toUpperCase() !== m.p2.m158_expected_sha256.toUpperCase()) {
  console.error('M158_GATE_FAIL');
  fail++;
}
console.log(`HASH_VALIDATE ok=${ok} fail=${fail} total=${m.eligible_migrations.length}`);
process.exit(fail === 0 ? 0 : 1);
