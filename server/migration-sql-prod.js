// ════════════════════════════════════════════════════════════
//  Leitura do SQL das migrations para o executor automático do PROD.
//
//  O "Atualizar Produção" roda cada migration por dentro de uma função
//  PL/pgSQL (app_release_migration_apply, migration 231/281) com EXECUTE.
//  Ali o Postgres NÃO aceita comandos de transação (begin/commit/…) nem
//  comandos que exigem ficar fora de transação (CREATE INDEX CONCURRENTLY,
//  VACUUM…). Incidente de 07/12/2026: a 285 tinha "commit;" seguido de
//  "notify pgrst" e de uma consulta de conferência; o executor antigo só
//  tirava o "commit;" quando era a ÚLTIMA linha → "EXECUTE of transaction
//  commands is not implemented" no PROD.
//
//  Aqui o SQL é separado em comandos de verdade (respeitando comentários,
//  textos entre aspas, identificadores entre aspas e corpos $tag$…$tag$),
//  para:
//    • retirar TODO comando de transação solto, onde quer que esteja;
//    • apontar, ANTES de mexer no PROD, qualquer comando que o executor não
//      consegue rodar.
// ════════════════════════════════════════════════════════════

/**
 * Comandos de nível superior do SQL, na ordem, com a posição no texto.
 * Cada item: { inicio, fim, texto } — `texto` inclui o ";" final quando há.
 */
export function comandosDoSql(sql) {
  const s = String(sql || "");
  const comandos = [];
  let inicio = 0;
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    const d = s[i + 1];
    if (c === "-" && d === "-") { // comentário de linha
      const fimLinha = s.indexOf("\n", i);
      i = fimLinha === -1 ? n : fimLinha + 1;
      continue;
    }
    if (c === "/" && d === "*") { // comentário de bloco (o Postgres aceita aninhado)
      let nivel = 1;
      i += 2;
      while (i < n && nivel > 0) {
        if (s[i] === "/" && s[i + 1] === "*") { nivel += 1; i += 2; continue; }
        if (s[i] === "*" && s[i + 1] === "/") { nivel -= 1; i += 2; continue; }
        i += 1;
      }
      continue;
    }
    if (c === "'") { // texto; E'…' aceita barra invertida
      const comEscape = i > 0 && /[eE]/.test(s[i - 1]) && (i < 2 || !/[A-Za-z0-9_]/.test(s[i - 2]));
      i += 1;
      while (i < n) {
        if (comEscape && s[i] === "\\") { i += 2; continue; }
        if (s[i] === "'") {
          if (s[i + 1] === "'") { i += 2; continue; }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (c === "\"") { // identificador entre aspas
      i += 1;
      while (i < n) {
        if (s[i] === "\"") {
          if (s[i + 1] === "\"") { i += 2; continue; }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (c === "$") { // $tag$ … $tag$ (tag vazia ou identificador; não confunde com $1)
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(s.slice(i, i + 80));
      if (m && !(i > 0 && /[A-Za-z0-9_]/.test(s[i - 1]))) {
        const marca = m[0];
        const fimCorpo = s.indexOf(marca, i + marca.length);
        i = fimCorpo === -1 ? n : fimCorpo + marca.length;
        continue;
      }
    }
    if (c === ";") {
      comandos.push({ inicio, fim: i + 1, texto: s.slice(inicio, i + 1) });
      inicio = i + 1;
    }
    i += 1;
  }
  if (inicio < n && s.slice(inicio).trim()) comandos.push({ inicio, fim: n, texto: s.slice(inicio) });
  return comandos;
}

/** O comando sem comentários, em minúsculas e com espaços simples (só para classificar). */
export function cabecaDoComando(texto) {
  let semComentario = String(texto || "");
  // Comentário de bloco pode ser aninhado: tira do mais interno para fora.
  const interno = /\/\*(?:(?!\/\*|\*\/)[\s\S])*\*\//g;
  while (interno.test(semComentario)) semComentario = semComentario.replace(interno, " ");
  semComentario = semComentario.replace(/--[^\n]*/g, " ");
  return semComentario.replace(/;\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
}

const TRANSACAO = /^(begin|start transaction|commit|end|rollback|abort|savepoint|release)(\s+(work|transaction|savepoint)\b.*)?(\s+isolation\b.*)?$/;

/** Comando de controle de transação solto (begin; commit; end; rollback; …)? */
export function ehComandoDeTransacao(texto) {
  const cabeca = cabecaDoComando(texto);
  if (!cabeca) return false;
  if (/^(savepoint|release(\s+savepoint)?)\s+[a-z_]/.test(cabeca)) return true;
  if (/^(rollback|commit)\s+prepared\b/.test(cabeca)) return true;
  if (/^prepare\s+transaction\b/.test(cabeca)) return true;
  return TRANSACAO.test(cabeca);
}

/**
 * SQL pronto para o executor do PROD: retira todo comando de transação
 * solto (em qualquer posição), sem tocar no resto — comentários, corpos
 * $$…$$ e blocos "do" ficam exatamente como estão.
 */
export function sqlSemComandosDeTransacao(sql) {
  const s = String(sql || "");
  let saida = "";
  let cursor = 0;
  for (const cmd of comandosDoSql(s)) {
    if (!ehComandoDeTransacao(cmd.texto)) continue;
    saida += s.slice(cursor, cmd.inicio);
    // Mantém os comentários/linhas em branco que vinham antes do comando; tira só o comando.
    const antes = cmd.texto.match(/^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*/)[0];
    saida += antes;
    cursor = cmd.fim;
  }
  saida += s.slice(cursor);
  return saida.trim();
}

const PROIBIDOS = [
  [/\bconcurrently\b/, "usa CONCURRENTLY (índice/visão) — não roda dentro de transação"],
  [/^vacuum\b/, "usa VACUUM — não roda dentro de transação"],
  [/^alter system\b/, "usa ALTER SYSTEM — não roda dentro de transação"],
  [/^(create|drop) database\b/, "cria ou apaga banco — não roda dentro de transação"],
  [/^(create|drop) tablespace\b/, "mexe em tablespace — não roda dentro de transação"],
  [/^reindex\s+(system|database)\b/, "usa REINDEX SYSTEM/DATABASE — não roda dentro de transação"],
  [/^copy\b.*\b(from|to)\s+(stdin|stdout)\b/, "usa COPY com stdin/stdout — só funciona no psql"],
  [/^\\/, "tem comando do psql (\\…) — o executor não é o psql"],
];

/**
 * Problemas que impedem o executor do PROD de rodar este SQL (já preparado
 * por sqlSemComandosDeTransacao). Lista vazia = pode seguir.
 */
export function problemasParaExecutorProd(sqlPreparado) {
  const problemas = [];
  const comandos = comandosDoSql(sqlPreparado);
  if (!comandos.some((c) => cabecaDoComando(c.texto))) return ["não tem nenhum comando SQL"];
  for (const cmd of comandos) {
    const cabeca = cabecaDoComando(cmd.texto);
    if (!cabeca) continue;
    const trecho = cabeca.slice(0, 60);
    if (ehComandoDeTransacao(cmd.texto)) { problemas.push(`comando de transação solto ("${trecho}")`); continue; }
    // Corpos $$…$$ e textos entre aspas não contam (uma função pode citar "concurrently" num texto).
    const forma = semCorposNemTextos(cabeca);
    for (const [re, motivo] of PROIBIDOS) {
      if (re.test(forma)) { problemas.push(`${motivo} ("${trecho}")`); break; }
    }
  }
  return problemas;
}

function semCorposNemTextos(cabeca) {
  return cabeca
    .replace(/\$([a-z_][a-z0-9_]*)?\$[\s\S]*?\$\1\$/g, " $$ ")
    .replace(/'(?:[^']|'')*'/g, " '' ");
}
