import { useMemo, useState } from "react";
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";
import { Ban, Banknote, CircleCheck, Download, Printer, Receipt } from "lucide-react";
import {
  BarraDeAcoes,
  BotaoAcao,
  Cartao,
  Composicao,
  GradeIndicadores,
  Indicador,
  Variacao,
  Vazio,
} from "../../../components/graficos/Graficos.jsx";
import { CORES } from "../../../components/graficos/cores.js";
import { intervaloAnterior, pedidosNoIntervalo, rotuloComparacao, variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import { controlePorCanal, formatarPct, totaisControle } from "../../../lib/relatorios/analiseCanais.js";
import { baixarCsv, escHtml } from "../../../lib/relatorios/exportacao.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";

// Uma cor por canal, só da paleta oficial (petróleo, laranja e a rampa de petróleo).
const COR_CANAL = {
  entrega: CORES.laranja,
  whatsapp: CORES.petroleo,
  balcao: CORES.rampa[3],
  retirada: CORES.rampa[2],
  local: CORES.rampa[1],
  mesa: CORES.rampa[0],
  outros: CORES.neutro,
};

const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");
const moedaOuTraco = (v) => (v == null ? "—" : formatCurrency(v));

/**
 * Relatório de controle por canal: quanto cada canal (entrega, WhatsApp,
 * balcão, retirada, consumo no local, mesa…) representa nos pedidos pagos do
 * período — quantidade, valor e % — com o comparativo do período anterior de
 * mesmo tamanho. Exporta em CSV e PDF (janela de impressão).
 */
export default function RelatorioControleCanais({ orders = [], filtrados = [], periodo, ini, fim, lojaInfo = null, rotuloPeriodo = "" }) {
  const [aviso, setAviso] = useState("");
  const anteriores = useMemo(() => {
    const intervalo = intervaloAnterior(periodo, ini, fim);
    return intervalo ? pedidosNoIntervalo(orders, intervalo) : null;
  }, [orders, periodo, ini, fim]);
  const temAnterior = !!anteriores && anteriores.length > 0;
  const atual = useMemo(() => totaisControle(filtrados), [filtrados]);
  const antes = useMemo(() => (temAnterior ? totaisControle(anteriores) : null), [anteriores, temAnterior]);
  const canais = useMemo(() => controlePorCanal(filtrados, temAnterior ? anteriores : null), [filtrados, anteriores, temAnterior]);
  const comparadoA = rotuloComparacao(periodo);
  const delta = (campo) => (antes ? variacaoPct(atual[campo], antes[campo]) : null);
  const maior = canais.linhas.reduce((m, l) => (l.valor > (m?.valor || 0) ? l : m), null);

  function avisar(texto) {
    setAviso(texto);
    setTimeout(() => setAviso(""), 2500);
  }

  function exportarCsv() {
    baixarCsv(`controle-por-canal-${periodo}.csv`,
      ["Canal", "Pedidos pagos", "% dos pedidos", "Valor (R$)", "% do valor", "Ticket médio (R$)", "Pedidos no período anterior", "Valor no período anterior (R$)", "Variação do valor %", "Em aberto", "Cancelados"],
      canais.linhas.map((l) => [
        l.rotulo, l.pedidos, Number(l.pctPedidos.toFixed(2)), Number(l.valor.toFixed(2)), Number(l.pctValor.toFixed(2)),
        l.ticket == null ? "" : Number(l.ticket.toFixed(2)),
        l.anteriorPedidos ?? "", l.anteriorValor == null ? "" : Number(l.anteriorValor.toFixed(2)),
        l.varValor == null ? "" : Number(l.varValor.toFixed(1)), l.abertos, l.cancelados,
      ]).concat([["Total", canais.totalPedidos, 100, Number(canais.totalValor.toFixed(2)), 100, atual.ticket == null ? "" : Number(atual.ticket.toFixed(2)),
        antes ? antes.pedidos : "", antes ? Number(antes.valor.toFixed(2)) : "", delta("valor") == null ? "" : Number(delta("valor").toFixed(1)), atual.abertos, atual.cancelados]]));
  }

  function exportarPdf() {
    const empresa = escHtml(lojaInfo?.nome || "Restaurante");
    const v = (x) => (x == null ? "—" : `${x > 0 ? "+" : ""}${Math.round(x)}%`);
    const linhas = canais.linhas.map((l) => `<tr>
      <td><span class="cor" style="background:${COR_CANAL[l.id]}"></span>${escHtml(l.rotulo)}</td>
      <td class="r">${inteiro(l.pedidos)}</td><td class="r">${formatarPct(l.pctPedidos)}</td>
      <td class="r">${formatCurrency(l.valor)}</td><td class="r">${formatarPct(l.pctValor)}</td>
      <td class="r">${moedaOuTraco(l.ticket)}</td><td class="r">${v(l.varValor)}</td><td class="r">${inteiro(l.cancelados)}</td></tr>`).join("")
      || `<tr><td colspan="8">Nenhum pedido no período.</td></tr>`;
    const barra = canais.linhas.filter((l) => l.valor > 0).map((l) => `<span style="flex:${l.valor};background:${COR_CANAL[l.id]}"></span>`).join("");
    const janela = window.open("", "_blank", "width=900,height=700");
    if (!janela) { avisar("Libere os pop-ups para gerar o PDF."); return; }
    janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Controle por canal — ${empresa}</title>
      <style>
        @page { size: A4; margin: 14mm; } * { box-sizing: border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; }
        h1 { font-size:18px; margin:0; color:#012E46; border-bottom:3px solid #012E46; padding-bottom:8px; }
        p { font-size:11px; color:#475569; margin:6px 0; }
        .kpis { display:flex; gap:8px; margin:12px 0; } .kpi { flex:1; border:1px solid #e2e8f0; border-radius:8px; padding:8px; }
        .kpi b { display:block; font-size:15px; color:#012E46; } .kpi small { font-size:10px; color:#667085; }
        .barra { display:flex; height:12px; border-radius:6px; overflow:hidden; gap:2px; margin:10px 0 14px; }
        table { width:100%; border-collapse:collapse; font-size:11px; }
        th { background:#012E46; color:#fff; text-align:left; padding:6px 8px; }
        td { padding:6px 8px; border-bottom:1px solid #e2e8f0; } .r { text-align:right; }
        tfoot td { font-weight:600; border-top:2px solid #012E46; }
        .cor { display:inline-block; width:9px; height:9px; border-radius:2px; margin-right:6px; }
      </style></head><body>
      <h1>Controle por canal — ${empresa}</h1>
      <p>Período: <b>${escHtml(rotuloPeriodo)}</b>${antes ? ` · comparado com ${escHtml(comparadoA)}` : ""} · Emitido em ${new Date().toLocaleString("pt-BR")}</p>
      <div class="kpis">
        <div class="kpi"><small>Pedidos pagos</small><b>${inteiro(atual.pedidos)}</b><small>${v(delta("pedidos"))}</small></div>
        <div class="kpi"><small>Faturamento</small><b>${formatCurrency(atual.valor)}</b><small>${v(delta("valor"))}</small></div>
        <div class="kpi"><small>Ticket médio</small><b>${moedaOuTraco(atual.ticket)}</b><small>${v(delta("ticket"))}</small></div>
        <div class="kpi"><small>Cancelados</small><b>${inteiro(atual.cancelados)}</b><small>${formatarPct(atual.pctCancelados)} dos pedidos</small></div>
      </div>
      <div class="barra">${barra}</div>
      <table><thead><tr><th>Canal</th><th class="r">Pedidos</th><th class="r">% pedidos</th><th class="r">Valor</th><th class="r">% valor</th><th class="r">Ticket</th><th class="r">vs. anterior</th><th class="r">Cancelados</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><td>Total</td><td class="r">${inteiro(canais.totalPedidos)}</td><td class="r">100%</td><td class="r">${formatCurrency(canais.totalValor)}</td><td class="r">100%</td><td class="r">${moedaOuTraco(atual.ticket)}</td><td class="r">${v(delta("valor"))}</td><td class="r">${inteiro(atual.cancelados)}</td></tr></tfoot></table>
      <p>Pedidos e valor contam as vendas pagas. "vs. anterior" compara o valor com o período anterior de mesmo tamanho. Documento sem valor fiscal.</p>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    janela.document.close();
  }

  const semDados = canais.totalPedidos === 0 && atual.cancelados === 0 && atual.abertos === 0;

  return (
    <div className="space-y-3" data-testid="relatorio-controle-canais">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportarCsv} disabled={semDados}>Exportar CSV</BotaoAcao>
        <BotaoAcao icone={Printer} onClick={exportarPdf} disabled={semDados}>Exportar PDF</BotaoAcao>
        {aviso && <span role="status" className="col-span-2 text-xs font-semibold text-[#C81E4A]">{aviso}</span>}
      </BarraDeAcoes>

      <GradeIndicadores colunas={4}>
        <Indicador rotulo="Pedidos pagos" valor={inteiro(atual.pedidos)} icone={CircleCheck}
          variacao={delta("pedidos")} comparadoA={comparadoA}
          detalhe={atual.abertos ? `${inteiro(atual.abertos)} em aberto` : null} />
        <Indicador rotulo="Faturamento" valor={formatCurrency(atual.valor)} icone={Banknote}
          variacao={delta("valor")} comparadoA={comparadoA}
          detalhe={antes ? `Antes: ${formatCurrency(antes.valor)}` : "Sem período anterior para comparar"} />
        <Indicador rotulo="Ticket médio" valor={moedaOuTraco(atual.ticket)} icone={Receipt}
          variacao={delta("ticket")} comparadoA={comparadoA} />
        <Indicador rotulo="Cancelados" valor={inteiro(atual.cancelados)} icone={Ban}
          variacao={delta("cancelados")} comparadoA={comparadoA} inverter
          detalhe={atual.pctCancelados == null ? null : `${formatarPct(atual.pctCancelados)} dos pedidos · ${formatCurrency(atual.valorCancelado)}`} />
      </GradeIndicadores>

      {semDados ? <Cartao><Vazio titulo="Nenhum pedido no período." /></Cartao> : (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Cartao titulo="Participação no faturamento" descricao={maior ? `${maior.rotulo} lidera com ${formatarPct(maior.pctValor)} do valor` : "Vendas pagas do período"}>
            <Composicao vazio="Nenhuma venda paga no período."
              partes={canais.linhas.map((l) => ({
                rotulo: l.rotulo,
                valor: l.valor,
                cor: COR_CANAL[l.id],
                detalhe: `${inteiro(l.pedidos)} pedido(s) · ${formatarPct(l.pctPedidos)} dos pedidos`,
              }))} />
          </Cartao>

          <Cartao titulo="Canais no período" descricao={temAnterior ? `Comparado com ${comparadoA}` : "Sem período anterior para comparar"}>
            {/* Celular: um cartão por canal */}
            <ul className="space-y-2 md:hidden" aria-label="Canais">
              {canais.linhas.map((l) => (
                <li key={l.id} className={`rounded-xl border p-3 ${maior?.id === l.id ? "border-[var(--pp-destaque)] bg-[var(--pp-destaque-soft)]" : "border-[#E5E7EB]"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-[#1F2933]"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: COR_CANAL[l.id] }} />{l.rotulo}</p>
                    <p className="shrink-0 text-[13px] font-semibold tabular-nums text-[#012E46]">{formatCurrency(l.valor)}</p>
                  </div>
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-[#667085]">
                    <div><dt>Pedidos</dt><dd className="font-semibold text-[#344054]">{inteiro(l.pedidos)} · {formatarPct(l.pctPedidos)}</dd></div>
                    <div><dt>% valor</dt><dd className="font-semibold text-[#344054]">{formatarPct(l.pctValor)}</dd></div>
                    <div><dt>Ticket</dt><dd className="font-semibold text-[#344054]">{moedaOuTraco(l.ticket)}</dd></div>
                  </dl>
                  {(l.varValor != null || l.cancelados > 0) && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <Variacao valor={l.varValor} comparadoA="anterior" />
                      {l.cancelados > 0 && <span className="text-[11px] text-[#667085]">{inteiro(l.cancelados)} cancelado(s)</span>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {/* Tablet e computador: tabela */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead className="text-[10.5px] uppercase tracking-wider text-[#667085]">
                  <tr className="border-b border-[#E5E7EB]">
                    <th className="py-2 pr-2 font-semibold">Canal</th>
                    <th className="px-2 py-2 text-right font-semibold">Pedidos</th>
                    <th className="px-2 py-2 text-right font-semibold">% pedidos</th>
                    <th className="px-2 py-2 text-right font-semibold">Valor</th>
                    <th className="px-2 py-2 text-right font-semibold">% valor</th>
                    <th className="px-2 py-2 text-right font-semibold">Ticket</th>
                    <th className="px-2 py-2 font-semibold">vs. anterior</th>
                    <th className="py-2 pl-2 text-right font-semibold">Cancel.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F4F6] tabular-nums">
                  {canais.linhas.map((l) => (
                    <tr key={l.id} className={maior?.id === l.id ? "bg-[var(--pp-destaque-soft)]" : ""}>
                      <td className="py-2.5 pr-2">
                        <span className="flex items-center gap-2 font-semibold text-[#1F2933]"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: COR_CANAL[l.id] }} />{l.rotulo}</span>
                        <span className="block pl-[18px] text-[11px] text-[#667085]">{l.descricao}</span>
                      </td>
                      <td className="px-2 py-2.5 text-right">{inteiro(l.pedidos)}</td>
                      <td className="px-2 py-2.5 text-right">{formatarPct(l.pctPedidos)}</td>
                      <td className="px-2 py-2.5 text-right font-semibold text-[#012E46]">{formatCurrency(l.valor)}</td>
                      <td className="px-2 py-2.5 text-right">
                        <span className="inline-flex items-center gap-2">
                          <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-[#F1F4F6] lg:block" aria-hidden="true"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, l.pctValor)}%`, background: COR_CANAL[l.id] }} /></span>
                          {formatarPct(l.pctValor)}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right">{moedaOuTraco(l.ticket)}</td>
                      <td className="px-2 py-2.5">{l.varValor == null ? <span className="text-[11px] text-[#98A2B3]">{l.anteriorPedidos === 0 && l.pedidos > 0 ? "novo" : "—"}</span> : <Variacao valor={l.varValor} />}</td>
                      <td className="py-2.5 pl-2 text-right">{inteiro(l.cancelados)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#012E46] font-semibold text-[#012E46]">
                    <td className="py-2.5 pr-2">Total</td>
                    <td className="px-2 py-2.5 text-right">{inteiro(canais.totalPedidos)}</td>
                    <td className="px-2 py-2.5 text-right">100%</td>
                    <td className="px-2 py-2.5 text-right">{formatCurrency(canais.totalValor)}</td>
                    <td className="px-2 py-2.5 text-right">100%</td>
                    <td className="px-2 py-2.5 text-right">{moedaOuTraco(atual.ticket)}</td>
                    <td className="px-2 py-2.5"><Variacao valor={delta("valor")} /></td>
                    <td className="py-2.5 pl-2 text-right">{inteiro(atual.cancelados)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-[#667085]">Pedidos e valor contam as vendas pagas. A linha em destaque é o canal que mais faturou.</p>
          </Cartao>
        </div>
      )}
    </div>
  );
}
