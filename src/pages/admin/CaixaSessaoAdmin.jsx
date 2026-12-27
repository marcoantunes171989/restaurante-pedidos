import { useEffect, useRef, useState } from "react";
import { History, LockKeyhole, Plus, Printer, Unlock, Users } from "lucide-react";
import { PageHeader, PrimeButton, CampoMoeda, CampoSelect, CampoTexto, PrimeModal } from "../../components/Prime";
import { IconPagamento } from "../../components/PrimeIcons";
import ResumoFiscalCaixa from "../../components/fiscal/ResumoFiscalCaixa";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { detalheDoCaixa, nomeCurtoDoCaixa, nomeDoCaixa } from "../../lib/caixaDoComputador.js";
import { resumoDoCaixa, saiDoCaixa } from "../../lib/caixaResumo";
import { buscarConfigPinSupervisor } from "../../lib/pinSupervisorParametro";
import { EMISSAO_FISCAL_PDV_ATIVA } from "../../lib/fiscal/emissaoPdv";
import ComprovanteCaixaModal from "../../components/caixa/ComprovanteCaixaModal";
import { htmlComprovanteAberturaCaixa, htmlComprovanteSangria } from "../pdv/pdvCuponsTermicos.js";
import { numeroDoCaixa } from "../pdv/pdvPainelCaixa";
import CredenciaisOperador from "../../components/admin/CredenciaisOperador";
import { controlaFinanceiroCaixa, semControleDeCaixa, pdvPadraoDaLoja, operadorPorCodigo, validarFechamentoCaixa } from "../../lib/caixaControle.js";

const BTN_COMPROVANTE = "grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[#012E46] transition hover:border-[#012E46]/40 hover:bg-[#F7F9FA]";

// ════════════════════════════════════════════════════════════
//  Admin — Fechamento de Caixa (migration 042)
//  Sessão atual: abrir (assistente), suprimento/sangria e fechar com a conferência.
//  Os caixas já fechados ficam em HistoricoCaixasAdmin. Saiu do App.jsx para poder ser testada e
//  vista sozinha; recebe o cliente `supabase` por prop (só o resumo fiscal usa).
// ════════════════════════════════════════════════════════════
// `abertos`: todos os caixas abertos, só para a gestão (o operador vê apenas o dele). `variosAbertos`: há mais de um na loja.
export default function CaixaSessaoAdmin({ caixaAberto, abertos = [], onEscolherCaixa = () => {}, variosAbertos = false, api, operadores = [], operadoresApi = null, supabase = null, usuarioNome = "", politica = null, pdvs = [], avisar = () => {}, onAbrirCaixa = () => {}, onVerHistorico = null, lojaInfo = null, impressoras = [] }) {
  const [comprovante, setComprovante] = useState(null); // { titulo, html }
  const [movs, setMovs] = useState([]);
  const [opTipo, setOpTipo] = useState(null);      // 'suprimento' | 'sangria'
  const [opValor, setOpValor] = useState(null);
  const [opDesc, setOpDesc] = useState("");
  const [opPin, setOpPin] = useState("");
  const [pedePin, setPedePin] = useState(false); // sangria e fechamento com "PIN obrigatório = Sim" (migrations 357/380/393)
  const [fechando, setFechando] = useState(false);
  const [contado, setContado] = useState(null);

  // Operador de caixa (migration 266) — pessoa física que opera o PDV, distinta do usuário do
  // painel. Só fica obrigatório selecionar na abertura/fechamento quando a loja já cadastrou
  // algum operador ativo — sem isso, o caixa continua abrindo normalmente (como sempre foi).
  const operadoresAtivos = operadores.filter((o) => o.ativo !== false);
  const [operadorFechamento, setOperadorFechamento] = useState("");
  const [modalOperadores, setModalOperadores] = useState(false);
  // Ao abrir o fechamento, "quem está fechando" já vem com quem abriu o caixa.
  function abrirFechamento() {
    setOperadorFechamento(caixaAberto?.operadorAberturaId ? String(caixaAberto.operadorAberturaId) : "");
    setOpPin();
    conferirSePedePin();
    setFechando(true);
  }
  // Sem conseguir ler o parâmetro, mostra o campo: o servidor pode exigir o PIN e a tela precisa ter onde digitar.
  function conferirSePedePin() {
    buscarConfigPinSupervisor(supabase, caixaAberto?.lojaId ?? null).then((c) => setPedePin(c ? c.exigir === true : !!supabase?.rpc)).catch(() => setPedePin(true));
  }
  // Controle financeiro SIM (migration 360): operador (código) + senha no fechamento; a abertura é o assistente.
  const controla = controlaFinanceiroCaixa(politica);
  const semControle = semControleDeCaixa(politica);
  const [credFechamento, setCredFechamento] = useState({ codigo: "", senha: "" });
  const nomeCurto = variosAbertos ? nomeCurtoDoCaixa(caixaAberto, pdvs) : "caixa";
  const podeAbrirOutro = abertos.length > 0 && !semControle;
  const nomePdv = (id) => pdvs.find((p) => p.id === id)?.nome || null;

  const dadosDoComprovante = () => ({
    lojaInfo: lojaInfo || undefined,
    caixaNumero: numeroDoCaixa(caixaAberto),
    operadorNome: operadores.find((o) => o.id === caixaAberto.operadorAberturaId)?.nome || "",
  });

  function verAbertura() {
    const operador = operadores.find((o) => o.id === caixaAberto.operadorAberturaId);
    const pdv = pdvs.find((p) => p.id === caixaAberto.pdvId);
    setComprovante({
      titulo: "Abertura de caixa",
      html: htmlComprovanteAberturaCaixa({
        ...dadosDoComprovante(), operadorCodigo: operador?.codigo || "",
        pdvNome: pdv ? [pdv.codigo, pdv.nome].filter(Boolean).join(" — ") : "",
        valor: caixaAberto.valorAbertura, dataHora: caixaAberto.abertoEmISO || undefined,
      }),
    });
  }

  // O dinheiro antes e depois sai das movimentações anteriores a esta, na ordem em que aconteceram.
  function verMovimento(m) {
    const antes = resumoDoCaixa(movimentos.slice(0, movimentos.indexOf(m)), caixaAberto.valorAbertura).esperadoEmDinheiro;
    const sangria = m.tipo === "sangria";
    const dados = {
      ...dadosDoComprovante(), valor: m.valor, motivo: m.descricao, dataHora: m.criadoEmISO ? new Date(m.criadoEmISO) : undefined,
      dinheiroAntes: antes, dinheiroDepois: Math.round((antes + (sangria ? -m.valor : m.valor)) * 100) / 100,
    };
    setComprovante({
      titulo: `Comprovante de ${m.tipo}`,
      html: htmlComprovanteSangria({ ...dados, tipo: m.tipo, autorizadoPorNome: m.autorizadoPorNome || "", reimpressao: true }),
    });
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

  // Sem resposta do banco, fica o que já estava na tela.
  async function recarregar() { if (caixaAberto && api?.fetchMovimentos) await api.fetchMovimentos(caixaAberto.id).then((m) => setMovs(m || [])).catch(() => {}); }
  // Uma gravação por vez: o segundo clique com a rede lenta não registra de novo.
  const gravandoRef = useRef(false);
  const [gravando, setGravando] = useState(false);
  async function umaVez(acao) {
    if (gravandoRef.current) return;
    gravandoRef.current = true;
    setGravando(true);
    try { await acao(); } finally { gravandoRef.current = false; setGravando(false); }
  }
  const confirmarOp = () => umaVez(async () => {
    const ok = await api.movimentar(opTipo, opValor || 0, opDesc, ...(opTipo === "sangria" && pedePin ? [opPin] : []));
    if (ok) { setOpTipo(null); setOpValor(null); setOpDesc(""); setOpPin(""); await recarregar(); }
    else setOpPin("");
  });
  // O esperado é relido na hora de fechar: pode ter entrado venda com esta tela aberta.
  async function esperadoAgora() {
    if (!api?.fetchMovimentos) return esperadoDinheiro;
    const atuais = (await api.fetchMovimentos(caixaAberto.id)) || [];
    setMovs(atuais);
    return resumoDoCaixa(atuais, caixaAberto.valorAbertura || 0).esperadoEmDinheiro;
  }
  const confirmarFechamento = () => umaVez(async () => {
    if (contado == null) return avisar("Informe o valor contado na gaveta. Se não houver dinheiro, digite 0.");
    let operador = null;
    if (controla) {
      operador = operadorPorCodigo(operadores, credFechamento.codigo);
      const v = validarFechamentoCaixa({ operador, senha: credFechamento.senha });
      if (!v.ok) return avisar(v.motivo);
    }
    let esperado;
    try { esperado = await esperadoAgora(); } catch { return avisar("Não foi possível conferir as movimentações do caixa. Tente de novo."); }
    if (Math.abs(esperado - esperadoDinheiro) > 0.004) {
      return avisar("Entrou movimento novo neste caixa e o valor esperado mudou. Confira a diferença e confirme de novo.");
    }
    const ok = controla
      ? await api.fechar(contado, esperado, contado - esperado, operador.id, null, credFechamento.senha, ...(pedePin ? [opPin] : []))
      : await api.fechar(contado, esperado, contado - esperado, operadorFechamento ? Number(operadorFechamento) : null, ...(pedePin ? [null, null, opPin] : []));
    setOpPin("");
    if (ok) { setFechando(false); setContado(null); setCredFechamento({ codigo: "", senha: "" }); }
  });
  // "Eu mesmo" (valor vazio) é sempre válido: o próprio usuário logado é o operador/vendedor.
  // A escolha só aparece quando a loja tem operadores cadastrados; nunca bloqueia a abertura.
  const mostraSeletorOperador = operadoresAtivos.length > 0;
  const rotuloEuMesmo = usuarioNome ? `Eu mesmo (${usuarioNome})` : "Eu mesmo";
  const nomeOperador = (id) => operadores.find((o) => o.id === id)?.nome || null;
  const diferencaContada = contado != null ? contado - esperadoDinheiro : null;
  const abrirOperacao = (tipo) => {
    setOpTipo(tipo); setOpValor(null); setOpDesc(""); setOpPin("");
    if (tipo === "sangria") conferirSePedePin();
  };

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconPagamento />}
        titulo="Fechamento de Caixa"
        descricao="Abra o caixa, registre suprimentos e sangrias e feche com a conferência de valores."
        acao={onVerHistorico || podeAbrirOutro || (operadoresApi && !controla) ? (
          <div className="flex flex-wrap gap-2">
            {podeAbrirOutro && <PrimeButton variante="ghost" onClick={onAbrirCaixa}><Plus className="h-4 w-4" aria-hidden="true" /> Abrir outro caixa</PrimeButton>}
            {onVerHistorico && <PrimeButton variante="ghost" onClick={onVerHistorico}><History className="h-4 w-4" aria-hidden="true" /> Histórico de caixas</PrimeButton>}
            {operadoresApi && !controla && <PrimeButton variante="ghost" onClick={() => setModalOperadores(true)}><Users className="h-4 w-4" aria-hidden="true" /> Operadores de caixa</PrimeButton>}
          </div>
        ) : null}
      />

      {semControle ? (
        <section className="mx-auto w-full max-w-md rounded-xl border border-[var(--pp-border)] bg-white p-5" data-testid="caixa-sem-controle">
          <h3 className="text-[15px] font-semibold text-[#012E46]">Esta empresa não controla o financeiro do caixa</h3>
          <p className="mt-1 text-[13px] text-[#667085]">Não há abertura nem fechamento de caixa: as vendas usam o PDV padrão{pdvPadraoDaLoja(pdvs) ? <> (<b>{pdvPadraoDaLoja(pdvs).nome}</b>)</> : ""}. Para controlar turno, fundo de troco e conferência, altere em Parâmetros › Controle financeiro do caixa.</p>
        </section>
      ) : !caixaAberto ? (
        <section className="mx-auto w-full max-w-md rounded-xl border border-[var(--pp-border)] bg-white p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]"><Unlock className="h-[18px] w-[18px]" aria-hidden="true" /></span>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-[#012E46]">Caixa fechado</h3>
              <p className="text-[13px] text-[#667085]">Informe o operador, o PDV e o valor de abertura.</p>
            </div>
          </div>
          <button type="button" onClick={onAbrirCaixa} className={`${CAIXA_BTN_PRIMARIO} mt-4 w-full`}>Abrir caixa</button>
        </section>
      ) : (
        <>
          {abertos.length > 1 && <CaixasAbertos abertos={abertos} atualId={caixaAberto.id} pdvs={pdvs} operadores={operadores} fetchMovimentos={api?.fetchMovimentos} versao={movs} onEscolher={onEscolherCaixa} />}
          {variosAbertos && <h3 className="text-[15px] font-semibold text-[#012E46]" data-testid="caixa-em-foco">{nomeDoCaixa(caixaAberto, pdvs)}</h3>}
          <section className="grid grid-cols-2 divide-x divide-y divide-[var(--pp-border)] overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white lg:grid-cols-4 lg:divide-y-0">
            <MetricaCaixa rotulo="Aberto em" valor={caixaAberto.abertoEmISO ? new Date(caixaAberto.abertoEmISO).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"} sub={[nomePdv(caixaAberto.pdvId), nomeOperador(caixaAberto.operadorAberturaId)].filter(Boolean).join(" · ") || "sessão atual"} />
            <MetricaCaixa rotulo="Total vendido" valor={formatCurrency(vendas)} sub={`${quantidadeDeVendas} venda(s)${totalEstornado > 0 ? ` · estornado ${formatCurrency(totalEstornado)}` : ""}`} cor="text-[#1F7A3D]" />
            <MetricaCaixa rotulo="Suprimentos − Sangrias" valor={formatCurrency(suprimentos - sangrias)} sub={`+${formatCurrency(suprimentos)} / −${formatCurrency(sangrias)}`} />
            <MetricaCaixa rotulo="Esperado em dinheiro" valor={formatCurrency(esperadoDinheiro)} sub="abertura + dinheiro − sangria" />
          </section>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => abrirOperacao("suprimento")} className={CAIXA_BTN_SECUNDARIO}>+ Suprimento</button>
            <button type="button" onClick={() => abrirOperacao("sangria")} className={CAIXA_BTN_SECUNDARIO}>− Sangria</button>
            <button type="button" onClick={abrirFechamento} className={`${CAIXA_BTN_PRIMARIO} ml-auto`}><LockKeyhole className="h-4 w-4" aria-hidden="true" /> Fechar {nomeCurto}</button>
          </div>

          {/* Vendas por forma de pagamento */}
          <section className="rounded-xl border border-[var(--pp-border)] bg-white">
            <h3 className="border-b border-[var(--pp-border)] px-4 py-3 text-sm font-semibold text-[#012E46]">Vendas por forma de pagamento</h3>
            {Object.keys(vendasPorForma).length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-[#667085]">Nenhuma venda registrada nesta sessão.</p>
            ) : (
              <ul className="grid gap-x-8 px-4 py-1 sm:grid-cols-2">
                {Object.entries(vendasPorForma).map(([f, v]) => (
                  <li key={f} className="flex items-center justify-between gap-3 border-b border-[var(--pp-border)] py-2 text-[13px]">
                    <span className="text-[#111111]">{f}</span><span className="font-semibold tabular-nums text-[#012E46]">{formatCurrency(v)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Movimentações e comprovantes */}
          {(
            <section className="overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
              <h3 className="border-b border-[var(--pp-border)] px-4 py-3 text-sm font-semibold text-[#012E46]">Movimentações</h3>
              <div className="max-h-64 overflow-y-auto">
                {[...movimentos].reverse().map((m) => (
                  <div key={m.id} className="flex items-center gap-3 border-t border-[var(--pp-border)] px-4 py-2 text-[13px] first:border-t-0">
                    <span className={`w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-semibold capitalize ${m.tipo === "venda" ? "bg-[#ECFDF3] text-[#1F7A3D]" : m.tipo === "suprimento" ? "bg-[#012E46]/[0.07] text-[#012E46]" : saiDoCaixa(m) ? "bg-[#FFF4E5] text-[#B45309]" : "bg-[#F2F4F7] text-[#475467]"}`}>{m.tipo}</span>
                    <span className="min-w-0 flex-1 pp-cabe text-[#667085]">{m.descricao || "—"}</span>
                    <span className={`font-semibold tabular-nums ${saiDoCaixa(m) ? "text-[#B45309]" : "text-[#111111]"}`}>{saiDoCaixa(m) ? "−" : "+"}{formatCurrency(m.valor)}</span>
                    {m.tipo === "sangria" || m.tipo === "suprimento"
                      ? <button type="button" onClick={() => verMovimento(m)} aria-label={`Ver comprovante de ${m.tipo} de ${formatCurrency(m.valor)}`} title="Ver comprovante" className={BTN_COMPROVANTE}><Printer className="h-4 w-4" aria-hidden="true" /></button>
                      : <span className="w-8 shrink-0" aria-hidden="true" />}
                  </div>
                ))}
              </div>
              {/* A abertura fica fora da rolagem, sempre à vista. */}
              <div className="flex items-center gap-3 border-t border-[var(--pp-border)] px-4 py-2 text-[13px]">
                <span className="w-24 shrink-0 rounded-full bg-[#F2F4F7] px-2 py-0.5 text-center text-[11px] font-semibold text-[#475467]">Abertura</span>
                <span className="min-w-0 flex-1 pp-cabe text-[#667085]">Fundo de troco</span>
                <span className="font-semibold tabular-nums text-[#111111]">{formatCurrency(caixaAberto.valorAbertura)}</span>
                <button type="button" onClick={verAbertura} aria-label="Ver comprovante de abertura" title="Ver comprovante" className={BTN_COMPROVANTE}><Printer className="h-4 w-4" aria-hidden="true" /></button>
              </div>
            </section>
          )}

          {comprovante && <ComprovanteCaixaModal {...comprovante} impressoras={impressoras} onFechar={() => setComprovante(null)} />}
        </>
      )}

      {/* Modal suprimento/sangria */}
      {opTipo && (
        <PrimeModal
          titulo={`Registrar ${opTipo}${variosAbertos ? ` no ${nomeCurto}` : ""}`}
          subtitulo={opTipo === "suprimento" ? "Adicione uma entrada de dinheiro ao caixa atual." : "Registre uma retirada de dinheiro do caixa atual."}
          maxWidth="max-w-sm"
          onFechar={() => setOpTipo(null)}
          footer={(
            <>
              <button type="button" onClick={() => setOpTipo(null)} className={CAIXA_BTN_SECUNDARIO}>Cancelar</button>
              <button type="button" onClick={confirmarOp} disabled={gravando} className={CAIXA_BTN_PRIMARIO}>Registrar</button>
            </>
          )}
        >
          <div className="space-y-3">
            <CampoMoeda modo="reais" rotulo="Valor *" value={opValor} onChange={setOpValor} autoFocus />
            <CampoTexto rotulo="Motivo (opcional)" value={opDesc} onChange={(e) => setOpDesc(e.target.value)} placeholder={opTipo === "suprimento" ? "Ex.: reforço de troco" : "Ex.: pagamento de fornecedor"} />
            {opTipo === "sangria" && pedePin && (
              <CampoTexto rotulo="PIN do supervisor *" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={opPin} onChange={(e) => setOpPin(e.target.value.replace(/\D/g, ""))} />
            )}
          </div>
        </PrimeModal>
      )}

      {/* Modal fechar caixa */}
      {fechando && (
        <PrimeModal
          titulo={`Fechar ${nomeCurto}`}
          maxWidth="max-w-sm"
          onFechar={() => setFechando(false)}
          footer={(
            <>
              <button type="button" onClick={() => setFechando(false)} className={CAIXA_BTN_SECUNDARIO}>Cancelar</button>
              <button type="button" onClick={confirmarFechamento} disabled={gravando || contado == null} className={CAIXA_BTN_PRIMARIO}>Confirmar fechamento</button>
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
            {pedePin && (
              <CampoTexto rotulo="PIN do supervisor *" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={opPin} onChange={(e) => setOpPin(e.target.value.replace(/\D/g, ""))} />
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
const CAIXA_BTN_SECUNDARIO = "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]/40 hover:bg-[#F7F9FA]";

/** Todos os caixas abertos da loja, com o esperado em dinheiro de cada um. Tocar escolhe qual ver, lançar ou fechar. */
function CaixasAbertos({ abertos, atualId, pdvs, operadores, fetchMovimentos, versao, onEscolher }) {
  const [esperados, setEsperados] = useState({});
  const ids = abertos.map((c) => c.id).join(",");
  useEffect(() => {
    if (!fetchMovimentos) return undefined;
    let vivo = true;
    abertos.forEach((c) => fetchMovimentos(c.id)
      .then((m) => { if (vivo) setEsperados((e) => ({ ...e, [c.id]: resumoDoCaixa(m || [], c.valorAbertura || 0).esperadoEmDinheiro })); }).catch(() => {}));
    return () => { vivo = false; };
    // `abertos` e a função chegam novos a cada render do App: só relê quando muda a lista ou o caixa em foco se movimenta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, versao]);
  return (
    <section aria-label="Caixas abertos" data-testid="caixas-abertos">
      <p className="mb-2 text-[13px] text-[#667085]">{abertos.length} caixas abertos agora. Escolha um para ver, lançar ou fechar.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {abertos.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === atualId} onClick={() => onEscolher(c.id)}
            className={`min-w-0 rounded-xl border px-4 py-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525] ${c.id === atualId ? "border-[#012E46] bg-[#EEF4F7]" : "border-[#E5E7EB] bg-white hover:border-[#012E46]/40"}`}>
            <span className="block pp-cabe text-sm font-semibold text-[#012E46]">{nomeDoCaixa(c, pdvs)}</span>
            <span className="block text-[12px] text-[#667085]">{detalheDoCaixa(c, operadores)}</span>
            <span className="mt-2 flex items-baseline justify-between gap-2 text-[12px] text-[#667085]">Esperado em dinheiro
              <b className="text-sm font-semibold tabular-nums text-[#012E46]">{esperados[c.id] == null ? "…" : formatCurrency(esperados[c.id])}</b>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function MetricaCaixa({ rotulo, valor, sub = null, cor = "text-[#012E46]" }) {
  return (
    <div className="pp-cartao-valor min-w-0 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-widest max-sm:tracking-normal text-[#667085]">{rotulo}</p>
      <p className={`pp-valor-cartao mt-1 text-xl font-semibold tabular-nums ${cor}`}>{valor}</p>
      {sub && <p className="mt-0.5 pp-cabe text-[12px] text-[#667085]">{sub}</p>}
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
  const botaoLinha = "rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA]";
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
            <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] px-3 py-2">
              <div className="min-w-0">
                <p className="pp-cabe text-[13px] font-semibold text-[#111111]">{o.nome} {!o.ativo && <span className="text-[11px] font-normal text-[#667085]">(inativo)</span>}</p>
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
