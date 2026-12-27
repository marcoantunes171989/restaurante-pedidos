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
    <section className="pdv-toque rounded-xl border border-[var(--pp-border)] bg-white p-3 sm:p-4" aria-label="Vendas pagas sem nota fiscal" data-testid="vendas-sem-nota-tela">
      <p className="text-xs text-[var(--pp-text-muted)]">Vendas pagas que ainda não têm nota. Nota com problema fica em Notas emitidas.</p>
      <p className="mt-1 text-xs font-semibold text-[#8A5200]">A lei exige a nota na venda. Antes de deixar alguma sem emitir, confirme com o contador.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <FiltroPeriodo valor={periodo} onMudar={(v) => { setPeriodo(v); setAbertaId(null); }} ini={dataInicial} fim={dataFinal} onIni={setDataInicial} onFim={setDataFinal} />
        <PrimeButton variante="ghost" onClick={() => setRecarga((r) => r + 1)}>Atualizar</PrimeButton>
      </div>

      {dados.erro && <p className="mt-2 text-xs font-semibold text-[#C81E4A]" data-testid="vsn-erro">{dados.erro}</p>}
      {dados.avisoRegistro && <p className="mt-2 text-xs font-semibold text-[#012E46]" data-testid="vsn-sem-registro">{dados.avisoRegistro}</p>}
      {!dados.carregando && !fiscal.carregando && !emissaoLigada && <p className="mt-2 text-xs font-semibold text-[#012E46]" data-testid="vsn-sem-emissao">A emissão de NFC-e e de NF-e desta empresa não está ligada (Parâmetros › Dados da Empresa / Emissão). Ligue antes de emitir.</p>}
      {dados.carregando && <p className="mt-2 text-xs text-[var(--pp-text-muted)]">Conferindo quais vendas já têm nota…</p>}
      {resultado && (
        <div ref={recado} role="status" className={`mt-3 flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm font-semibold ${resultado.ok ? "border-[#1F7A3D]/30 bg-[#EAF6EE] text-[#1F7A3D]" : "border-[#F5C2CD] bg-[#FDECEF] text-[#C81E4A]"}`}>
          <span data-testid="resultado-emissao">{resultado.texto}</span>
          {resultado.documentoId && <PrimeButton variante="ghost" onClick={imprimir} data-testid="btn-imprimir-nota">Imprimir nota fiscal</PrimeButton>}
        </div>
      )}

      {!dados.carregando && !dados.erro && vendas.length === 0 && <EmptyState compacto className="mt-3" data-testid="vsn-vazio" titulo="Nenhuma venda paga sem nota neste período." dica="" />}

      {vendas.length > 0 && (
        <ul className="mt-3 space-y-2" data-testid="vsn-lista">
          {vendas.map((v) => {
            const aberta = abertaId === v.id;
            return (
              <li key={v.id} className="rounded-xl border border-[var(--pp-border)] p-3" data-testid="venda-balcao">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-[1_1_12rem] basis-52">
                    <p className="text-[13px] font-semibold text-[var(--pp-text)]">{v.mesa || "Pedido"}{v.comandas.length ? ` · ${v.comandas.join(", ")}` : ""}
                      {v.tipo && <span className="ml-1 rounded-md bg-[var(--pp-bg)] px-1.5 py-0.5 text-xs font-semibold text-[var(--pp-text-body)]">{v.tipo === "balcao" ? ROTULO_TIPO.balcao : `${ROTULO_TIPO[v.tipo]} não emitida`}</span>}
                      {v.tentativa > 0 && <span className="ml-1 rounded-md bg-[#FEF3E2] px-1.5 py-0.5 text-xs font-semibold text-[#8A5200]">número anterior descartado</span>}</p>
                    <p className="break-words text-xs text-[var(--pp-text-muted)]">{dataHora(v.quando)} · {v.itens} {v.itens === 1 ? "item" : "itens"} · {v.pedidosIds.join(", ")}</p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-[var(--pp-text)]">{brl(v.total)}</span>
                  <div className="flex w-full gap-2 sm:w-auto">
                    <PrimeButton variante="ghost" className="flex-1 sm:flex-none" onClick={() => setCupom(v)} data-testid="btn-cupom">Ver venda</PrimeButton>
                    {v.registrada && (
                      <PrimeButton className="flex-1 sm:flex-none" disabled={!emissaoLigada || ocupado} aria-expanded={aberta}
                        onClick={() => { setAbertaId(aberta ? null : v.id); setResultado(null); }} data-testid="btn-abrir-emissao">{aberta ? "Fechar" : "Emitir nota"}</PrimeButton>
                    )}
                  </div>
                </div>
                {!v.registrada && <p className="mt-1.5 text-xs text-[#8A5200]" data-testid="venda-sem-registro">Venda sem o registro do fechamento (anterior a esta versão ou não guardada): sem os valores cobrados, não é possível emitir a nota por aqui.</p>}
                {aberta && (
                  <PainelNota venda={v} supabase={supabase} nfceDisponivel={nfceDisponivel} nfeDisponivel={nfeDisponivel} entregaConfig={fiscal.config?.entregaNfce}
                    ufEmitente={fiscal.emitente?.uf} ocupado={ocupado} onEmitir={emitir} impressorasNfce={impressorasNfce} impressorasNfe={impressorasNfe} />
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
