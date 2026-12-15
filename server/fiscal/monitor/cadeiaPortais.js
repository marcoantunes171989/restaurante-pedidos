// Autoridades usadas SÓ para ler as páginas públicas do monitor.
// O portal nacional da NF-e usa a hierarquia nova do Let's Encrypt e não
// envia a intermediária "Root YR". Aqui entra a versão assinada pela ISRG
// Root X1 (já confiável no Node), baixada de
// https://letsencrypt.org/certs/gen-y/root-yr-by-x1.pem em 15/12/2026.
// Não cria autoridade nova e não é usada na emissão de notas.

import { readFileSync } from "node:fs";
import { X509Certificate } from "node:crypto";
import { cadeiaConfiavelSefaz } from "../sefaz/cadeiaIcp.js";

export const FINGERPRINT_ROOT_YR = "07:26:39:D0:B1:40:D5:BF:FA:E1:6A:D9:C3:F6:CC:60:86:04:06:21:F5:1E:E6:1A:6D:46:A8:91:5C:07:CF:76";

let cache = null;

export function intermediariaRootYr() {
  if (cache) return cache;
  const pem = readFileSync(new URL("../sefaz/letsencrypt/root-yr-by-x1.pem", import.meta.url), "utf8");
  if (new X509Certificate(pem).fingerprint256 !== FINGERPRINT_ROOT_YR) {
    throw new Error("Certificado Root YR alterado ou corrompido (SHA-256 diferente do esperado).");
  }
  cache = pem;
  return pem;
}

export const cadeiaDosPortais = () => [...cadeiaConfiavelSefaz(), intermediariaRootYr()];
