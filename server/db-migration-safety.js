// ════════════════════════════════════════════════════════════
//  PDB-I2A — Validador estático de segurança de migrations SQL.
//
//  Fail-closed. Sem rede, sem DB, sem eval, sem execução SQL.
//  Classification: PROHIBITED > REVIEW_REQUIRED > SAFE_AUTO.
// ════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import { SHA1_RE, SHA256_RE, isSchemaClassification } from "./db-release-contract.js";
import {
  SQL_STRUCTURE_VERSION,
  extractParenSlice,
  isKeywordToken,
  isStringToken,
  keywordOf,
  nextKeywordIndex,
  significantTokens,
  skipQualifiedName,
  splitStatements,
  splitTopLevelByComma,
  tokenizeSql,
  tokensContainKeywordAtDepth,
  utf8ByteLength,
} from "./db-sql-structure.js";

export const SCHEMA_SAFETY_VALIDATOR_VERSION = "pdb-schema-safety-v1";
export const SCHEMA_SAFETY_PARSER_VERSION = SQL_STRUCTURE_VERSION;

export const SCHEMA_SAFETY_CLASSIFICATIONS = Object.freeze([
  "PROHIBITED",
  "REVIEW_REQUIRED",
  "SAFE_AUTO",
]);

const RANK = Object.freeze({
  SAFE_AUTO: 0,
  REVIEW_REQUIRED: 1,
  PROHIBITED: 2,
});

const SQL_SYNTAX_CALLS = new Set([
  "exists",
  "coalesce",
  "nullif",
  "greatest",
  "least",
  "cast",
  "extract",
  "substring",
  "overlay",
  "trim",
  "position",
  "any",
  "all",
  "some",
  "row",
  "array",
  "values",
  "xmlforest",
  "xmlelement",
]);

const UNKNOWN_LANGUAGES = new Set([
  "c",
  "internal",
  "python",
  "plpython",
  "plpythonu",
  "plpython3u",
  "plperl",
  "plperlu",
  "pltcl",
  "pltclu",
  "java",
  "pljava",
]);

const TRUSTED_LANGUAGES = new Set(["sql", "plpgsql", "plpgsqlu"]);

/*
 * DROP matrix (I2A):
 *   PROHIBITED: TABLE, COLUMN, SCHEMA, DATABASE, OWNED, MATERIALIZED VIEW,
 *               ROLE/USER/GROUP, PUBLICATION, SUBSCRIPTION, CASCADE destrutivo
 *   REVIEW_REQUIRED: FUNCTION, PROCEDURE, VIEW, INDEX, POLICY, TRIGGER,
 *                    TYPE, SEQUENCE, EXTENSION, RULE, AGGREGATE, OPERATOR,
 *                    LANGUAGE, COLLATION, DOMAIN, STATISTICS
 *   Nunca SAFE_AUTO por default.
 */
const DROP_DESTRUCTIVE_KINDS = new Set([
  "table", "column", "schema", "database", "owned", "role", "user", "group",
  "publication", "subscription", "materialized",
]);

const DROP_REVIEW_KINDS = new Set([
  "function", "procedure", "view", "index", "policy", "trigger", "type",
  "sequence", "extension", "rule", "aggregate", "operator", "language",
  "collation", "domain", "statistics", "cast", "event",
]);

const TOP_LEVEL_DML_WORDS = new Set(["insert", "update", "delete", "merge", "truncate", "copy"]);
const BODY_BOUNDARY_WORDS = new Set(["then", "else", "elsif", "elseif", "loop", "begin", "exception"]);
const NON_CALL_WORDS = new Set(["if", "elseif", "elsif", "while", "case", "for", "loop"]);
const TRANSACTION_WORDS = new Set([
  "begin", "start", "commit", "end", "rollback", "abort", "savepoint", "release",
]);
const UNSAFE_UTILITY_WORDS = new Set([
  "lock", "vacuum", "analyze", "reindex", "cluster", "discard", "load", "listen", "notify", "unlisten",
]);
const ALTER_TABLE_LOCKING_WORDS = new Set(["rename", "set", "reset", "owner", "replica"]);
const ALTER_OBJECT_KINDS = new Set([
  "index", "policy", "view", "schema", "sequence", "function", "procedure", "trigger",
]);
const COLUMN_FLAG_WORDS = new Map([
  ["default", "hasDefault"],
  ["references", "references"],
  ["unique", "unique"],
  ["primary", "primary"],
  ["generated", "generated"],
  ["identity", "identity"],
  ["check", "check"],
]);

// ── Utilidades ──────────────────────────────────────────────

function worse(a, b) {
  if (!a) return b;
  if (!b) return a;
  return RANK[a] >= RANK[b] ? a : b;
}

function sha256Utf8(text) {
  return crypto.createHash("sha256").update(text ?? "", "utf8").digest("hex");
}

function cleanHex(value, pattern) {
  if (typeof value !== "string") return null;
  const hex = value.trim().toLowerCase();
  return pattern.test(hex) ? hex : null;
}

const isName = (token) => Boolean(token) && (token.kind === "ident" || token.kind === "quoted_ident");
const isPunct = (token, value) => Boolean(token) && token.kind === "punct" && token.value === value;
const startsWithWord = (sig, ...words) => words.every((word, k) => isKeywordToken(sig[k], word));

function finding({
  code,
  classification,
  statementIndex,
  line = null,
  column = null,
  message,
  statementKind = null,
  context = "top_level",
}) {
  return {
    code,
    classification,
    severity: classification,
    statementIndex,
    line,
    column,
    message,
    statementKind,
    context,
  };
}

function locOf(sig, fallback = {}) {
  return {
    line: sig?.[0]?.line ?? fallback.line ?? null,
    column: sig?.[0]?.column ?? fallback.column ?? null,
  };
}

function emptyCounts() {
  return {
    statementCount: 0,
    safeAutoCount: 0,
    reviewRequiredCount: 0,
    prohibitedCount: 0,
    dmlCount: 0,
    destructiveDdlCount: 0,
    dynamicSqlCount: 0,
    uncertainCount: 0,
  };
}

function bumpCount(counts, classification, flags = {}) {
  if (classification === "SAFE_AUTO") counts.safeAutoCount += 1;
  else if (classification === "REVIEW_REQUIRED") counts.reviewRequiredCount += 1;
  else counts.prohibitedCount += 1;
  if (flags.dml) counts.dmlCount += 1;
  if (flags.destructiveDdl) counts.destructiveDdlCount += 1;
  if (flags.dynamicSql) counts.dynamicSqlCount += 1;
  if (flags.uncertain) counts.uncertainCount += 1;
}

// ── Resultado por migration ─────────────────────────────────

function identityFrom(input, sql, contentSha256) {
  const raw = input && typeof input === "object" ? input : {};
  const gitBlob = raw.gitBlob ?? raw.git_blob ?? null;
  const providedSha = cleanHex(raw.sha256, SHA256_RE);
  const normalizedBlob = gitBlob == null ? null : cleanHex(String(gitBlob), SHA1_RE);
  const matched = (providedSha == null || providedSha === contentSha256)
    && (raw.bytes == null || raw.bytes === utf8ByteLength(sql || ""))
    && (gitBlob == null || Boolean(normalizedBlob));
  return {
    filename: typeof raw.filename === "string" ? raw.filename : null,
    gitBlob: normalizedBlob,
    order: Number.isInteger(raw.order) ? raw.order : null,
    matched,
  };
}

function finalizeMigrationResult({
  filename,
  sql,
  identity,
  contentSha256,
  classification,
  findings,
  counts,
}) {
  const bound = identityFrom(identity || { filename }, sql, contentSha256);
  const allFindings = [...findings];
  let finalClassification = classification;
  if (!bound.matched) {
    allFindings.push(finding({
      code: "IDENTITY_MISMATCH",
      classification: "PROHIBITED",
      statementIndex: 0,
      line: 1,
      column: 1,
      message: "Identidade canônica não coincide com o conteúdo analisado.",
      statementKind: "IDENTITY",
      context: "identity",
    }));
    finalClassification = "PROHIBITED";
    counts.prohibitedCount += 1;
  }
  const resolvedName = filename || bound.filename || null;
  return {
    filename: resolvedName,
    classification: finalClassification,
    passed: finalClassification !== "PROHIBITED",
    automaticEligible: finalClassification === "SAFE_AUTO",
    parserVersion: SCHEMA_SAFETY_PARSER_VERSION,
    validatorVersion: SCHEMA_SAFETY_VALIDATOR_VERSION,
    contentSha256,
    identity: {
      filename: resolvedName,
      gitBlob: bound.gitBlob,
      sha256: contentSha256,
      bytes: utf8ByteLength(sql || ""),
      order: bound.order,
      matched: bound.matched,
    },
    statementCount: counts.statementCount,
    safeAutoCount: counts.safeAutoCount,
    reviewRequiredCount: counts.reviewRequiredCount,
    prohibitedCount: counts.prohibitedCount,
    dmlCount: counts.dmlCount,
    destructiveDdlCount: counts.destructiveDdlCount,
    dynamicSqlCount: counts.dynamicSqlCount,
    uncertainCount: counts.uncertainCount,
    findings: allFindings,
  };
}

function unparseableResult({ filename, sql, identity, error, line, column, message }) {
  const counts = emptyCounts();
  counts.statementCount = 1;
  bumpCount(counts, "PROHIBITED", { uncertain: true });
  return finalizeMigrationResult({
    filename,
    sql,
    identity,
    contentSha256: sha256Utf8(sql || ""),
    classification: "PROHIBITED",
    findings: [finding({
      code: error || "SQL_UNPARSEABLE_OR_UNCERTAIN",
      classification: "PROHIBITED",
      statementIndex: 0,
      line: line ?? 1,
      column: column ?? 1,
      message: message || "SQL não pôde ser determinado de maneira segura.",
      statementKind: "UNPARSEABLE",
      context: "parser",
    })],
    counts,
  });
}

// ── Resultados parciais por statement ───────────────────────

const review = (code, message, flags = {}) => ({ classification: "REVIEW_REQUIRED", code, message, flags });
const prohibit = (code, message, flags = {}) => ({ classification: "PROHIBITED", code, message, flags });
const safeAuto = (code, message, flags = {}) => ({ classification: "SAFE_AUTO", code, message, flags });

const hasCascade = (sig) => sig.some((token) => isKeywordToken(token, "cascade"));

// Nome (possivelmente qualificado) seguido de "(" — chamada de função.
function looksLikeCall(sig, index) {
  return isName(sig[index]) && isPunct(sig[skipQualifiedName(sig, index)], "(");
}

function scanCalls(sig) {
  const calls = [];
  sig.forEach((token, i) => {
    if (!looksLikeCall(sig, i)) return;
    const name = keywordOf(token);
    if (name && (SQL_SYNTAX_CALLS.has(name) || NON_CALL_WORDS.has(name))) return;
    calls.push({ name: name || token.value, line: token.line, column: token.column });
  });
  return calls;
}

// Retira o prefixo WITH [RECURSIVE] cte AS (...), ... e devolve o statement
// principal; null quando a CTE não pôde ser determinada.
function skipLeadingWith(sig) {
  if (!isKeywordToken(sig[0], "with")) return sig;
  let i = isKeywordToken(sig[1], "recursive") ? 2 : 1;
  while (i < sig.length) {
    i = skipQualifiedName(sig, i);
    if (!isKeywordToken(sig[i], "as") || !isPunct(sig[i + 1], "(")) break;
    const slice = extractParenSlice(sig, i + 1);
    if (!slice) return null;
    i = slice.end + 1;
    if (!isPunct(sig[i], ",")) return sig.slice(i);
    i += 1;
  }
  return null;
}

function classifyColumnDef(sig) {
  const flags = {
    hasDefault: false,
    notNull: false,
    references: false,
    unique: false,
    primary: false,
    generated: false,
    identity: false,
    check: false,
  };
  let depth = 0;
  sig.forEach((token, i) => {
    if (isPunct(token, "(")) depth += 1;
    else if (isPunct(token, ")")) depth = Math.max(0, depth - 1);
    if (depth > 0) return;
    const flag = COLUMN_FLAG_WORDS.get(keywordOf(token));
    if (flag) flags[flag] = true;
    if (isKeywordToken(token, "not") && isKeywordToken(sig[i + 1], "null")) flags.notNull = true;
  });
  return flags;
}

function classifyAddColumn(sig) {
  let i = 0;
  if (isKeywordToken(sig[i], "column")) i += 1;
  if (startsWithWord(sig.slice(i), "if", "not", "exists")) i += 3;
  i = skipQualifiedName(sig, i);
  const flags = classifyColumnDef(sig.slice(i));
  if (flags.hasDefault || flags.notNull || flags.references || flags.unique || flags.primary
    || flags.generated || flags.identity || flags.check) {
    return {
      classification: "REVIEW_REQUIRED",
      code: flags.hasDefault ? "ADD_COLUMN_DEFAULT" : "ADD_COLUMN_LOCKING",
      message: flags.hasDefault
        ? "ADD COLUMN com DEFAULT exige revisão (possível backfill)."
        : "ADD COLUMN com restrição/lock exige revisão.",
      flags: {},
    };
  }
  return safeAuto("ADD_NULLABLE_COLUMN", "ADD COLUMN anulável sem default, verificado estruturalmente.");
}

const ADD_CONSTRAINT_WORDS = new Set(["constraint", "primary", "unique", "foreign", "check"]);

function classifyAlterAction(action) {
  const verb = keywordOf(action[0]);
  if (verb === "add") {
    // ADD CONSTRAINT/PRIMARY KEY/UNIQUE/FOREIGN KEY/CHECK não é coluna: são palavras
    // reservadas, então nunca nomeiam coluna. Trava (lock + validação) e exige revisão.
    if (ADD_CONSTRAINT_WORDS.has(keywordOf(action[1]))) {
      return review("ADD_CONSTRAINT", "ADD CONSTRAINT (PRIMARY KEY/UNIQUE/FOREIGN KEY/CHECK) exige revisão (lock e validação).");
    }
    return classifyAddColumn(action.slice(1));
  }
  if (verb === "drop") {
    if (isKeywordToken(action[1], "constraint") || startsWithWord(action.slice(1), "if", "exists", "constraint")) {
      return prohibit("DROP_CONSTRAINT", "DROP CONSTRAINT tem semântica incerta neste validador.", { destructiveDdl: true });
    }
    if (isName(action[1])) {
      return prohibit("DROP_COLUMN", "DROP COLUMN é DDL destrutivo.", { destructiveDdl: true });
    }
  }
  if (verb === "alter" && isName(action[1])) {
    const alteraTipo = nextKeywordIndex(action, 0, "type") >= 0 || nextKeywordIndex(action, 0, "data") >= 0;
    if (alteraTipo) {
      return prohibit("ALTER_COLUMN_TYPE", "ALTER COLUMN TYPE é destrutivo/incerto.", { destructiveDdl: true });
    }
    return review("ALTER_COLUMN", "ALTER COLUMN exige revisão (lock/default/null).");
  }
  if (verb === "enable" || verb === "disable" || verb === "force" || verb === "no") {
    return review("RLS_OR_TRIGGER_TOGGLE", "ENABLE/DISABLE de RLS/trigger exige revisão.");
  }
  if (verb === "validate" || verb === "cluster") {
    return review("ALTER_TABLE_LOCKING", "ALTER TABLE locking-sensitive exige revisão.");
  }
  if (hasCascade(action)) {
    return prohibit("DESTRUCTIVE_CASCADE", "CASCADE com efeito destrutivo/incerto.", { destructiveDdl: true });
  }
  return review("ALTER_TABLE_UNREVIEWED", "Ação de ALTER TABLE não está na lista estreita SAFE_AUTO.");
}

function classifyAlterTable(sig) {
  let i = 1;
  if (isKeywordToken(sig[i], "table")) i += 1;
  if (startsWithWord(sig.slice(i), "if", "exists")) i += 2;
  if (isKeywordToken(sig[i], "only")) i += 1;
  i = skipQualifiedName(sig, i);
  // (Legado: o "*" de herança vira token operator, então nunca era pulado aqui.)
  const verb = keywordOf(sig[i]);
  if (ALTER_TABLE_LOCKING_WORDS.has(verb)) {
    return review("ALTER_TABLE_LOCKING", "ALTER TABLE com efeito de lock/metadata exige revisão.");
  }
  if (verb === "attach" || verb === "detach") {
    return prohibit("DESTRUCTIVE_DDL", "ATTACH/DETACH PARTITION é fail-closed.", { destructiveDdl: true });
  }
  const actions = splitTopLevelByComma(sig.slice(i));
  if (actions.length === 0) {
    return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "ALTER TABLE sem ação determinável.", { uncertain: true });
  }
  let classification = "SAFE_AUTO";
  let code = "ALTER_TABLE";
  let message = "ALTER TABLE estruturalmente seguro.";
  const flags = {};
  for (const action of actions) {
    const result = classifyAlterAction(action);
    classification = worse(classification, result.classification);
    // A última ação tão grave quanto a pior define código e mensagem.
    if (RANK[result.classification] >= RANK[classification]) {
      code = result.code;
      message = result.message;
    }
    Object.assign(flags, result.flags);
  }
  return { classification, code, message, flags };
}

function classifyCreateTable(sig) {
  let i = 1;
  if (isKeywordToken(sig[i], "global") || isKeywordToken(sig[i], "local")) i += 1;
  if (isKeywordToken(sig[i], "temporary") || isKeywordToken(sig[i], "temp") || isKeywordToken(sig[i], "unlogged")) {
    return review("CREATE_TABLE_TEMP_OR_UNLOGGED", "CREATE TABLE TEMP/UNLOGGED exige revisão.");
  }
  if (!isKeywordToken(sig[i], "table")) {
    return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "CREATE TABLE não reconhecido.", { uncertain: true });
  }
  i += 1;
  if (startsWithWord(sig.slice(i), "if", "not", "exists")) i += 3;
  i = skipQualifiedName(sig, i);

  if (tokensContainKeywordAtDepth(sig.slice(i), "as", 0)) {
    const asAt = nextKeywordIndex(sig, i, "as");
    if (asAt >= 0) {
      const after = sig[asAt + 1];
      if (isKeywordToken(after, "select") || isKeywordToken(after, "table") || isKeywordToken(after, "values")
        || isPunct(after, "(")) {
        return prohibit("CREATE_TABLE_AS", "CREATE TABLE AS materializa/copia dados.", { dml: true });
      }
    }
  }
  if (isKeywordToken(sig[i], "of") || isKeywordToken(sig[i], "partition")) {
    return prohibit("CREATE_TABLE_PARTITION_OR_TYPED", "CREATE TABLE PARTITION OF / OF type é fail-closed.", {
      destructiveDdl: true,
      uncertain: true,
    });
  }
  if (nextKeywordIndex(sig, i, "inherits") >= 0) {
    return review("CREATE_TABLE_INHERITS", "CREATE TABLE INHERITS exige revisão.");
  }
  const open = sig.findIndex((token) => isPunct(token, "("));
  if (open < 0) {
    return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "CREATE TABLE sem definição estrutural.", { uncertain: true });
  }
  const slice = extractParenSlice(sig, open);
  if (!slice) {
    return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "CREATE TABLE com parênteses desbalanceados.", { uncertain: true });
  }
  for (const col of splitTopLevelByComma(slice.inner)) {
    if (isKeywordToken(col[0], "like")) {
      return review("CREATE_TABLE_LIKE", "CREATE TABLE ... LIKE exige revisão.");
    }
    if (classifyColumnDef(col).references) {
      return review("CREATE_TABLE_REFERENCES", "CREATE TABLE com FK exige revisão.");
    }
  }
  return safeAuto("CREATE_TABLE", "CREATE TABLE sem fonte de dados, verificado estruturalmente.");
}

// ── Rotinas (CREATE FUNCTION/PROCEDURE) e blocos DO ─────────

function extractRoutineInfo(sig) {
  const info = {
    language: null,
    securityDefiner: false,
    searchPath: false,
    bodies: [],
    unknownLanguage: false,
  };
  sig.forEach((token, i) => {
    const next = sig[i + 1];
    if (isKeywordToken(token, "language") && next) {
      info.language = keywordOf(next) || (next.kind === "quoted_ident" ? next.value.toLowerCase() : null);
    }
    if (isKeywordToken(token, "security") && isKeywordToken(next, "definer")) info.securityDefiner = true;
    if (isKeywordToken(token, "set") && isKeywordToken(next, "search_path")) info.searchPath = true;
    if (isKeywordToken(token, "as") && isStringToken(next)) {
      info.bodies.push({ sql: next.value, line: next.line, column: next.column, tag: next.tag || null });
    }
  });
  const { language } = info;
  // Linguagem fora da lista confiável (e que não seja palavra de sintaxe) não é analisável.
  info.unknownLanguage = Boolean(language)
    && (UNKNOWN_LANGUAGES.has(language) || (!TRUSTED_LANGUAGES.has(language) && !SQL_SYNTAX_CALLS.has(language)));
  return info;
}

function classifyRoutineDefinition(sig, meta, kind) {
  const info = extractRoutineInfo(sig);
  const loc = locOf(sig, meta);
  const statementKind = kind === "procedure" ? "CREATE_PROCEDURE" : "CREATE_FUNCTION";
  const findings = [];
  const add = (code, message) => findings.push(finding({
    code,
    classification: "REVIEW_REQUIRED",
    statementIndex: meta.statementIndex,
    line: loc.line,
    column: loc.column,
    message,
    statementKind,
    context: "definition",
  }));

  add(statementKind, `${kind === "procedure" ? "CREATE PROCEDURE" : "CREATE FUNCTION"} define schema e exige revisão.`);
  if (info.securityDefiner) add("FUNCTION_SECURITY_DEFINER", "SECURITY DEFINER exige revisão.");
  if (info.searchPath) add("FUNCTION_SEARCH_PATH", "SET search_path na rotina exige revisão.");
  if (info.securityDefiner && !info.searchPath) {
    add("FUNCTION_SECURITY_DEFINER_SEARCH_PATH", "SECURITY DEFINER sem search_path explícito.");
  }
  if (!info.language || info.unknownLanguage) {
    add("FUNCTION_UNKNOWN_LANGUAGE", info.language
      ? `Linguagem ${info.language} não é confiável neste validador.`
      : "Linguagem da rotina ausente ou desconhecida.");
  }
  if (info.bodies.length === 0) {
    add("FUNCTION_BODY_UNPARSEABLE", "Corpo da rotina não foi localizado de forma estrutural.");
    return { classification: "REVIEW_REQUIRED", findings, flags: {} };
  }
  for (const body of info.bodies) {
    const inner = analyzeProceduralBody(body.sql, {
      execution: false,
      statementIndex: meta.statementIndex,
      line: body.line,
      column: body.column,
    });
    findings.push(...inner.findings);
  }
  return { classification: "REVIEW_REQUIRED", findings, flags: {} };
}

function classifyDoBlock(sig, meta) {
  const language = isKeywordToken(sig[1], "language") ? (keywordOf(sig[2]) || "plpgsql") : "plpgsql";
  const bodyTok = sig.find(isStringToken);
  const refuse = (code, message) => ({
    classification: "PROHIBITED",
    findings: [finding({
      code,
      classification: "PROHIBITED",
      statementIndex: meta.statementIndex,
      ...locOf(sig, meta),
      message,
      statementKind: "DO",
      context: "execution",
    })],
    flags: { uncertain: true },
  });
  if (!bodyTok) return refuse("SQL_UNPARSEABLE_OR_UNCERTAIN", "DO sem corpo determinável.");
  if (UNKNOWN_LANGUAGES.has(language)) return refuse("DO_UNKNOWN_LANGUAGE", "DO em linguagem não analisável.");
  return analyzeProceduralBody(bodyTok.value, {
    execution: true,
    statementIndex: meta.statementIndex,
    line: bodyTok.line,
    column: bodyTok.column,
  });
}

// SELECT ... INTO TEMP|TEMPORARY|TABLE|UNLOGGED: vale o último INTO antes do ";".
function selectIntoMaterializes(sig, selectAt) {
  let materializes = false;
  for (let j = selectAt + 1; j < sig.length && !isPunct(sig[j], ";"); j += 1) {
    if (!isKeywordToken(sig[j], "into")) continue;
    const next = sig[j + 1];
    materializes = isKeywordToken(next, "temp") || isKeywordToken(next, "temporary")
      || isKeywordToken(next, "table") || isKeywordToken(next, "unlogged");
  }
  return materializes;
}

// Analisa o corpo de uma rotina (execution=false) ou de um bloco DO (execution=true).
function analyzeProceduralBody(bodySql, { execution, statementIndex, line, column }) {
  const context = execution ? "execution" : "definition";
  const severity = execution ? "PROHIBITED" : "REVIEW_REQUIRED";
  const lexed = tokenizeSql(bodySql);
  if (!lexed.ok) {
    return {
      classification: severity,
      findings: [finding({
        code: execution ? "SQL_UNPARSEABLE_OR_UNCERTAIN" : "FUNCTION_BODY_UNPARSEABLE",
        classification: severity,
        statementIndex,
        line: line ?? 1,
        column: column ?? 1,
        message: execution
          ? "Corpo de DO não pôde ser analisado com segurança."
          : "Corpo de rotina não pôde ser analisado com segurança.",
        statementKind: execution ? "DO" : "ROUTINE_BODY",
        context,
      })],
      flags: { uncertain: true },
    };
  }
  const sig = significantTokens(lexed.tokens);
  const findings = [];
  const flags = {};
  let classification = "REVIEW_REQUIRED";
  const report = (code, classificationOfFinding, at, message, statementKind) => {
    findings.push(finding({
      code,
      classification: classificationOfFinding,
      statementIndex,
      line: at.line,
      column: at.column,
      message,
      statementKind,
      context,
    }));
  };

  if (execution) {
    report(
      "DO_BLOCK",
      "REVIEW_REQUIRED",
      { line: line ?? sig[0]?.line ?? 1, column: column ?? sig[0]?.column ?? 1 },
      "Bloco DO executa na migration e exige revisão no mínimo.",
      "DO",
    );
  }

  let boundary = true;
  let paren = 0;
  sig.forEach((token, i) => {
    if (isPunct(token, "(")) {
      paren += 1;
      return;
    }
    if (isPunct(token, ")")) {
      paren = Math.max(0, paren - 1);
      return;
    }
    if (isPunct(token, ";") && paren === 0) {
      boundary = true;
      return;
    }
    const word = keywordOf(token);
    if (paren === 0 && word && BODY_BOUNDARY_WORDS.has(word)) {
      boundary = true;
      return;
    }
    if (paren !== 0 || !boundary) return;
    if (!word && !isName(token)) return;
    boundary = false;

    if (TOP_LEVEL_DML_WORDS.has(word)) {
      classification = worse(classification, severity);
      flags.dml = true;
      report(
        execution ? "DO_DML" : "FUNCTION_BODY_DML",
        severity,
        token,
        execution
          ? `Bloco DO executa ${word.toUpperCase()} durante a migration.`
          : `Corpo da rotina contém ${word.toUpperCase()} em runtime.`,
        word.toUpperCase(),
      );
    } else if (word === "execute") {
      classification = worse(classification, severity);
      flags.dynamicSql = true;
      report(
        execution ? "DO_DYNAMIC_SQL" : "FUNCTION_BODY_DYNAMIC_SQL",
        severity,
        token,
        execution ? "DO executa SQL dinâmico." : "Corpo da rotina contém EXECUTE dinâmico.",
        "EXECUTE",
      );
    } else if (word === "call" || word === "perform") {
      classification = worse(classification, severity);
      report(
        execution ? "FUNCTION_INVOCATION" : "FUNCTION_BODY_INVOCATION",
        severity,
        token,
        execution
          ? "Invocação de rotina com mutabilidade desconhecida no DO."
          : "Corpo da rotina invoca outra rotina em runtime.",
        word.toUpperCase(),
      );
    } else if (word === "select" && selectIntoMaterializes(sig, i)) {
      classification = worse(classification, "PROHIBITED");
      flags.dml = true;
      report("SELECT_INTO", "PROHIBITED", token, "SELECT INTO materializa tabela.", "SELECT_INTO");
    }
  });

  const calls = scanCalls(sig);
  if (calls.length > 0) {
    classification = worse(classification, severity);
    for (const call of calls.slice(0, 12)) {
      report(
        execution ? "FUNCTION_INVOCATION" : "FUNCTION_BODY_INVOCATION",
        severity,
        call,
        execution
          ? `Invocação ${call.name}() com mutabilidade desconhecida durante a migration.`
          : `Corpo da rotina chama ${call.name}() em runtime.`,
        "FUNCTION_CALL",
      );
    }
  }

  if (execution && (flags.dml || flags.dynamicSql || findings.some((item) => item.classification === "PROHIBITED"))) {
    classification = "PROHIBITED";
  }
  return { classification, findings, flags };
}

// ── Statements top-level ────────────────────────────────────

function classifySelect(sig) {
  if (tokensContainKeywordAtDepth(sig, "into", 0)) {
    const intoAt = nextKeywordIndex(sig, 0, "into");
    if (!isKeywordToken(sig[intoAt + 1], "stdout")) {
      return prohibit("SELECT_INTO", "SELECT INTO materializa/copia dados.", { dml: true });
    }
  }
  if (scanCalls(sig).length > 0) {
    return prohibit("FUNCTION_INVOCATION", "SELECT invoca função com mutabilidade desconhecida.");
  }
  return review("SELECT_STATEMENT", "SELECT top-level não é SAFE_AUTO.");
}

function classifyDrop(sig) {
  const i = startsWithWord(sig.slice(1), "if", "exists") ? 3 : 1;
  const kind = keywordOf(sig[i]) || "";
  if (kind === "materialized" && isKeywordToken(sig[i + 1], "view")) {
    return prohibit("DROP_MATERIALIZED_VIEW", "DROP MATERIALIZED VIEW é destrutivo/materializado.", {
      destructiveDdl: true,
    });
  }
  if (DROP_DESTRUCTIVE_KINDS.has(kind)) {
    return prohibit(
      kind === "table" ? "DROP_TABLE" : "DESTRUCTIVE_DDL",
      `DROP ${kind.toUpperCase()} é proibido por default.`,
      { destructiveDdl: true },
    );
  }
  if (DROP_REVIEW_KINDS.has(kind)) {
    return review("DROP_OBJECT", `DROP ${kind.toUpperCase()} exige revisão (pode quebrar runtime).`);
  }
  if (hasCascade(sig)) {
    return prohibit("DESTRUCTIVE_CASCADE", "CASCADE com efeito incerto.", { destructiveDdl: true });
  }
  return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "DROP não classificado com segurança.", { uncertain: true });
}

function classifyCreate(sig, meta) {
  let i = 1;
  if (startsWithWord(sig.slice(i), "or", "replace")) i += 2;
  const unique = isKeywordToken(sig[i], "unique");
  if (unique) i += 1;
  if (isKeywordToken(sig[i], "temp") || isKeywordToken(sig[i], "temporary") || isKeywordToken(sig[i], "unlogged")) {
    if (isKeywordToken(sig[i + 1], "table")) return classifyCreateTable(sig);
    i += 1;
  }
  const kind = keywordOf(sig[i]);
  switch (kind) {
    case "table": return classifyCreateTable(sig);
    case "function": return classifyRoutineDefinition(sig, meta, "function");
    case "procedure": return classifyRoutineDefinition(sig, meta, "procedure");
    case "index": return review(unique ? "CREATE_UNIQUE_INDEX" : "CREATE_INDEX", "CREATE INDEX exige revisão.");
    case "unique":
      if (isKeywordToken(sig[i + 1], "index")) {
        return review("CREATE_UNIQUE_INDEX", "CREATE UNIQUE INDEX exige revisão.");
      }
      break;
    case "policy": return review("CREATE_POLICY", "CREATE POLICY exige revisão.");
    case "trigger": return review("CREATE_TRIGGER", "CREATE TRIGGER exige revisão.");
    case "view": return review("CREATE_VIEW", "CREATE VIEW exige revisão.");
    case "materialized":
      return prohibit("CREATE_MATERIALIZED_VIEW", "CREATE MATERIALIZED VIEW materializa dados.", { dml: true });
    case "type":
    case "domain": return review("CREATE_TYPE", "CREATE TYPE/DOMAIN exige revisão.");
    case "extension": return review("CREATE_EXTENSION", "CREATE EXTENSION exige revisão.");
    case "schema": return review("CREATE_SCHEMA", "CREATE SCHEMA exige revisão.");
    case "sequence": return review("CREATE_SEQUENCE", "CREATE SEQUENCE exige revisão.");
    case "role":
    case "user":
    case "group": return prohibit("CREATE_ROLE", "CREATE ROLE/USER é proibido por default.");
    case "database": return prohibit("CREATE_DATABASE", "CREATE DATABASE é proibido.");
    case "publication":
    case "subscription": return prohibit("CREATE_REPLICATION", "CREATE PUBLICATION/SUBSCRIPTION é fail-closed.");
    case "recursive":
    case "temporary":
      return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "CREATE não determinado.", { uncertain: true });
    default: break;
  }
  return review("CREATE_OBJECT", `CREATE ${String(kind || "OBJECT").toUpperCase()} exige revisão.`);
}

function classifyAlter(sig) {
  const kind = keywordOf(sig[1]);
  if (kind === "table") return classifyAlterTable(sig);
  if (ALTER_OBJECT_KINDS.has(kind)) {
    return review("ALTER_OBJECT", `ALTER ${kind.toUpperCase()} exige revisão.`);
  }
  if (kind === "type" || kind === "domain") {
    return prohibit("ALTER_TYPE", "ALTER TYPE é destrutivo/incerto.", { destructiveDdl: true });
  }
  if (kind === "database" || kind === "system") {
    return prohibit("ALTER_SYSTEM", "ALTER DATABASE/SYSTEM é proibido.");
  }
  if (kind === "publication" || kind === "subscription" || kind === "role") {
    return prohibit("ALTER_SECURITY_OR_REPLICATION", "ALTER ROLE/PUBLICATION é fail-closed.");
  }
  return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "ALTER não determinado com segurança.", { uncertain: true });
}

function classifyCore(sig, meta) {
  if (!sig || sig.length === 0) {
    return review("EMPTY_STATEMENT", "Statement vazio após normalização.");
  }
  if (sig.some((token) => token.kind === "unknown")) {
    return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "Token desconhecido no SQL.", { uncertain: true });
  }
  const body = skipLeadingWith(sig);
  if (!body) {
    return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "CTE WITH não pôde ser determinado.", { uncertain: true });
  }
  const first = keywordOf(body[0]);
  if (!first) {
    return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", "Statement sem palavra-chave top-level.", { uncertain: true });
  }
  if (TOP_LEVEL_DML_WORDS.has(first)) {
    return prohibit("TOP_LEVEL_DML", `${first.toUpperCase()} top-level é proibido.`, { dml: true });
  }
  if (TRANSACTION_WORDS.has(first)) {
    return review("TRANSACTION_CONTROL", "Controle de transação torna wrapping futuro ambíguo.");
  }
  if (UNSAFE_UTILITY_WORDS.has(first)) {
    return prohibit("UNSAFE_UTILITY", `${first.toUpperCase()} é fail-closed neste validador.`, { uncertain: true });
  }
  switch (first) {
    case "refresh":
      return prohibit("REFRESH_MATERIALIZED_VIEW", "REFRESH MATERIALIZED VIEW materializa dados.", { dml: true });
    case "call":
      return prohibit("PROCEDURE_INVOCATION", "CALL executa procedure com mutabilidade desconhecida.");
    case "do": return classifyDoBlock(body, meta);
    case "select":
    case "table":
    case "values":
    case "returning": return classifySelect(body);
    case "create": return classifyCreate(body, meta);
    case "alter": return classifyAlter(body);
    case "drop": return classifyDrop(body);
    case "comment": return safeAuto("COMMENT_ON", "COMMENT ON é metadado não destrutivo.");
    case "grant":
    case "revoke": return review(first === "grant" ? "GRANT" : "REVOKE", `${first.toUpperCase()} exige revisão.`);
    case "set":
    case "reset":
    case "show": return review("SESSION_SET", "SET/RESET de sessão exige revisão.");
    case "security": return review("SECURITY_LABEL", "SECURITY LABEL exige revisão.");
    default:
      return prohibit("SQL_UNPARSEABLE_OR_UNCERTAIN", `Comando ${first.toUpperCase()} não determinado com segurança.`, {
        uncertain: true,
      });
  }
}

function normalizeStatementResult(raw, meta) {
  const loc = locOf(meta.significant, meta);
  const findings = Array.isArray(raw.findings) && raw.findings.length > 0
    ? raw.findings
    : [finding({
      code: raw.code,
      classification: raw.classification,
      statementIndex: meta.statementIndex,
      line: loc.line,
      column: loc.column,
      message: raw.message,
      statementKind: raw.code,
      context: "top_level",
    })];
  return { classification: raw.classification, findings, flags: raw.flags || {} };
}

// ── API pública ─────────────────────────────────────────────

export function analyzeMigrationSql({ filename, sql, identity } = {}) {
  const name = filename || identity?.filename || null;
  const text = sql == null ? "" : String(sql);
  const boundIdentity = { ...identity, filename: name };
  const split = splitStatements(text);
  if (!split.ok) {
    return unparseableResult({
      filename: name,
      sql: text,
      identity: boundIdentity,
      error: split.error,
      line: split.line,
      column: split.column,
      message: split.message,
    });
  }

  const counts = emptyCounts();
  const findings = [];
  let classification = null;
  if (split.statements.length === 0) {
    findings.push(finding({
      code: "EMPTY_OR_COMMENT_ONLY",
      classification: "REVIEW_REQUIRED",
      statementIndex: 0,
      line: 1,
      column: 1,
      message: "Migration sem statements executáveis.",
      statementKind: "EMPTY",
      context: "top_level",
    }));
    classification = "REVIEW_REQUIRED";
    bumpCount(counts, classification);
  }
  for (const stmt of split.statements) {
    counts.statementCount += 1;
    const meta = {
      statementIndex: stmt.index,
      line: stmt.line,
      column: stmt.column,
      significant: stmt.significant,
    };
    const normalized = normalizeStatementResult(classifyCore(stmt.significant, meta), meta);
    classification = worse(classification, normalized.classification);
    findings.push(...normalized.findings);
    bumpCount(counts, normalized.classification, normalized.flags);
  }
  return finalizeMigrationResult({
    filename: name,
    sql: text,
    identity: boundIdentity,
    contentSha256: sha256Utf8(text),
    classification: classification || "PROHIBITED",
    findings,
    counts,
  });
}

export function analyzeMigrationSet(migrations = []) {
  const list = Array.isArray(migrations) ? migrations : [];
  const results = list.map((item, index) => analyzeMigrationSql({
    filename: item?.filename,
    sql: item?.sql ?? item?.content ?? "",
    identity: {
      filename: item?.filename,
      gitBlob: item?.gitBlob ?? item?.git_blob,
      sha256: item?.sha256,
      bytes: item?.bytes,
      order: Number.isInteger(item?.order) ? item.order : index + 1,
    },
  }));
  let overall = results.length === 0 ? "REVIEW_REQUIRED" : "SAFE_AUTO";
  const counts = emptyCounts();
  for (const result of results) {
    overall = worse(overall, result.classification);
    for (const key of Object.keys(counts)) counts[key] += result[key];
  }
  if (results.length === 0) bumpCount(counts, "REVIEW_REQUIRED");
  return {
    overallClassification: overall,
    allSafe: results.length > 0 && results.every((result) => result.classification === "SAFE_AUTO"),
    requiresReview: overall === "REVIEW_REQUIRED",
    hasProhibited: overall === "PROHIBITED" || results.some((result) => result.classification === "PROHIBITED"),
    migrationCount: results.length,
    findingCount: results.reduce((sum, result) => sum + result.findings.length, 0),
    validatorVersion: SCHEMA_SAFETY_VALIDATOR_VERSION,
    parserVersion: SCHEMA_SAFETY_PARSER_VERSION,
    ...counts,
    results,
  };
}

const AMBIGUOUS_INVENTORY = Object.freeze({ ok: false, error: "MIGRATION_INVENTORY_AMBIGUOUS" });

export function applyServerMigrationClassifications(migrations = []) {
  if (!Array.isArray(migrations)) return { ...AMBIGUOUS_INVENTORY };
  const hasSql = migrations.some((item) => typeof item?.sql === "string");
  const allSql = migrations.every((item) => typeof item?.sql === "string");
  if (hasSql && !allSql) return { ...AMBIGUOUS_INVENTORY };

  if (!hasSql) {
    if (!migrations.every((item) => isSchemaClassification(item?.classification))) {
      return { ...AMBIGUOUS_INVENTORY };
    }
    return {
      ok: true,
      source: "inventory_declared",
      migrations: migrations.map((item) => ({
        order: item.order,
        filename: item.filename,
        gitBlob: item.gitBlob ?? item.git_blob ?? null,
        sha256: item.sha256,
        bytes: item.bytes,
        classification: item.classification,
      })),
    };
  }

  const analysis = analyzeMigrationSet(migrations);
  return {
    ok: true,
    source: "server_analyzer",
    analysis,
    migrations: migrations.map((item, index) => ({
      order: item.order ?? index + 1,
      filename: item.filename,
      gitBlob: item.gitBlob ?? item.git_blob ?? null,
      sha256: item.sha256,
      bytes: item.bytes,
      classification: analysis.results[index].classification,
    })),
  };
}

export function bindSafetyEvidence({
  analysis,
  planHash = null,
  identities = null,
  evaluatedAt = null,
} = {}) {
  if (!analysis || typeof analysis !== "object") return { ok: false, errorCode: "SCHEMA_SAFETY_EVIDENCE_MISSING" };
  return {
    ok: true,
    validatorVersion: analysis.validatorVersion || SCHEMA_SAFETY_VALIDATOR_VERSION,
    parserVersion: analysis.parserVersion || SCHEMA_SAFETY_PARSER_VERSION,
    planHash: planHash || null,
    identities: Array.isArray(identities)
      ? identities.map((item) => ({
        filename: item.filename,
        gitBlob: item.gitBlob ?? item.git_blob ?? null,
        sha256: item.sha256,
        bytes: item.bytes,
        order: item.order,
        classification: item.classification,
      }))
      : (analysis.results || []).map((result) => result.identity),
    overallClassification: analysis.overallClassification,
    allSafe: analysis.allSafe === true,
    requiresReview: analysis.requiresReview === true,
    hasProhibited: analysis.hasProhibited === true,
    dmlCount: analysis.dmlCount || 0,
    destructiveDdlCount: analysis.destructiveDdlCount || 0,
    dynamicSqlCount: analysis.dynamicSqlCount || 0,
    uncertainCount: analysis.uncertainCount || 0,
    evaluatedAt,
  };
}

function identitiesMatch(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((a, i) => {
    const b = right[i];
    return Boolean(a) && Boolean(b)
      && a.filename === b.filename
      && (a.gitBlob ?? a.git_blob ?? null) === (b.gitBlob ?? b.git_blob ?? null)
      && a.sha256 === b.sha256
      && Number(a.bytes) === Number(b.bytes);
  });
}

export function isSafetyEvidenceBound(evidence, { planHash = null, identities = null } = {}) {
  if (!evidence || evidence.ok !== true) return { bound: false, reasonCode: "SCHEMA_SAFETY_EVIDENCE_MISSING" };
  if (evidence.validatorVersion !== SCHEMA_SAFETY_VALIDATOR_VERSION) {
    return { bound: false, reasonCode: "SCHEMA_SAFETY_VALIDATOR_STALE" };
  }
  if (planHash && evidence.planHash && evidence.planHash !== planHash) {
    return { bound: false, reasonCode: "SCHEMA_SAFETY_PLAN_HASH_STALE" };
  }
  if (identities && !identitiesMatch(evidence.identities, identities)) {
    return { bound: false, reasonCode: "SCHEMA_SAFETY_IDENTITY_STALE" };
  }
  return { bound: true, reasonCode: null };
}
