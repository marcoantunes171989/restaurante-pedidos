import { useMemo, useState } from "react";
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";
import { Clock, Download, Printer, Scale, Tag, UtensilsCrossed, Wallet } from "lucide-react";
import { BarraDeAcoes, BotaoAcao, Cartao, GradeIndicadores, GraficoColunas, Indicador, Ranking, Vazio } from "../../../components/graficos/Graficos.jsx";
import { rotuloComparacao } from "../../../lib/relatorios/analiseVendas.js";
import { baixarCsv, escHtml } from "../../../lib/relatorios/exportacao.js";
import { formatarKg, formatarPesoPrato, relatorioVendasPorQuilo } from "../../../lib/relatorios/vendasPorQuilo.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";

const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");
const eixoKg = (v) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`;
const porKg = (v) => (v == null ? "—" : `${formatCurrency(v)}/kg`);
const detalheDoPonto = (p) => `${inteiro(p.pratos)} prato(s) · ${formatCurrency(p.faturamento)}`;
/** O gráfico desenha `valor`; aqui é o peso. O dinheiro vai em `faturamento`. */
const paraGrafico = (pontos) => pontos.map((p) => ({ ...p, valor: p.kg, faturamento: p.valor }));

/**
 * Relatório "Vendas por quilo": quanto o buffet vendeu em peso. Só aparece para loja com produto
 * "Vendido por peso". Cálculo em lib/relatorios/vendasPorQuilo.js (puro e testado).
 */
export default function RelatorioVendasPorQuilo({ orders, periodo, ini, fim, rotuloPeriodo, lojaInfo }) {
  const [aviso, setAviso] = useState("");
  const r = useMemo(() => relatorioVendasPorQuilo({ orders, periodo, ini, fim }), [orders, periodo, ini, fim]);
  const comparadoA = rotuloComparacao(periodo);
  const tituloDia = r.porDia.granularidade === "mes" ? "Quilos por mês" : "Quilos por dia";

  function avisar(texto) {
    setAviso(texto);
    setTimeout(() => setAviso(""), 2000);
  }

  function exportar() {
    baixarCsv(`vendas-por-quilo-${periodo}.csv`,
      [r.porDia.granularidade === "mes" ? "Mês" : "Dia", "Quilos", "Pratos", "Faturamento"],
      r.porDia.pontos.map((p) => [p.rotulo, Number(p.kg.toFixed(3)), p.pratos, Number(p.valor.toFixed(2))]));
  }

  function imprimir() {
    const empresa = escHtml(lojaInfo?.nome || "Restaurante");
    const tabela = (cabecalho, linhas) => `<table><thead><tr>${cabecalho.map((c, i) => `<th class="${i ? "r" : ""}">${c}</th>`).join("")}</tr></thead><tbody>${
      linhas.map((l) => `<tr>${l.map((c, i) => `<td class="${i ? "r" : ""}">${escHtml(c)}</td>`).join("")}</tr>`).join("")
      || `<tr><td colspan="${cabecalho.length}">Nenhum prato pesado no período.</td></tr>`
    }</tbody></table>`;
    const janela = window.open("", "_blank", "width=900,height=700");
    if (!janela) { avisar("Libere os pop-ups para imprimir."); return; }
    janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Vendas por quilo — ${empresa}</title>
      <style>
        @page { size: A4; margin: 14mm; } * { box-sizing: border-box; }
        body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; }
        h1 { font-size:18px; margin:0; color:#012E46; border-bottom:3px solid #012E46; padding-bottom:8px; }
        h2 { font-size:14px; margin:18px 0 6px; } p { font-size:11px; color:#475569; }
        table { width:100%; border-collapse:collapse; font-size:11px; }
        th { background:#012E46; color:#fff; text-align:left; padding:6px 8px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        td { padding:6px 8px; border-bottom:1px solid #e2e8f0; } .r { text-align:right; }
      </style></head><body>
      <h1>Vendas por quilo — ${empresa}</h1>
      <p>Período: <b>${escHtml(rotuloPeriodo)}</b> · Emitido em ${new Date().toLocaleString("pt-BR")}</p>
      <p>Quilos vendidos: <b>${formatarKg(r.kg)}</b> · Pratos: <b>${inteiro(r.pratos)}</b> · Peso médio do prato: <b>${formatarPesoPrato(r.pesoMedioKg)}</b></p>
      <p>Faturamento do buffet: <b>${formatCurrency(r.faturamento)}</b> · Preço médio: <b>${porKg(r.precoMedioKg)}</b>${r.porHorario.pico ? ` · Horário de pico: <b>${r.porHorario.pico.rotulo}</b>` : ""}</p>
      <h2>${tituloDia}</h2>
      ${tabela([r.porDia.granularidade === "mes" ? "Mês" : "Dia", "Quilos", "Pratos", "Faturamento"], r.porDia.pontos.filter((p) => p.pratos).map((p) => [p.rotulo, formatarKg(p.kg), p.pratos, formatCurrency(p.valor)]))}
      <h2>Quilos por horário</h2>
      ${tabela(["Horário", "Quilos", "Pratos", "Faturamento"], r.porHorario.pontos.filter((p) => p.pratos).map((p) => [p.rotulo, formatarKg(p.kg), p.pratos, formatCurrency(p.valor)]))}
      <p>Só pedidos pagos, sem cancelados. Valor dos pratos, sem taxa de serviço e sem outros itens. Documento sem valor fiscal.</p>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    janela.document.close();
  }

  if (!r.pratos) {
    return (
      <Cartao>
        <Vazio titulo="Nenhum prato pesado no período." dica="Os pratos aparecem aqui quando a venda pesada na balança é paga. Altere o período para ver outros dias." />
      </Cartao>
    );
  }

  return (
    <div className="space-y-3">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportar}>Exportar CSV</BotaoAcao>
        <BotaoAcao icone={Printer} onClick={imprimir}>PDF / Imprimir</BotaoAcao>
        {aviso && <p role="status" className="col-span-2 text-xs font-semibold text-[#012E46]">{aviso}</p>}
      </BarraDeAcoes>

      <GradeIndicadores colunas={5}>
        <Indicador rotulo="Quilos vendidos" valor={formatarKg(r.kg)} icone={Scale}
          variacao={r.variacao.kg} comparadoA={comparadoA} />
        <Indicador rotulo="Pratos" valor={inteiro(r.pratos)} icone={UtensilsCrossed}
          variacao={r.variacao.pratos} comparadoA={comparadoA} detalhe="Cada pesagem é um prato" />
        <Indicador rotulo="Peso médio do prato" valor={formatarPesoPrato(r.pesoMedioKg)} icone={Scale}
          detalhe={r.anterior ? `Antes: ${formatarPesoPrato(r.anterior.pesoMedioKg)}` : null} />
        <Indicador rotulo="Faturamento do buffet" valor={formatCurrency(r.faturamento)} icone={Wallet}
          variacao={r.variacao.faturamento} comparadoA={comparadoA} detalhe="Só os pratos, sem taxa e bebidas" />
        <Indicador rotulo="Preço médio por kg" valor={porKg(r.precoMedioKg)} icone={Tag}
          detalhe="Faturamento ÷ quilos" />
      </GradeIndicadores>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo={tituloDia} descricao={r.porDia.pico ? `Maior movimento: ${r.porDia.pico.rotulo} — ${formatarKg(r.porDia.pico.kg)}` : null}>
          <GraficoColunas dados={paraGrafico(r.porDia.pontos)} formatar={formatarKg} formatarEixo={eixoKg}
            detalhe={detalheDoPonto} rotuloMaior="Pico" />
        </Cartao>
        <Cartao titulo="Quilos por horário" descricao={r.porHorario.pico ? `Horário de pico: ${r.porHorario.pico.rotulo} — ${formatarKg(r.porHorario.pico.kg)} em ${inteiro(r.porHorario.pico.pratos)} prato(s)` : "Pela hora em que o prato foi pesado"}>
          <GraficoColunas dados={paraGrafico(r.porHorario.pontos)} formatar={formatarKg} formatarEixo={eixoKg}
            detalhe={detalheDoPonto} rotuloMaior="Pico" />
        </Cartao>
      </div>

      {r.porProduto.length > 1 && (
        <Cartao titulo="Por produto" descricao="Cada produto vendido por peso">
          <Ranking formatar={formatarKg}
            itens={r.porProduto.map((p) => ({
              chave: p.nome,
              rotulo: p.nome,
              valor: p.kg,
              detalhe: `${inteiro(p.pratos)} prato(s) · média ${formatarPesoPrato(p.pesoMedioKg)} · ${formatCurrency(p.valor)} · ${porKg(p.precoMedioKg)}`,
            }))} />
        </Cartao>
      )}

      <p className="flex items-center gap-1.5 text-[11px] text-[var(--pp-text-muted)]">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Só pedidos pagos, sem cancelados. Dia pela data do pedido; horário pela hora da pesagem.
      </p>
    </div>
  );
}
