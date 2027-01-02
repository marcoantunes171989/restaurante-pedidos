// @vitest-environment jsdom
// Achados da revisão do recebimento: toque duplo em botão que surge ou muda de ação, e troco sem valor a receber.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotaoGuardado } from "../../components/caixa/ui.jsx";
import PdvPagamentoParcial from "./PdvPagamentoParcial";
import PdvReceberDividido from "./PdvReceberDividido";
import PdvReceberPagamento from "./PdvReceberPagamento";
import PdvTelaRecebimento from "./PdvTelaRecebimento";
import PdvVendaConcluida from "./PdvVendaConcluida";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el, agora;

beforeEach(() => { agora = 1000; vi.spyOn(performance, "now").mockImplementation(() => agora); });
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; vi.restoreAllMocks(); });

const montar = async (elemento) => {
  if (!root) { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); }
  await act(async () => root.render(elemento));
};
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const botaoCom = (texto) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
/** Clique de mouse ou toque (tem contagem); o do teclado chega com detail 0. */
const tocar = (alvo) => act(async () => { alvo.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
const teclar = (alvo) => act(async () => { alvo.click(); });
const digitar = (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("guarda contra toque duplo", () => {
  it("ignora o toque no botão recém-surgido ou que mudou de ação; o teclado responde na hora", async () => {
    const onClick = vi.fn();
    await montar(<BotaoGuardado acao={1} onClick={onClick}>Ok</BotaoGuardado>);
    const botao = botaoCom("Ok");
    await tocar(botao);
    expect(onClick).not.toHaveBeenCalled();
    await teclar(botao);
    expect(onClick).toHaveBeenCalledTimes(1);
    agora += 600;
    await tocar(botao);
    expect(onClick).toHaveBeenCalledTimes(2);
    await montar(<BotaoGuardado acao={2} onClick={onClick}>Ok</BotaoGuardado>);
    await tocar(botao);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("Finalizar não aceita o toque que sobrou do Lançar", async () => {
    const onFinalizar = vi.fn();
    const tela = (restante) => <PdvReceberPagamento totalCobrar={50} recebido={50 - restante} restante={restante} onFinalizar={onFinalizar} />;
    await montar(tela(50));
    agora += 5000;
    await montar(tela(0));
    await tocar(q("receber-pagamento-finalizar"));
    expect(onFinalizar).not.toHaveBeenCalled();
    agora += 600;
    await tocar(q("receber-pagamento-finalizar"));
    expect(onFinalizar).toHaveBeenCalledTimes(1);
  });

  it("com uma janela por cima, o Esc não volta o recebimento: passa para o teclado do caixa", async () => {
    const onVoltar = vi.fn();
    const naJanela = vi.fn();
    window.addEventListener("keydown", naJanela);
    const esc = () => act(async () => { botaoCom("Voltar").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await montar(<PdvReceberPagamento totalCobrar={50} restante={50} coberta onVoltar={onVoltar} />);
    await esc();
    expect(onVoltar).not.toHaveBeenCalled();
    expect(naJanela).toHaveBeenCalledTimes(1);
    await montar(<PdvReceberPagamento totalCobrar={50} restante={50} onVoltar={onVoltar} />);
    await esc();
    expect(onVoltar).toHaveBeenCalledTimes(1);
    expect(naJanela).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", naJanela);
  });

  it("Finalizar rearma a guarda quando a janela de cima fecha; o teclado segue na hora", async () => {
    const onFinalizar = vi.fn();
    const tela = (coberta) => <PdvReceberPagamento totalCobrar={50} recebido={50} restante={0} coberta={coberta} onFinalizar={onFinalizar} />;
    await montar(tela(true));
    agora += 5000;
    await montar(tela(false));
    await tocar(q("receber-pagamento-finalizar"));
    expect(onFinalizar).not.toHaveBeenCalled();
    await teclar(q("receber-pagamento-finalizar"));
    expect(onFinalizar).toHaveBeenCalledTimes(1);
    agora += 600;
    await tocar(q("receber-pagamento-finalizar"));
    expect(onFinalizar).toHaveBeenCalledTimes(2);
  });

  it("Concluir venda não aceita toque logo que o passo Fechar aparece", async () => {
    const onConcluir = vi.fn();
    await montar(<PdvTelaRecebimento passo={2} onPasso={() => {}} podeFechar onConcluir={onConcluir} fechar={{}} />);
    await tocar(q("btn-concluir-venda"));
    expect(onConcluir).not.toHaveBeenCalled();
    agora += 600;
    await tocar(q("btn-concluir-venda"));
    expect(onConcluir).toHaveBeenCalledTimes(1);
  });

  it("a venda concluída não fecha nem imprime com o toque que sobrou", async () => {
    const aoVoltar = vi.fn();
    const aoImprimir = vi.fn();
    await montar(<PdvVendaConcluida venda={{ mesa: "Mesa 1", total: 10 }} aoVoltar={aoVoltar} aoImprimir={aoImprimir} />);
    for (const texto of ["voltar ao PDV", "Sim, imprimir", "Cupom simplificado"]) await tocar(botaoCom(texto));
    expect(aoVoltar).not.toHaveBeenCalled();
    expect(aoImprimir).not.toHaveBeenCalled();
    agora += 600;
    await tocar(botaoCom("voltar ao PDV"));
    expect(aoVoltar).toHaveBeenCalledTimes(1);
  });

  it("clique duplo em partes iguais lança uma parte só", async () => {
    const lancados = [];
    function Conta() {
      const [pagamentos, setPagamentos] = useState([]);
      return (
        <PdvReceberDividido total={100} recebido={pagamentos.reduce((s, p) => s + p.valor, 0)} pagamentos={pagamentos} formasPagamento={[{ id: 1, nome: "PIX" }]}
          onLancarPagamento={(p) => { lancados.push(p); setPagamentos((atual) => [...atual, { ...p, id: atual.length + 1 }]); }} />
      );
    }
    await montar(<Conta />);
    agora += 600;
    await tocar(q("dividir-lancar"));
    await tocar(q("dividir-lancar"));
    expect(lancados).toHaveLength(1);
    agora += 600;
    await tocar(q("dividir-lancar"));
    expect(lancados.map((p) => p.parte)).toEqual([1, 2]);
  });
});

describe("forma de pagamento à vista", () => {
  const OITO = ["Dinheiro", "PIX", "Crédito", "Débito", "Vale-refeição", "Vale-alimentação", "Cheque", "Convênio"].map((nome, i) => ({ id: i + 1, nome }));
  const texto = (alvo) => alvo.textContent.replace(/\s+/g, " ");

  it("a divisão mostra todas as formas e o botão diz em qual vai lançar", async () => {
    const onLancarPagamento = vi.fn();
    await montar(<PdvReceberDividido total={100} formasPagamento={OITO} onLancarPagamento={onLancarPagamento} />);
    const grupo = el.querySelector('[aria-label="Forma de pagamento"]');
    expect([...grupo.querySelectorAll("button")].map((b) => b.textContent)).toEqual(OITO.map((f) => f.nome));
    expect(texto(q("dividir-lancar"))).toBe("Lançar pagamento · R$ 25,00 em Dinheiro");
    await teclar(botaoCom("Cheque"));
    expect(texto(q("dividir-lancar"))).toBe("Lançar pagamento · R$ 25,00 em Cheque");
    await teclar(q("dividir-lancar"));
    expect(onLancarPagamento).toHaveBeenCalledWith(expect.objectContaining({ forma: "Cheque", formaId: 7, valor: 25 }));
  });

  it("o pagamento parcial também diz a forma no botão", async () => {
    await montar(<PdvPagamentoParcial demonstrativo={{ abertos: [], totalPago: 0 }} total={50} restante={50} formasPagamento={OITO} onFechar={() => {}} />);
    await teclar(botaoCom("PIX"));
    await digitar(q("parcial-valor"), "30,00");
    expect(texto(q("parcial-confirmar"))).toBe("Receber R$ 30,00 em PIX · fica em aberto R$ 20,00");
  });
});

describe("troco", () => {
  const FORMAS = [{ id: 1, nome: "Dinheiro" }, { id: 2, nome: "PIX" }];

  it("quitada, o troco continua na tela mesmo com forma que não dá troco marcada", async () => {
    await montar(<PdvReceberPagamento totalCobrar={50} recebido={60} restante={0} troco={10} permiteTroco={false} />);
    expect(el.textContent).toContain("Troco a devolver");
  });

  it("divisão: é calculado sobre o que será lançado, e não sobre a parte inteira", async () => {
    // Parte de R$ 25, mas só faltam R$ 10: entregando R$ 50 voltam R$ 40.
    await montar(<PdvReceberDividido total={100} recebido={90} formasPagamento={FORMAS} />);
    await teclar(botaoCom("R$ 50"));
    expect(q("dividir-troco").textContent.replace(/\s/g, " ")).toContain("R$ 40,00");
    await teclar(botaoCom("PIX"));
    expect(q("dividir-troco")).toBeNull();
  });

  it("divisão sem valor a receber não mostra a cédula como troco", async () => {
    await montar(<PdvReceberDividido total={100} formasPagamento={FORMAS} />);
    await teclar(botaoCom("Por itens"));
    await teclar(botaoCom("R$ 100"));
    expect(q("dividir-troco")).toBeNull();
  });

  it("pagamento parcial sem valor a receber não mostra a cédula como troco", async () => {
    await montar(<PdvPagamentoParcial demonstrativo={{ abertos: [], totalPago: 0 }} total={50} restante={50} formasPagamento={FORMAS} onFechar={() => {}} />);
    await teclar(botaoCom("Dinheiro"));
    await digitar(q("parcial-recebido"), "100,00");
    expect(q("parcial-troco")).toBeNull();
    await digitar(q("parcial-valor"), "30,00");
    expect(q("parcial-troco").textContent.replace(/\s/g, " ")).toContain("R$ 70,00");
  });
});
