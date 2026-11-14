// Verificador isolado de conformidade entre scripts/env-guard/rules.mjs
// (fonte de verdade) e scripts/env-guard/contract.json (contrato declarado).
//
// Nao importa nem executa rules.mjs: le o texto do arquivo e interpreta as
// declaracoes `export const NOME = ...;` por analise estatica deterministica
// (tokenizador proprio, sem eval/Function). Nao usa JSON.parse: o contrato e
// lido por um parser JSON estrito proprio que detecta propriedades
// duplicadas (inclusive apos unescape de \uXXXX), rejeita trailing commas,
// comentarios e conteudo apos o valor raiz.
//
// Sem I/O de rede, sem child_process, sem leitura de .env/process.env como
// fonte de politica, sem escrita de arquivos. Caminhos fixos em relacao a
// este modulo; nao aceita caminhos via argumentos de CLI.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const RULES_PATH = path.join(MODULE_DIR, 'rules.mjs');
const CONTRACT_PATH = path.join(MODULE_DIR, 'contract.json');

// Caminho relativo conhecido/autorizado da fonte de verdade, usado somente
// para checar consistencia do metadado `source.file` do contrato (nao e um
// valor de politica, apenas identifica qual arquivo foi lido).
export const RULES_RELATIVE_PATH = 'scripts/env-guard/rules.mjs';

// Nomes das constantes que o contrato declara representar (superficie
// conhecida do contrato, nao os VALORES dessas constantes).
export const EXPECTED_CONSTANT_NAMES = [
  'LOCAL_HOSTS',
  'LOCAL_PORT',
  'REMOTE_REFS',
  'ALLOWED_LOCAL_HTTP_ORIGINS',
  'ENV_OVERRIDE_FILES',
  'SUPABASE_ENV_KEYS',
  'FORBIDDEN_KEYS',
  'CRITICAL_ENV_KEYS',
  'ALLOWED_DEV_MODES',
];

// ---------------------------------------------------------------------------
// Parser JSON estrito com deteccao de chaves duplicadas
// ---------------------------------------------------------------------------

export class JsonSyntaxError extends Error {}

export function parseStrictJson(text) {
  let i = 0;
  const n = text.length;
  const duplicates = [];

  function lineCol(pos) {
    let line = 1;
    let col = 1;
    for (let k = 0; k < pos && k < n; k++) {
      if (text[k] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
    }
    return `${line}:${col}`;
  }

  function fail(msg) {
    throw new JsonSyntaxError(`${msg} (pos ${i}, ${lineCol(i)})`);
  }

  function isWs(c) {
    return c === ' ' || c === '\t' || c === '\n' || c === '\r';
  }

  function skipWs() {
    while (i < n && isWs(text[i])) i++;
  }

  function peek() {
    return i < n ? text[i] : undefined;
  }

  function expect(ch) {
    if (peek() !== ch) fail(`esperado '${ch}'`);
    i++;
  }

  function parseValue(pathSegs) {
    skipWs();
    if (i >= n) fail('fim inesperado do JSON');
    const c = text[i];
    if (c === '{') return parseObject(pathSegs);
    if (c === '[') return parseArray(pathSegs);
    if (c === '"') return parseString();
    if (c === '-' || (c >= '0' && c <= '9')) return parseNumber();
    if (text.startsWith('true', i)) {
      i += 4;
      return true;
    }
    if (text.startsWith('false', i)) {
      i += 5;
      return false;
    }
    if (text.startsWith('null', i)) {
      i += 4;
      return null;
    }
    if (text.startsWith('//', i) || text.startsWith('/*', i)) {
      fail('comentarios nao sao permitidos em JSON');
    }
    fail(`token inesperado '${c}'`);
  }

  function parseObject(pathSegs) {
    expect('{');
    const obj = {};
    const seen = new Map();
    skipWs();
    if (peek() === '}') {
      i++;
      return obj;
    }
    while (true) {
      skipWs();
      if (i >= n) fail('fim inesperado dentro de objeto');
      if (peek() !== '"') fail("esperado string como chave de objeto");
      const key = parseString();
      if (seen.has(key)) {
        duplicates.push({ path: pathSegs.concat(key).join('.') || '(raiz)', key });
        seen.set(key, seen.get(key) + 1);
      } else {
        seen.set(key, 1);
      }
      skipWs();
      expect(':');
      const val = parseValue(pathSegs.concat(key));
      obj[key] = val;
      skipWs();
      const c = peek();
      if (c === ',') {
        i++;
        skipWs();
        if (peek() === '}') fail('trailing comma nao permitida em objeto');
        continue;
      } else if (c === '}') {
        i++;
        break;
      } else {
        fail("esperado ',' ou '}'");
      }
    }
    return obj;
  }

  function parseArray(pathSegs) {
    expect('[');
    const arr = [];
    skipWs();
    if (peek() === ']') {
      i++;
      return arr;
    }
    let idx = 0;
    while (true) {
      if (i >= n) fail('fim inesperado dentro de array');
      const val = parseValue(pathSegs.concat(`[${idx}]`));
      arr.push(val);
      idx++;
      skipWs();
      const c = peek();
      if (c === ',') {
        i++;
        skipWs();
        if (peek() === ']') fail('trailing comma nao permitida em array');
        continue;
      } else if (c === ']') {
        i++;
        break;
      } else {
        fail("esperado ',' ou ']'");
      }
    }
    return arr;
  }

  function parseString() {
    expect('"');
    let out = '';
    while (true) {
      if (i >= n) fail('string nao terminada');
      const c = text[i];
      if (c === '"') {
        i++;
        break;
      }
      if (c === '\\') {
        i++;
        if (i >= n) fail('escape incompleto em string');
        const e = text[i];
        switch (e) {
          case '"':
            out += '"';
            i++;
            break;
          case '\\':
            out += '\\';
            i++;
            break;
          case '/':
            out += '/';
            i++;
            break;
          case 'b':
            out += '\b';
            i++;
            break;
          case 'f':
            out += '\f';
            i++;
            break;
          case 'n':
            out += '\n';
            i++;
            break;
          case 'r':
            out += '\r';
            i++;
            break;
          case 't':
            out += '\t';
            i++;
            break;
          case 'u': {
            i++;
            const hex = text.slice(i, i + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('escape unicode invalido');
            out += String.fromCharCode(parseInt(hex, 16));
            i += 4;
            break;
          }
          default:
            fail(`escape invalido '\\${e}'`);
        }
      } else if (c.charCodeAt(0) < 0x20) {
        fail('caractere de controle nao escapado em string');
      } else {
        out += c;
        i++;
      }
    }
    return out;
  }

  function parseNumber() {
    const start = i;
    if (peek() === '-') i++;
    if (peek() === '0') {
      i++;
    } else if (peek() >= '1' && peek() <= '9') {
      while (i < n && text[i] >= '0' && text[i] <= '9') i++;
    } else {
      fail('numero invalido');
    }
    if (peek() === '.') {
      i++;
      if (!(peek() >= '0' && peek() <= '9')) fail('numero invalido apos ponto decimal');
      while (i < n && text[i] >= '0' && text[i] <= '9') i++;
    }
    if (peek() === 'e' || peek() === 'E') {
      i++;
      if (peek() === '+' || peek() === '-') i++;
      if (!(peek() >= '0' && peek() <= '9')) fail('numero invalido no expoente');
      while (i < n && text[i] >= '0' && text[i] <= '9') i++;
    }
    return Number(text.slice(start, i));
  }

  const root = parseValue([]);
  skipWs();
  if (i < n) fail('conteudo adicional apos o valor raiz');
  return { value: root, duplicates };
}

// ---------------------------------------------------------------------------
// Analise estatica de scripts/env-guard/rules.mjs (sem eval/Function/import)
// ---------------------------------------------------------------------------

function tokenizeRulesSource(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      if (i >= n) throw new Error('comentario de bloco nao terminado em rules.mjs');
      i += 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const quote = c;
      let j = i + 1;
      let out = '';
      while (j < n && src[j] !== quote) {
        if (src[j] === '\\') {
          const e = src[j + 1];
          if (e === 'u') {
            const hex = src.slice(j + 2, j + 6);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              throw new Error('escape unicode invalido em rules.mjs');
            }
            out += String.fromCharCode(parseInt(hex, 16));
            j += 6;
            continue;
          }
          const map = { "'": "'", '"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
          if (Object.prototype.hasOwnProperty.call(map, e)) {
            out += map[e];
            j += 2;
            continue;
          }
          out += e;
          j += 2;
          continue;
        }
        out += src[j];
        j++;
      }
      if (j >= n) throw new Error('string nao terminada em rules.mjs');
      tokens.push({ t: 'str', v: out });
      i = j + 1;
      continue;
    }
    if (c === '.' && src[i + 1] === '.' && src[i + 2] === '.') {
      tokens.push({ t: 'punct', v: '...' });
      i += 3;
      continue;
    }
    if ('=;[](),'.includes(c)) {
      tokens.push({ t: 'punct', v: c });
      i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
      tokens.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    throw new Error(`token nao reconhecido '${c}' em rules.mjs (pos ${i})`);
  }
  return tokens;
}

export function extractRulesConstants(src) {
  const tokens = tokenizeRulesSource(src);
  let p = 0;
  const peekT = () => tokens[p];
  const next = () => tokens[p++];
  const resolved = new Map();
  const order = [];

  function expectPunct(v) {
    const t = next();
    if (!t || t.t !== 'punct' || t.v !== v) {
      throw new Error(`esperado '${v}' em rules.mjs, obtido ${JSON.stringify(t)}`);
    }
  }

  function expectId(v) {
    const t = next();
    if (!t || t.t !== 'id' || t.v !== v) {
      throw new Error(`esperado identificador '${v}' em rules.mjs, obtido ${JSON.stringify(t)}`);
    }
  }

  function parseArrayLiteral() {
    expectPunct('[');
    const values = [];
    const derivedFrom = [];
    if (peekT() && peekT().t === 'punct' && peekT().v === ']') {
      next();
      return { values, derivedFrom };
    }
    while (true) {
      const t = peekT();
      if (!t) throw new Error('array nao terminado em rules.mjs');
      if (t.t === 'punct' && t.v === '...') {
        next();
        const idTok = next();
        if (!idTok || idTok.t !== 'id') throw new Error('spread invalido em rules.mjs');
        const ref = resolved.get(idTok.v);
        if (!ref || !Array.isArray(ref.values)) {
          throw new Error(
            `spread referencia constante nao resolvida ou nao-array: ${idTok.v}`,
          );
        }
        values.push(...ref.values);
        derivedFrom.push(idTok.v);
      } else if (t.t === 'str') {
        next();
        values.push(t.v);
      } else {
        throw new Error(
          `elemento de array nao interpretavel deterministicamente em rules.mjs: ${JSON.stringify(t)}`,
        );
      }
      const sep = next();
      if (!sep) throw new Error('array nao terminado em rules.mjs');
      if (sep.t === 'punct' && sep.v === ',') {
        if (peekT() && peekT().t === 'punct' && peekT().v === ']') {
          next();
          break;
        }
        continue;
      } else if (sep.t === 'punct' && sep.v === ']') {
        break;
      } else {
        throw new Error("esperado ',' ou ']' em array de rules.mjs");
      }
    }
    return { values, derivedFrom };
  }

  while (p < tokens.length) {
    const t = peekT();
    if (!t) break;
    if (t.t === 'id' && t.v === 'export') {
      next();
      expectId('const');
      const nameTok = next();
      if (!nameTok || nameTok.t !== 'id') {
        throw new Error('nome de constante invalido em rules.mjs');
      }
      const name = nameTok.v;
      expectPunct('=');
      const valTok = peekT();
      if (!valTok) throw new Error(`declaracao incompleta para ${name} em rules.mjs`);
      let entry;
      if (valTok.t === 'str') {
        next();
        entry = { type: 'string', value: valTok.v };
      } else if (valTok.t === 'punct' && valTok.v === '[') {
        const { values, derivedFrom } = parseArrayLiteral();
        entry = { type: 'array', values, derivedFrom: derivedFrom.length ? derivedFrom : undefined };
      } else if (valTok.t === 'id' && valTok.v === 'new') {
        next();
        expectId('Set');
        expectPunct('(');
        const { values, derivedFrom } = parseArrayLiteral();
        expectPunct(')');
        entry = { type: 'set', values, derivedFrom: derivedFrom.length ? derivedFrom : undefined };
      } else {
        throw new Error(
          `expressao nao interpretavel deterministicamente para ${name} em rules.mjs`,
        );
      }
      expectPunct(';');
      if (resolved.has(name)) {
        throw new Error(`constante redefinida em rules.mjs: ${name}`);
      }
      resolved.set(name, entry);
      order.push(name);
      continue;
    }
    throw new Error(`instrucao de alto nivel nao reconhecida em rules.mjs: ${JSON.stringify(t)}`);
  }

  return { resolved, order };
}

// ---------------------------------------------------------------------------
// Comparacao contrato x rules.mjs
// ---------------------------------------------------------------------------

export function compareContract(rulesExtract, contractParsed) {
  const findings = [];
  const root = contractParsed.value;

  for (const d of contractParsed.duplicates) {
    findings.push({
      severity: 'FATAL',
      code: 'DUPLICATE_KEY',
      message: `chave duplicada '${d.key}' em ${d.path}`,
    });
  }

  if (typeof root !== 'object' || root === null || Array.isArray(root)) {
    findings.push({ severity: 'FATAL', code: 'ROOT_SHAPE', message: 'raiz do contrato deve ser um objeto JSON' });
    return findings;
  }

  const requiredTopKeys = ['schemaVersion', 'environment', 'source', 'policy'];
  for (const k of requiredTopKeys) {
    if (!(k in root)) {
      findings.push({ severity: 'ERROR', code: 'MISSING_TOP_KEY', message: `campo ausente no contrato: ${k}` });
    }
  }
  for (const k of Object.keys(root)) {
    if (!requiredTopKeys.includes(k)) {
      findings.push({ severity: 'ERROR', code: 'UNEXPECTED_TOP_KEY', message: `campo inesperado no contrato: ${k}` });
    }
  }

  if ('schemaVersion' in root) {
    if (typeof root.schemaVersion !== 'number' || !Number.isInteger(root.schemaVersion)) {
      findings.push({ severity: 'ERROR', code: 'SCHEMA_VERSION_TYPE', message: 'schemaVersion deve ser um inteiro' });
    }
  }

  const allowedDevModes = rulesExtract.resolved.get('ALLOWED_DEV_MODES');
  if ('environment' in root) {
    if (typeof root.environment !== 'string') {
      findings.push({ severity: 'ERROR', code: 'ENVIRONMENT_TYPE', message: 'environment deve ser string' });
    } else if (allowedDevModes && Array.isArray(allowedDevModes.values) && !allowedDevModes.values.includes(root.environment)) {
      findings.push({
        severity: 'ERROR',
        code: 'ENVIRONMENT_NOT_ALLOWED',
        message: `environment '${root.environment}' nao consta em ALLOWED_DEV_MODES de rules.mjs`,
      });
    }
  }

  if ('source' in root) {
    if (typeof root.source !== 'object' || root.source === null || Array.isArray(root.source)) {
      findings.push({ severity: 'ERROR', code: 'SOURCE_SHAPE', message: 'source deve ser um objeto' });
    } else {
      if (root.source.file !== RULES_RELATIVE_PATH) {
        findings.push({
          severity: 'ERROR',
          code: 'SOURCE_FILE_MISMATCH',
          message: `source.file inconsistente: esperado '${RULES_RELATIVE_PATH}', obtido '${root.source.file}'`,
        });
      }
      if (root.source.derivation !== 'static') {
        findings.push({
          severity: 'ERROR',
          code: 'SOURCE_DERIVATION_MISMATCH',
          message: `source.derivation inconsistente com o metodo real de extracao usado por este verificador (static): obtido '${root.source.derivation}'`,
        });
      }
    }
  }

  if (!('policy' in root) || typeof root.policy !== 'object' || root.policy === null || Array.isArray(root.policy)) {
    findings.push({ severity: 'FATAL', code: 'POLICY_SHAPE', message: 'policy ausente ou invalida' });
    return findings;
  }

  const policyEntries = Object.entries(root.policy);
  const matchedPolicyKeys = new Set();

  for (const name of EXPECTED_CONSTANT_NAMES) {
    const rulesEntry = rulesExtract.resolved.get(name);
    if (!rulesEntry) {
      findings.push({
        severity: 'FATAL',
        code: 'RULES_CONSTANT_MISSING',
        message: `constante esperada ausente em rules.mjs: ${name}`,
      });
      continue;
    }

    const matches = policyEntries.filter(
      ([, v]) => v && typeof v === 'object' && !Array.isArray(v) && v.sourceConstant === name,
    );
    if (matches.length === 0) {
      findings.push({ severity: 'ERROR', code: 'CONTRACT_CONSTANT_MISSING', message: `constante ausente no contrato: ${name}` });
      continue;
    }
    if (matches.length > 1) {
      findings.push({
        severity: 'ERROR',
        code: 'CONTRACT_CONSTANT_AMBIGUOUS',
        message: `multiplas entradas no contrato referenciam sourceConstant='${name}'`,
      });
    }

    const [policyKey, policyVal] = matches[0];
    matchedPolicyKeys.add(policyKey);

    if (policyVal.type !== rulesEntry.type) {
      findings.push({
        severity: 'ERROR',
        code: 'TYPE_MISMATCH',
        message: `${name}: tipo divergente (rules.mjs='${rulesEntry.type}', contrato='${policyVal.type}')`,
      });
      continue;
    }

    if (rulesEntry.type === 'string') {
      if (!('value' in policyVal)) {
        findings.push({ severity: 'ERROR', code: 'STRUCTURE', message: `${name}: esperado campo 'value' para tipo string` });
      } else if (policyVal.value !== rulesEntry.value) {
        findings.push({
          severity: 'ERROR',
          code: 'VALUE_MISMATCH',
          message: `${name}: valor divergente (rules.mjs='${rulesEntry.value}', contrato='${policyVal.value}')`,
        });
      }
      continue;
    }

    if (!('values' in policyVal) || !Array.isArray(policyVal.values)) {
      findings.push({
        severity: 'ERROR',
        code: 'STRUCTURE',
        message: `${name}: esperado campo 'values' (array) para tipo '${rulesEntry.type}'`,
      });
      continue;
    }

    const rv = rulesEntry.values;
    const cv = policyVal.values;

    if (rulesEntry.type === 'array') {
      if (rv.length !== cv.length) {
        findings.push({
          severity: 'ERROR',
          code: 'COUNT_MISMATCH',
          message: `${name}: quantidade divergente (rules.mjs=${rv.length}, contrato=${cv.length})`,
        });
      } else {
        for (let idx = 0; idx < rv.length; idx++) {
          if (rv[idx] !== cv[idx]) {
            findings.push({
              severity: 'ERROR',
              code: 'ARRAY_ORDER_OR_VALUE',
              message: `${name}[${idx}]: divergente (rules.mjs='${rv[idx]}', contrato='${cv[idx]}')`,
            });
          }
        }
      }
      const rvDup = rv.filter((x, idx) => rv.indexOf(x) !== idx);
      if (rvDup.length) {
        findings.push({ severity: 'ERROR', code: 'RULES_DUPLICATE', message: `${name}: elementos duplicados em rules.mjs: ${[...new Set(rvDup)].join(',')}` });
      }
      const cvDup = cv.filter((x, idx) => cv.indexOf(x) !== idx);
      if (cvDup.length) {
        findings.push({ severity: 'ERROR', code: 'CONTRACT_DUPLICATE', message: `${name}: elementos duplicados no contrato: ${[...new Set(cvDup)].join(',')}` });
      }
    } else if (rulesEntry.type === 'set') {
      const rvSet = new Set(rv);
      const cvSet = new Set(cv);
      if (rvSet.size !== rv.length) {
        findings.push({ severity: 'ERROR', code: 'RULES_SET_DUPLICATE', message: `${name}: elementos duplicados declarados em rules.mjs` });
      }
      if (cvSet.size !== cv.length) {
        findings.push({ severity: 'ERROR', code: 'CONTRACT_SET_DUPLICATE', message: `${name}: elementos duplicados declarados no contrato` });
      }
      const onlyInRules = [...rvSet].filter((x) => !cvSet.has(x));
      const onlyInContract = [...cvSet].filter((x) => !rvSet.has(x));
      if (onlyInRules.length || onlyInContract.length) {
        findings.push({
          severity: 'ERROR',
          code: 'SET_MISMATCH',
          message: `${name}: conjuntos divergentes (so em rules.mjs=[${onlyInRules.join(',')}], so em contrato=[${onlyInContract.join(',')}])`,
        });
      }
    }

    if (name === 'CRITICAL_ENV_KEYS') {
      const rulesDerived = rulesEntry.derivedFrom || [];
      const contractDerived = Array.isArray(policyVal.derivedFrom) ? policyVal.derivedFrom : [];
      const derivedMismatch =
        rulesDerived.length !== contractDerived.length ||
        rulesDerived.some((v, idx) => v !== contractDerived[idx]);
      if (derivedMismatch) {
        findings.push({
          severity: 'ERROR',
          code: 'DERIVED_FROM_MISMATCH',
          message: `CRITICAL_ENV_KEYS: derivedFrom divergente (rules.mjs=[${rulesDerived.join(',')}], contrato=[${contractDerived.join(',')}])`,
        });
      }
    }
  }

  for (const [policyKey, policyVal] of policyEntries) {
    if (matchedPolicyKeys.has(policyKey)) continue;
    const sc = policyVal && typeof policyVal === 'object' && !Array.isArray(policyVal) ? policyVal.sourceConstant : undefined;
    findings.push({
      severity: 'ERROR',
      code: 'UNEXPECTED_CONTRACT_CONSTANT',
      message: `entrada inesperada no contrato: chave='${policyKey}', sourceConstant='${sc}'`,
    });
  }

  const extraRulesNames = rulesExtract.order.filter((n) => !EXPECTED_CONSTANT_NAMES.includes(n));
  for (const n of extraRulesNames) {
    findings.push({
      severity: 'ERROR',
      code: 'UNEXPECTED_RULES_CONSTANT',
      message: `constante adicional inesperada em rules.mjs (nao prevista no contrato): ${n}`,
    });
  }

  return findings;
}

// ---------------------------------------------------------------------------
// Execucao principal (somente leitura, sem rede, sem efeitos colaterais)
// ---------------------------------------------------------------------------

export function main() {
  const findings = [];
  let rulesExtract = null;
  let contractParsed = null;

  try {
    const rulesSrc = readFileSync(RULES_PATH, 'utf8');
    rulesExtract = extractRulesConstants(rulesSrc);
  } catch (err) {
    findings.push({ severity: 'FATAL', code: 'RULES_PARSE_ERROR', message: String((err && err.message) || err) });
  }

  try {
    const contractSrc = readFileSync(CONTRACT_PATH, 'utf8');
    contractParsed = parseStrictJson(contractSrc);
  } catch (err) {
    findings.push({ severity: 'FATAL', code: 'CONTRACT_PARSE_ERROR', message: String((err && err.message) || err) });
  }

  if (rulesExtract && contractParsed) {
    findings.push(...compareContract(rulesExtract, contractParsed));
  }

  const ok = findings.length === 0;
  const lines = [];
  lines.push(`verify-contract: ${ok ? 'PASS' : 'FAIL'}`);
  lines.push(`rules.mjs: ${RULES_PATH}`);
  lines.push(`contract.json: ${CONTRACT_PATH}`);
  if (ok) {
    lines.push('Nenhuma divergencia encontrada.');
  } else {
    lines.push(`Divergencias encontradas: ${findings.length}`);
    for (const f of findings) {
      lines.push(`  [${f.severity}] ${f.code}: ${f.message}`);
    }
  }
  console.log(lines.join('\n'));

  return ok ? 0 : 1;
}

const thisFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : null;
if (invokedFile === thisFile) {
  process.exit(main());
}
