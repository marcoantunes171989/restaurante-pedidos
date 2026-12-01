// Camada B: avaliação determinística do snapshot produzido pela Camada A
// (collect.mjs). Sem I/O, sem process.env, sem process.cwd(), sem console,
// sem process.exit(), sem rede, sem estado global mutável.
import {
  LOCAL_HOSTS,
  LOCAL_PORT,
  REMOTE_REFS,
  ALLOWED_LOCAL_HTTP_ORIGINS,
  SUPABASE_ENV_KEYS,
  CRITICAL_ENV_KEYS,
  ALLOWED_DEV_MODES,
} from './rules.mjs';

function block(reasonCode, details) {
  return details ? { ok: false, reasonCode, details } : { ok: false, reasonCode };
}

function pass(details) {
  return { ok: true, reasonCode: 'PASS', details };
}

export function evaluateEnvSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return block('UNEXPECTED_INPUT');
  }

  const { mode, envLocal, overrideFiles, processEnvSupabaseValues } = snapshot;

  // Modo Vite desconhecido no DEV local: BLOCK obrigatório (DECISAO 3).
  // Nunca usar CI, VERCEL_ENV, NODE_ENV ou nome de branch como autorização.
  if (!ALLOWED_DEV_MODES.has(mode)) {
    return block('UNKNOWN_DEV_MODE');
  }

  if (!envLocal || typeof envLocal !== 'object') {
    return block('UNEXPECTED_INPUT');
  }

  if (!envLocal.exists) return block('ENV_LOCAL_MISSING');
  if (!envLocal.readable) return block('ENV_LOCAL_UNREADABLE');

  const values = envLocal.values || {};

  // Chave crítica duplicada em .env.local: BLOCK obrigatório (DECISAO 2),
  // antes de qualquer outra verificação depender do valor efetivo.
  const envLocalCriticalDuplicates = (envLocal.duplicateKeys || []).filter((k) =>
    CRITICAL_ENV_KEYS.includes(k)
  );
  if (envLocalCriticalDuplicates.length) {
    return block('CRITICAL_KEY_DUPLICATED', { source: '.env.local', keys: envLocalCriticalDuplicates });
  }

  if ((snapshot.forbiddenKeysPresent || []).length) {
    return block('REMOTE_CREDENTIAL_KEYS_DEFINED', { keys: snapshot.forbiddenKeysPresent });
  }

  const url = values[SUPABASE_ENV_KEYS[0]];
  if (url === undefined) return block('VITE_SUPABASE_URL_MISSING');
  if (url === '') return block('VITE_SUPABASE_URL_EMPTY');

  const anon = values[SUPABASE_ENV_KEYS[1]];
  if (anon === undefined) return block('VITE_SUPABASE_ANON_KEY_MISSING');
  if (anon === '') return block('VITE_SUPABASE_ANON_KEY_EMPTY');

  // Variáveis já presentes no processo (ex.: exportadas na sessão do shell)
  // vencem os arquivos .env no Vite — se divergirem do valor aprovado em
  // .env.local, o guard falha em vez de deixar o Vite trocar o alvo em
  // silêncio.
  for (const key of SUPABASE_ENV_KEYS) {
    const fromProcess = processEnvSupabaseValues ? processEnvSupabaseValues[key] : undefined;
    if (fromProcess !== undefined && fromProcess !== values[key]) {
      return block('PROCESS_ENV_OVERRIDE_DETECTED', { key });
    }
  }

  // .env.development e .env.development.local têm prioridade maior que
  // .env.local no modo "development" (padrão do `vite`/`vite dev`); .env tem
  // prioridade menor mas ainda assim não deve definir estas chaves aqui.
  for (const file of overrideFiles || []) {
    if (file.exists && !file.readable) {
      return block('ENV_OVERRIDE_FILE_UNREADABLE', { file: file.name });
    }
    const criticalDupInFile = (file.duplicateKeys || []).filter((k) => CRITICAL_ENV_KEYS.includes(k));
    if (criticalDupInFile.length) {
      return block('CRITICAL_KEY_DUPLICATED', { source: file.name, keys: criticalDupInFile });
    }
    if ((file.forbiddenKeysPresent || []).length) {
      return block('REMOTE_CREDENTIAL_KEYS_DEFINED', { source: file.name, keys: file.forbiddenKeysPresent });
    }
    if ((file.definedSupabaseKeys || []).length) {
      return block('ENV_OVERRIDE_FILE_DEFINES_SUPABASE_VARS', {
        file: file.name,
        keys: file.definedSupabaseKeys,
      });
    }
  }

  const lowerUrl = url.toLowerCase();
  if (lowerUrl.includes(REMOTE_REFS[0])) return block('SUPABASE_TARGET_HML_REF');
  if (lowerUrl.includes(REMOTE_REFS[1])) return block('SUPABASE_TARGET_PROD_REF');

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return block('VITE_SUPABASE_URL_INVALID');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'supabase.co' || host.endsWith('.supabase.co')) {
    return block('SUPABASE_TARGET_REMOTE_SUPABASE_CO');
  }
  // Credenciais embutidas na URL (user:pass@host) nunca são aceitas, local
  // ou não.
  if (parsed.username || parsed.password) return block('SUPABASE_URL_HAS_EMBEDDED_CREDENTIALS');
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return block('SUPABASE_URL_PROTOCOL_INVALID');
  }
  if (!LOCAL_HOSTS.has(host)) return block('SUPABASE_TARGET_NON_LOCAL_HOST');
  if (parsed.port !== LOCAL_PORT) return block('SUPABASE_URL_PORT_MISMATCH');
  // Path/query/hash fora de "/" não têm uso legítimo aqui e só servem para
  // disfarçar variações da URL — bloqueado por componente, não por substring.
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    return block('SUPABASE_URL_HAS_EXTRA_COMPONENTS');
  }
  if (parsed.protocol === 'http:') {
    // Neste ponto host e porta já são exatamente locais; a checagem contra a
    // allowlist de origens fica como segunda barreira explícita e documentada.
    const origin = `http://${host}:${LOCAL_PORT}`;
    if (!ALLOWED_LOCAL_HTTP_ORIGINS.has(origin)) {
      return block('SUPABASE_URL_PROTOCOL_HTTP_NOT_ALLOWED');
    }
  }

  return pass({
    target: parsed.protocol === 'http:' ? 'LOCAL_HTTP' : 'LOCAL_HTTPS',
    host,
    port: LOCAL_PORT,
    mode,
  });
}
