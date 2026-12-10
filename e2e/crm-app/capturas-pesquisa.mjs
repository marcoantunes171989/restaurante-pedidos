// Captura a seção de satisfação e o painel da pesquisa (CRM passivo) — uso manual.
import { chromium } from "playwright";
const saida = process.argv[2];
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [nome, [w, h]] of Object.entries({ celular: [390, 844], desktop: [1440, 900] })) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:5199/?aba=passivo");
  await p.waitForSelector('[data-testid="secao-satisfacao"]');
  await p.locator('[data-testid="secao-satisfacao"]').scrollIntoViewIfNeeded();
  await p.locator('[data-testid="secao-satisfacao"]').screenshot({ path: `${saida}/satisfacao-${nome}.png` });
  await p.getByRole("button", { name: /Pesquisa/ }).click();
  await p.locator('[data-testid="painel-pesquisa"]').screenshot({ path: `${saida}/pesquisa-painel-${nome}.png` });
  await p.close();
}
await b.close();
