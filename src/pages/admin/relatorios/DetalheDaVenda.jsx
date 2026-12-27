import { useState } from "react";
import ModalCentral from "../../../components/ModalCentral.jsx";
import EstornoDeVenda from "../../../components/admin/EstornoDeVenda.jsx";
import { AvisoErro, Cartao, Carregando, Dado } from "../../../components/graficos/Graficos.jsx";
import { CANAIS, TIPOS_MOVIMENTO, buscarVenda, dataHora, mensagemDoHistorico, textoDaNota, textoDaVariacao, textoDasFormas } from "../../../lib/relatorios/historicos.js";
import { rotuloFracao as fracaoLegivel } from "../../../lib/contaParcial.js";
import { mascaraTelefone as formatarTelefone } from "../../../lib/masks.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";
import { useConsulta } from "./useConsulta.js";

const TITULO_DO_QUADRO = "Quem pagou";
const GRADE = "grid grid-cols-2 gap-3 sm:grid-cols-3";
const dinheiro = (v) => (v == null ? "—" : formatCurrency(v));
const valorOuZero = (valor) => formatCurrency(Number(valor) || 0);

// Um pagamento tem algo a mostrar quando há pagador identificado ou itens ligados a ele.
const pagamentoDetalhado = (pagamento) => Boolean(pagamento.pagador || pagamento.itens?.length);

/** Quantidade de um item pago: "2 kg" para produto por peso, "2×" para unidades. */
const quantidadeDoItem = (item) => (item.porPeso ? `${fracaoLegivel(item.qtd)} kg` : `${fracaoLegivel(item.qtd)}×`);

/** Quadro "Quem pagou": pagador, forma, valor e itens de cada pagamento da conta. */
function QuadroQuemPagou({ pagamentosDaConta }) {
  const quadro = (
    <Cartao titulo={TITULO_DO_QUADRO}>
      <ul className="divide-y divide-[#E5E7EB]" data-testid="venda-quem-pagou">
        {pagamentosDaConta.map((pagamento, indice) => (
          <li className="py-2 text-[13px] text-[#1F2933]" key={indice}>
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words font-semibold">{[pagamento.pagador || "Não informado", pagamento.forma].join(" · ")}</span>
              <span className="shrink-0 font-semibold tabular-nums">{valorOuZero(pagamento.valor)}</span>
            </div>
            {pagamento.criadoEm && <span className="block text-[11px] text-[#667085]">{[pagamento.referencia, dataHora(pagamento.criadoEm)].filter(Boolean).join(" · ")}</span>}
            {(pagamento.itens || []).map((item, posicao) => (
              <span key={posicao} className="flex justify-between gap-3 text-[11px] text-[#667085]">
                <span className="min-w-0">{quantidadeDoItem(item)} {item.nome}</span>
                <span className="shrink-0 tabular-nums">{valorOuZero(item.valor)}</span>
              </span>
            ))}
          </li>
        ))}
      </ul>
    </Cartao>
  );
  return quadro;
}

/** Tudo o que o banco registrou de uma venda, com o estorno quando houver. */
export default function DetalheDaVenda({ supabase, vendaId, onFechar, onMudou }) {
  const { dados, erro, atualizar } = useConsulta(() => buscarVenda(supabase, vendaId), String(vendaId));
  const [estornando, setEstornando] = useState(false);
  const v = dados?.venda;
  const estorno = dados?.estorno;
  // Sem a migration 328 o banco não devolve "pagamentos"; venda paga de uma vez dispensa o quadro.
  const pagamentosDaConta = dados?.pagamentos || [];
  const temQuemPagou = pagamentosDaConta.some(pagamentoDetalhado);
  // Bancos sem a migration 226 não devolvem o campo "estorno": o botão não aparece.
  const podeEstornar = !!v && dados.estorno === null;

  return (
    <ModalCentral ariaLabel="Detalhe da venda" titulo={v ? `Venda de ${formatCurrency(v.total)}` : "Venda"}
      subtitulo={v ? `${dataHora(v.vendido_em)} · ${(v.pedidos_ids || []).join(", ")}` : null} colunas={v ? 2 : 1} tamanho="xl" onFechar={onFechar}
      badges={estorno ? <span className="rounded-full bg-[#FDECEF] px-2.5 py-1 text-[11px] font-semibold text-[#C81E4A]">Estornada</span> : null}
      rodape={podeEstornar ? (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <button type="button" data-testid="estornar-venda" onClick={() => setEstornando(true)}
            className="h-11 rounded-xl border border-[#C81E4A] px-6 text-sm font-semibold text-[#C81E4A] transition hover:bg-[#FDECEF]">Estornar venda</button>
          <button type="button" onClick={onFechar} className="h-11 rounded-xl border border-[var(--pp-border)] px-6 text-sm font-semibold text-[#344054] sm:min-w-[10rem]">Fechar</button>
        </div>
      ) : undefined}>
      {erro ? <AvisoErro mensagem={mensagemDoHistorico(erro)} onTentar={atualizar} /> : !v ? <Carregando rotulo="Carregando a venda…" /> : (
        <>
          {estorno && (
            <Cartao titulo="Estorno">
              <dl className={GRADE}>
                <Dado rotulo="Quando">{dataHora(estorno.quando)}</Dado>
                <Dado rotulo="Quem estornou">{estorno.por || "—"}</Dado>
                <Dado rotulo="Valor">{dinheiro(estorno.valor)}</Dado>
              </dl>
              <p className="mt-3 text-[13px] text-[#1F2933]"><span className="font-semibold">Justificativa:</span> {estorno.motivo}</p>
            </Cartao>
          )}
          <Cartao titulo="Resumo">
            <dl className={GRADE}>
              <Dado rotulo="Cliente">{v.cliente_nome || "Não identificado"}{v.cliente_telefone && <span className="block text-[11px] font-medium text-[#667085]">{formatarTelefone(v.cliente_telefone)}</span>}</Dado>
              <Dado rotulo="Canal">{CANAIS[v.canal] || v.canal}</Dado>
              <Dado rotulo="Mesa">{v.mesa || "—"}</Dado>
              <Dado rotulo="Operador">{v.operador_nome || "—"}</Dado>
              <Dado rotulo="Registro">{v.origem === "reconstruida" ? "Reconstruído de venda anterior" : "Gravado na venda"}</Dado>
              <Dado rotulo="Pagamento">{textoDasFormas(v.formas)}</Dado>
              {/* Referência e caixa (migration 396): venda anterior a ela não tem número. */}
              {dados.recebimento && <Dado rotulo="Referência">{dados.recebimento.referencia || "Anterior à numeração"}</Dado>}
              {dados.recebimento?.referencia && <Dado rotulo="Caixa">{dados.recebimento.caixaId == null ? "Recebido sem caixa" : dados.recebimento.pdv || `Caixa ${dados.recebimento.caixaId}`}</Dado>}
            </dl>
          </Cartao>
          {temQuemPagou && <QuadroQuemPagou pagamentosDaConta={pagamentosDaConta} />}
          <Cartao titulo="Valores">
            <dl className={GRADE}>
              <Dado rotulo="Subtotal">{dinheiro(v.subtotal)}</Dado>
              <Dado rotulo="Taxa de serviço">{v.taxa_removida ? "Removida" : dinheiro(v.taxa_servico)}</Dado>
              <Dado rotulo="Acréscimo">{dinheiro(v.acrescimo)}</Dado>
              <Dado rotulo="Desconto">{dinheiro(v.desconto_manual)}</Dado>
              <Dado rotulo={v.cupom_codigo ? `Cupom ${v.cupom_codigo}` : "Cupom"}>{dinheiro(v.desconto_cupom)}</Dado>
              <Dado rotulo="Total">{dinheiro(v.total)}</Dado>
              <Dado rotulo="Troco">{dinheiro(v.troco)}</Dado>
              <Dado rotulo="Custo dos itens">{dinheiro(v.custo_total)}</Dado>
              <Dado rotulo="Motivo do ajuste">{v.motivo_ajuste || "—"}</Dado>
              {(dados.autorizacoes || []).map((a, i) => (
                <Dado key={i} rotulo={a.tipo === "desconto" ? "Desconto autorizado por" : "Acréscimo autorizado por"}>{a.por}<span className="block text-[11px] font-medium text-[#667085]">até {dinheiro(a.valor)}{a.pediu ? ` · pedido por ${a.pediu}` : ""} · {dataHora(a.quando)}</span></Dado>
              ))}
            </dl>
          </Cartao>
          <Cartao titulo="Itens">
            <ul className="divide-y divide-[#E5E7EB]">
              {(dados.itens || []).map((i) => (
                <li key={i.id} className="flex items-start justify-between gap-3 py-2 text-[13px] text-[#1F2933]">
                  <span className="min-w-0">
                    <span className="font-semibold">{Number(i.quantidade).toLocaleString("pt-BR")}× {i.produto_nome}</span>
                    <span className="block text-[11px] text-[#667085]">{formatCurrency(i.preco_unitario)} cada · custo {dinheiro(i.custo_unitario)}{i.detalhes?.observation ? ` · ${i.detalhes.observation}` : ""}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(i.total)}</span>
                </li>
              ))}
            </ul>
          </Cartao>
          <Cartao titulo="Nota fiscal">
            {(dados.notas || []).length === 0 ? <p className="text-[13px] text-[#667085]">Venda sem nota fiscal.</p> : (
              <ul className="space-y-2 text-[13px] text-[#1F2933]">
                {dados.notas.map((n) => (
                  <li key={`${n.modelo}-${n.serie}-${n.numero}`}>
                    <span className="font-semibold">{textoDaNota(n)}</span>
                    <span className="block text-[11px] text-[#667085]">Série {n.serie} · {dataHora(n.emitidaEm)}{n.chave ? ` · chave ${n.chave}` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
          <Cartao titulo="Movimentação de estoque">
            {(dados.estoque || []).length === 0 ? <p className="text-[13px] text-[#667085]">Sem movimentação registrada para esta venda.</p> : (
              <ul className="divide-y divide-[#E5E7EB]">
                {dados.estoque.map((m, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2 text-[13px] text-[#1F2933]">
                    <span className="min-w-0"><span className="font-semibold">{m.produto}</span><span className="block text-[11px] text-[#667085]">{TIPOS_MOVIMENTO[m.tipo] || m.tipo} · {dataHora(m.quando)}</span></span>
                    <span className="shrink-0 font-semibold tabular-nums">{textoDaVariacao(m)} ({m.antes} → {m.depois})</span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
          <Cartao titulo="Pontos de fidelidade">
            {(dados.pontos || []).length === 0 ? <p className="text-[13px] text-[#667085]">Sem pontos nesta venda.</p> : (
              <ul className="divide-y divide-[#E5E7EB]">
                {dados.pontos.map((p, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2 text-[13px] text-[#1F2933]">
                    <span className="min-w-0">{p.descricao || p.tipo}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{p.pontos > 0 ? "+" : ""}{p.pontos} pts</span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </>
      )}
      {estornando && (
        <EstornoDeVenda supabase={supabase} vendaId={vendaId} onFechar={() => setEstornando(false)}
          onEstornado={() => { atualizar(); onMudou?.(); }} />
      )}
    </ModalCentral>
  );
}
