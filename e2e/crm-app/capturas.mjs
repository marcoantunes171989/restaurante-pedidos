// Tira capturas da prévia do CRM em celular, tablet e computador (uso manual, não é teste).
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const saida = process.argv[2];
mkdirSync(saida, { recursive: true });
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const tamanhos = { celular: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
for (const [nome, [w, h]] of Object.entries(tamanhos)) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:5199/");
  await p.waitForSelector('[data-testid="crm-whatsapp"]');
  await p.screenshot({ path: `${saida}/${nome}-loja.png`, fullPage: false });
  await p.close();
}
await b.close();
