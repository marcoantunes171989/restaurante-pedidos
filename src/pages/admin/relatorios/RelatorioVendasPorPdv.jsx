import { useMemo, useState } from "react";
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";
import { Download, Printer } from "lucide-react";
import { BarraDeAcoes, BotaoAcao, Cartao, GradeIndicadores, Indicador, Vazio } from "../../../components/graficos/Graficos.jsx";
import { baixarCsv, escHtml } from "../../../lib/relatorios/exportacao.js";
import { vendasPorPdv } from "../../../lib/relatorios/vendasPorPdv.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";

const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");
const pct = (v) => `${(Number(v) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const moedaOuTraco = (v) => (v == null ? "—" : formatCurrency(v));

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
        <Indicador rotulo="Faturamento" valor={formatCurrency(r.totalValor)} detalhe={`${inteiro(r.totalPedidos)} pedido(s) pago(s)`} />
        <Indicador rotulo="Ticket médio" valor={moedaOuTraco(r.ticket)} />
        <Indicador rotulo="PDVs com venda" valor={inteiro(r.pdvsComVenda)} detalhe={`${inteiro(pdvs.length)} cadastrado(s)`} />
        <Indicador rotulo="Maior faturamento" valor={r.maior ? r.maior.rotulo : "—"} detalhe={r.maior ? `${formatCurrency(r.maior.valor)} · ${pct(r.maior.pctValor)}` : null} />
      </GradeIndicadores>

      {semDados ? (
        <Cartao><Vazio titulo="Nenhuma venda no período." dica="Cada pedido guarda o PDV em que foi vendido. Altere o período para ver outros dias." /></Cartao>
      ) : (
          <Cartao titulo="Vendas de cada PDV">
            <div className="overflow-x-auto">
              <table className="pp-tabela min-w-[640px]">
                <thead>
                  <tr>
                    <th>PDV</th><th className="text-right">Pedidos</th><th className="text-right">Valor</th><th className="text-right">% do valor</th>
                    <th className="text-right">Ticket</th><th className="text-right">Cancelados</th><th>Formas de pagamento</th>
                  </tr>
                </thead>
                <tbody>
                  {r.linhas.map((l) => (
                    <tr key={l.id} className="align-top" data-testid={`linha-pdv-${l.id}`}>
                      <td className="font-semibold text-[#012E46]">{l.rotulo}</td>
                      <td className="text-right tabular-nums">{inteiro(l.pedidos)}</td>
                      <td className="text-right font-semibold tabular-nums text-[#012E46]">{formatCurrency(l.valor)}</td>
                      <td className="text-right tabular-nums">{pct(l.pctValor)}</td>
                      <td className="text-right tabular-nums">{moedaOuTraco(l.ticket)}</td>
                      <td className="text-right tabular-nums">{inteiro(l.cancelados)}</td>
                      <td className="text-xs text-[var(--pp-text-muted)]">{l.formas.length ? l.formas.map((f) => `${f.forma} ${formatCurrency(f.valor)}`).join(" · ") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#012E46] font-semibold text-[#012E46]">
                    <td>Total</td><td className="text-right tabular-nums">{inteiro(r.totalPedidos)}</td>
                    <td className="text-right tabular-nums">{formatCurrency(r.totalValor)}</td><td className="text-right tabular-nums">100%</td><td className="text-right tabular-nums">{moedaOuTraco(r.ticket)}</td>
                    <td className="text-right tabular-nums">{inteiro(r.cancelados)}</td><td />
                  </tr>
                </tfoot>
              </table>
            </div>
            {r.semPdvPedidos > 0 && <p className="mt-2 text-xs text-[var(--pp-text-muted)]">"Sem PDV": {inteiro(r.semPdvPedidos)} pedido(s) anteriores ao controle por PDV ou de loja sem o parâmetro definido.</p>}
          </Cartao>
      )}
    </div>
  );
}
