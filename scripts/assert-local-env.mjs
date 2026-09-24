#!/usr/bin/env node
// Guard de ambiente local (PP-LOCAL-DEV-01E).
// Garante que .env.local aponta SOMENTE para o Supabase local antes de subir o Vite.
// Nunca imprime valores de env — apenas nomes de chaves e classificações seguras.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ENV_FILE = resolve(process.cwd(), '.env.local');
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const LOCAL_PORT = '54321';
const REMOTE_REFS = ['zzixvyspwszewhxzusot', 'rwnzggjxhxnfrhstbxkm'];
const FORBIDDEN_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_HML_ANON_KEY',
  'SUPABASE_PROD_ANON_KEY',
  'VERCEL_TOKEN',
  'VERCEL_READ_TOKEN',
  'VERCEL_HML_READ_TOKEN',
  'VERCEL_PROD_READ_TOKEN',
  'GITHUB_READ_TOKEN',
  'GITHUB_RELEASE_TOKEN',
  'PDB_PROD_BACKUP_CREATE_CREDENTIAL',
];

function block(reason) {
  console.log('LOCAL_ENV_GUARD = BLOCKED');
  console.log(`REASON = ${reason}`);
  process.exit(1);
}

function parseEnv(text) {
  const env = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2) {
      value = value.slice(1, -1);
    } else {
      const hash = value.search(/\s#/);
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    env.set(key, value);
  }
  return env;
}

if (!existsSync(ENV_FILE)) block('ENV_LOCAL_MISSING');

let env;
try {
  env = parseEnv(readFileSync(ENV_FILE, 'utf8'));
} catch {
  block('ENV_LOCAL_UNREADABLE');
}

const offending = FORBIDDEN_KEYS.filter((k) => env.has(k));
if (offending.length) block(`REMOTE_CREDENTIAL_KEYS_DEFINED (${offending.join(', ')})`);

const url = env.get('VITE_SUPABASE_URL');
if (url === undefined) block('VITE_SUPABASE_URL_MISSING');
if (url === '') block('VITE_SUPABASE_URL_EMPTY');

const anon = env.get('VITE_SUPABASE_ANON_KEY');
if (anon === undefined) block('VITE_SUPABASE_ANON_KEY_MISSING');
if (anon === '') block('VITE_SUPABASE_ANON_KEY_EMPTY');

const lowerUrl = url.toLowerCase();
if (lowerUrl.includes(REMOTE_REFS[0])) block('SUPABASE_TARGET_HML_REF');
if (lowerUrl.includes(REMOTE_REFS[1])) block('SUPABASE_TARGET_PROD_REF');

let parsed;
try {
  parsed = new URL(url);
} catch {
  block('VITE_SUPABASE_URL_INVALID');
}

const host = parsed.hostname.toLowerCase();
if (host === 'supabase.co' || host.endsWith('.supabase.co')) block('SUPABASE_TARGET_REMOTE_SUPABASE_CO');
if (parsed.protocol === 'http:') block('SUPABASE_URL_PROTOCOL_HTTP');
if (parsed.protocol !== 'https:') block('SUPABASE_URL_PROTOCOL_NOT_HTTPS');
if (!LOCAL_HOSTS.has(host)) block('SUPABASE_TARGET_NON_LOCAL_HOST');
if (parsed.port !== LOCAL_PORT) block('SUPABASE_URL_PORT_NOT_54321');

console.log('LOCAL_ENV_GUARD = PASS');
console.log('SUPABASE_TARGET = LOCAL_HTTPS');
console.log(`HOST = ${host}`);
console.log(`PORT = ${LOCAL_PORT}`);
console.log('ANON_KEY_PRESENT = SIM');
