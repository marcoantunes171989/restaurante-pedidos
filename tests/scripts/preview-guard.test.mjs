// Testes do guard de `vite preview` (Politica P2, microgate
// DEV-LOCAL-FOUNDATION-04C-F1). node:test + assert, sem dependencias
// externas. Todas as fixtures sao criadas em diretorios temporarios
// absolutos (fs.mkdtempSync em os.tmpdir()), nunca no repositorio, e nunca
// dependem de cwd.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, parse as parsePath } from 'node:path';

import {
  REASON_CODES,
  normalizeHost,
  validateHost,
  validateRoot,
  validateContainment,
  validateDist,
  evaluatePreviewConfig,
  buildIdentityStatus,
} from '../../scripts/preview-guard/policy.mjs';

function makeTempDir() {
  return mkdtempSync(join(tmpdir(), 'pp-preview-guard-'));
}

function makeValidDist() {
  const dir = makeTempDir();
  writeFileSync(join(dir, 'index.html'), '<!doctype html><html></html>');
  return dir;
}

// Fixture para os testes da Politica A (contencao): uma raiz temporaria com
// um "dist" valido dentro dela.
function makeRootedDist() {
  const root = makeTempDir();
  const dist = join(root, 'dist');
  mkdirSync(dist);
  writeFileSync(join(dist, 'index.html'), '<!doctype html><html></html>');
  return { root, dist };
}

// Outra unidade (drive) existente no Windows, para o caso K. Retorna null
// quando nao ha outra unidade disponivel no ambiente (teste e SKIP).
function findOtherWindowsDrive() {
  if (process.platform !== 'win32') return null;
  const current = parsePath(process.cwd()).root.charAt(0).toUpperCase();
  for (const letter of 'DEFGHIJ') {
    if (letter === current) continue;
    const candidate = `${letter}:\\`;
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

// A. 127.0.0.1 permitido
test('A: host 127.0.0.1 e permitido', () => {
  assert.equal(validateHost('127.0.0.1').ok, true);
});

// B. ::1 permitido
test('B: host ::1 e permitido', () => {
  assert.equal(validateHost('::1').ok, true);
});

// C. [::1] normalizado corretamente
test('C: host [::1] e normalizado e permitido', () => {
  assert.equal(normalizeHost('[::1]'), '::1');
  assert.equal(validateHost('[::1]').ok, true);
});

// D. localhost tratado conforme politica efetiva documentada
test('D: host localhost e permitido pela politica efetiva (ver limitacao documentada em policy.mjs)', () => {
  assert.equal(validateHost('localhost').ok, true);
});

// E. 0.0.0.0 bloqueado
test('E: host 0.0.0.0 e bloqueado', () => {
  const result = validateHost('0.0.0.0');
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_NON_LOOPBACK);
});

// F. :: bloqueado
test('F: host :: e bloqueado', () => {
  const result = validateHost('::');
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_NON_LOOPBACK);
});

// G. IP LAN bloqueado
test('G: IP de LAN e bloqueado', () => {
  const result = validateHost('192.168.1.10');
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_NON_LOOPBACK);
});

// H. IP publico bloqueado
test('H: IP publico e bloqueado', () => {
  const result = validateHost('8.8.8.8');
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_NON_LOOPBACK);
});

// I. Hostname arbitrario bloqueado
test('I: hostname arbitrario e bloqueado', () => {
  const result = validateHost('exemplo.com');
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_NON_LOOPBACK);
});

// J. Valor booleano true bloqueado
test('J: valor booleano true e bloqueado como ambiguo', () => {
  const result = validateHost(true);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_AMBIGUOUS);
});

// K. Valor vazio bloqueado
test('K: valor vazio e bloqueado como ambiguo', () => {
  const result = validateHost('');
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_AMBIGUOUS);
});

// L. Dist ausente bloqueado
test('L: diretorio de dist ausente e bloqueado', () => {
  const base = makeTempDir();
  const missing = join(base, 'nao-existe');
  const result = validateDist(missing);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_MISSING);
  rmSync(base, { recursive: true, force: true });
});

// M. Dist sem index.html bloqueado
test('M: dist sem index.html e bloqueado', () => {
  const dir = makeTempDir();
  const result = validateDist(dir);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.INDEX_MISSING);
  rmSync(dir, { recursive: true, force: true });
});

// N. Dist com index.html regular permitido
test('N: dist com index.html regular e permitido', () => {
  const dir = makeValidDist();
  const result = validateDist(dir);
  assert.equal(result.ok, true);
  rmSync(dir, { recursive: true, force: true });
});

// O. Dist symlink/reparse point bloqueado
test('O: dist que e symlink/reparse point e bloqueado', (t) => {
  const realDir = makeValidDist();
  const base = makeTempDir();
  const linkPath = join(base, 'dist-link');
  try {
    symlinkSync(realDir, linkPath, 'junction');
  } catch (error) {
    rmSync(realDir, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
    t.skip(`symlink/junction nao pode ser criado neste ambiente: ${error.code}`);
    return;
  }
  const result = validateDist(linkPath);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_INVALID);
  rmSync(linkPath, { recursive: true, force: true });
  rmSync(realDir, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

// P. Index symlink bloqueado
test('P: index.html que e symlink e bloqueado', (t) => {
  const dir = makeTempDir();
  const targetDir = makeTempDir();
  const targetFile = join(targetDir, 'real-index.html');
  writeFileSync(targetFile, '<!doctype html><html></html>');
  const indexPath = join(dir, 'index.html');
  try {
    symlinkSync(targetFile, indexPath, 'file');
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    rmSync(targetDir, { recursive: true, force: true });
    t.skip(`symlink de arquivo nao pode ser criado neste ambiente: ${error.code}`);
    return;
  }
  const result = validateDist(dir);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.INDEX_INVALID);
  rmSync(indexPath, { force: true });
  rmSync(dir, { recursive: true, force: true });
  rmSync(targetDir, { recursive: true, force: true });
});

// Q. Root/outDir fora da politica bloqueado (caminho relativo e inseguro)
test('Q: distDirAbsolute relativo e bloqueado como caminho inseguro', () => {
  const result = validateDist('dist');
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.PATH_UNSAFE);
});

// R. Excecao de leitura tratada fail-closed
test('R: excecao inesperada (caminho invalido, nao ENOENT) e tratada fail-closed', () => {
  // Caminho com byte nulo: Node lanca ERR_INVALID_ARG_VALUE de forma
  // sincrona (nao ENOENT), exercitando o catch-all de validateDist.
  const dir = makeTempDir();
  const invalidPath = join(dir, 'sub\u0000invalido');
  const result = validateDist(invalidPath);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.VALIDATION_ERROR);
  rmSync(dir, { recursive: true, force: true });
});

// S. Import do plugin sem side effects
test('S: importar o plugin nao executa leitura de arquivos nem lanca erro', async () => {
  const mod = await import('../../vite-plugin-pp-preview-guard.mjs');
  assert.equal(typeof mod.default, 'function');
});

// T, U, V. Forma do plugin (hooks presentes/ausentes)
test('T, U, V: plugin usa configurePreviewServer, nao usa configureServer nem hooks de build', async () => {
  const mod = await import('../../vite-plugin-pp-preview-guard.mjs');
  const plugin = mod.default();
  assert.equal(plugin.name, 'pp-preview-guard');
  assert.equal(typeof plugin.configurePreviewServer, 'function');
  assert.equal('configureServer' in plugin, false);
  const buildHookNames = [
    'buildStart',
    'buildEnd',
    'transform',
    'load',
    'resolveId',
    'generateBundle',
    'writeBundle',
    'closeBundle',
  ];
  for (const hookName of buildHookNames) {
    assert.equal(hookName in plugin, false, `hook de build inesperado: ${hookName}`);
  }
});

// W. Erro no hook bloqueia
test('W: configurePreviewServer lanca erro quando a configuracao e insegura', async () => {
  const mod = await import('../../vite-plugin-pp-preview-guard.mjs');
  const plugin = mod.default();
  const fakeServer = {
    config: {
      root: makeTempDir(),
      build: { outDir: 'dist' },
      preview: { host: '0.0.0.0' },
      server: {},
    },
  };
  assert.throws(() => plugin.configurePreviewServer(fakeServer), /PREVIEW_GUARD = BLOCKED/);
  rmSync(fakeServer.config.root, { recursive: true, force: true });
});

// X. Identidade do build nao e declarada verificada sem evidencia
test('X: identidade do build nunca e declarada verificada sem evidencia', () => {
  const { root, dist } = makeRootedDist();
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: dist, rootAbsolute: root });
  assert.equal(result.ok, true);
  assert.equal(result.buildIdentity.verified, false);
  assert.equal(result.buildIdentity.reasonCode, REASON_CODES.BUILD_IDENTITY_NOT_VERIFIED);
  assert.equal(buildIdentityStatus().verified, false);
  rmSync(root, { recursive: true, force: true });
});

// ============================================================
// Politica A (microgate DEV-LOCAL-FOUNDATION-04C-F5): contencao de outDir
// ============================================================

// PA-A. OutDir relativo dentro do root (representado ja como absoluto,
// como o plugin entrega a policy) e permitido.
test('PA-A: outDir dentro do root (resolvido a partir de caminho relativo) e permitido', () => {
  const { root, dist } = makeRootedDist();
  const relativeStyleDist = join(root, '.', 'dist');
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: relativeStyleDist, rootAbsolute: root });
  assert.equal(result.ok, true);
  assert.equal(dist, relativeStyleDist);
  rmSync(root, { recursive: true, force: true });
});

// PA-B. OutDir absoluto dentro do root e permitido.
test('PA-B: outDir absoluto dentro do root e permitido', () => {
  const { root, dist } = makeRootedDist();
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: dist, rootAbsolute: root });
  assert.equal(result.ok, true);
  rmSync(root, { recursive: true, force: true });
});

// PA-C. OutDir externo com index.html valido e bloqueado por contencao,
// nao por ausencia de dist/index.
test('PA-C: outDir externo com index.html valido e bloqueado como contencao', () => {
  const { root } = makeRootedDist();
  const externalDist = makeValidDist();
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: externalDist, rootAbsolute: root });
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_OUTSIDE_ROOT);
  rmSync(root, { recursive: true, force: true });
  rmSync(externalDist, { recursive: true, force: true });
});

// PA-D. OutDir externo inexistente tambem e bloqueado como contencao, nunca
// como ausencia de dist.
test('PA-D: outDir externo inexistente e bloqueado como contencao, nao como ausencia', () => {
  const { root } = makeRootedDist();
  const base = makeTempDir();
  const missingExternal = join(base, 'nao-existe');
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: missingExternal, rootAbsolute: root });
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_OUTSIDE_ROOT);
  rmSync(root, { recursive: true, force: true });
  rmSync(base, { recursive: true, force: true });
});

// PA-E. OutDir igual ao root e bloqueado (nao e descendente estrito).
test('PA-E: outDir igual ao root e bloqueado', () => {
  const { root } = makeRootedDist();
  const result = validateContainment(root, root);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_OUTSIDE_ROOT);
  rmSync(root, { recursive: true, force: true });
});

// PA-F. OutDir ancestral do root e bloqueado.
test('PA-F: outDir ancestral do root e bloqueado', () => {
  const { root } = makeRootedDist();
  const ancestor = dirname(root);
  const result = validateContainment(root, ancestor);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_OUTSIDE_ROOT);
  rmSync(root, { recursive: true, force: true });
});

// PA-G. OutDir com ".." que resolve para dentro do root e permitido.
test('PA-G: outDir com ".." resolvendo para dentro do root e permitido', () => {
  const { root, dist } = makeRootedDist();
  mkdirSync(join(root, 'sub'));
  const viaDotDot = join(root, 'sub', '..', 'dist');
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: viaDotDot, rootAbsolute: root });
  assert.equal(result.ok, true);
  assert.equal(dist, join(root, 'dist'));
  rmSync(root, { recursive: true, force: true });
});

// PA-H. OutDir com ".." que escapa do root e bloqueado.
test('PA-H: outDir com ".." escapando do root e bloqueado', () => {
  const { root } = makeRootedDist();
  const escaping = join(root, '..', 'escape-dist');
  const result = validateContainment(root, escaping);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_OUTSIDE_ROOT);
  rmSync(root, { recursive: true, force: true });
});

// PA-I. Root com nome prefixo semelhante a outro diretorio nao deve
// confundir contencao (nunca usar startsWith lexical puro).
test('PA-I: raiz com prefixo semelhante a outro diretorio nao e confundida', () => {
  const base = makeTempDir();
  const root = join(base, 'app');
  const sibling = join(base, 'app-outro');
  mkdirSync(root);
  mkdirSync(sibling);
  const siblingDist = join(sibling, 'dist');
  mkdirSync(siblingDist);
  const result = validateContainment(root, siblingDist);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_OUTSIDE_ROOT);
  rmSync(base, { recursive: true, force: true });
});

// PA-J. Diferencas de caixa no Windows nao escapam a contencao.
test('PA-J: diferencas de caixa (Windows) sao normalizadas na contencao', (t) => {
  if (process.platform !== 'win32') {
    t.skip('normalizacao de caixa e especifica do Windows');
    return;
  }
  const { root, dist } = makeRootedDist();
  const upperRoot = root.toUpperCase();
  const result = validateContainment(upperRoot, dist);
  assert.equal(result.ok, true);
  rmSync(root, { recursive: true, force: true });
});

// PA-K. Caminhos em unidades diferentes sao bloqueados.
test('PA-K: outDir em unidade diferente do root e bloqueado', (t) => {
  const otherDrive = findOtherWindowsDrive();
  if (!otherDrive) {
    t.skip('nenhuma unidade adicional disponivel neste ambiente');
    return;
  }
  const { root } = makeRootedDist();
  const otherDriveDist = join(otherDrive, 'pp-preview-guard-outro-drive-dist');
  const result = validateContainment(root, otherDriveDist);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_OUTSIDE_ROOT);
  rmSync(root, { recursive: true, force: true });
});

// PA-L. Root inexistente e bloqueado fail-closed.
test('PA-L: root inexistente e bloqueado', () => {
  const base = makeTempDir();
  const missingRoot = join(base, 'raiz-nao-existe');
  const result = validateRoot(missingRoot);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.ROOT_INVALID);
  rmSync(base, { recursive: true, force: true });
});

// PA-M. Root invalido (arquivo, nao diretorio) e bloqueado.
test('PA-M: root que e um arquivo (nao diretorio) e bloqueado', () => {
  const base = makeTempDir();
  const fileAsRoot = join(base, 'nao-e-diretorio.txt');
  writeFileSync(fileAsRoot, 'conteudo');
  const result = validateRoot(fileAsRoot);
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.ROOT_INVALID);
  rmSync(base, { recursive: true, force: true });
});

// PA-N. Dist que e symlink, mesmo lexicamente dentro do root, continua
// bloqueado — pela validacao de symlink (preservada), nao pela contencao.
test('PA-N: dist symlink lexicamente dentro do root ainda e bloqueado (symlink)', (t) => {
  const root = makeTempDir();
  const realExternalDist = makeValidDist();
  const linkedDist = join(root, 'dist');
  try {
    symlinkSync(realExternalDist, linkedDist, 'junction');
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    rmSync(realExternalDist, { recursive: true, force: true });
    t.skip(`symlink/junction nao pode ser criado neste ambiente: ${error.code}`);
    return;
  }
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: linkedDist, rootAbsolute: root });
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_INVALID);
  rmSync(linkedDist, { recursive: true, force: true });
  rmSync(realExternalDist, { recursive: true, force: true });
  rmSync(root, { recursive: true, force: true });
});

// PA-O. Componente intermediario redirecionado (symlink/junction) dentro do
// root escapando para fora e bloqueado mesmo com caminho lexicamente
// contido.
test('PA-O: componente intermediario redirecionado dentro do root e bloqueado', (t) => {
  const root = makeTempDir();
  const outsideBase = makeTempDir();
  const realDir = join(outsideBase, 'real');
  mkdirSync(realDir);
  writeFileSync(join(realDir, 'index.html'), '<!doctype html><html></html>');
  const linkedComponent = join(root, 'linked');
  try {
    symlinkSync(outsideBase, linkedComponent, 'junction');
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    rmSync(outsideBase, { recursive: true, force: true });
    t.skip(`symlink/junction nao pode ser criado neste ambiente: ${error.code}`);
    return;
  }
  const distViaLink = join(linkedComponent, 'real');
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: distViaLink, rootAbsolute: root });
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.DIST_INVALID);
  rmSync(linkedComponent, { recursive: true, force: true });
  rmSync(outsideBase, { recursive: true, force: true });
  rmSync(root, { recursive: true, force: true });
});

// PA-Q. Host nao-loopback continua bloqueando antes de qualquer validacao
// de root/contencao (ordem preservada).
test('PA-Q: host nao-loopback bloqueia antes da validacao de root', () => {
  const result = evaluatePreviewConfig({ host: '0.0.0.0', distDirAbsolute: 'irrelevante', rootAbsolute: undefined });
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.HOST_NON_LOOPBACK);
});

// PA-R. Ausencia de rootAbsolute e bloqueada fail-closed (sem depender de
// process.cwd() implicito).
test('PA-R: ausencia de rootAbsolute e bloqueada fail-closed', () => {
  const result = evaluatePreviewConfig({ host: '127.0.0.1', distDirAbsolute: makeValidDist(), rootAbsolute: undefined });
  assert.equal(result.ok, false);
  assert.equal(result.reasonCode, REASON_CODES.ROOT_INVALID);
});
