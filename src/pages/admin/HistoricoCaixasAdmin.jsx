import { useEffect, useState } from "react";
import { CLASSE_LINHA, CLASSE_LISTA, FiltroContado, Situacao } from "../../components/Lista.jsx";
import Paginacao from "../../components/Paginacao.jsx";
import { PageHeader, CampoMoeda, EmptyState, PrimeModal, PrimeButton } from "../../components/Prime";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { buscarRegras } from "../../lib/tesouraria.js";

// Admin — Histórico de Caixas: os caixas já fechados e a conferência da tesouraria (migration 278).
// Separado do Fechamento de Caixa, que mostra só a sessão atual. Com a migration 401, quem confere usa a tela
// Conferência da Tesouraria, às cegas: aqui os valores do caixa ainda não conferido ficam escondidos; se a
// empresa permitir (Parâmetros do caixa), um botão os mostra e o uso vai para a Auditoria.

const POR_PAGINA = 20;
const diaEHora = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function HistoricoCaixasAdmin({ caixas = [], api, operadores = [], supabase = null, lojaId = null, onTesouraria, onMostrarValores }) {
  const [filtro, setFiltro] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const [conferindoCaixa, setConferindoCaixa] = useState(null);
  const [proximoFundo, setProximoFundo] = useState(null);
  // Regras da empresa (migration 401). undefined: ainda lendo, e nada aparece; null: banco sem a 401, tudo como antes.
  const [regras, setRegras] = useState(supabase?.rpc && lojaId != null ? undefined : null);
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    let vivo = true;
    // Falha na leitura: vale a regra mais fechada.
    if (supabase?.rpc && lojaId != null) buscarRegras(supabase, lojaId).then((r) => { if (vivo) setRegras(r); }).catch(() => { if (vivo) setRegras({}); });
    return () => { vivo = false; };
  }, [supabase, lojaId]);
  const escondido = (c) => regras !== null && !(regras?.mostrarValores && mostrar) && c.tesourariaStatus !== "conferido";
  const fechados = caixas.filter((c) => c.status === "fechado");
  const daSituacao = (id) => fechados.filter((c) => id === "todos" || (c.tesourariaStatus === "conferido") === (id === "conferido"));
  const naTela = daSituacao(filtro);
  const totalPaginas = Math.max(1, Math.ceil(naTela.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const nomeOperador = (id) => operadores.find((o) => o.id === id)?.nome || null;

  async function confirmar() {
    const ok = await api.conferir(conferindoCaixa.id, proximoFundo || 0);
    if (ok) { setConferindoCaixa(null); setProximoFundo(null); }
  }

  return (
    <main className="space-y-3">
      <PageHeader
        titulo="Histórico de caixas"
        descricao="Caixas já fechados e a conferência da tesouraria."
        acao={regras?.mostrarValores && fechados.some((c) => c.tesourariaStatus !== "conferido") ? <PrimeButton variante="ghost" aria-pressed={mostrar} onClick={() => { if (!mostrar) onMostrarValores?.(); setMostrar((v) => !v); }}>{mostrar ? "Esconder valores a conferir" : "Mostrar valores a conferir"}</PrimeButton> : null}
      />

      {fechados.length === 0 ? <EmptyState titulo="Nenhum caixa fechado ainda" dica="Os caixas aparecem aqui depois do fechamento." /> : (
        <>
          <FiltroContado valor={filtro} onMudar={(v) => { setFiltro(v); setPagina(1); }} opcoes={[["todos", "Todos"], ["conferir", "A conferir"], ["conferido", "Conferidos"]].map(([id, nome]) => [id, nome, daSituacao(id).length])} />
          {naTela.length === 0 ? <EmptyState titulo="Nenhum caixa nesta situação" dica="Escolha outra situação." /> : (
            <ul className={CLASSE_LISTA}>
              {naTela.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA).map((c) => {
                const diferenca = c.diferenca ?? 0;
const abriu = nomeOperador(c.operadorAberturaId), fechou = nomeOperador(c.operadorFechamentoId);
                const quem = [c.abertoEmISO && `Abriu em ${diaEHora(c.abertoEmISO)}${abriu ? ` com ${abriu}` : ""}`, fechou && fechou !== abriu && `fechou com ${fechou}`].filter(Boolean).join(", ");
                const valor = (rotulo, v, cor = "text-[var(--pp-text)]") => <div className="min-w-[6.5rem] sm:w-28 sm:text-right"><p className="text-[13px] text-[var(--pp-text-muted)]">{rotulo}</p><p className={`text-sm font-semibold tabular-nums ${escondido(c) ? "text-[var(--pp-text-muted)]" : cor}`}>{escondido(c) ? "•••" : v != null ? formatCurrency(v) : "—"}</p></div>;
                return (
                  <li key={c.id} className={CLASSE_LINHA}>
                    <div className="min-w-0 flex-[1_1_13rem]">
                      <p className="text-sm font-medium text-[var(--pp-text)]">{c.fechadoEmISO ? `Fechou em ${diaEHora(c.fechadoEmISO)}` : "—"}</p>
                      {quem && <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{quem}</p>}
                    </div>
                    {valor("Esperado", c.valorEsperado)}
                    {valor("Contado", c.valorFechamento)}
                    {valor("Diferença", c.diferenca, diferenca < 0 ? "text-[var(--pp-danger)]" : diferenca > 0 ? "text-[#8A5200]" : "text-[var(--pp-success)]")}
                    <div className="flex justify-end sm:w-28">
                      {c.tesourariaStatus === "conferido" ? <Situacao tom="ok">Conferido</Situacao>
                        : regras !== null && !regras?.confere ? <Situacao tom="destaque">A conferir</Situacao>
                        : <PrimeButton onClick={() => (regras ? onTesouraria() : setConferindoCaixa(c))} variante="ghost" compacto>Conferir</PrimeButton>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={naTela.length} porPagina={POR_PAGINA} onMudar={setPagina} rotulo="caixas" />
        </>
      )}

      {conferindoCaixa && (
        <PrimeModal
          titulo="Conferir tesouraria"
          subtitulo={`Código ${conferindoCaixa.codigoConferencia || "—"} · dinheiro informado ${formatCurrency(conferindoCaixa.valorFechamento)}`}
          maxWidth="max-w-sm"
          onFechar={() => setConferindoCaixa(null)}
          footer={(
            <>
              <PrimeButton onClick={() => setConferindoCaixa(null)} variante="ghost">Cancelar</PrimeButton>
              <PrimeButton onClick={confirmar} >Confirmar conferência</PrimeButton>
            </>
          )}
        >
          <CampoMoeda rotulo="Fundo de troco do próximo turno" value={proximoFundo} onChange={setProximoFundo} autoFocus />
        </PrimeModal>
      )}
    </main>
  );
}
