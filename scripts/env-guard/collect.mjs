// Camada A: coleta de entradas para avaliação do ambiente local DEV.
// Não decide ALLOW/BLOCK — apenas reúne o que a Camada B (evaluate.mjs)
// precisa. Não acessa rede, não escreve arquivos, não imprime valores.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ENV_OVERRIDE_FILES, SUPABASE_ENV_KEYS, FORBIDDEN_KEYS } from './rules.mjs';

// Parser único (reaproveitado por CLI e plugin Vite via collectEnvSnapshot).
// Usa um contador por chave para preservar evidência de duplicidade antes de
// qualquer sobrescrita silenciosa — nunca presume equivalência com
// dotenv/dotenv-expand para entradas divergentes.
function parseEnvEntries(text) {
  const entries = [];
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
    entries.push({ key, value });
  }
  return entries;
}

function buildEnvView(entries) {
  const values = {};
  const counts = new Map();
  for (const { key, value } of entries) {
    values[key] = value;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const duplicateKeys = [...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k);
  return { values, duplicateKeys };
}

// Leitura restrita a um caminho fixo já resolvido pelo chamador — nunca
// segue caminhos arbitrários recebidos de entradas não confiáveis. Erros de
// I/O são sanitizados (sem propagar mensagens brutas com caminhos do SO).
function readEnvFile(fpath) {
  if (!existsSync(fpath)) {
    return { exists: false, readable: false, view: null };
  }
  try {
    const text = readFileSync(fpath, 'utf8');
    return { exists: true, readable: true, view: buildEnvView(parseEnvEntries(text)) };
  } catch {
    return { exists: true, readable: false, view: null };
  }
}

export function collectEnvSnapshot({ rootDir, processEnv, mode }) {
  if (typeof rootDir !== 'string' || !rootDir) {
    throw new TypeError('collectEnvSnapshot: rootDir é obrigatório');
  }

  const envLocalFile = readEnvFile(resolve(rootDir, '.env.local'));
  const envLocalValues = envLocalFile.view ? envLocalFile.view.values : {};

  const overrideFiles = ENV_OVERRIDE_FILES.map((fname) => {
    const file = readEnvFile(resolve(rootDir, fname));
    const view = file.view;
    return {
      name: fname,
      exists: file.exists,
      readable: file.readable,
      definedSupabaseKeys: view ? SUPABASE_ENV_KEYS.filter((k) => k in view.values) : [],
      duplicateKeys: view ? view.duplicateKeys : [],
      forbiddenKeysPresent: view ? FORBIDDEN_KEYS.filter((k) => k in view.values) : [],
    };
  });

  const processEnvSupabaseValues = {};
  for (const key of SUPABASE_ENV_KEYS) {
    processEnvSupabaseValues[key] = processEnv ? processEnv[key] : undefined;
  }

  return {
    mode,
    envLocal: {
      exists: envLocalFile.exists,
      readable: envLocalFile.readable,
      values: envLocalValues,
      duplicateKeys: envLocalFile.view ? envLocalFile.view.duplicateKeys : [],
    },
    forbiddenKeysPresent: envLocalFile.view
      ? FORBIDDEN_KEYS.filter((k) => k in envLocalFile.view.values)
      : [],
    overrideFiles,
    processEnvSupabaseValues,
  };
}
