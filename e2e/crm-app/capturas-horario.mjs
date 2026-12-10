// Captura o painel de horário de atendimento (CRM passivo) em três tamanhos — uso manual.
import { chromium } from "playwright";
const saida = process.argv[2];
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [nome, [w, h]] of Object.entries({ celular: [390, 844], desktop: [1440, 900] })) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:5199/?aba=passivo");
  await p.waitForSelector('[data-testid="crm-passivo"]');
  await p.getByRole("button", { name: /Horário/ }).click();
  await p.waitForSelector('[data-testid="painel-horario"]');
  await p.screenshot({ path: `${saida}/horario-${nome}.png`, fullPage: true });
  if (nome === "desktop") await p.screenshot({ path: `${saida}/horario-desktop-tela.png` });
  await p.close();
}
await b.close();
