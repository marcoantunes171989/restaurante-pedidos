// Fonte única de regras/políticas do guard de ambiente local DEV.
// Consumida pelo CLI (scripts/assert-local-env.mjs) e pelo plugin Vite
// (vite-plugin-pp-env-guard.mjs). Apenas constantes — sem I/O, sem
// process.env, sem rede.

export const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);

export const LOCAL_PORT = '54421';

export const REMOTE_REFS = ['zzixvyspwszewhxzusot', 'rwnzggjxhxnfrhstbxkm'];

// HTTP só é aceito para exatamente estas duas origens (gateway do Supabase
// DEV dedicado deste repositório, isolado da stack antiga em 54321).
// Qualquer outra combinação de host/porta continua exigindo HTTPS
// (verificado via parsing de URL, nunca por substring).
export const ALLOWED_LOCAL_HTTP_ORIGINS = new Set(['http://127.0.0.1:54421', 'http://localhost:54421']);

// Arquivos de ambiente cuja precedência no Vite pode SUBSTITUIR silenciosamente
// os valores aprovados em .env.local (modo "development" é o padrão do
// `vite`/`vite dev`): .env.development[.local] têm prioridade MAIOR que
// .env.local. A presença desses arquivos com as chaves do Supabase é tratada
// como falha de segurança, não apenas um aviso.
export const ENV_OVERRIDE_FILES = ['.env', '.env.development', '.env.development.local'];

export const SUPABASE_ENV_KEYS = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];

export const FORBIDDEN_KEYS = [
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

// Chaves cuja definição duplicada em um arquivo de env deve bloquear
// (DECISAO 2): as chaves do Supabase que definem o alvo efetivo e as chaves
// privilegiadas cuja presença já é proibida.
export const CRITICAL_ENV_KEYS = [...SUPABASE_ENV_KEYS, ...FORBIDDEN_KEYS];

// Modos Vite aceitos no DEV local (DECISAO 3). Qualquer modo fora desta
// lista deve resultar em BLOCK — nunca usar CI, VERCEL_ENV, NODE_ENV ou nome
// de branch como prova de autorização.
export const ALLOWED_DEV_MODES = new Set(['development']);
