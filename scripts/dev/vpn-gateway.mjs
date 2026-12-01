#!/usr/bin/env node
/**
 * PP-DEV-REMOTE-ACCESS-01 — Gateway frontend VPN (loopback + proxy API DEV).
 * Preserva .env.local LOCAL_HTTP; usa modo Vite `vpn` + dist-vpn.
 * Sem HML/PROD, sem Funnel, sem bind público.
 */
import { spawn, execSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  openSync,
  closeSync,
} from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import { createHash } from 'node:crypto'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..', '..')
const RUNTIME_ROOT =
  process.env.PP_VPN_RUNTIME_DIR ||
  'C:\\PedidoPrime\\Preservacao\\pp-dev-remote-access-01\\runtime'
const LOCK_PATH = join(RUNTIME_ROOT, 'vpn-gateway.lock')
const PID_PATH = join(RUNTIME_ROOT, 'vpn-gateway.pid')
const STATE_PATH = join(RUNTIME_ROOT, 'vpn-gateway.state.json')
const LOG_PATH = join(RUNTIME_ROOT, 'vpn-gateway.log')
const ENV_VPN_LOCAL = join(ROOT, '.env.vpn.local')

const MAGIC_DNS = (process.env.PP_VPN_MAGICDNS || 'srv-prime.tail88c79f.ts.net').toLowerCase()
const TAILSCALE_IP = process.env.PP_VPN_TAILSCALE_IP || '100.113.39.90'
const VPN_PORT = Number(process.env.PP_VPN_PORT || 5291)
// Origem pública = Tailscale Serve HTTPS (8443). NÃO usar o terminador
// autoassinado legado em 5292 como URL do browser remoto.
const PUBLIC_VPN_ORIGIN =
  process.env.PP_VPN_PUBLIC_ORIGIN || `https://${MAGIC_DNS}:8443`
const API_ORIGIN = 'http://127.0.0.1:54421'
const FORBIDDEN_URL_PARTS = [
  'zzixvyspwszewhxzusot',
  'rwnzggjxhxnfrhstbxkm',
  'supabase.co',
  ':54321',
]

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`
  console.log(line)
  try {
    mkdirSync(RUNTIME_ROOT, { recursive: true })
    writeFileSync(LOG_PATH, line + '\n', { flag: 'a' })
  } catch {
    /* ignore log IO */
  }
}

function parseEnvFile(path) {
  if (!existsSync(path)) return {}
  const out = {}
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const i = line.indexOf('=')
    if (i <= 0) continue
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return out
}

function assertNoForbidden(url) {
  const lower = String(url || '').toLowerCase()
  for (const part of FORBIDDEN_URL_PARTS) {
    if (lower.includes(part)) {
      throw new Error(`FORBIDDEN_TARGET_DETECTED (${part.replace(/[a-z0-9]/gi, '*')})`)
    }
  }
}

function httpGet(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (c) => {
        body += c
      })
      res.on('end', () => resolve({ status: res.statusCode || 0, body }))
    })
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('timeout'))
    })
  })
}

async function waitForApi(maxAttempts = 30, delayMs = 2000) {
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      const r = await httpGet(`${API_ORIGIN}/auth/v1/health`)
      if (r.status === 200) return true
      log(`API health status=${r.status} attempt=${i}`)
    } catch (e) {
      log(`API health wait attempt=${i} err=${e.message}`)
    }
    await new Promise((r) => setTimeout(r, delayMs))
  }
  return false
}

function acquireLock() {
  mkdirSync(RUNTIME_ROOT, { recursive: true })
  if (existsSync(LOCK_PATH)) {
    try {
      const prev = JSON.parse(readFileSync(LOCK_PATH, 'utf8'))
      if (prev.pid && Number.isFinite(prev.pid)) {
        try {
          process.kill(prev.pid, 0)
          throw new Error(`DUPLICATE_INSTANCE pid=${prev.pid}`)
        } catch (e) {
          if (e.message.startsWith('DUPLICATE_INSTANCE')) throw e
          // ESRCH → stale lock
        }
      }
    } catch (e) {
      if (e.message.startsWith('DUPLICATE_INSTANCE')) throw e
    }
  }
  const fd = openSync(LOCK_PATH, 'w')
  writeFileSync(
    LOCK_PATH,
    JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), port: VPN_PORT }, null, 2)
  )
  closeSync(fd)
  writeFileSync(PID_PATH, String(process.pid))
}

function releaseLock() {
  try {
    if (existsSync(LOCK_PATH)) unlinkSync(LOCK_PATH)
  } catch {
    /* ignore */
  }
}

function prepareVpnEnv() {
  const local = parseEnvFile(join(ROOT, '.env.local'))
  const anon = local.VITE_SUPABASE_ANON_KEY
  if (!anon) throw new Error('VITE_SUPABASE_ANON_KEY missing in .env.local')
  assertNoForbidden(local.VITE_SUPABASE_URL || '')
  if (local.VITE_SUPABASE_URL !== 'http://127.0.0.1:54421' && local.VITE_SUPABASE_URL !== 'http://localhost:54421') {
    throw new Error(`LOCAL_HTTP_GUARD_MISMATCH url_host_not_dev_loopback`)
  }
  const vpnUrl = PUBLIC_VPN_ORIGIN
  if (!vpnUrl.startsWith('https://')) throw new Error('VPN_ORIGIN_MUST_BE_HTTPS')
  assertNoForbidden(vpnUrl)
  const content = [
    `# Gerado por vpn-gateway.mjs — NÃO COMMITAR`,
    `VITE_SUPABASE_URL=${vpnUrl}`,
    `VITE_SUPABASE_ANON_KEY=${anon}`,
    '',
  ].join('\n')
  writeFileSync(ENV_VPN_LOCAL, content, 'utf8')
  const fingerprint = createHash('sha256').update(anon).digest('hex').slice(0, 12)
  log(`Prepared .env.vpn.local url=${vpnUrl} anon_fp=${fingerprint}`)
  return { vpnUrl, anonFingerprint: fingerprint }
}

function viteBin() {
  const win = process.platform === 'win32'
  const candidate = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (existsSync(candidate)) return { cmd: process.execPath, argsPrefix: [candidate] }
  return {
    cmd: win ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe') : 'npx',
    argsPrefix: win ? ['/c', 'npx', 'vite'] : ['vite'],
  }
}

function runVite(viteArgs, opts = {}) {
  const { cmd, argsPrefix } = viteBin()
  const args = [...argsPrefix, ...viteArgs]
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: ROOT,
      env: { ...process.env, ...opts.env },
      stdio: opts.stdio || 'inherit',
      windowsHide: true,
      shell: false,
    })
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`vite ${viteArgs.join(' ')} exited ${code}`))
    })
  })
}

function gitHead() {
  try {
    return execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

async function ensureBuild(force = false) {
  const indexPath = join(ROOT, 'dist-vpn', 'index.html')
  const stampPath = join(RUNTIME_ROOT, 'dist-vpn.stamp.json')
  const head = gitHead()
  let need = force || !existsSync(indexPath)
  if (!need && existsSync(stampPath)) {
    try {
      const stamp = JSON.parse(readFileSync(stampPath, 'utf8'))
      if (
        stamp.magicDns !== MAGIC_DNS ||
        stamp.head !== head ||
        stamp.publicOrigin !== PUBLIC_VPN_ORIGIN
      ) {
        need = true
      }
    } catch {
      need = true
    }
  } else if (!existsSync(stampPath)) {
    need = true
  }
  if (!need) {
    log('dist-vpn reuse OK')
    return
  }
  log(`Building dist-vpn (mode=vpn) publicOrigin=${PUBLIC_VPN_ORIGIN}...`)
  await runVite(['build', '--config', 'vite.vpn.config.js', '--mode', 'vpn'], {
    env: {
      PP_VPN_MAGICDNS: MAGIC_DNS,
      PP_VPN_TAILSCALE_IP: TAILSCALE_IP,
      PP_VPN_PORT: String(VPN_PORT),
      PP_VPN_PUBLIC_ORIGIN: PUBLIC_VPN_ORIGIN,
      PP_VPN_API_TARGET: API_ORIGIN,
    },
  })
  writeFileSync(
    stampPath,
    JSON.stringify(
      {
        magicDns: MAGIC_DNS,
        head,
        publicOrigin: PUBLIC_VPN_ORIGIN,
        builtAt: new Date().toISOString(),
      },
      null,
      2
    )
  )
  log('dist-vpn build OK')
}

async function main() {
  const cmd = process.argv[2] || 'start'
  mkdirSync(RUNTIME_ROOT, { recursive: true })

  if (cmd === 'status') {
    const state = existsSync(STATE_PATH) ? JSON.parse(readFileSync(STATE_PATH, 'utf8')) : null
    let health = null
    try {
      health = await httpGet(`http://127.0.0.1:${VPN_PORT}/`)
    } catch (e) {
      health = { error: e.message }
    }
    console.log(JSON.stringify({ state, health, lock: existsSync(LOCK_PATH), pidFile: existsSync(PID_PATH) }, null, 2))
    return
  }

  if (cmd === 'stop') {
    if (existsSync(PID_PATH)) {
      const pid = Number(readFileSync(PID_PATH, 'utf8').trim())
      if (pid) {
        try {
          process.kill(pid)
          log(`Stopped pid=${pid}`)
        } catch (e) {
          log(`Stop failed: ${e.message}`)
        }
      }
    }
    releaseLock()
    return
  }

  if (cmd !== 'start') {
    throw new Error(`Unknown command: ${cmd}`)
  }

  if (process.env.COMPUTERNAME && process.env.COMPUTERNAME.toUpperCase() !== 'SRV-PRIME') {
    log(`WARN host=${process.env.COMPUTERNAME} expected SRV-PRIME`)
  }

  acquireLock()
  process.on('exit', releaseLock)
  process.on('SIGINT', () => {
    releaseLock()
    process.exit(0)
  })
  process.on('SIGTERM', () => {
    releaseLock()
    process.exit(0)
  })

  const okApi = await waitForApi()
  if (!okApi) throw new Error('DEV_API_54421_UNAVAILABLE')

  const prepared = prepareVpnEnv()
  await ensureBuild(process.env.PP_VPN_FORCE_BUILD === '1')

  writeFileSync(
    STATE_PATH,
    JSON.stringify(
      {
        run: 'PP-DEV-REMOTE-ACCESS-01',
        magicDns: MAGIC_DNS,
        tailscaleIp: TAILSCALE_IP,
        port: VPN_PORT,
        bind: '127.0.0.1',
        api: API_ORIGIN,
        vpnUrl: prepared.vpnUrl,
        publicOrigin: PUBLIC_VPN_ORIGIN,
        anonFingerprint: prepared.anonFingerprint,
        pid: process.pid,
        startedAt: new Date().toISOString(),
      },
      null,
      2
    )
  )

  log(`Starting vite preview on 127.0.0.1:${VPN_PORT}`)
  const viteLaunch = viteBin()
  const child = spawn(
    viteLaunch.cmd,
    [
      ...viteLaunch.argsPrefix,
      'preview',
      '--config',
      'vite.vpn.config.js',
      '--mode',
      'vpn',
      '--host',
      '127.0.0.1',
      '--port',
      String(VPN_PORT),
    ],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        PP_VPN_MAGICDNS: MAGIC_DNS,
        PP_VPN_TAILSCALE_IP: TAILSCALE_IP,
        PP_VPN_PORT: String(VPN_PORT),
        PP_VPN_PUBLIC_ORIGIN: PUBLIC_VPN_ORIGIN,
        PP_VPN_API_TARGET: API_ORIGIN,
      },
      stdio: 'inherit',
      windowsHide: true,
      shell: false,
    }
  )
  writeFileSync(PID_PATH, String(child.pid || process.pid))
  child.on('exit', (code) => {
    log(`vite preview exited code=${code}`)
    releaseLock()
    process.exit(code || 0)
  })
}

main().catch((e) => {
  log(`FATAL ${e.message}`)
  releaseLock()
  process.exit(1)
})
