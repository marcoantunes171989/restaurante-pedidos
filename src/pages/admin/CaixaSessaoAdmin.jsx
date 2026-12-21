import { useEffect, useState } from "react";
import { LockKeyhole, Unlock, Users } from "lucide-react";
import { PageHeader, PrimeButton, CampoMoeda, CampoSelect, CampoTexto, PrimeModal } from "../../components/Prime";
import { IconPagamento } from "../../components/PrimeIcons";
import ResumoFiscalCaixa from "../../components/fiscal/ResumoFiscalCaixa";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { resumoDoCaixa, saiDoCaixa } from "../../lib/caixaResumo";
import { EMISSAO_FISCAL_PDV_ATIVA } from "../../lib/fiscal/emissaoPdv";
import CredenciaisOperador from "../../components/admin/CredenciaisOperador";
import { controlaFinanceiroCaixa, semControleDeCaixa, pdvsLivres, pdvPadraoDaLoja, operadorPorCodigo, validarAberturaCaixa, validarFechamentoCaixa } from "../../lib/caixaControle.js";

// ════════════════════════════════════════════════════════════
//  Admin — Fechamento de Caixa (migration 042)
//  Abrir o caixa, suprimento/sangria, fechar com a conferência e o histórico
//  (com a conferência da tesouraria). Saiu do App.jsx para poder ser testada e
//  vista sozinha; recebe o cliente `supabase` por prop (só o resumo fiscal usa).
// ════════════════════════════════════════════════════════════
export default function CaixaSessaoAdmin({ caixaAberto, caixas = [], api, operadores = [], operadoresApi = null, supabase = null, usuarioNome = "", mostrarHistorico = true, politica = null, pdvs = [], avisar = () => {} }) {
  const [movs, setMovs] = useState([]);
  const [abrindo, setAbrindo] = useState(null);    // fundo de troco (número ou null)
  const [opTipo, setOpTipo] = useState(null);      // 'suprimento' | 'sangria'
  const [opValor, setOpValor] = useState(null);
  const [opDesc, setOpDesc] = useState("");
  const [fechando, setFechando] = useState(false);
  const [contado, setContado] = useState(null);

  // Operador de caixa (migration 266) — pessoa física que opera o PDV, distinta do usuário do
  // painel. Só fica obrigatório selecionar na abertura/fechamento quando a loja já cadastrou
  // algum operador ativo — sem isso, o caixa continua abrindo normalmente (como sempre foi).
  const operadoresAtivos = operadores.filter((o) => o.ativo !== false);
  const [operadorAbertura, setOperadorAbertura] = useState("");
  const [operadorFechamento, setOperadorFechamento] = useState("");
  const [modalOperadores, setModalOperadores] = useState(false);
  // Conferência da tesouraria (migration 278, Relatório de Fechamento F12).
  const [conferindoCaixa, setConferindoCaixa] = useState(null);
  const [proximoFundoInput, setProximoFundoInput] = useState(null);
  // Ao abrir o fechamento, "quem está fechando" já vem com quem abriu o caixa.
  function abrirFechamento() {
    setOperadorFechamento(caixaAberto?.operadorAberturaId ? String(caixaAberto.operadorAberturaId) : "");
    setFechando(true);
  }
  // Controle financeiro SIM (migration 360): PDV + operador (código) + senha na abertura e no fechamento.
  const controla = controlaFinanceiroCaixa(politica);
  const semControle = semControleDeCaixa(politica);
  const livres = pdvsLivres(pdvs, caixas, caixas[0]?.lojaId ?? null);
  const [pdvEscolhido, setPdvEscolhido] = useState("");
  const [credAbertura, setCredAbertura] = useState({ codigo: "", senha: "" });
  const [credFechamento, setCredFechamento] = useState({ codigo: "", senha: "" });
  const pdvSelecionado = pdvEscolhido || String((pdvPadraoDaLoja(livres)?.id ?? livres[0]?.id) ?? "");
  const nomePdv = (id) => pdvs.find((p) => p.id === id)?.nome || null;
  async function abrir() {
    if (controla) {
      const operador = operadorPorCodigo(operadores, credAbertura.codigo);
      const v = validarAberturaCaixa({ pdvId: pdvSelecionado, operador, senha: credAbertura.senha });
      if (!v.ok) return avisar(v.motivo);
      const ok = await api.abrir(abrindo || 0, operador.id, { pdvId: Number(pdvSelecionado), senha: credAbertura.senha });
      if (ok) { setAbrindo(null); setCredAbertura({ codigo: "", senha: "" }); }
      return;
    }
    const ok = await api.abrir(abrindo || 0, operadorAbertura ? Number(operadorAbertura) : null);
    if (ok) { setAbrindo(null); setOperadorAbertura(""); }
  }

  // Carrega as movimentações do caixa aberto (sem caixa aberto, a lista é vazia).
  useEffect(() => {
    let vivo = true;
    if (caixaAberto && api?.fetchMovimentos) { api.fetchMovimentos(caixaAberto.id).then((m) => { if (vivo) setMovs(m || []); }).catch(() => {}); }
    return () => { vivo = false; };
    // Só recarrega quando muda o caixa: `api` chega como objeto novo a cada render do App.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caixaAberto?.id]);
  const movimentos = caixaAberto ? movs : [];

  const { suprimentos, sangrias, porForma: vendasPorForma, totalVendido: vendas, quantidadeDeVendas, totalEstornado, esperadoEmDinheiro: esperadoDinheiro } = resumoDoCaixa(movimentos, caixaAberto?.valorAbertura || 0);
  // Usuário de caixa não vê o histórico de caixas já fechados (só a gestão vê).
  const fechados = mostrarHistorico ? caixas.filter((c) => c.status === "fechado") : [];

  async function recarregar() { if (caixaAberto && api?.fetchMovimentos) setMovs(await api.fetchMovimentos(caixaAberto.id).catch(() => [])); }
  async function confirmarOp() {
    const ok = await api.movimentar(opTipo, opValor || 0, opDesc);
    if (ok) { setOpTipo(null); setOpValor(null); setOpDesc(""); await recarregar(); }
  }
  async function confirmarFechamento() {
    const c = contado || 0;
    if (controla) {
      const operador = operadorPorCodigo(operadores, credFechamento.codigo);
      const v = validarFechamentoCaixa({ operador, senha: credFechamento.senha });
      if (!v.ok) return avisar(v.motivo);
      const ok = await api.fechar(c, esperadoDinheiro, c - esperadoDinheiro, operador.id, null, credFechamento.senha);
      if (ok) { setFechando(false); setContado(null); setCredFechamento({ codigo: "", senha: "" }); }
      return;
    }
    const ok = await api.fechar(c, esperadoDinheiro, c - esperadoDinheiro, operadorFechamento ? Number(operadorFechamento) : null);
    if (ok) { setFechando(false); setContado(null); }
  }
  // "Eu mesmo" (valor vazio) é sempre válido: o próprio usuário logado é o operador/vendedor.
  // A escolha só aparece quando a loja tem operadores cadastrados; nunca bloqueia a abertura.
  const precisaOperador = false;
  const mostraSeletorOperador = operadoresAtivos.length > 0;
  const rotuloEuMesmo = usuarioNome ? `Eu mesmo (${usuarioNome})` : "Eu mesmo";
  const nomeOperador = (id) => operadores.find((o) => o.id === id)?.nome || null;
  const diferencaContada = contado != null ? contado - esperadoDinheiro : null;
  const abrirOperacao = (tipo) => { setOpTipo(tipo); setOpValor(null); setOpDesc(""); };

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconPagamento />}
        titulo="Fechamento de Caixa"
        descricao="Abra o caixa, registre suprimentos e sangrias e feche com a conferência de valores."
        acao={operadoresApi && !controla ? (
          <PrimeButton variante="ghost" onClick={() => setModalOperadores(true)}><Users className="h-4 w-4" aria-hidden="true" /> Operadores de caixa</PrimeButton>
        ) : null}
      />

      {semControle ? (
        <section className="mx-auto w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-5" data-testid="caixa-sem-controle">
          <h3 className="text-[15px] font-semibold text-[#012E46]">Esta empresa não controla o financeiro do caixa</h3>
          <p className="mt-1 text-[13px] text-[#667085]">Não há abertura nem fechamento de caixa: as vendas usam o PDV padrão{pdvPadraoDaLoja(pdvs) ? <> (<b>{pdvPadraoDaLoja(pdvs).nome}</b>)</> : ""}. Para controlar turno, fundo de troco e conferência, altere em Configurações › Controle financeiro do caixa.</p>
        </section>
      ) : !caixaAberto ? (
        <section className="mx-auto w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]"><Unlock className="h-[18px] w-[18px]" aria-hidden="true" /></span>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-[#012E46]">Caixa fechado</h3>
              <p className="text-[13px] text-[#667085]">Informe o fundo de troco para abrir o turno.</p>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            <CampoMoeda modo="reais" rotulo="Fundo de troco" value={abrindo} onChange={setAbrindo} />
            {controla && (
              <>
                <CampoSelect rotulo="PDV *" value={pdvSelecionado} onChange={(e) => setPdvEscolhido(e.target.value)}>
                  {livres.length === 0 && <option value="">Nenhum PDV livre — cadastre ou feche um caixa</option>}
                  {livres.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.nome}</option>)}
                </CampoSelect>
                <CredenciaisOperador operadores={operadores} valor={credAbertura} onChange={setCredAbertura} rotulo="Operador" />
              </>
            )}
            {!controla && mostraSeletorOperador && (
              <CampoSelect rotulo="Quem está abrindo o caixa" value={operadorAbertura} onChange={(e) => setOperadorAbertura(e.target.value)}>
                <option value="">{rotuloEuMesmo}</option>
                {operadoresAtivos.map((o) => <option key={o.id} value={o.id}>{o.nome} ({o.codigo})</option>)}
              </CampoSelect>
            )}
            <button type="button" onClick={abrir} disabled={precisaOperador && !operadorAbertura} className={`${CAIXA_BTN_PRIMARIO} w-full`}>Abrir caixa</button>
          </div>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-2 divide-x divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white lg:grid-cols-4 lg:divide-y-0">
            <MetricaCaixa rotulo="Aberto em" valor={caixaAberto.abertoEmISO ? new Date(caixaAberto.abertoEmISO).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"} sub={[nomePdv(caixaAberto.pdvId), nomeOperador(caixaAberto.operadorAberturaId)].filter(Boolean).join(" · ") || "sessão atual"} />
            <MetricaCaixa rotulo="Total vendido" valor={formatCurrency(vendas)} sub={`${quantidadeDeVendas} venda(s)${totalEstornado > 0 ? ` · estornado ${formatCurrency(totalEstornado)}` : ""}`} cor="text-[#1F7A3D]" />
            <MetricaCaixa rotulo="Suprimentos − Sangrias" valor={formatCurrency(suprimentos - sangrias)} sub={`+${formatCurrency(suprimentos)} / −${formatCurrency(sangrias)}`} />
            <MetricaCaixa rotulo="Esperado em dinheiro" valor={formatCurrency(esperadoDinheiro)} sub="abertura + dinheiro − sangria" />
          </section>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => abrirOperacao("suprimento")} className={CAIXA_BTN_SECUNDARIO}>+ Suprimento</button>
            <button type="button" onClick={() => abrirOperacao("sangria")} className={CAIXA_BTN_SECUNDARIO}>− Sangria</button>
            <button type="button" onClick={abrirFechamento} className={`${CAIXA_BTN_PRIMARIO} ml-auto`}><LockKeyhole className="h-4 w-4" aria-hidden="true" /> Fechar caixa</button>
          </div>

          {/* Vendas por forma de pagamento */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white">
            <h3 className="border-b border-[#E5E7EB] px-4 py-3 text-sm font-semibold text-[#012E46]">Vendas por forma de pagamento</h3>
            {Object.keys(vendasPorForma).length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-[#667085]">Nenhuma venda registrada nesta sessão.</p>
            ) : (
              <ul className="grid gap-x-8 px-4 py-1 sm:grid-cols-2">
                {Object.entries(vendasPorForma).map(([f, v]) => (
                  <li key={f} className="flex items-center justify-between gap-3 border-b border-[#F2F4F7] py-2 text-[13px]">
                    <span className="text-[#111111]">{f}</span><span className="font-semibold tabular-nums text-[#012E46]">{formatCurrency(v)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Movimentações */}
          {movimentos.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <h3 className="border-b border-[#E5E7EB] px-4 py-3 text-sm font-semibold text-[#012E46]">Movimentações</h3>
              <div className="max-h-64 overflow-y-auto">
                {[...movimentos].reverse().map((m) => (
                  <div key={m.id} className="flex items-center gap-3 border-t border-[#F2F4F7] px-4 py-2 text-[13px] first:border-t-0">
                    <span className={`w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-semibold capitalize ${m.tipo === "venda" ? "bg-[#ECFDF3] text-[#1F7A3D]" : m.tipo === "suprimento" ? "bg-[#012E46]/[0.07] text-[#012E46]" : saiDoCaixa(m) ? "bg-[#FFF4E5] text-[#B45309]" : "bg-[#F2F4F7] text-[#475467]"}`}>{m.tipo}</span>
                    <span className="min-w-0 flex-1 truncate text-[#667085]">{m.descricao || "—"}</span>
                    <span className={`font-semibold tabular-nums ${saiDoCaixa(m) ? "text-[#B45309]" : "text-[#111111]"}`}>{saiDoCaixa(m) ? "−" : "+"}{formatCurrency(m.valor)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* Histórico de caixas fechados */}
      {fechados.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
          <h3 className="border-b border-[#E5E7EB] px-4 py-3 text-sm font-semibold text-[#012E46]">Caixas fechados</h3>
          <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_1fr] gap-2 bg-[#F9FAFB] px-4 py-2 text-[11px] font-semibold uppercase tracking-widest text-[#667085] sm:grid"><span>Período</span><span className="text-right">Esperado</span><span className="text-right">Contado</span><span className="text-right">Diferença</span><span className="text-right">Tesouraria</span></div>
          {fechados.map((c) => (
            <div key={c.id} className="grid grid-cols-2 items-center gap-x-2 gap-y-1 border-t border-[#F2F4F7] px-4 py-2.5 text-[13px] sm:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
              <span className="col-span-2 text-[#111111] sm:col-span-1">
                {c.abertoEmISO ? new Date(c.abertoEmISO).toLocaleDateString("pt-BR") : "—"} {c.fechadoEmISO ? `· fechou ${new Date(c.fechadoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
                {(nomeOperador(c.operadorAberturaId) || nomeOperador(c.operadorFechamentoId)) && (
                  <span className="block text-[12px] text-[#667085]">{[nomeOperador(c.operadorAberturaId) && `abriu: ${nomeOperador(c.operadorAberturaId)}`, nomeOperador(c.operadorFechamentoId) && `fechou: ${nomeOperador(c.operadorFechamentoId)}`].filter(Boolean).join(" · ")}</span>
                )}
              </span>
              <span className="text-right tabular-nums text-[#475467]">{c.valorEsperado != null ? formatCurrency(c.valorEsperado) : "—"}</span>
              <span className="text-right tabular-nums text-[#475467]">{c.valorFechamento != null ? formatCurrency(c.valorFechamento) : "—"}</span>
              <span className={`text-right font-semibold tabular-nums ${(c.diferenca ?? 0) < 0 ? "text-[#C81E4A]" : (c.diferenca ?? 0) > 0 ? "text-[#B45309]" : "text-[#1F7A3D]"}`}>{c.diferenca != null ? formatCurrency(c.diferenca) : "—"}</span>
              <span className="col-span-2 text-right sm:col-span-1">
                {c.tesourariaStatus === "conferido" ? (
                  <span className="inline-flex items-center rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-semibold text-[#1F7A3D]">Conferido</span>
                ) : (
                  <button type="button" onClick={() => setConferindoCaixa(c)} className="rounded-lg border border-[#012E46]/30 px-2.5 py-1 text-[12px] font-semibold text-[#012E46] transition hover:bg-[#012E46]/[0.05]">Conferir</button>
                )}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Conferência da tesouraria (migration 278, Relatório de Fechamento F12) */}
      {conferindoCaixa && (
        <PrimeModal
          titulo="Conferir tesouraria"
          subtitulo={`Código ${conferindoCaixa.codigoConferencia || "—"} · dinheiro informado ${formatCurrency(conferindoCaixa.valorFechamento)}`}
          maxWidth="max-w-sm"
          onFechar={() => setConferindoCaixa(null)}
          footer={(
            <>
              <button type="button" onClick={() => setConferindoCaixa(null)} className={CAIXA_BTN_SECUNDARIO}>Cancelar</button>
              <button type="button" className={CAIXA_BTN_PRIMARIO}
                onClick={async () => { const ok = await api.conferir(conferindoCaixa.id, proximoFundoInput || 0); if (ok) { setConferindoCaixa(null); setProximoFundoInput(null); } }}>
                Confirmar conferência
              </button>
            </>
          )}
        >
          <CampoMoeda modo="reais" rotulo="Fundo de troco do próximo turno" value={proximoFundoInput} onChange={setProximoFundoInput} autoFocus />
        </PrimeModal>
      )}

      {/* Modal suprimento/sangria */}
      {opTipo && (
        <PrimeModal
          titulo={opTipo === "suprimento" ? "Registrar suprimento" : "Registrar sangria"}
          subtitulo={opTipo === "suprimento" ? "Adicione uma entrada de dinheiro ao caixa atual." : "Registre uma retirada de dinheiro do caixa atual."}
          maxWidth="max-w-sm"
          onFechar={() => setOpTipo(null)}
          footer={(
            <>
              <button type="button" onClick={() => setOpTipo(null)} className={CAIXA_BTN_SECUNDARIO}>Cancelar</button>
              <button type="button" onClick={confirmarOp} className={CAIXA_BTN_PRIMARIO}>Registrar</button>
            </>
          )}
        >
          <div className="space-y-3">
            <CampoMoeda modo="reais" rotulo="Valor *" value={opValor} onChange={setOpValor} autoFocus />
            <CampoTexto rotulo="Motivo (opcional)" value={opDesc} onChange={(e) => setOpDesc(e.target.value)} placeholder={opTipo === "suprimento" ? "Ex.: reforço de troco" : "Ex.: pagamento de fornecedor"} />
          </div>
        </PrimeModal>
      )}

      {/* Modal fechar caixa */}
      {fechando && (
        <PrimeModal
          titulo="Fechar caixa"
          maxWidth="max-w-sm"
          onFechar={() => setFechando(false)}
          footer={(
            <>
              <button type="button" onClick={() => setFechando(false)} className={CAIXA_BTN_SECUNDARIO}>Cancelar</button>
              <button type="button" onClick={confirmarFechamento} disabled={precisaOperador && !operadorFechamento} className={CAIXA_BTN_PRIMARIO}>Confirmar fechamento</button>
            </>
          )}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-[#F9FAFB] px-3 py-2.5 text-[13px]">
              <span className="text-[#667085]">Esperado em dinheiro</span>
              <span className="text-base font-semibold tabular-nums text-[#012E46]">{formatCurrency(esperadoDinheiro)}</span>
            </div>
            {EMISSAO_FISCAL_PDV_ATIVA && <ResumoFiscalCaixa supabase={supabase} lojaId={caixaAberto?.lojaId ?? null} desdeIso={caixaAberto?.abertoEmISO ?? null} />}
            <CampoMoeda modo="reais" rotulo="Valor contado (dinheiro na gaveta)" value={contado} onChange={setContado} autoFocus />
            {diferencaContada != null && (
              <p className={`text-center text-[13px] font-semibold ${diferencaContada < 0 ? "text-[#C81E4A]" : diferencaContada > 0 ? "text-[#B45309]" : "text-[#1F7A3D]"}`}>Diferença: {formatCurrency(diferencaContada)}</p>
            )}
            {controla && <CredenciaisOperador operadores={operadores} valor={credFechamento} onChange={setCredFechamento} rotulo="Operador" autoFocus={false} />}
            {!controla && mostraSeletorOperador && (
              <CampoSelect rotulo="Quem está fechando" value={operadorFechamento} onChange={(e) => setOperadorFechamento(e.target.value)}>
                <option value="">{rotuloEuMesmo}</option>
                {operadoresAtivos.map((o) => <option key={o.id} value={o.id}>{o.nome} ({o.codigo})</option>)}
              </CampoSelect>
            )}
          </div>
        </PrimeModal>
      )}

      {modalOperadores && operadoresApi && <OperadoresCaixaModal operadores={operadores} api={operadoresApi} onFechar={() => setModalOperadores(false)} />}
    </main>
  );
}

// Botões e indicador da tela "Fechamento de Caixa" (admin): petróleo = ação, contorno = secundária.
const CAIXA_BTN_PRIMARIO = "inline-flex items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525]";
const CAIXA_BTN_SECUNDARIO = "inline-flex items-center justify-center gap-2 rounded-xl border border-[#DDE4E8] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]/40 hover:bg-[#F7F9FA]";

function MetricaCaixa({ rotulo, valor, sub = null, cor = "text-[#012E46]" }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-[#667085]">{rotulo}</p>
      <p className={`mt-1 truncate text-xl font-semibold tabular-nums ${cor}`}>{valor}</p>
      {sub && <p className="mt-0.5 truncate text-[12px] text-[#667085]">{sub}</p>}
    </div>
  );
}

// Cadastro simples de operadores de caixa (nome + código curto) — gerenciado a partir
// da tela "Fechamento de Caixa" (botão "Operadores de caixa").
function OperadoresCaixaModal({ operadores = [], api, onFechar }) {
  const [editando, setEditando] = useState(null); // null (lista) | {} (novo) | operador (editar)
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [salvando, setSalvando] = useState(false);
  function abrirForm(o) { setEditando(o || {}); setNome(o?.nome || ""); setCodigo(o?.codigo || ""); }
  async function salvar() {
    if (!nome.trim() || !codigo.trim()) return;
    setSalvando(true);
    if (editando?.id) await api.editar(editando.id, { nome, codigo });
    else await api.criar({ nome, codigo });
    setSalvando(false);
    setEditando(null);
  }
  const botaoLinha = "rounded-lg border border-[#DDE4E8] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA]";
  return (
    <PrimeModal
      titulo={!editando ? "Operadores de caixa" : editando.id ? "Editar operador" : "Novo operador"}
      subtitulo={!editando ? "Quem opera o PDV: aparece na abertura e no fechamento do caixa e no cupom da NFC-e." : null}
      maxWidth="max-w-md"
      onFechar={onFechar}
      footer={!editando ? (
        <button type="button" onClick={() => abrirForm(null)} className={CAIXA_BTN_PRIMARIO}>+ Cadastrar operador</button>
      ) : (
        <>
          <button type="button" onClick={() => setEditando(null)} className={CAIXA_BTN_SECUNDARIO}>Cancelar</button>
          <button type="button" onClick={salvar} disabled={!nome.trim() || !codigo.trim() || salvando} className={CAIXA_BTN_PRIMARIO}>{salvando ? "Salvando…" : "Salvar"}</button>
        </>
      )}
    >
      {!editando ? (
        <div className="space-y-2">
          {operadores.length === 0 && <p className="text-[13px] text-[#667085]">Nenhum operador cadastrado ainda.</p>}
          {operadores.map((o) => (
            <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-[#111111]">{o.nome} {!o.ativo && <span className="text-[11px] font-normal text-[#667085]">(inativo)</span>}</p>
                <p className="text-[12px] text-[#667085]">Código {o.codigo}</p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button type="button" onClick={() => abrirForm(o)} className={botaoLinha}>Editar</button>
                <button type="button" onClick={() => api.editar(o.id, { ativo: !o.ativo })} className={botaoLinha}>{o.ativo ? "Desativar" : "Ativar"}</button>
                <button type="button" onClick={() => api.remover(o.id)} className="rounded-lg border border-[#C81E4A]/30 bg-white px-2.5 py-1 text-[12px] font-semibold text-[#C81E4A] transition hover:bg-[#C81E4A]/[0.06]">Remover</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <CampoTexto rotulo="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Lucas Oliveira" autoFocus />
          <CampoTexto rotulo="Código *" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: 001" />
        </div>
      )}
    </PrimeModal>
  );
}
