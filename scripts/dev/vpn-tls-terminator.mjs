#!/usr/bin/env node
/**
 * PP-DEV-REMOTE-ACCESS-01 — Terminador HTTPS privado na interface Tailscale.
 * Motivo: Tailscale Serve/cert da conta não habilitados (bloqueio externo).
 * Escuta SOMENTE no IP Tailscale; encaminha para o gateway loopback 127.0.0.1:5291.
 * Sem Funnel. Sem bind em Ethernet/LAN.
 */
import {
  createServer as createHttpsServer,
} from 'node:https'
import http from 'node:http'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  openSync,
  closeSync,
  unlinkSync,
} from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import net from 'node:net'

const RUNTIME =
  process.env.PP_VPN_RUNTIME_DIR ||
  'C:\\PedidoPrime\\Preservacao\\pp-dev-remote-access-01\\runtime'
const CERT_DIR = join(RUNTIME, 'certs')
const CERT_PATH = join(CERT_DIR, 'pp-vpn-dev.crt')
const KEY_PATH = join(CERT_DIR, 'pp-vpn-dev.key')
const LOCK_PATH = join(RUNTIME, 'vpn-tls.lock')
const PID_PATH = join(RUNTIME, 'vpn-tls.pid')
const LOG_PATH = join(RUNTIME, 'vpn-tls.log')

const LISTEN_HOST = process.env.PP_VPN_TLS_HOST || '100.113.39.90'
const LISTEN_PORT = Number(process.env.PP_VPN_TLS_PORT || 5292)
const TARGET_HOST = '127.0.0.1'
const TARGET_PORT = Number(process.env.PP_VPN_PORT || 5291)
const MAGIC_DNS = process.env.PP_VPN_MAGICDNS || 'srv-prime.tail88c79f.ts.net'

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`
  console.log(line)
  try {
    mkdirSync(RUNTIME, { recursive: true })
    writeFileSync(LOG_PATH, line + '\n', { flag: 'a' })
  } catch {
    /* ignore */
  }
}

function ensureCert() {
  mkdirSync(CERT_DIR, { recursive: true })
  if (existsSync(CERT_PATH) && existsSync(KEY_PATH)) {
    log(`Reusing existing self-signed cert at ${CERT_PATH}`)
    return {
      cert: readFileSync(CERT_PATH),
      key: readFileSync(KEY_PATH),
    }
  }
  // Gera via openssl se existir; senão usa node -e com crypto (selfsigned minimal via openssl-free approach)
  const openssl = spawnSync('openssl', ['version'], { encoding: 'utf8' })
  if (openssl.status === 0) {
    const args = [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-sha256',
      '-days',
      '825',
      '-nodes',
      '-keyout',
      KEY_PATH,
      '-out',
      CERT_PATH,
      '-subj',
      `/CN=${MAGIC_DNS}`,
      '-addext',
      `subjectAltName=DNS:${MAGIC_DNS},DNS:srv-prime,IP:${LISTEN_HOST},IP:127.0.0.1`,
    ]
    const r = spawnSync('openssl', args, { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`openssl cert failed: ${r.stderr || r.stdout}`)
    log('Generated cert via openssl')
  } else {
    // Fallback: node script embedded
    const gen = `
const { generateKeyPairSync, createSign, X509Certificate } = require('crypto');
const fs = require('fs');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const forgeUnavailable = true;
// Minimal self-signed using node 22+ crypto X509? Not available for creation.
// Use child process with powershell .NET instead — handled by caller.
console.log('NO_OPENSSL');
process.exit(2);
`
    writeFileSync(join(CERT_DIR, '_gen_hint.js'), gen)
    throw new Error('OPENSSL_MISSING_USE_DOTNET')
  }
  return {
    cert: readFileSync(CERT_PATH),
    key: readFileSync(KEY_PATH),
  }
}

function acquireLock() {
  mkdirSync(RUNTIME, { recursive: true })
  if (existsSync(LOCK_PATH)) {
    try {
      const prev = JSON.parse(readFileSync(LOCK_PATH, 'utf8'))
      if (prev.pid) {
        try {
          process.kill(prev.pid, 0)
          throw new Error(`DUPLICATE_TLS pid=${prev.pid}`)
        } catch (e) {
          if (String(e.message).startsWith('DUPLICATE_TLS')) throw e
        }
      }
    } catch (e) {
      if (String(e.message).startsWith('DUPLICATE_TLS')) throw e
    }
  }
  const fd = openSync(LOCK_PATH, 'w')
  writeFileSync(LOCK_PATH, JSON.stringify({ pid: process.pid, listen: `${LISTEN_HOST}:${LISTEN_PORT}` }))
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

function proxyHttp(req, res) {
  const headers = { ...req.headers, host: `${TARGET_HOST}:${TARGET_PORT}` }
  const pReq = http.request(
    {
      hostname: TARGET_HOST,
      port: TARGET_PORT,
      path: req.url,
      method: req.method,
      headers,
    },
    (pRes) => {
      res.writeHead(pRes.statusCode || 502, pRes.headers)
      pRes.pipe(res)
    }
  )
  pReq.on('error', (err) => {
    res.writeHead(502, { 'content-type': 'text/plain' })
    res.end(`Bad gateway: ${err.message}`)
  })
  req.pipe(pReq)
}

function proxyUpgrade(req, socket, head) {
  const headers = [
    `${req.method} ${req.url} HTTP/${req.httpVersion}`,
    ...Object.entries(req.headers).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`),
    '',
    '',
  ].join('\r\n')
  const upstream = net.connect(TARGET_PORT, TARGET_HOST, () => {
    upstream.write(headers)
    if (head && head.length) upstream.write(head)
    socket.pipe(upstream)
    upstream.pipe(socket)
  })
  upstream.on('error', () => socket.destroy())
  socket.on('error', () => upstream.destroy())
}

async function main() {
  const cmd = process.argv[2] || 'start'
  if (cmd === 'stop') {
    if (existsSync(PID_PATH)) {
      const pid = Number(readFileSync(PID_PATH, 'utf8').trim())
      try {
        process.kill(pid)
      } catch {
        /* ignore */
      }
    }
    releaseLock()
    return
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

  let tls
  try {
    tls = ensureCert()
  } catch (e) {
    if (e.message === 'OPENSSL_MISSING_USE_DOTNET') {
      log('Delegating cert generation to PowerShell helper marker')
      writeFileSync(join(CERT_DIR, 'NEED_DOTNET_CERT'), '1')
      throw e
    }
    throw e
  }

  const server = createHttpsServer(tls, proxyHttp)
  server.on('upgrade', proxyUpgrade)
  server.listen(LISTEN_PORT, LISTEN_HOST, () => {
    log(`HTTPS private listening on https://${LISTEN_HOST}:${LISTEN_PORT}/ (SNI ${MAGIC_DNS})`)
  })
  server.on('error', (err) => {
    log(`LISTEN_ERROR ${err.message}`)
    releaseLock()
    process.exit(1)
  })
}

main().catch((e) => {
  log(`FATAL ${e.message}`)
  releaseLock()
  process.exit(1)
})
