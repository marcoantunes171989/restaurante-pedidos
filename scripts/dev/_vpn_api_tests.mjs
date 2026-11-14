import fs from 'fs'
import https from 'https'
import http from 'http'

function parseEnv(p) {
  const o = {}
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i > 0) o[t.slice(0, i)] = t.slice(i + 1)
  }
  return o
}

function req(url, opts = {}) {
  return new Promise((resolve) => {
    const u = new URL(url)
    const lib = url.startsWith('https') ? https : http
    const r = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (url.startsWith('https') ? 443 : 80),
        path: u.pathname + u.search,
        method: opts.method || 'GET',
        headers: opts.headers || {},
        // Serve Tailscale usa cert confiável; não desabilitar TLS aqui.
        rejectUnauthorized: opts.rejectUnauthorized !== false,
      },
      (res) => {
        let d = ''
        res.on('data', (c) => (d += c))
        res.on('end', () => resolve({ status: res.statusCode, body: d, headers: res.headers }))
      }
    )
    r.on('error', (e) => resolve({ error: e.message }))
    if (opts.body) r.write(opts.body)
    r.end()
  })
}

const env = parseEnv('.env.local')
const anon = env.VITE_SUPABASE_ANON_KEY
const base = process.env.PP_VPN_PUBLIC_ORIGIN || 'https://srv-prime.tail88c79f.ts.net:8443'
const results = {}
results.auth_health = await req(base + '/auth/v1/health')
results.rest_anon = await req(base + '/rest/v1/tab_lojas?select=id&limit=1', {
  headers: { apikey: anon, Authorization: 'Bearer ' + anon },
})
results.rest_no_jwt = await req(base + '/rest/v1/tab_lojas?select=id&limit=1', {
  headers: { apikey: anon },
})
results.rest_bad_jwt = await req(base + '/rest/v1/tab_lojas?select=id&limit=1', {
  headers: { apikey: anon, Authorization: 'Bearer invalid.token.here' },
})
results.auth_bad_login = await req(base + '/auth/v1/token?grant_type=password', {
  method: 'POST',
  headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'nobody@invalid.local', password: 'definitely-wrong' }),
})
results.realtime = await new Promise((resolve) => {
  const u = new URL(base + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + encodeURIComponent(anon))
  const r = https.request({
    hostname: u.hostname,
    port: u.port || 443,
    path: u.pathname + u.search,
    method: 'GET',
    rejectUnauthorized: true,
    headers: {
      Connection: 'Upgrade',
      Upgrade: 'websocket',
      'Sec-WebSocket-Version': '13',
      'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
    },
  })
  r.on('upgrade', () => resolve({ upgraded: true }))
  r.on('response', (res) => resolve({ upgraded: false, status: res.statusCode }))
  r.on('error', (e) => resolve({ error: e.message }))
  r.end()
})
results.functions_probe = await req(base + '/functions/v1/', {
  headers: { apikey: anon, Authorization: 'Bearer ' + anon },
})
const asset = fs.readdirSync('dist-vpn/assets').find((x) => x.startsWith('index-') && x.endsWith('.js'))
const bundle = fs.readFileSync('dist-vpn/assets/' + asset, 'utf8')
const summary = {
  base,
  auth_health: results.auth_health.status || results.auth_health.error,
  rest_anon_status: results.rest_anon.status || results.rest_anon.error,
  rest_anon_body_len: (results.rest_anon.body || '').length,
  rest_no_jwt: results.rest_no_jwt.status || results.rest_no_jwt.error,
  rest_bad_jwt: results.rest_bad_jwt.status || results.rest_bad_jwt.error,
  auth_bad_login: results.auth_bad_login.status || results.auth_bad_login.error,
  realtime: results.realtime,
  functions_probe: results.functions_probe.status || results.functions_probe.error,
  magic_baked_8443: bundle.includes('srv-prime.tail88c79f.ts.net:8443'),
  magic_baked_5292: bundle.includes('srv-prime.tail88c79f.ts.net:5292'),
  loopback_api_as_createclient:
    /createClient\(\s*["']http:\/\/127\.0\.0\.1:54421["']/.test(bundle) ||
    /createClient\(\s*["']http:\/\/localhost:54421["']/.test(bundle),
  hml54321_in_bundle: bundle.includes('zzixvyspwszewhxzusot') || /:54321/.test(bundle),
  prod_ref_in_bundle: bundle.includes('rwnzggjxhxnfrhstbxkm'),
}
console.log(JSON.stringify(summary, null, 2))
