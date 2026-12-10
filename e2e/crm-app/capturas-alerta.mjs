// Captura o Atendimento com alerta de espera + notas internas, e o painel do CRM passivo com notas — uso manual.
import { chromium } from "playwright";
const saida = process.argv[2];
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [nome, [w, h]] of Object.entries({ celular: [390, 844], desktop: [1440, 900] })) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:5199/?tela=atendimento");
  await p.waitForSelector('[data-testid="alerta-espera"]');
  await p.screenshot({ path: `${saida}/alerta-${nome}.png` });
  if (nome === "desktop") {
    await p.locator('section[aria-label="Conversas"] ul li button').first().click();
    await p.waitForSelector('[data-testid="notas-internas"]');
    await p.screenshot({ path: `${saida}/alerta-desktop-notas.png` });
  }
  await p.close();
}
await b.close();
