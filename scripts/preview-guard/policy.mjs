// Politica P2 do guard de `vite preview` (microgate
// DEV-LOCAL-FOUNDATION-04C-F1). Modulo puro: sem efeitos colaterais na
// importacao, sem acesso a rede, sem leitura de .env, sem dependencia do
// guard DEV (scripts/env-guard/*).
//
// Decisao de identidade de build (secao 07 do microgate): nao existe hoje
// nenhum manifesto confiavel produzido pelo build que permita verificar de
// forma segura qual ambiente originou o bundle em dist/. O carimbo de
// `sw.js` (timestamp + versao de commit) feito por `carimbarServiceWorker`
// em vite.config.js nao e uma garantia de identidade de ambiente e este
// modulo nao o le nem o usa para essa finalidade. Por isso a identidade do
// build e reportada como NOT_VERIFIED_BUILD_IDENTITY, nunca como PASS.
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, relative as relativePath, resolve as resolvePath } from 'node:path';

export const REASON_CODES = Object.freeze({
  HOST_NON_LOOPBACK: 'PREVIEW_HOST_NON_LOOPBACK',
  HOST_AMBIGUOUS: 'PREVIEW_HOST_AMBIGUOUS',
  ROOT_INVALID: 'PREVIEW_ROOT_INVALID',
  DIST_OUTSIDE_ROOT: 'PREVIEW_DIST_OUTSIDE_ROOT',
  DIST_MISSING: 'PREVIEW_DIST_MISSING',
  DIST_INVALID: 'PREVIEW_DIST_INVALID',
  INDEX_MISSING: 'PREVIEW_INDEX_MISSING',
  INDEX_INVALID: 'PREVIEW_INDEX_INVALID',
  PATH_UNSAFE: 'PREVIEW_PATH_UNSAFE',
  VALIDATION_ERROR: 'PREVIEW_VALIDATION_ERROR',
  BUILD_IDENTITY_NOT_VERIFIED: 'NOT_VERIFIED_BUILD_IDENTITY',
});

// Allowlist estrito de loopback (politica efetiva, secao 10 do microgate).
// Limitacao documentada: 'localhost' depende da resolucao de nomes do
// sistema operacional (hosts file / resolver). Esta politica nao tem como
// comprovar, em tempo de execucao, que 'localhost' resolve exclusivamente
// para 127.0.0.1/::1 em todo ambiente possivel. E mantido no allowlist
// porque a especificacao P2-01 o inclui explicitamente como permitido por
// padrao; qualquer endurecimento futuro (restringir a IPs loopback
// literais) e uma decisao de politica separada, nao deste modulo.
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

function isWindows() {
  return process.platform === 'win32';
}

function pathsMatch(a, b) {
  if (isWindows()) return a.toLowerCase() === b.toLowerCase();
  return a === b;
}

export function normalizeHost(hostValue) {
  if (typeof hostValue !== 'string') return null;
  let v = hostValue.trim();
  if (v === '') return null;
  if (v.startsWith('[') && v.endsWith(']') && v.length > 2) {
    v = v.slice(1, -1);
  }
  v = v.toLowerCase();
  if (v === '') return null;
  return v;
}

export function isLoopbackHost(normalizedHost) {
  return typeof normalizedHost === 'string' && ALLOWED_HOSTS.has(normalizedHost);
}

export function validateHost(hostValue) {
  const normalized = normalizeHost(hostValue);
  if (normalized === null) {
    return { ok: false, reasonCode: REASON_CODES.HOST_AMBIGUOUS };
  }
  if (!isLoopbackHost(normalized)) {
    return { ok: false, reasonCode: REASON_CODES.HOST_NON_LOOPBACK };
  }
  return { ok: true, reasonCode: null };
}

function safeLstat(targetPath) {
  try {
    return { stat: lstatSync(targetPath), error: null };
  } catch (error) {
    return { stat: null, error };
  }
}

function safeRealpath(targetPath) {
  try {
    return { real: realpathSync(targetPath), error: null };
  } catch (error) {
    return { real: null, error };
  }
}

// Politica A (secao 07 do microgate 04C-F5): resolvedDist deve ser
// descendente estrito de resolvedRoot. Usa path.relative() delimitado por
// componente (nunca comparacao lexical tipo startsWith) para nao confundir
// raizes com prefixo semelhante (ex.: C:\Projeto\app vs C:\Projeto\app-outro).
// Em unidades diferentes no Windows, path.relative() devolve o caminho de
// destino inalterado (sem comecar com '..'), por isso o resultado tambem e
// rejeitado quando permanece absoluto.
function isStrictDescendant(resolvedRoot, resolvedTarget) {
  const rootForCompare = isWindows() ? resolvedRoot.toLowerCase() : resolvedRoot;
  const targetForCompare = isWindows() ? resolvedTarget.toLowerCase() : resolvedTarget;
  if (rootForCompare === targetForCompare) return false;
  const rel = relativePath(rootForCompare, targetForCompare);
  if (rel === '' || rel === '..') return false;
  if (rel.startsWith(`..\\`) || rel.startsWith('../')) return false;
  if (isAbsolute(rel)) return false;
  return true;
}

// Valida a raiz resolvida pelo Vite antes de aceitar qualquer outDir.
// Fail-closed: root ausente, invalido, nao-diretorio, symlink/junction ou
// com componente intermediario redirecionado bloqueiam.
export function validateRoot(rootAbsolute) {
  try {
    if (typeof rootAbsolute !== 'string' || rootAbsolute === '' || !isAbsolute(rootAbsolute)) {
      return { ok: false, reasonCode: REASON_CODES.ROOT_INVALID };
    }

    const resolvedRoot = resolvePath(rootAbsolute);

    const rootLstatResult = safeLstat(resolvedRoot);
    if (rootLstatResult.error) {
      return { ok: false, reasonCode: REASON_CODES.ROOT_INVALID };
    }

    if (rootLstatResult.stat.isSymbolicLink() || !rootLstatResult.stat.isDirectory()) {
      return { ok: false, reasonCode: REASON_CODES.ROOT_INVALID };
    }

    const rootRealResult = safeRealpath(resolvedRoot);
    if (rootRealResult.error) {
      return { ok: false, reasonCode: REASON_CODES.ROOT_INVALID };
    }
    if (!pathsMatch(rootRealResult.real, resolvedRoot)) {
      // Divergencia entre caminho informado e caminho real: componente
      // intermediario redirecionado (symlink/junction). Fail-closed.
      return { ok: false, reasonCode: REASON_CODES.ROOT_INVALID };
    }

    return { ok: true, reasonCode: null, resolvedRoot };
  } catch {
    return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
  }
}

// Verifica a contencao do outDir dentro da raiz ja validada. Executa antes
// da validacao de existencia de dist/index.html, para que um outDir externo
// (exista ou nao) produza o reason code de contencao, nunca o de ausencia.
export function validateContainment(resolvedRoot, distDirAbsolute) {
  try {
    if (typeof distDirAbsolute !== 'string' || distDirAbsolute === '' || !isAbsolute(distDirAbsolute)) {
      return { ok: false, reasonCode: REASON_CODES.PATH_UNSAFE };
    }

    const resolvedDist = resolvePath(distDirAbsolute);

    if (!isStrictDescendant(resolvedRoot, resolvedDist)) {
      return { ok: false, reasonCode: REASON_CODES.DIST_OUTSIDE_ROOT };
    }

    return { ok: true, reasonCode: null, resolvedDist };
  } catch {
    return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
  }
}

export function validateDist(distDirAbsolute) {
  try {
    if (typeof distDirAbsolute !== 'string' || distDirAbsolute === '' || !isAbsolute(distDirAbsolute)) {
      return { ok: false, reasonCode: REASON_CODES.PATH_UNSAFE };
    }

    const resolvedDist = resolvePath(distDirAbsolute);

    const distLstatResult = safeLstat(resolvedDist);
    if (distLstatResult.error) {
      if (distLstatResult.error.code === 'ENOENT') {
        return { ok: false, reasonCode: REASON_CODES.DIST_MISSING };
      }
      return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
    }

    if (distLstatResult.stat.isSymbolicLink() || !distLstatResult.stat.isDirectory()) {
      return { ok: false, reasonCode: REASON_CODES.DIST_INVALID };
    }

    const distRealResult = safeRealpath(resolvedDist);
    if (distRealResult.error) {
      return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
    }
    if (!pathsMatch(distRealResult.real, resolvedDist)) {
      // Divergencia entre caminho informado e caminho real resolvido:
      // indicio de reparse point (junction) inesperado. Fail-closed.
      return { ok: false, reasonCode: REASON_CODES.DIST_INVALID };
    }

    const indexPath = resolvePath(resolvedDist, 'index.html');

    const indexLstatResult = safeLstat(indexPath);
    if (indexLstatResult.error) {
      if (indexLstatResult.error.code === 'ENOENT') {
        return { ok: false, reasonCode: REASON_CODES.INDEX_MISSING };
      }
      return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
    }

    if (indexLstatResult.stat.isSymbolicLink() || !indexLstatResult.stat.isFile()) {
      return { ok: false, reasonCode: REASON_CODES.INDEX_INVALID };
    }

    const indexRealResult = safeRealpath(indexPath);
    if (indexRealResult.error) {
      return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
    }
    if (!pathsMatch(indexRealResult.real, indexPath)) {
      return { ok: false, reasonCode: REASON_CODES.INDEX_INVALID };
    }

    if (!existsSync(indexPath)) {
      return { ok: false, reasonCode: REASON_CODES.INDEX_MISSING };
    }

    return { ok: true, reasonCode: null };
  } catch {
    return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
  }
}

export function buildIdentityStatus() {
  return { verified: false, reasonCode: REASON_CODES.BUILD_IDENTITY_NOT_VERIFIED };
}

export function evaluatePreviewConfig({ host, distDirAbsolute, rootAbsolute }) {
  try {
    const hostResult = validateHost(host);
    if (!hostResult.ok) return hostResult;

    const rootResult = validateRoot(rootAbsolute);
    if (!rootResult.ok) return rootResult;

    const containmentResult = validateContainment(rootResult.resolvedRoot, distDirAbsolute);
    if (!containmentResult.ok) return containmentResult;

    const distResult = validateDist(distDirAbsolute);
    if (!distResult.ok) return distResult;

    return {
      ok: true,
      reasonCode: null,
      buildIdentity: buildIdentityStatus(),
    };
  } catch {
    return { ok: false, reasonCode: REASON_CODES.VALIDATION_ERROR };
  }
}
