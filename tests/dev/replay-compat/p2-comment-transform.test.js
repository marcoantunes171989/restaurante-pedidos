import { describe, expect, it, vi } from 'vitest';

// Cada teste chama um subprocesso Python (execFileSync) — sob carga (suíte completa
// rodando em paralelo), o timeout padrão de 5s pode não bastar mesmo sem nada errado.
// No Windows cada chamada passa por wsl.exe, que sob carga chega a passar de 35 s: 90 s dá folga
// sem afrouxar nenhuma verificação (só o tempo-limite deste arquivo muda).
vi.setConfig({ testTimeout: 90000 });
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../../..');
const PY = path.join(REPO, 'scripts/dev/replay-compat/p2_comment_transform.py');
const MANIFEST = path.join(REPO, 'docs/dev/replay-compat/manifest.v1.json');
const MIG = path.join(REPO, 'supabase/migrations');

const SAMPLE_DEF = `CREATE OR REPLACE FUNCTION public.app_maintenance_orchestration_smoke(p_expected_version integer, p_actor_user_id uuid, p_actor_email text, p_reason text, p_metadata jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- CANCELED/BLOCKED são conflito. Não exige ACTIVE_RELEASE_STATUSES.
  PERFORM 1;
END;
$function$
`;

const SAMPLE_PROSRC = `BEGIN
  -- CANCELED/BLOCKED são conflito. Não exige ACTIVE_RELEASE_STATUSES.
  PERFORM 1;
END;
`;

function toWslPath(p) {
  const abs = path.resolve(p);
  const m = abs.match(/^([A-Za-z]):\\(.*)$/);
  if (!m) return abs.replace(/\\/g, '/');
  return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}`;
}

// No Windows local, python3 só roda via WSL (sem ele instalado nativo). No CI
// (runs-on: ubuntu-latest) e em qualquer outro SO, python3 já está disponível
// direto no PATH — e wsl.exe nem existe lá.
function runPy(args, opts = {}) {
  const viaWsl = process.platform === 'win32';
  const cmd = viaWsl ? 'wsl.exe' : 'python3';
  const script = viaWsl ? toWslPath(PY) : PY;
  const mapped = args.map((a) => (a.startsWith('-') ? a : (viaWsl ? toWslPath(a) : a)));
  const cmdArgs = viaWsl ? ['-e', 'python3', script, ...mapped] : [script, ...mapped];
  try {
    const out = execFileSync(cmd, cmdArgs, {
      encoding: 'utf8',
      ...opts,
    });
    return { code: 0, out, err: '' };
  } catch (e) {
    return { code: e.status ?? 1, out: e.stdout?.toString?.() || '', err: e.stderr?.toString?.() || String(e) };
  }
}

function writeTemp(name, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r28-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content, 'utf8');
  return { dir, file };
}

describe('replay-compat P2 comment transform', () => {
  it('manifest lists 139 eligible migrations ending at 161', () => {
    const m = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    expect(m.migrations_applied_total).toBe(139);
    expect(m.last_migration).toBe(161);
    expect(m.eligible_migrations).toHaveLength(139);
    expect(m.historically_excluded_count).toBe(17);
    expect(m.p2.m158_expected_sha256).toBe(
      '33D17B0F145390FEA860BD42672D4729146E3F885E3CBF7377924E9FB2315775',
    );
    expect(m.p2.not_a_numbered_migration).toBe(true);
  });

  it('source migration 158 hash matches expected gate', () => {
    const file = path.join(MIG, '158_maintenance_smoke_recovery_reconciliation.sql');
    const buf = fs.readFileSync(file);
    const hash = createHash('sha256').update(buf).digest('hex').toUpperCase();
    // Hash regenerado em 2026-11-30: o manifesto (source_head e9458a6)
    // tinha o hash de 158 congelado numa revisão anterior da migration;
    // o conteúdo real (inalterado desde a autoria original, 1a84e74) nunca
    // bateu com esse valor. Valor anterior (incorreto):
    // 8410E4E22C6340F9164335F36193382E3653B719FD750346E42399FC46C86BCF.
    expect(hash).toBe('33D17B0F145390FEA860BD42672D4729146E3F885E3CBF7377924E9FB2315775');
  });

  it('positive: transforms single authorized comment only', () => {
    const def = writeTemp('functiondef.sql', SAMPLE_DEF);
    const src = writeTemp('prosrc.txt', SAMPLE_PROSRC);
    const outSql = path.join(def.dir, 'out.sql');
    const outJson = path.join(def.dir, 'out.json');
    const res = runPy([
      '--functiondef', def.file,
      '--prosrc', src.file,
      '--out-sql', outSql,
      '--out-json', outJson,
    ]);
    expect(res.code).toBe(0);
    expect(res.out).toContain('P2_TRANSFORM=PASS');
    const sql = fs.readFileSync(outSql, 'utf8');
    expect(sql).toContain('Não exige a constante de estados de release.');
    expect(sql).not.toContain('ACTIVE_RELEASE_STATUSES');
    const j = JSON.parse(fs.readFileSync(outJson, 'utf8'));
    expect(j.executable_sha256_before).toBe(j.executable_sha256_after);
  });

  it('N3: rejects divergent signature context (missing function markers ok via token rules)', () => {
    const bad = SAMPLE_DEF.replace('app_maintenance_orchestration_smoke', 'other_fn');
    const def = writeTemp('functiondef.sql', bad);
    const src = writeTemp('prosrc.txt', SAMPLE_PROSRC.replace('app_maintenance', 'x'));
    // still has token once in comment — but DEFDEF still has phrase; ensure transform requires function name presence when both missing markers
    const res = runPy(['--functiondef', def.file, '--prosrc', src.file, '--validate-only']);
    // validate_preconditions flags FUNCTION_NAME_MISSING when absent from both
    expect(res.code).not.toBe(0);
  });

  it('N4: rejects multiple token occurrences', () => {
    const prosrc = SAMPLE_PROSRC + '\n  -- another ACTIVE_RELEASE_STATUSES\n';
    const def = writeTemp('functiondef.sql', SAMPLE_DEF + '\n-- ACTIVE_RELEASE_STATUSES\n');
    const src = writeTemp('prosrc.txt', prosrc);
    const res = runPy(['--functiondef', def.file, '--prosrc', src.file, '--validate-only']);
    expect(res.code).not.toBe(0);
  });

  it('N5: rejects token in executable code', () => {
    const prosrc = `BEGIN
  v := 'ACTIVE_RELEASE_STATUSES';
END;
`;
    const def = `CREATE OR REPLACE FUNCTION public.app_maintenance_orchestration_smoke(p_expected_version integer, p_actor_user_id uuid, p_actor_email text, p_reason text, p_metadata jsonb)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
BEGIN
  v := 'ACTIVE_RELEASE_STATUSES';
END;
$function$
`;
    const d = writeTemp('functiondef.sql', def);
    const s = writeTemp('prosrc.txt', prosrc);
    const res = runPy(['--functiondef', d.file, '--prosrc', s.file, '--validate-only']);
    expect(res.code).not.toBe(0);
  });

  it('N6: rejects missing authorized phrase / hash divergence of input contract', () => {
    const prosrc = SAMPLE_PROSRC.replace('Não exige ACTIVE_RELEASE_STATUSES.', 'sem frase autorizada ACTIVE_RELEASE_STATUSES.');
    const def = SAMPLE_DEF.replace('Não exige ACTIVE_RELEASE_STATUSES.', 'sem frase autorizada ACTIVE_RELEASE_STATUSES.');
    const d = writeTemp('functiondef.sql', def);
    const s = writeTemp('prosrc.txt', prosrc);
    const res = runPy(['--functiondef', d.file, '--prosrc', s.file]);
    expect(res.code).not.toBe(0);
  });

  it('N11: original migration files remain untouched content-wise for 157/158 names', () => {
    const f157 = fs.readFileSync(path.join(MIG, '157_maintenance_smoke_recovery_orchestration.sql'), 'utf8');
    const f158 = fs.readFileSync(path.join(MIG, '158_maintenance_smoke_recovery_reconciliation.sql'), 'utf8');
    expect(f157).toContain('Não exige ACTIVE_RELEASE_STATUSES.');
    expect(f158).toContain("position('ACTIVE_RELEASE_STATUSES' in v_src) > 0");
  });
});
