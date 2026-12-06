// @vitest-environment jsdom
//
// Valida de ponta a ponta o que src/lib/fiscal/acbrEscPos.js avisa nunca ter
// sido testado: o protocolo de verdade do ACBrMonitor (TCP, ESCPOS.Metodo),
// com um pedido de cozinha real passando pelas MESMAS funções do app —
// htmlPedidoProducao (layout), htmlParaAcbrTexto + montarComandoAcbr
// (conversão e framing) — contra um emulador de impressora de 80mm
// (acbr-emulador-core.mjs) em vez de uma impressora física.
//
// Pedido do usuário, 06/12/2026: confirmar que a impressão automática da
// cozinha gera e manda o conteúdo certo antes de confiar no fluxo numa
// máquina com ACBrMonitor/impressora de verdade.
//
// O socket TCP é real, mas contra um emulador efêmero (porta 0) iniciado
// pelo próprio teste, em processo — nenhuma dependência externa, por isso
// roda normalmente dentro da suíte (`npm test`), sem exclusão especial.
import net from "node:net";
import { describe, it, expect } from "vitest";
import { iniciarEmuladorAcbr } from "./acbr-emulador-core.mjs";
import { htmlPedidoProducao } from "../../../src/pages/pdv/pdvCuponsTermicos.js";
import { htmlParaAcbrTexto, montarComandoAcbr } from "../../../src/lib/fiscal/acbrEscPos.js";

// Pedido de exemplo igual ao que EstacaoImpressaoAuto recebe da fila pendente
// (tab_impressoes_cozinha) quando dispara a impressão automática.
const pedidoCozinha = {
  lojaInfo: { nome: "Burger Station", endereco: "Av. Teste, 123 - Centro" },
  setor: "Cozinha",
  impressoraNome: "Epson TM-T20 · Cozinha",
  pedidoNumero: "4821",
  mesa: "Mesa 07",
  comanda: "CMD-07",
  atendimento: "Salão",
  garcom: "Marcos",
  entradaISO: new Date().toISOString(),
  prioridade: true,
  observacaoGeral: "Cliente com alergia a amendoim",
  itens: [
    { name: "X-Burger Duplo", quantity: 2, extraIngredients: ["Bacon extra"], removedIngredients: ["Cebola"], observation: "Bem passado" },
    { name: "Batata Frita Grande", quantity: 1 },
    { name: "Refrigerante Lata", quantity: 2, observation: "Bem gelado" },
  ],
};

function enviar(socket, texto) {
  return new Promise((resolve, reject) => {
    socket.write(texto, (err) => (err ? reject(err) : resolve()));
  });
}

describe("Impressão automática da cozinha (80mm) contra o emulador do ACBrMonitor", () => {
  it("manda SetPorta → Ativar → Imprimir pelo protocolo real e o papel simulado sai com o pedido certo", async () => {
    const eventos = [];
    const emulador = await iniciarEmuladorAcbr({ porta: 0, onEvento: (tipo, dados) => eventos.push({ tipo, dados }) });

    try {
      // Mesmo texto que imprimirViaAcbr() (src/lib/fiscal/acbrEscPos.js) geraria a partir
      // do HTML real do cupom de produção — nenhum layout/conteúdo reinventado aqui.
      const html = htmlPedidoProducao(pedidoCozinha);
      const texto = htmlParaAcbrTexto(html, { largura: 48 });
      expect(texto.trim()).not.toBe("");

      const socket = net.createConnection({ host: emulador.host, port: emulador.porta });
      await new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("error", reject);
      });

      await enviar(socket, montarComandoAcbr("SetPorta", pedidoCozinha.impressoraNome));
      await enviar(socket, montarComandoAcbr("Ativar"));
      await enviar(socket, montarComandoAcbr("Imprimir", `${texto}\n</corte_total>`));
      const encerrado = new Promise((resolve) => socket.once("close", resolve));
      socket.end();
      await encerrado; // só segue quando o emulador também viu a conexão encerrar

      const setPorta = eventos.find((e) => e.tipo === "set-porta");
      const ativar = eventos.find((e) => e.tipo === "ativar");
      const imprimir = eventos.find((e) => e.tipo === "imprimir");

      // Protocolo de verdade entendido (framing "ESCPOS.Metodo(...)\r\n.\r\n" — nunca
      // validado contra uma instância real até este teste).
      expect(setPorta?.dados.porta).toBe(pedidoCozinha.impressoraNome);
      expect(ativar).toBeTruthy();
      expect(imprimir).toBeTruthy();

      // Conteúdo do pedido chegou íntegro no "papel" simulado.
      const papel = imprimir.dados.papel;
      expect(papel).toMatch(/COZINHA/);
      expect(papel).toMatch(/MESA 07/i);
      expect(papel).toMatch(/4821/);
      expect(papel).toMatch(/X-BURGER DUPLO/i);
      expect(papel).toMatch(/BACON EXTRA/i);
      expect(papel).toMatch(/SEM CEBOLA/i);
      expect(papel).toMatch(/BATATA FRITA GRANDE/i);
      expect(papel).toMatch(/AMENDOIM/i);
      expect(imprimir.dados.houveCorte).toBe(true); // corte automático no fim, como numa impressora de verdade
      expect(eventos.some((e) => e.tipo === "comando-nao-reconhecido")).toBe(false);

      expect(eventos.map((e) => e.tipo)).toEqual(
        expect.arrayContaining(["conexao-aberta", "set-porta", "ativar", "imprimir", "conexao-encerrada"]),
      );
    } finally {
      await emulador.fechar();
    }
  });

  it("sem destino cadastrado (SetPorta omitido), ainda assim ativa e imprime na porta padrão", async () => {
    const eventos = [];
    const emulador = await iniciarEmuladorAcbr({ porta: 0, onEvento: (tipo, dados) => eventos.push({ tipo, dados }) });
    try {
      const socket = net.createConnection({ host: emulador.host, port: emulador.porta });
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
      await enviar(socket, montarComandoAcbr("Ativar"));
      await enviar(socket, montarComandoAcbr("Imprimir", "<ce>TESTE</ce>\n</corte_total>"));
      const encerrado = new Promise((resolve) => socket.once("close", resolve));
      socket.end();
      await encerrado;

      expect(eventos.find((e) => e.tipo === "set-porta")).toBeUndefined();
      const imprimir = eventos.find((e) => e.tipo === "imprimir");
      expect(imprimir?.dados.porta).toBe("(porta física padrão da impressora)");
      expect(imprimir?.dados.papel).toMatch(/TESTE/);
    } finally {
      await emulador.fechar();
    }
  });
});
