#!/usr/bin/env node
// Guard de ambiente local (PP-LOCAL-DEV-01E).
// Garante que .env.local aponta SOMENTE para o Supabase local antes de subir o Vite.
// Nunca imprime valores de env — apenas nomes de chaves e classificações seguras.
//
// Wrapper fino: a coleta e a avaliação vivem em scripts/env-guard/ (Camadas
// A/B), reaproveitadas também pelo plugin Vite (vite-plugin-pp-env-guard.mjs).
// Este arquivo não é importado por outro módulo — mantém apenas I/O de CLI.
import { collectEnvSnapshot } from './env-guard/collect.mjs';
import { evaluateEnvSnapshot } from './env-guard/evaluate.mjs';

function formatDetail(reasonCode, details) {
  if (!details) return '';
  switch (reasonCode) {
    case 'REMOTE_CREDENTIAL_KEYS_DEFINED':
      return ` (${details.keys.join(', ')})`;
    case 'PROCESS_ENV_OVERRIDE_DETECTED':
      return ` (${details.key})`;
    case 'ENV_OVERRIDE_FILE_UNREADABLE':
      return ` (${details.file})`;
    case 'ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS':
      return ` (${details.file}: ${details.keys.join(', ')})`;
    case 'CRITICAL_KEY_DUPLICATED':
      return ` (${details.source}: ${details.keys.join(', ')})`;
    default:
      return '';
  }
}

const rootDir = process.cwd();
const snapshot = collectEnvSnapshot({ rootDir, processEnv: process.env, mode: 'development' });
const result = evaluateEnvSnapshot(snapshot);

if (!result.ok) {
  console.log('LOCAL_ENV_GUARD = BLOCKED');
  console.log(`REASON = ${result.reasonCode}${formatDetail(result.reasonCode, result.details)}`);
  process.exit(1);
}

console.log('LOCAL_ENV_GUARD = PASS');
console.log(`SUPABASE_TARGET = ${result.details.target}`);
console.log(`HOST = ${result.details.host}`);
console.log(`PORT = ${result.details.port}`);
console.log('ANON_KEY_PRESENT = SIM');
