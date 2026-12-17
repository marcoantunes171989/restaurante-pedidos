// ════════════════════════════════════════════════════════════
//  PDB-I2A — Lexer/parser estrutural PostgreSQL-aware (fail-closed).
//
//  Não é um parser AST completo. Distingue comentários, literais,
//  identificadores citados, dollar-quotes, parênteses e fronteiras
//  de statement. Sem eval, sem DB, sem rede.
// ════════════════════════════════════════════════════════════

export const SQL_STRUCTURE_VERSION = "pdb-sql-structure-v1";

export const SQL_LIMITS = Object.freeze({
  maxSqlBytes: 1_500_000,
  maxTokens: 250_000,
  maxParenDepth: 64,
  maxCommentDepth: 32,
  maxStatements: 8_000,
  maxBodyBytes: 750_000,
});

const IDENT_START = /[A-Za-z_\u00A0-\uFFFF]/;
const IDENT_CONT = /[A-Za-z0-9_$\u00A0-\uFFFF]/;
const DOLLAR_TAG_STICKY = /[A-Za-z_\u00A0-\uFFFF][A-Za-z0-9_\u00A0-\uFFFF]*/y;
const OPERATOR_CHARS = "+-*/<>=~!@#%^&|`?";
const PUNCT_CHARS = ".,;()[]";
const STRING_PREFIXES = new Set(["B", "b", "X", "x", "N", "n"]);

const isIdentStart = (ch) => ch != null && IDENT_START.test(ch);
const isIdentCont = (ch) => ch != null && IDENT_CONT.test(ch);
const isOperatorChar = (ch) => OPERATOR_CHARS.includes(ch);
const isDigit = (ch) => ch >= "0" && ch <= "9";
const isBlank = (ch) => ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f";

function makeToken(kind, value, line, column, extras = {}) {
  return { kind, value, line, column, ...extras };
}

function failLex(code, line, column, message) {
  return { ok: false, error: code, line, column, message, tokens: [] };
}

export function utf8ByteLength(text) {
  return new TextEncoder().encode(text || "").length;
}

// Posição (linha/coluna) logo depois de um trecho que começou em { line, column }.
function advanceOver(text, line, column) {
  const lastBreak = text.lastIndexOf("\n");
  if (lastBreak < 0) return { line, column: column + text.length };
  let breaks = 0;
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) breaks += 1;
  return { line: line + breaks, column: text.length - lastBreak };
}

const unparseable = (message) => ({ ok: false, error: "SQL_UNPARSEABLE_OR_UNCERTAIN", message });

// Lê 'texto' a partir da aspa de abertura. Com `escaped`, a barra invertida
// escapa o próximo caractere (E'...').
function readStandardString(sql, start, escaped) {
  if (sql[start] !== "'") return unparseable("Literal de string inválido.");
  let value = "";
  let i = start + 1;
  while (i < sql.length) {
    const ch = sql[i];
    if (escaped && ch === "\\") {
      if (sql[i + 1] == null) return unparseable("String escapada não terminada.");
      value += sql[i + 1];
      i += 2;
    } else if (ch === "'") {
      if (sql[i + 1] !== "'") return { ok: true, value, end: i + 1 };
      value += "'";
      i += 2;
    } else {
      value += ch;
      i += 1;
    }
  }
  return unparseable("Literal de string não terminado.");
}

function readQuotedIdent(sql, start) {
  if (sql[start] !== "\"") return unparseable("Identificador citado inválido.");
  let value = "";
  let i = start + 1;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "\"") {
      if (sql[i + 1] !== "\"") return { ok: true, value, end: i + 1 };
      value += "\"";
      i += 2;
    } else if (ch === "\n") {
      return unparseable("Identificador citado com quebra de linha.");
    } else {
      value += ch;
      i += 1;
    }
  }
  return unparseable("Identificador citado não terminado.");
}

// `$` abre parâmetro ($1), dollar-quote ($tag$...$tag$) ou é só pontuação.
function readDollarQuote(sql, start, limits) {
  if (isDigit(sql[start + 1])) {
    let end = start + 1;
    while (end < sql.length && isDigit(sql[end])) end += 1;
    return { kind: "param", value: sql.slice(start, end), end };
  }

  let j = start + 1;
  if (j < sql.length && sql[j] !== "$") {
    if (!isIdentStart(sql[j])) return { kind: "punct" };
    DOLLAR_TAG_STICKY.lastIndex = j;
    const tag = DOLLAR_TAG_STICKY.exec(sql);
    if (!tag) return { kind: "punct" };
    j += tag[0].length;
  }
  if (sql[j] !== "$") return { kind: "punct" };

  const delim = sql.slice(start, j + 1);
  const contentStart = j + 1;
  const closeAt = sql.indexOf(delim, contentStart);
  if (closeAt < 0) {
    return { kind: "quote", ok: false, error: "SQL_UNPARSEABLE_OR_UNCERTAIN", message: "Dollar-quote não terminado." };
  }
  const value = sql.slice(contentStart, closeAt);
  if (utf8ByteLength(value) > limits.maxBodyBytes) {
    return { kind: "quote", ok: false, error: "SQL_INPUT_LIMIT_EXCEEDED", message: "Corpo dollar-quoted excede o limite." };
  }
  return { kind: "quote", ok: true, tag: delim, value, end: closeAt + delim.length };
}

// Comentário de bloco (aninhável) que começa em `start`.
function readBlockComment(sql, start, limits) {
  let depth = 1;
  let j = start + 2;
  while (j < sql.length && depth > 0) {
    if (depth > limits.maxCommentDepth) {
      return { ok: false, error: "SQL_INPUT_LIMIT_EXCEEDED", message: "Comentário aninhado excede o limite." };
    }
    const pair = sql[j] + (sql[j + 1] ?? "");
    if (pair === "/*") {
      depth += 1;
      j += 2;
    } else if (pair === "*/") {
      depth -= 1;
      j += 2;
    } else {
      j += 1;
    }
  }
  if (depth !== 0) return unparseable("Comentário de bloco não terminado.");
  return { ok: true, end: j };
}

// Lê UM token a partir de `i`. Devolve { ok:false, error, message } ou
// { ok:true, kind, value, end, extras }.
function readToken(sql, i, limits) {
  const ch = sql[i];
  const next = sql[i + 1];
  const done = (kind, value, end, extras = {}) => ({ ok: true, kind, value, end, extras });
  const fromRead = (read, kind, extras) => (read.ok ? done(kind, read.value, read.end, extras) : read);

  if (isBlank(ch)) {
    let end = i + 1;
    while (end < sql.length && isBlank(sql[end])) end += 1;
    return done("whitespace", sql.slice(i, end), end);
  }

  if (ch === "-" && next === "-") {
    let end = i + 2;
    while (end < sql.length && sql[end] !== "\n") end += 1;
    return done("comment", sql.slice(i, end), end, { style: "line" });
  }

  if (ch === "/" && next === "*") {
    const read = readBlockComment(sql, i, limits);
    return read.ok ? done("comment", sql.slice(i, read.end), read.end, { style: "block" }) : read;
  }

  if (ch === "'") return fromRead(readStandardString(sql, i, false), "string", { escaped: false });

  if ((ch === "E" || ch === "e") && next === "'") {
    return fromRead(readStandardString(sql, i + 1, true), "string", { escaped: true });
  }

  if ((ch === "U" || ch === "u") && next === "&" && sql[i + 2] === "'") {
    return fromRead(readStandardString(sql, i + 2, false), "string", { unicode: true });
  }

  if ((ch === "U" || ch === "u") && next === "&" && sql[i + 2] === "\"") {
    return fromRead(readQuotedIdent(sql, i + 2), "quoted_ident", { unicode: true });
  }

  if (ch === "\"") return fromRead(readQuotedIdent(sql, i), "quoted_ident", {});

  if (ch === "$") {
    const dollar = readDollarQuote(sql, i, limits);
    if (dollar.kind === "quote") {
      return dollar.ok ? done("dollar_string", dollar.value, dollar.end, { tag: dollar.tag }) : dollar;
    }
    if (dollar.kind === "param") return done("param", dollar.value, dollar.end);
    return done("punct", "$", i + 1);
  }

  if (isIdentStart(ch)) {
    let end = i + 1;
    while (end < sql.length && isIdentCont(sql[end])) end += 1;
    const ident = sql.slice(i, end);
    if (STRING_PREFIXES.has(ident) && sql[end] === "'") {
      return fromRead(readStandardString(sql, end, false), "string", { prefix: ident });
    }
    return done("ident", ident, end);
  }

  if (isDigit(ch)) {
    let end = i + 1;
    while (end < sql.length && isDigit(sql[end])) end += 1;
    if (sql[end] === "." && isDigit(sql[end + 1])) {
      end += 1;
      while (end < sql.length && isDigit(sql[end])) end += 1;
    }
    return done("number", sql.slice(i, end), end);
  }

  if (ch === ":" && (next === ":" || next === "=")) return done("operator", ch + next, i + 2);

  if (PUNCT_CHARS.includes(ch)) return done("punct", ch, i + 1);

  if (isOperatorChar(ch)) {
    let end = i + 1;
    while (end < sql.length && isOperatorChar(sql[end])) {
      const pair = sql[end] + (sql[end + 1] ?? "");
      if (pair === "--" || pair === "/*") break;
      end += 1;
    }
    return done("operator", sql.slice(i, end), end);
  }

  return done("unknown", ch, i + 1);
}

export function tokenizeSql(sql, limits = SQL_LIMITS) {
  if (typeof sql !== "string") {
    return failLex("SQL_UNPARSEABLE_OR_UNCERTAIN", 1, 1, "SQL não é texto.");
  }
  const bytes = utf8ByteLength(sql);
  if (bytes > limits.maxSqlBytes) {
    return failLex("SQL_INPUT_LIMIT_EXCEEDED", 1, 1, "SQL excede o limite de tamanho.");
  }

  const tokens = [];
  let i = 0;
  let line = 1;
  let column = 1;
  while (i < sql.length) {
    const read = readToken(sql, i, limits);
    if (!read.ok) return failLex(read.error, line, column, read.message);
    tokens.push(makeToken(read.kind, read.value, line, column, read.extras));
    if (tokens.length > limits.maxTokens) {
      return failLex("SQL_INPUT_LIMIT_EXCEEDED", line, column, "SQL excede o limite de tokens.");
    }
    ({ line, column } = advanceOver(sql.slice(i, read.end), line, column));
    i = read.end;
  }

  return { ok: true, tokens, bytes };
}

export function significantTokens(tokens) {
  return (tokens || []).filter((token) => token.kind !== "whitespace" && token.kind !== "comment");
}

export function isKeywordToken(token, word) {
  return Boolean(token) && token.kind === "ident" && token.value.toLowerCase() === String(word).toLowerCase();
}

export function keywordOf(token) {
  if (!token || token.kind !== "ident") return null;
  return token.value.toLowerCase();
}

export function isStringToken(token) {
  return Boolean(token) && (token.kind === "string" || token.kind === "dollar_string");
}

const isPunct = (token, value) => Boolean(token) && token.kind === "punct" && token.value === value;

function splitFailure(error, message, line, column) {
  return { ok: false, error, message, line, column, statements: [] };
}

export function splitStatements(sql, limits = SQL_LIMITS) {
  const lexed = tokenizeSql(sql, limits);
  if (!lexed.ok) {
    return splitFailure(lexed.error, lexed.message, lexed.line, lexed.column);
  }
  const { tokens } = lexed;
  const statements = [];
  let start = 0;
  let paren = 0;

  // Fecha o statement que vai de `start` até `end` (exclusivo); devolve falha ou null.
  const closeStatement = (end) => {
    const slice = tokens.slice(start, end);
    const sig = significantTokens(slice);
    if (sig.length === 0) return null;
    if (statements.length >= limits.maxStatements) {
      return splitFailure("SQL_INPUT_LIMIT_EXCEEDED", "Número de statements excede o limite.", sig[0].line, sig[0].column);
    }
    statements.push({
      index: statements.length,
      tokens: slice,
      significant: sig,
      line: sig[0].line,
      column: sig[0].column,
    });
    return null;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (isPunct(token, "(")) {
      paren += 1;
      if (paren > limits.maxParenDepth) {
        return splitFailure("SQL_INPUT_LIMIT_EXCEEDED", "Aninhamento de parênteses excede o limite.", token.line, token.column);
      }
    } else if (isPunct(token, ")")) {
      paren -= 1;
      if (paren < 0) {
        return splitFailure("SQL_UNPARSEABLE_OR_UNCERTAIN", "Parêntese de fechamento sem abertura.", token.line, token.column);
      }
    } else if (isPunct(token, ";") && paren === 0) {
      const failure = closeStatement(i);
      if (failure) return failure;
      start = i + 1;
    }
  }
  const failure = closeStatement(tokens.length);
  if (failure) return failure;
  if (paren !== 0) {
    return splitFailure("SQL_UNPARSEABLE_OR_UNCERTAIN", "Parênteses desbalanceados.", 1, 1);
  }
  return { ok: true, statements, tokens };
}

export function skipQualifiedName(sig, start) {
  const isName = (token) => Boolean(token) && (token.kind === "ident" || token.kind === "quoted_ident");
  if (!isName(sig[start])) return start;
  let i = start + 1;
  while (isPunct(sig[i], ".") && isName(sig[i + 1])) i += 2;
  return i;
}

export function skipOptionalKeywords(sig, start, groups) {
  let i = start;
  for (const group of groups) {
    const words = Array.isArray(group) ? group : [group];
    if (words.every((word, k) => isKeywordToken(sig[i + k], word))) i += words.length;
  }
  return i;
}

export function nextKeywordIndex(sig, start, word) {
  for (let i = start; i < sig.length; i += 1) {
    if (isKeywordToken(sig[i], word)) return i;
  }
  return -1;
}

export function tokensContainKeywordAtDepth(sig, word, maxDepth = 0) {
  let depth = 0;
  for (const token of sig) {
    if (isPunct(token, "(")) depth += 1;
    else if (isPunct(token, ")")) depth = Math.max(0, depth - 1);
    if (depth <= maxDepth && isKeywordToken(token, word)) return true;
  }
  return false;
}

export function splitTopLevelByComma(sig) {
  const parts = [];
  let start = 0;
  let depth = 0;
  sig.forEach((token, i) => {
    if (isPunct(token, "(")) depth += 1;
    else if (isPunct(token, ")")) depth = Math.max(0, depth - 1);
    else if (isPunct(token, ",") && depth === 0) {
      parts.push(sig.slice(start, i));
      start = i + 1;
    }
  });
  parts.push(sig.slice(start));
  return parts.filter((part) => part.length > 0);
}

export function extractParenSlice(sig, openIndex) {
  if (!isPunct(sig[openIndex], "(")) return null;
  let depth = 0;
  for (let i = openIndex; i < sig.length; i += 1) {
    if (isPunct(sig[i], "(")) depth += 1;
    else if (isPunct(sig[i], ")")) {
      depth -= 1;
      if (depth === 0) return { inner: sig.slice(openIndex + 1, i), end: i };
    }
  }
  return null;
}
