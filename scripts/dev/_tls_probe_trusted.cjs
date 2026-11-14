/**
 * Probe HTTPS com validação de cadeia (rejectUnauthorized=true).
 * Exit 0 = HTTP 200 + TLS confiável; 1 = rede/TLS; 2 = status != 200; 3 = uso.
 */
const https = require('https')
const url = process.argv[2]
if (!url || !url.startsWith('https://')) {
  console.error('usage: _tls_probe_trusted.cjs <https-url>')
  process.exit(3)
}
const req = https.request(url, { rejectUnauthorized: true }, (res) => {
  process.exit(res.statusCode === 200 ? 0 : 2)
})
req.on('error', (e) => {
  console.error(String(e && e.message ? e.message : e))
  process.exit(1)
})
req.setTimeout(8000, () => {
  req.destroy()
  process.exit(1)
})
req.end()
