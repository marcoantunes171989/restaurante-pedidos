// @vitest-environment jsdom
// Janela de PIN do supervisor: habilitação do botão, envio do PIN, erro e estado de processamento.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi, afterEach } from "vitest";
import PdvSenhaSupervisor from "./PdvSenhaSupervisor";

// Sinaliza ao React que estes testes usam act().
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---------------------------------------------------------------- Auxiliares de montagem
let raiz = null;
let contenedor = null;

async function montarJanela(propriedades) {
  contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  raiz = createRoot(contenedor);
  await act(async () => raiz.render(<PdvSenhaSupervisor onFechar={() => {}} {...propriedades} />));
}

afterEach(() => {
  act(() => raiz?.unmount());
  contenedor?.remove();
  raiz = null;
  contenedor = null;
});

const porTestId = (id) => contenedor.querySelector(`[data-testid="${id}"]`);
const botaoConfirmar = () => porTestId("senha-supervisor-confirmar");

// Escreve no campo de PIN do jeito que o React percebe (setter nativo + evento input).
async function digitarPin(valor) {
  const campo = contenedor.querySelector('input[aria-label="PIN do supervisor"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("janela de PIN do supervisor", () => {
  it("o botão confirmar fica desabilitado com PIN curto e habilita a partir de 4 dígitos (até 8)", async () => {
    await montarJanela({});
    expect(botaoConfirmar().disabled).toBe(true);
    await digitarPin("123");
    expect(botaoConfirmar().disabled).toBe(true);
    await digitarPin("1234");
    expect(botaoConfirmar().disabled).toBe(false);
  });

  it("ao confirmar entrega o PIN digitado para onConfirmar", async () => {
    const aoConfirmar = vi.fn();
    await montarJanela({ onConfirmar: aoConfirmar });
    await digitarPin("5678");
    await act(async () => botaoConfirmar().click());
    expect(aoConfirmar).toHaveBeenCalledWith("5678");
  });

  it("exibe a mensagem de erro recebida por propriedade", async () => {
    await montarJanela({ erro: "PIN incorreto." });
    expect(porTestId("senha-supervisor-erro").textContent).toContain("PIN incorreto.");
  });

  it("durante o processamento o botão segue desabilitado mesmo com PIN válido", async () => {
    await montarJanela({ processando: true });
    await digitarPin("1234");
    expect(botaoConfirmar().disabled).toBe(true);
  });
});
