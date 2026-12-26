// Gráficos da tela Entregadores: evolução, ranking, tempos, pontualidade,
// valor e horários — no período escolhido, para todos ou um entregador.
import { useMemo, useState } from "react";
import { Cartao, Composicao, GraficoColunas, GraficoTendencia, MapaCalor, Ranking } from "../../../components/graficos/Graficos.jsx";
import { CORES } from "../../../components/graficos/cores.js";
import { formatarMinutos } from "../../../lib/entregadoresApi";
import { mapaCalor } from "../../../lib/relatorios/analiseVendas.js";
import {
  distribuicaoRota,
  entregasParaMapaCalor,
  entregasPorEntregador,
  pontualidade,
  serieEntregasPorDia,
} from "../../../lib/relatorios/analiseEntregas.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";

const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");
const CORES_ENTREGADOR = [CORES.petroleo, CORES.laranja, ...CORES.rampa.slice(0, 4).reverse(), CORES.neutro];
const PRAZO_MIN = 45;

export default function GraficosEntregadores({ atuais = [], anteriores = null, intervalo = null }) {
  const [foco, setFoco] = useState("todos");
  const grupos = useMemo(() => entregasPorEntregador(atuais), [atuais]);
  const doFoco = useMemo(() => (foco === "todos" ? atuais : grupos.find((g) => g.chave === foco)?.entregas || []), [foco, atuais, grupos]);
  const anterioresDoFoco = useMemo(() => {
    if (!anteriores) return null;
    if (foco === "todos") return anteriores;
    return anteriores.filter((o) => entregasPorEntregador([o])[0]?.chave === foco);
  }, [anteriores, foco]);
  const serie = useMemo(() => serieEntregasPorDia(doFoco, intervalo, anterioresDoFoco), [doFoco, intervalo, anterioresDoFoco]);
  const faixas = useMemo(() => distribuicaoRota(doFoco), [doFoco]);
  const calor = useMemo(() => mapaCalor(entregasParaMapaCalor(doFoco)), [doFoco]);
  const total = atuais.length;

  if (!grupos.length) return null;
  const nomeFoco = foco === "todos" ? "Todos os entregadores" : grupos.find((g) => g.chave === foco)?.nome;

  return (
    <section aria-label="Gráficos dos entregadores" className="space-y-3" data-testid="graficos-entregadores">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Entregador nos gráficos">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">Gráficos de</span>
        {[{ chave: "todos", nome: "Todos" }, ...grupos].map((g) => (
          <button key={g.chave} type="button" onClick={() => setFoco(g.chave)} aria-pressed={foco === g.chave}
            className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition ${foco === g.chave ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] bg-white text-[#012E46] hover:border-[#012E46]"}`}>
            {g.nome}
          </button>
        ))}
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <Cartao titulo="Entregas por dia" descricao={`${nomeFoco} · linha tracejada = período anterior`}>
          {serie.length
            ? <GraficoTendencia pontos={serie} temAnterior={!!anterioresDoFoco?.length} formatar={inteiro} titulo="Entregas por dia" descricaoQtd="entrega(s)" rotuloColunaQtd="Entr." />
            : <p className="text-xs text-[#667085]">Escolha um período de até 120 dias para ver dia a dia.</p>}
        </Cartao>
        <Cartao titulo="Quem mais entregou" descricao="Quantidade de entregas no período">
          <Ranking formatar={inteiro} itens={grupos.map((g) => ({
            chave: g.chave, rotulo: g.nome, valor: g.resumo.entregas,
            detalhe: `${total ? Math.round((g.resumo.entregas / total) * 100) : 0}% · rota média ${formatarMinutos(g.resumo.mediaRotaMin)}`,
          }))} />
        </Cartao>
        <Cartao titulo="Rota média por entregador" descricao="Da saída até a entrega confirmada (menor é melhor)">
          <GraficoColunas formatar={(v) => formatarMinutos(v)} formatarEixo={(v) => `${Math.round(v)}`} destacarMaior={false}
            dados={grupos.filter((g) => g.resumo.mediaRotaMin != null).map((g) => ({ rotulo: g.nome.split(" ")[0], valor: Math.round(g.resumo.mediaRotaMin) }))} />
        </Cartao>
        <Cartao titulo="Tempo de rota" descricao={`${nomeFoco} · quantas entregas em cada faixa`}>
          <GraficoColunas formatar={(v) => `${inteiro(v)} entrega(s)`} formatarEixo={(v) => `${Math.round(v)}`} rotuloMaior="Mais comum"
            dados={faixas} />
        </Cartao>
        <Cartao titulo={`Entregas no prazo (até ${PRAZO_MIN} min)`} descricao="Do pedido até o código confirmado">
          <Ranking formatar={(v) => `${Math.round(v)}%`} maximo={100}
            itens={grupos.map((g) => ({ g, p: pontualidade(g.entregas, PRAZO_MIN) })).filter((x) => x.p)
              .sort((a, b) => b.p.pct - a.p.pct)
              .map(({ g, p }) => ({ chave: g.chave, rotulo: g.nome, valor: p.pct, detalhe: `${p.noPrazo} de ${p.total} confirmadas` }))}
            vazio="Nenhuma entrega confirmada com o código no período." />
        </Cartao>
        <Cartao titulo="Valor entregue" descricao="Pedidos + taxa de entrega, por entregador">
          <Composicao partes={grupos.map((g, i) => ({
            rotulo: g.nome, valor: Math.round(g.resumo.valor * 100) / 100, cor: CORES_ENTREGADOR[i % CORES_ENTREGADOR.length],
            detalhe: `${inteiro(g.resumo.entregas)} entrega(s) · taxas ${formatCurrency(g.resumo.taxas)}`,
          }))} />
        </Cartao>
      </div>
      <Cartao titulo="Horários de saída" descricao={`${nomeFoco} · entregas por dia da semana e hora`}>
        <MapaCalor dados={calor} formatar={(v) => `${inteiro(v)} entrega(s)`} />
      </Cartao>
    </section>
  );
}
