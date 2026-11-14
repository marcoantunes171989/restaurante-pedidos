#!/usr/bin/env node
// Wrapper de segurança para a suite safe-local (DEV-05E-B2).
// Fail-closed: qualquer condição inesperada aborta ANTES de iniciar o Vitest.
// Nunca imprime valores de variáveis — apenas códigos/categorias.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve, relative, isAbsolute, sep } from 'node:path';
import { spawn } from 'node:child_process';

const CWD = process.cwd();
const CONFIG_FILE = 'vitest.safe-local.config.mjs';
const REMOTE_REFS = ['zzixvyspwszewhxzusot', 'rwnzggjxhxnfrhstbxkm'];

function abort(reason) {
  console.log('SAFE_LOCAL_WRAPPER = BLOCKED');
  console.log(`REASON = ${reason}`);
  process.exit(1);
}

// --- 1. Contexto e invocação ---------------------------------------------

if (!existsSync(resolve(CWD, 'package.json'))) abort('CONTEXT_PACKAGE_JSON_MISSING');
if (!existsSync(resolve(CWD, CONFIG_FILE))) abort('CONTEXT_CONFIG_FILE_MISSING');

// Invocação fixa: nenhum argumento adicional é aceito (evita injeção de
// flags do Vitest por quem dispara o script).
if (process.argv.length > 2) abort('UNEXPECTED_INVOCATION_ARGS');

// --- 2. Ambiente proibido (sinal de contexto contaminado) -----------------

const FORBIDDEN_EXACT_KEYS = [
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
  'NODE_OPTIONS',
  'NODE_PATH',
];

const FORBIDDEN_CASE_INSENSITIVE_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY'];

const envKeysUpper = new Map(Object.keys(process.env).map((k) => [k.toUpperCase(), k]));

const offendingExact = FORBIDDEN_EXACT_KEYS.filter((k) => process.env[k] !== undefined && process.env[k] !== '');
if (offendingExact.length) abort(`FORBIDDEN_ENV_KEYS_PRESENT (${offendingExact.length})`);

const offendingCI = FORBIDDEN_CASE_INSENSITIVE_KEYS.filter((k) => {
  const real = envKeysUpper.get(k.toUpperCase());
  return real !== undefined && process.env[real] !== '';
});
if (offendingCI.length) abort(`FORBIDDEN_PROXY_KEYS_PRESENT (${offendingCI.length})`);

// Se VITE_SUPABASE_URL herdada do processo apontar para HML/PROD, aborta.
// A suite usa os valores fictícios definidos dentro do próprio
// vitest.safe-local.config.mjs, não os herdados do processo.
const inheritedSupabaseUrl = process.env.VITE_SUPABASE_URL;
if (inheritedSupabaseUrl) {
  const lowered = inheritedSupabaseUrl.toLowerCase();
  if (REMOTE_REFS.some((ref) => lowered.includes(ref))) abort('INHERITED_SUPABASE_URL_TARGETS_REMOTE_REF');
  if (lowered.includes('supabase.co')) abort('INHERITED_SUPABASE_URL_TARGETS_REMOTE_SUPABASE_CO');
}

// --- 3. Ambiente filtrado (allowlist explícita, sem copiar process.env) --

const ALLOWLIST_KEYS = [
  'SystemRoot',
  'windir',
  'TEMP',
  'TMP',
  'PATHEXT',
  'ComSpec',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'OS',
];

const filteredEnv = {};
for (const key of ALLOWLIST_KEYS) {
  const real = envKeysUpper.get(key.toUpperCase());
  if (real !== undefined && process.env[real] !== undefined) {
    filteredEnv[key] = process.env[real];
  }
}
filteredEnv.NODE_ENV = 'test';
filteredEnv.CI = filteredEnv.CI ?? '1';

// --- 4. Resolução segura do runner (sem caminhos adivinhados) ------------

const require = createRequire(import.meta.url);

let vitestPkgPath;
try {
  vitestPkgPath = require.resolve('vitest/package.json', { paths: [CWD] });
} catch {
  abort('VITEST_PACKAGE_NOT_RESOLVED');
}

let vitestPkg;
try {
  vitestPkg = JSON.parse(readFileSync(vitestPkgPath, 'utf8'));
} catch {
  abort('VITEST_PACKAGE_JSON_UNREADABLE');
}

const binField = vitestPkg.bin;
const binRelPath = typeof binField === 'string' ? binField : binField && binField.vitest;
if (!binRelPath) abort('VITEST_BIN_FIELD_MISSING');

const vitestPkgDir = dirname(vitestPkgPath);
const resolvedBinPath = resolve(vitestPkgDir, binRelPath);

// O executável resolvido precisa permanecer dentro do pacote vitest
// resolvido (defesa contra path traversal via bin field malicioso) e ser
// um arquivo JavaScript destinado a rodar sob Node, nunca sob shell.
const relFromPkgDir = relative(vitestPkgDir, resolvedBinPath);
if (relFromPkgDir.startsWith('..') || relFromPkgDir.startsWith(sep)) abort('VITEST_BIN_PATH_OUTSIDE_PACKAGE');
if (!/\.(mjs|cjs|js)$/i.test(resolvedBinPath)) abort('VITEST_BIN_NOT_JS_ENTRY');
if (!existsSync(resolvedBinPath)) abort('VITEST_BIN_FILE_MISSING');

// A contenção lexical acima não basta: um caminho lexicalmente contido no
// pacote pode, via symlink, resolver para um arquivo real fora dele. Resolve
// os caminhos REAIS (sem seguir links silenciosamente) e repete a contenção
// por componente sobre eles. Qualquer falha de resolução é fail-closed.
let realVitestPkgDir;
let realBinPath;
try {
  realVitestPkgDir = realpathSync(vitestPkgDir);
  realBinPath = realpathSync(resolvedBinPath);
} catch {
  abort('VITEST_BIN_REALPATH_UNRESOLVED');
}

if (realBinPath === realVitestPkgDir) abort('VITEST_BIN_REALPATH_EQUALS_PACKAGE_DIR');

const relFromRealPkgDir = relative(realVitestPkgDir, realBinPath);
const relRealSegments = relFromRealPkgDir.split(sep);
if (
  isAbsolute(relFromRealPkgDir) ||
  relRealSegments[0] === '..' ||
  relRealSegments.some((segment) => segment === '..')
) {
  abort('VITEST_BIN_REALPATH_OUTSIDE_PACKAGE');
}

// --- 5. Inicialização sem shell -------------------------------------------

const child = spawn(
  process.execPath,
  [resolvedBinPath, 'run', '--config', CONFIG_FILE],
  {
    cwd: CWD,
    env: filteredEnv,
    stdio: 'inherit',
    shell: false,
    windowsHide: true,
  },
);

child.on('error', () => {
  abort('CHILD_PROCESS_SPAWN_ERROR');
});

child.on('exit', (code, signal) => {
  if (signal) {
    console.log('SAFE_LOCAL_WRAPPER = TERMINATED_BY_SIGNAL');
    process.exit(1);
  }
  process.exit(typeof code === 'number' ? code : 1);
});
