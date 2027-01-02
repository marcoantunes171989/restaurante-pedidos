import { comandaVisivel } from "../../../lib/numeroPedido.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listarDocumentosFiscais } from "../../../lib/fiscal/notasFiscais";
import { buscarConfigFiscalVenda, buscarEmitenteFiscal, configVendaParaSelo } from "../../../lib/fiscal/fiscalApi";
import { listarVendasCaixa, vendasDoBalcao, ROTULO_TIPO } from "../../../lib/fiscal/vendaCaixa";
import CupomVendaBalcao from "./CupomVendaBalcao";
import PainelNota from "./PainelNota";
import useEmissaoDaVenda from "./useEmissaoDaVenda";
import FiltroPeriodo from "../../FiltroPeriodo.jsx";
import { intervaloPeriodo } from "../../../lib/relatorios/analiseVendas.js";
import { EmptyState } from "../../Estados.jsx";
import { PrimeButton } from "../../Prime.jsx";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../Lista.jsx";

// Tela "Venda Balcão": vendas JÁ PAGAS que ainda não têm nota fiscal. A venda é consultada (cupom) e transformada em NFC-e ou NF-e
// com os MESMOS itens, valores e formas de pagamento do caixa: nada disso é editável aqui. Emitir de novo nunca duplica (a chave de
// idempotência vem dos pedidos) e venda que já tem nota (qualquer situação) nem aparece.
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function VendasSemNotaFiscal({ supabase, lojaInfo, orders = [], produtos = [], formasPagamento = [], ctxFiscal = {}, impressoras = [] }) {
  const lojaId = lojaInfo?.id ?? null;
  // Filtro de período: "7" dias por padrão; as datas só valem quando o período é "datas" (intervalo escolhido).
  const [periodo, setPeriodo] = useState("7");
  const [dataInicial, setDataInicial] = useState("");
  const [dataFinal, setDataFinal] = useState("");
  const [dados, setDados] = useState({ carregando: true, documentos: [], registros: [], erro: "", avisoRegistro: "" });
  const [fiscal, setFiscal] = useState({ carregando: true, emitente: null, config: null });
  const [abertaId, setAbertaId] = useState(null);
  const [cupom, setCupom] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [base, setBase] = useState(() => Date.now()); // "agora" do período: só muda ao recarregar a lista

  useEffect(() => {
    let vivo = true;
    Promise.all([listarDocumentosFiscais(supabase, lojaId, { limite: 200 }), listarVendasCaixa(supabase, lojaId)])
      .then(([documentos, reg]) => { if (vivo) { setDados({ carregando: false, documentos, registros: reg.vendas, erro: "", avisoRegistro: reg.ok ? "" : reg.erro }); setBase(Date.now()); } })
      .catch((e) => { if (vivo) setDados({ carregando: false, documentos: [], registros: [], erro: e.message, avisoRegistro: "" }); });
    return () => { vivo = false; };
  }, [supabase, lojaId, recarga]);
  useEffect(() => {
    let vivo = true;
    Promise.all([buscarEmitenteFiscal(supabase, lojaId), buscarConfigFiscalVenda(supabase, lojaId)])
      .then(([emitente, c]) => { if (vivo) setFiscal({ carregando: false, emitente, config: configVendaParaSelo(c) }); })
      .catch(() => { if (vivo) setFiscal({ carregando: false, emitente: null, config: null }); });
    return () => { vivo = false; };
  }, [supabase, lojaId]);

  const [desde, ate] = useMemo(() => intervaloPeriodo(periodo, dataInicial, dataFinal, new Date(base)), [periodo, dataInicial, dataFinal, base]);
  const vendas = useMemo(() => vendasDoBalcao({ registros: dados.registros, orders, documentos: dados.documentos, lojaId, desde })
    .filter((v) => !v.quando || new Date(v.quando) <= ate), [dados.registros, orders, dados.documentos, lojaId, desde, ate]);
  const { nfceDisponivel, nfeDisponivel, emissaoLigada, impressorasNfce, impressorasNfe, emitir, imprimir, ocupado, resultado, setResultado } = useEmissaoDaVenda({
    supabase, fiscal, produtos, formasPagamento, ctxFiscal, impressoras,
    onEmitida: useCallback(() => { setAbertaId(null); setRecarga((r) => r + 1); }, []),
  });

  // O recado fica no topo e a venda pode estar lá embaixo na lista: sem rolar, parecia que nada tinha acontecido.
  const recado = useRef(null);
  useEffect(() => { if (resultado) recado.current?.scrollIntoView?.({ block: "center", behavior: "smooth" }); }, [resultado]);

  return (
    <section className="pdv-toque space-y-4" aria-label="Vendas pagas sem nota fiscal" data-testid="vendas-sem-nota-tela">
      <BarraDaLista>
        <FiltroPeriodo valor={periodo} onMudar={(v) => { setPeriodo(v); setAbertaId(null); }} ini={dataInicial} fim={dataFinal} onIni={setDataInicial} onFim={setDataFinal} />
        <PrimeButton variante="ghost" onClick={() => setRecarga((r) => r + 1)}>Atualizar</PrimeButton>
      </BarraDaLista>
      <p className="text-[13px] text-[var(--pp-text-muted)]">A lei exige a nota na venda. Antes de deixar alguma sem emitir, confirme com o contador.</p>

      {dados.erro && <p className="text-sm font-semibold text-[var(--pp-danger)]" data-testid="vsn-erro">{dados.erro}</p>}
      {dados.avisoRegistro && <p className="text-sm font-semibold text-[#012E46]" data-testid="vsn-sem-registro">{dados.avisoRegistro}</p>}
      {!dados.carregando && !fiscal.carregando && !emissaoLigada && <p className="text-sm font-semibold text-[#012E46]" data-testid="vsn-sem-emissao">A emissão de NFC-e e de NF-e desta empresa não está ligada (Parâmetros › Dados da Empresa / Emissão). Ligue antes de emitir.</p>}
      {dados.carregando && <p className="text-sm text-[var(--pp-text-muted)]">Conferindo quais vendas já têm nota…</p>}
      {resultado && (
        <div ref={recado} role="status" className={`flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm font-semibold ${resultado.ok ? "border-[#15803D]/30 bg-[#EAF6EE] text-[var(--pp-success-text)]" : "border-[var(--pp-danger-border)] bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]"}`}>
          <span data-testid="resultado-emissao">{resultado.texto}</span>
          {resultado.documentoId && <PrimeButton variante="ghost" onClick={imprimir} data-testid="btn-imprimir-nota">Imprimir nota fiscal</PrimeButton>}
        </div>
      )}

      {!dados.carregando && !dados.erro && vendas.length === 0 && <EmptyState compacto data-testid="vsn-vazio" titulo="Nenhuma venda paga sem nota neste período." dica="" />}

      {vendas.length > 0 && (
        <ul className={CLASSE_LISTA} data-testid="vsn-lista">
          {vendas.map((v) => {
            const aberta = abertaId === v.id;
            const nome = `${v.mesa || "Pedido"}${v.comandas.some(comandaVisivel) ? ` · ${v.comandas.map(comandaVisivel).filter(Boolean).join(", ")}` : ""}`;
            return (
              <li key={v.id} data-testid="venda-balcao">
                <div className={CLASSE_LINHA}>
                  <div className="min-w-0 flex-[1_1_14rem] max-sm:basis-full">
                    <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{nome}</p>
                    <p className="break-words text-[13px] text-[var(--pp-text-muted)]">{dataHora(v.quando)} · {v.itens} {v.itens === 1 ? "item" : "itens"} · {v.pedidosIds.join(", ")}</p>
                    {v.tentativa > 0 && <p className="text-[13px] text-[#8A5200]">O número anterior foi descartado.</p>}
                    {!v.registrada && <p className="text-[13px] text-[#8A5200]" data-testid="venda-sem-registro">Sem o registro do fechamento, não dá para emitir a nota por aqui.</p>}
                  </div>
                  {v.tipo && v.tipo !== "balcao" && <Situacao tom="destaque">{ROTULO_TIPO[v.tipo]} não emitida</Situacao>}
                  <span className="text-sm font-semibold tabular-nums text-[#012E46] max-sm:mr-auto sm:w-24 sm:text-right">{brl(v.total)}</span>
                  <AcoesDaLinha>
                    <AcaoDaLinha onClick={() => setCupom(v)} aria-label={`Ver venda de ${nome}`} data-testid="btn-cupom">Ver venda</AcaoDaLinha>
                    {v.registrada && (
                      <AcaoDaLinha disabled={!emissaoLigada || ocupado} aria-expanded={aberta} aria-label={`${aberta ? "Fechar" : "Emitir nota"} de ${nome}`}
                        onClick={() => { setAbertaId(aberta ? null : v.id); setResultado(null); }} data-testid="btn-abrir-emissao">{aberta ? "Fechar" : "Emitir nota"}</AcaoDaLinha>
                    )}
                  </AcoesDaLinha>
                </div>
                {aberta && (
                  <div className="px-4 pb-4">
                    <PainelNota venda={v} supabase={supabase} nfceDisponivel={nfceDisponivel} nfeDisponivel={nfeDisponivel} entregaConfig={fiscal.config?.entregaNfce}
                      ufEmitente={fiscal.emitente?.uf} ocupado={ocupado} onEmitir={emitir} impressorasNfce={impressorasNfce} impressorasNfe={impressorasNfe} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {cupom && <CupomVendaBalcao venda={cupom} lojaInfo={lojaInfo} emitente={fiscal.emitente} onFechar={() => setCupom(null)} />}
    </section>
  );
}
