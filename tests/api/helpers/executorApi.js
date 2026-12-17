// Executa um handler estilo Vercel (req, res) com fetch/console/env simulados e devolve
// tudo o que é observável por fora: status, cabeçalhos, corpo, chamadas de rede e logs.
import { criarFetch } from "./mundoSupabase.js";

const VARS = [
  "SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY", "QZ_PRIVATE_KEY_PEM",
];

export function criarRes() {
  return {
    statusCode: 200,
    cabecalhos: {},
    corpo: null,
    fins: 0,
    setHeader(k, v) { this.cabecalhos[k] = v; },
    end(c) { this.corpo = c === undefined ? null : c; this.fins += 1; },
  };
}

function serializar(arg) {
  if (arg instanceof Error) return `Error(${arg.message}|${arg.status ?? ""}|${arg.code ?? ""})`;
  if (arg && typeof arg === "object") return JSON.stringify(arg);
  return String(arg);
}

export async function executar(handler, req, { env = {}, mundo }) {
  const antes = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  VARS.forEach((v) => { delete process.env[v]; });
  Object.assign(process.env, env);
  const chamadas = [];
  const logs = [];
  const fetchOriginal = globalThis.fetch;
  const consoleOriginal = { error: console.error, warn: console.warn, log: console.log };
  globalThis.fetch = mundo ? criarFetch(mundo, chamadas) : async () => { throw new Error("fetch inesperado"); };
  for (const nivel of ["error", "warn", "log"]) {
    console[nivel] = (...args) => { logs.push([nivel, ...args.map(serializar)]); };
  }
  const res = criarRes();
  let lancou = null;
  try {
    await handler(req, res);
  } catch (e) {
    lancou = `${e?.message}|${e?.status ?? ""}`;
  } finally {
    globalThis.fetch = fetchOriginal;
    Object.assign(console, consoleOriginal);
    VARS.forEach((v) => { if (antes[v] === undefined) delete process.env[v]; else process.env[v] = antes[v]; });
  }
  return { status: res.statusCode, cabecalhos: res.cabecalhos, corpo: res.corpo, fins: res.fins, chamadas, logs, lancou };
}
