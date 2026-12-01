const https = require('https')
const url = process.argv[2]
if (!url || !url.startsWith('https://')) {
  console.error('usage: _tls_probe.js <https-url>')
  process.exit(3)
}
const req = https.request(url, { rejectUnauthorized: false }, (res) => {
  process.exit(res.statusCode === 200 ? 0 : 2)
})
req.on('error', () => process.exit(1))
req.setTimeout(8000, () => {
  req.destroy()
  process.exit(1)
})
req.end()
