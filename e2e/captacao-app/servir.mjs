// Constrói a prévia da Captação ativa (e2e/captacao-app) a partir do worktree e serve na porta 5198.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, join, extname } from "node:path";
process.env.VITE_SUPABASE_URL = "https://pedido-prime-preview.invalid"; // prévia sem banco: o cliente só precisa de uma URL válida
process.env.VITE_SUPABASE_ANON_KEY = "preview-anon-key";
const raiz = "C:/PedidoPrime/Codigo/pp-captacao-cnpj";
const saida = "C:/Users/ADMINI~1/AppData/Local/Temp/claude/s/920286962254/scratchpad/captacao-dist";
await build({ root: resolve(raiz, "e2e/captacao-app"), configFile: false, logLevel: "error", plugins: [react()], build: { outDir: saida, emptyOutDir: true } });
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
createServer(async (req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  try { const f = join(saida, p === "/" ? "index.html" : p); const dados = await readFile(f); res.writeHead(200, { "content-type": tipos[extname(f)] || "application/octet-stream" }); res.end(dados); }
  catch { res.writeHead(404); res.end("nao encontrado"); }
}).listen(5198, () => console.log("prévia da Captação ativa em http://localhost:5198"));
