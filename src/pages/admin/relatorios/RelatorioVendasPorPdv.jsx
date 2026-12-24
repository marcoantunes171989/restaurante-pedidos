import { useMemo, useState } from "react";
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";
import { Banknote, Download, Monitor, Printer, Receipt, Trophy } from "lucide-react";
import { BarraDeAcoes, BotaoAcao, Cartao, Composicao, GradeIndicadores, Indicador, Vazio } from "../../../components/graficos/Graficos.jsx";
import { CORES } from "../../../components/graficos/cores.js";
import { baixarCsv, escHtml } from "../../../lib/relatorios/exportacao.js";
import { SEM_PDV, vendasPorPdv } from "../../../lib/relatorios/vendasPorPdv.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";

const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");
const pct = (v) => `${(Number(v) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const moedaOuTraco = (v) => (v == null ? "—" : formatCurrency(v));
const COR_SEM_PDV = CORES.neutro;
const corDaLinha = (l, i) => (l.id === SEM_PDV ? COR_SEM_PDV : [CORES.petroleo, CORES.laranja, ...CORES.rampa][i % (CORES.rampa.length + 2)]);

/**
 * Relatório "Vendas por PDV": quanto cada ponto de venda faturou no período (pedidos pagos, ticket médio,
 * participação, formas de pagamento e cancelados). Cálculo em lib/relatorios/vendasPorPdv.js (puro e testado).
 * `filtrados` já vem filtrado pelo período; `pdvs` são os PDVs da loja (os sem venda aparecem com zeros).
 */
export default function RelatorioVendasPorPdv({ filtrados = [], pdvs = [], periodo, rotuloPeriodo = "", lojaInfo = null }) {
  const [aviso, setAviso] = useState("");
  const r = useMemo(() => vendasPorPdv(filtrados, pdvs), [filtrados, pdvs]);
  const semDados = r.totalPedidos === 0 && r.cancelados === 0 && r.linhas.every((l) => !l.abertos);

  function avisar(texto) {
    setAviso(texto);
    setTimeout(() => setAviso(""), 2500);
  }

  function exportarCsv() {
    baixarCsv(`vendas-por-pdv-${periodo}.csv`,
      ["PDV", "Pedidos pagos", "% dos pedidos", "Valor (R$)", "% do valor", "Ticket médio (R$)", "Cancelados", "Em aberto", "Formas de pagamento"],
      r.linhas.map((l) => [
        l.rotulo, l.pedidos, Number(l.pctPedidos.toFixed(2)), Number(l.valor.toFixed(2)), Number(l.pctValor.toFixed(2)),
        l.ticket == null ? "" : Number(l.ticket.toFixed(2)), l.cancelados, l.abertos,
        l.formas.map((f) => `${f.forma}: ${f.valor.toFixed(2)}`).join(" | "),
      ]).concat([["Total", r.totalPedidos, 100, Number(r.totalValor.toFixed(2)), 100, r.ticket == null ? "" : Number(r.ticket.toFixed(2)), r.cancelados, "", ""]]));
  }

  function imprimir() {
    const empresa = escHtml(lojaInfo?.nome || "Restaurante");
    const linhas = r.linhas.map((l) => `<tr><td>${escHtml(l.rotulo)}</td><td class="r">${inteiro(l.pedidos)}</td><td class="r">${formatCurrency(l.valor)}</td>
      <td class="r">${pct(l.pctValor)}</td><td class="r">${moedaOuTraco(l.ticket)}</td><td class="r">${inteiro(l.cancelados)}</td>
      <td>${escHtml(l.formas.map((f) => `${f.forma} ${formatCurrency(f.valor)}`).join(" · ") || "—")}</td></tr>`).join("")
      || `<tr><td colspan="7">Nenhum PDV no período.</td></tr>`;
    const janela = window.open("", "_blank", "width=900,height=700");
    if (!janela) { avisar("Libere os pop-ups para gerar o PDF."); return; }
    janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Vendas por PDV — ${empresa}</title>
      <style>
        @page { size: A4 landscape; margin: 14mm; } * { box-sizing: border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; }
        h1 { font-size:18px; margin:0; color:#012E46; border-bottom:3px solid #012E46; padding-bottom:8px; }
        p { font-size:11px; color:#475569; margin:6px 0; }
        table { width:100%; border-collapse:collapse; font-size:11px; margin-top:10px; }
        th { background:#012E46; color:#fff; text-align:left; padding:6px 8px; }
        td { padding:6px 8px; border-bottom:1px solid #e2e8f0; vertical-align:top; } .r { text-align:right; }
        tfoot td { font-weight:600; border-top:2px solid #012E46; }
      </style></head><body>
      <h1>Vendas por PDV — ${empresa}</h1>
      <p>Período: <b>${escHtml(rotuloPeriodo)}</b> · Emitido em ${new Date().toLocaleString("pt-BR")}</p>
      <p>Pedidos pagos: <b>${inteiro(r.totalPedidos)}</b> · Faturamento: <b>${formatCurrency(r.totalValor)}</b> · Ticket médio: <b>${moedaOuTraco(r.ticket)}</b> · Cancelados: <b>${inteiro(r.cancelados)}</b></p>
      <table><thead><tr><th>PDV</th><th class="r">Pedidos</th><th class="r">Valor</th><th class="r">% valor</th><th class="r">Ticket</th><th class="r">Cancel.</th><th>Formas de pagamento</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><td>Total</td><td class="r">${inteiro(r.totalPedidos)}</td><td class="r">${formatCurrency(r.totalValor)}</td><td class="r">100%</td><td class="r">${moedaOuTraco(r.ticket)}</td><td class="r">${inteiro(r.cancelados)}</td><td></td></tr></tfoot></table>
      <p>Só pedidos pagos, sem cancelados. "Sem PDV" reúne pedidos anteriores ao controle por PDV. Documento sem valor fiscal.</p>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    janela.document.close();
  }

  return (
    <div className="space-y-3" data-testid="relatorio-vendas-por-pdv">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportarCsv} disabled={semDados}>Exportar CSV</BotaoAcao>
        <BotaoAcao icone={Printer} onClick={imprimir} disabled={semDados}>Exportar PDF</BotaoAcao>
        {aviso && <span role="status" className="col-span-2 text-xs font-semibold text-[#C81E4A]">{aviso}</span>}
      </BarraDeAcoes>

      <GradeIndicadores colunas={4}>
        <Indicador rotulo="Faturamento" valor={formatCurrency(r.totalValor)} icone={Banknote} detalhe={`${inteiro(r.totalPedidos)} pedido(s) pago(s)`} />
        <Indicador rotulo="Ticket médio" valor={moedaOuTraco(r.ticket)} icone={Receipt} />
        <Indicador rotulo="PDVs com venda" valor={inteiro(r.pdvsComVenda)} icone={Monitor} detalhe={`${inteiro(pdvs.length)} cadastrado(s)`} />
        <Indicador rotulo="Maior faturamento" valor={r.maior ? r.maior.rotulo : "—"} icone={Trophy} detalhe={r.maior ? `${formatCurrency(r.maior.valor)} · ${pct(r.maior.pctValor)}` : null} />
      </GradeIndicadores>

      {semDados ? (
        <Cartao><Vazio titulo="Nenhuma venda no período." dica="Cada pedido guarda o PDV em que foi vendido. Altere o período para ver outros dias." /></Cartao>
      ) : (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Cartao titulo="Participação no faturamento" descricao={r.maior ? `${r.maior.rotulo} lidera com ${pct(r.maior.pctValor)} do valor` : "Vendas pagas do período"}>
            <Composicao vazio="Nenhuma venda paga no período."
              partes={r.linhas.map((l, i) => ({ rotulo: l.rotulo, valor: l.valor, cor: corDaLinha(l, i), detalhe: `${inteiro(l.pedidos)} pedido(s) · ${pct(l.pctPedidos)} dos pedidos` }))} />
          </Cartao>
          <Cartao titulo="Detalhe por PDV" descricao="Ordenado pelo faturamento.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-[13px]">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-widest text-[#667085]">
                    <th className="py-2 pr-3">PDV</th><th className="px-2 py-2 text-right">Pedidos</th><th className="px-2 py-2 text-right">Valor</th>
                    <th className="px-2 py-2 text-right">Ticket</th><th className="px-2 py-2 text-right">Cancel.</th><th className="pl-3 py-2">Formas de pagamento</th>
                  </tr>
                </thead>
                <tbody>
                  {r.linhas.map((l) => (
                    <tr key={l.id} className="border-t border-[#F2F4F7] align-top" data-testid={`linha-pdv-${l.id}`}>
                      <td className="py-2 pr-3 font-semibold text-[#012E46]">{l.rotulo}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{inteiro(l.pedidos)}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums text-[#012E46]">{formatCurrency(l.valor)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{moedaOuTraco(l.ticket)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{inteiro(l.cancelados)}</td>
                      <td className="py-2 pl-3 text-[12px] text-[#667085]">{l.formas.length ? l.formas.map((f) => `${f.forma} ${formatCurrency(f.valor)}`).join(" · ") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#012E46] font-semibold text-[#012E46]">
                    <td className="py-2 pr-3">Total</td><td className="px-2 py-2 text-right tabular-nums">{inteiro(r.totalPedidos)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatCurrency(r.totalValor)}</td><td className="px-2 py-2 text-right tabular-nums">{moedaOuTraco(r.ticket)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{inteiro(r.cancelados)}</td><td />
                  </tr>
                </tfoot>
              </table>
            </div>
            {r.semPdvPedidos > 0 && <p className="mt-2 text-[12px] text-[#667085]">"Sem PDV": {inteiro(r.semPdvPedidos)} pedido(s) anteriores ao controle por PDV ou de loja sem o parâmetro definido.</p>}
          </Cartao>
        </div>
      )}
    </div>
  );
}
