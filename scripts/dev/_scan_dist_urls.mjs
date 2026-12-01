import fs from 'node:fs'
const s = fs.readFileSync('dist/assets/index-Fjkm4ava.js', 'utf8')
for (const p of ['54421', '54321', '127.0.0.1', 'localhost', 'supabase.co', 'createClient', 'tail88c79f', 'pedidoprime']) {
  console.log(p, s.includes(p))
}
const m = s.match(/https?:\/\/[a-zA-Z0-9._:-]{5,100}/g) || []
console.log('urls', [...new Set(m)].slice(0, 40))
