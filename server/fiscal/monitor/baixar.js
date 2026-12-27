// Baixa uma página pública por HTTPS seguindo redirecionamentos COM cookies
// (o portal da NF-e redireciona até aceitar o cookie de sessão). A verificação
// do certificado do servidor nunca é desligada.

import { request } from "node:https";
import { cadeiaDosPortais } from "./cadeiaPortais.js";

const LIMITE = 2 * 1024 * 1024;

export async function baixarPagina(url, { timeoutMs = 12000, maxSaltos = 6, aceita = "text/html", limite = LIMITE } = {}) {
  const cookies = new Map();
  const host = new URL(url).hostname;
  const ca = cadeiaDosPortais();
  let atual = url;
  for (let salto = 0; salto <= maxSaltos; salto += 1) {
    const r = await umaVez(atual, { cookies, timeoutMs, ca, aceita, limite });
    if (!r.redireciona) return r.corpo;
    const destino = new URL(r.redireciona, atual);
    if (destino.protocol !== "https:" || destino.hostname !== host) throw new Error("Redirecionamento para fora do portal.");
    atual = destino.href;
  }
  throw new Error("Redirecionamentos demais.");
}

function umaVez(url, { cookies, timeoutMs, ca, aceita, limite }) {
  return new Promise((resolve, reject) => {
    const headers = { "user-agent": "Mozilla/5.0 (monitor de disponibilidade SEFAZ)", accept: aceita };
    if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const req = request(url, { headers, ca }, (res) => {
      for (const c of res.headers["set-cookie"] || []) {
        const m = /^([^=;]+)=([^;]*)/.exec(c);
        if (m) cookies.set(m[1], m[2]);
      }
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        clearTimeout(prazo);
        return resolve({ redireciona: res.headers.location });
      }
      if (res.statusCode !== 200) { res.resume(); clearTimeout(prazo); return reject(new Error(`HTTP ${res.statusCode}`)); }
      let corpo = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { corpo += d; if (corpo.length > limite) req.destroy(new Error("Página grande demais.")); });
      res.on("end", () => { clearTimeout(prazo); resolve({ corpo }); });
    });
    // Prazo total (não só de inatividade): o coletor roda dentro de uma função com tempo limitado.
    const prazo = setTimeout(() => req.destroy(new Error("Tempo esgotado.")), timeoutMs);
    req.on("error", (e) => { clearTimeout(prazo); reject(e); });
    req.end();
  });
}
