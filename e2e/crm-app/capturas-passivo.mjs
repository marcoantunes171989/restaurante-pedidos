// Captura a aba CRM Passivo em celular, tablet e computador — uso manual.
import { chromium } from "playwright";
const saida = process.argv[2];
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [nome, [w, h]] of Object.entries({ celular: [390, 844], tablet: [820, 1180], desktop: [1440, 900] })) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:5199/?aba=passivo");
  await p.waitForSelector('[data-testid="crm-passivo"]');
  await p.screenshot({ path: `${saida}/passivo-${nome}.png`, fullPage: nome !== "desktop" });
  if (nome === "desktop") {
    await p.locator('ul[aria-label="Conversas"] li button').first().click();
    await p.screenshot({ path: `${saida}/passivo-desktop-painel.png` });
    await p.screenshot({ path: `${saida}/passivo-desktop-analise.png`, fullPage: true });
  }
  await p.close();
}
await b.close();
