// Captura o painel do contato (gaveta no celular) — uso manual.
import { chromium } from "playwright";
const saida = process.argv[2];
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto("http://localhost:5199/?cap=ligada");
await p.waitForSelector('[data-testid="crm-whatsapp"]');
await p.getByRole("button", { name: /Captação Pedido Prime/ }).click();
await p.getByText("Burger Top").first().click();
await p.locator('[data-testid="crm-painel"]').last().waitFor();
await p.getByRole("button", { name: /Sugerir mensagem/ }).last().click();
await p.screenshot({ path: `${saida}/celular-painel.png` });
await b.close();
