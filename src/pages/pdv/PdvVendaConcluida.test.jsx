// @vitest-environment jsdom
// Compara a janela "Pagamento concluído" nova com o trecho que ficava dentro de CashierPdv.jsx (copiado no fim).
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { act } from "react";
import { createRoot } from "react-dom/client";
import Nova from "./PdvVendaConcluida.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { IconCheck, IconImpressora } from "../../components/PrimeIcons";
import AvisoNotaFiscal from "../../components/fiscal/AvisoNotaFiscal";
import { formatCurrency } from "./pdvHelpers";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

const vendas = [
  { mesa: "Mesa 3", total: 120.5 },
  { mesa: "Mesa 3", total: 120.5, desconto: 10, cupom: "PRIME10", pontosGanhos: 25 },
  { mesa: "Entrega", total: 50, externo: true, notaFiscal: { estado: "autorizada", numero: 10 } },
  { mesa: "Balcão", total: 30, pagamentosCupom: [{ pagador: "Ana", forma: "PIX", valor: 10 }, { forma: "Dinheiro", valor: 20 }] },
  { mesa: "Balcão", total: 30, pagamentosCupom: [{ forma: "PIX", valor: 30 }], notaFiscal: { estado: "fora" } },
  { mesa: "Mesa 1", total: 9, notaFiscal: { estado: "emitindo" } },
];

const Antigo = ({ sucesso, notaJaMostradaNoModal, imprimirNotaFiscal, imprimirComprovanteAuto, setSucesso }) => (
  <>
    {sucesso && <TrechoAntigo {...{ sucesso, notaJaMostradaNoModal, imprimirNotaFiscal, imprimirComprovanteAuto, setSucesso }} />}
  </>
);

describe("PdvVendaConcluida: novo × antigo", () => {
  it("HTML igual em todas as vendas e estados da nota", () => {
    for (const venda of vendas) for (const notaJaNaJanela of [false, true]) {
      const novo = renderToStaticMarkup(<Nova venda={venda} notaJaNaJanela={notaJaNaJanela} aoImprimirNota={() => {}} aoImprimir={() => {}} aoVoltar={() => {}} />);
      const antigo = renderToStaticMarkup(<Antigo sucesso={venda} notaJaMostradaNoModal={notaJaNaJanela} imprimirNotaFiscal={() => {}} imprimirComprovanteAuto={() => {}} setSucesso={() => {}} />);
      expect(novo).toBe(antigo);
    }
  });

  it("os botões chamam o mesmo que antes", async () => {
    for (const venda of [vendas[0], vendas[2]]) {
      const chamadas = { novo: [], antigo: [] };
      const el = document.createElement("div");
      document.body.appendChild(el);
      const root = createRoot(el);
      for (const lado of ["antigo", "novo"]) {
        const reg = (n) => (...a) => chamadas[lado].push([n, ...a.map((x) => (x && x.nativeEvent ? "evento" : x))]);
        await act(async () => {
          root.render(lado === "novo"
            ? <Nova venda={venda} notaJaNaJanela aoImprimirNota={reg("nota")} aoImprimir={reg("imprimir")} aoVoltar={() => reg("voltar")(null)} />
            : <Antigo sucesso={venda} notaJaMostradaNoModal imprimirNotaFiscal={reg("nota")} imprimirComprovanteAuto={(s, m) => reg("imprimir")(m)} setSucesso={reg("voltar")} />);
        });
        for (const b of [...el.querySelectorAll("button")]) await act(async () => { b.click(); });
      }
      await act(async () => root.unmount());
      el.remove();
      expect(chamadas.novo).toEqual(chamadas.antigo);
      expect(chamadas.novo.length).toBeGreaterThan(1);
    }
    vi.restoreAllMocks();
  });
});

// ---- Trecho antigo de CashierPdv.jsx (HEAD antes da reescrita), usado só para comparação ----
function TrechoAntigo({ sucesso, notaJaMostradaNoModal, imprimirNotaFiscal, imprimirComprovanteAuto, setSucesso }) {
  return (
      <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
        <div role="status" className="w-full max-w-sm rounded-3xl border border-[var(--pp-border)] bg-white p-6 text-center shadow-2xl">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--pp-success)] text-white">
            <IconCheck width={26} height={26} />
          </span>
          <h2 className="mt-3 text-xl font-semibold text-[var(--pp-text)]">Pagamento concluído</h2>
          <p className="text-sm text-[var(--pp-text-body)]">{sucesso.mesa}</p>
          <p className="mt-2 text-2xl font-semibold text-[var(--pp-text)]">{formatCurrency(sucesso.total)}</p>
          {sucesso.desconto > 0 && (
            <p className="text-xs font-semibold text-[#1F7A3D]">Cupom {sucesso.cupom} · −{formatCurrency(sucesso.desconto)}</p>
          )}
          {sucesso.pontosGanhos > 0 && (
            <p className="text-xs font-semibold text-[#1F7A3D]">Cliente ganhou {sucesso.pontosGanhos} pontos</p>
          )}
          {/* Quem pagou: só quando algum pagamento tem nome ou parte; venda simples fica como antes. */}
          {sucesso.pagamentosCupom?.some((p) => p.pagador) && (
            <ul data-testid="sucesso-pagamentos" className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-left">
              {sucesso.pagamentosCupom.map((p, i) => (
                <li key={i} className="flex items-start justify-between gap-3 text-[12px]">
                  <span className="min-w-0 break-words font-semibold text-[var(--pp-text-body)]">{[p.pagador, p.forma].filter(Boolean).join(" · ")}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                </li>
              ))}
            </ul>
          )}
          {sucesso.notaFiscal && sucesso.notaFiscal.estado !== "fora" && !notaJaMostradaNoModal && (
            <AvisoNotaFiscal nota={sucesso.notaFiscal} onImprimir={imprimirNotaFiscal} />
          )}
          <div className="mt-5 space-y-2">
            <button
              type="button"
              onClick={() => imprimirComprovanteAuto(sucesso, sucesso.externo ? "entrega" : "completo")}
              className="btn-imprimir flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold"
            >
              <IconImpressora width={16} height={16} />
              {sucesso.externo ? "Imprimir retirada / entrega" : "Imprimir comprovante completo"}
              <kbd className="ml-1 rounded border border-white/40 bg-white/15 px-1.5 text-[10px]">P</kbd>
            </button>
            {!sucesso.externo && (
              <button
                type="button"
                onClick={() => imprimirComprovanteAuto(sucesso, "simplificado")}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]"
              >
                <IconImpressora width={16} height={16} /> Cupom simplificado do cliente
                <kbd className="ml-1 rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px]">C</kbd>
              </button>
            )}
            <button type="button" onClick={() => setSucesso(null)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
              Voltar ao PDV <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px]">Esc</kbd>
            </button>
          </div>
        </div>
      </div>
  );
}
