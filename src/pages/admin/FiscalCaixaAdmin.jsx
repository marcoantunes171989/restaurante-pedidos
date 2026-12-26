import { PIN_BLOQUEADO } from "../../lib/supervisorPdv";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShieldCheck, BadgeCheck, Building2, User, Check, Loader2, Plus,
  Pencil, Trash2, KeyRound, CreditCard, QrCode, ScanLine, CheckCircle2, XCircle,
} from "lucide-react";
import { PageHeader, PrimeButton, EmptyState, PrimeModal, CAMPO_LABEL_CLS, CAMPO_INPUT_CLS } from "../../components/Prime";
import {
  listarAutorizadoresCaixa, salvarAutorizadorCaixa, excluirAutorizadorCaixa, verificarAutorizadorCaixa,
} from "../../lib/fiscalCaixaApi";
import {
  CARGOS_FISCAL_CAIXA, rotuloCargo, validarFiscalCaixaForm, gerarCodigoCartao,
  mensagemErroFiscalCaixa, pinValido,
} from "../../lib/fiscalCaixaForm";
import { criarBufferLeitorCartao } from "../../lib/leitorCartao";

// ════════════════════════════════════════════════════════════
//  Admin — Fiscal de Caixa (autorizadores de liberações do caixa)
//  Lista compacta, cadastro/edição e "Testar liberação" em modais padrão.
//  Credenciais: PIN (4–8 dígitos) e/ou cartão/QR (leitor USB em modo teclado).
// ════════════════════════════════════════════════════════════
const PETROLEO = "#012E46";

const BTN_PRIMARIO = "inline-flex items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] active:scale-95 disabled:cursor-not-allowed disabled:border-[#CBD5DA] disabled:bg-[#E8EDF0] disabled:text-[#8798A1]";
const BTN_SECUNDARIO = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA] disabled:opacity-50";
const CAMPO_ERRO = "!border-[#C81E4A]";

const ICONES_CARGO = { ShieldCheck, BadgeCheck, Building2, User };
function IconeCargo({ nome, className }) {
  const Cmp = ICONES_CARGO[CARGOS_FISCAL_CAIXA.find((c) => c.id === nome)?.icone] || BadgeCheck;
  return <Cmp className={className} aria-hidden="true" />;
}

/** Captura leituras de leitor USB (modo teclado) enquanto `ativo`. */
function useLeitorCartao(ativo, aoLer) {
  const buffer = useMemo(() => criarBufferLeitorCartao(), []);
  useEffect(() => {
    if (!ativo) return undefined;
    function aoTeclar(e) {
      const codigo = buffer.processarTecla(e.key);
      if (codigo) aoLer?.(codigo);
    }
    window.addEventListener("keydown", aoTeclar);
    return () => { window.removeEventListener("keydown", aoTeclar); buffer.limpar(); };
  }, [ativo, aoLer, buffer]);
}

// Opção selecionável (empresa / cargo): contorno claro; selecionada = petróleo com texto branco.
function Opcao({ selecionada, onClick, children, className = "" }) {
  return (
    <button type="button" role="radio" aria-checked={selecionada} onClick={onClick}
      className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${selecionada ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:bg-[#F7F9FA]"} ${className}`}>
      {children}
      {selecionada && <Check className="ml-auto mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
    </button>
  );
}

const Erro = ({ children }) => <p className="mt-1 text-xs text-[#C81E4A]" role="alert">{children}</p>;
const Ajuda = ({ children }) => <p className="mb-2 text-xs text-[var(--pp-text-muted)]">{children}</p>;
const Rotulo = ({ icone: Icone, children }) => (
  <p className={`${CAMPO_LABEL_CLS} flex items-center gap-1.5`}><Icone className="h-3.5 w-3.5" aria-hidden="true" /> {children}</p>
);

// ── Modal de cadastro/edição ─────────────────────────────────────────────
function AutorizadorFormModal({ modo, autorizador, lojaInfo, isSuperAdmin, lojas = [], onSalvar, onFechar }) {
  const edicao = modo === "editar";
  const [form, setForm] = useState({
    nome: autorizador?.nome || "",
    cargo: autorizador?.cargo || "",
    lojaId: edicao ? (autorizador?.lojaId ?? "") : (isSuperAdmin ? "" : (lojaInfo?.id ?? "")),
    pin: "",
    cartaoCodigo: "",
    ativo: autorizador?.ativo !== false,
    temPin: !!autorizador?.temPin,
    temCartao: !!autorizador?.temCartao,
  });
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroServidor, setErroServidor] = useState("");
  const [lendoCartao, setLendoCartao] = useState(false);
  const [qrUrl, setQrUrl] = useState(null);

  const patch = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const marcar = (campo) => setTouched((t) => ({ ...t, [campo]: true }));

  const { valido, erros, avisos } = validarFiscalCaixaForm(form, { modo });
  const mostrar = (campo) => (touched[campo] || submitAttempted) && erros[campo];

  const gerarCartao = useCallback(() => {
    const codigo = gerarCodigoCartao();
    patch("cartaoCodigo", codigo);
    marcar("cartaoCodigo");
  }, []);

  const aoLerCartao = useCallback((codigo) => {
    patch("cartaoCodigo", codigo);
    marcar("cartaoCodigo");
    setLendoCartao(false);
  }, []);
  useLeitorCartao(lendoCartao, aoLerCartao);

  useEffect(() => {
    let vivo = true;
    const codigo = form.cartaoCodigo;
    if (!codigo) return undefined;
    (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const url = await QRCode.toDataURL(codigo, { width: 220, margin: 1, color: { dark: PETROLEO, light: "#ffffff" } });
        if (vivo) setQrUrl(url);
      } catch { /* Falha de geração só impede o preview do QR — não bloqueia salvar */ }
    })();
    return () => { vivo = false; };
  }, [form.cartaoCodigo]);

  async function submeter() {
    setSubmitAttempted(true);
    setErroServidor("");
    if (!valido || salvando) return;
    setSalvando(true);
    try {
      const dados = {
        id: edicao ? autorizador.id : undefined,
        lojaId: form.lojaId || (isSuperAdmin ? null : lojaInfo?.id) || null,
        nome: form.nome.trim(),
        cargo: form.cargo,
        pin: form.pin.trim() || undefined,
        cartaoCodigo: form.cartaoCodigo.trim() || undefined,
        ativo: !!form.ativo,
      };
      await onSalvar(dados);
      onFechar?.();
    } catch (e) {
      setErroServidor(mensagemErroFiscalCaixa(e?.message, null));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <PrimeModal
      titulo={edicao ? "Editar autorizador" : "Novo autorizador de caixa"}
      subtitulo="Nome, cargo e a credencial usada para liberações no caixa (PIN e/ou cartão)."
      onFechar={onFechar}
      maxWidth="max-w-2xl"
      footer={(
        <>
          <button type="button" onClick={onFechar} disabled={salvando} className={BTN_SECUNDARIO}>Cancelar</button>
          <button type="button" data-testid="autorizador-salvar" onClick={submeter} disabled={!valido || salvando} className={BTN_PRIMARIO}>
            {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {salvando ? "Salvando..." : edicao ? "Salvar alterações" : "Cadastrar"}
          </button>
        </>
      )}
    >
      <div className="space-y-5">
        {isSuperAdmin && (
          <div>
            <Rotulo icone={Building2}>Empresa</Rotulo>
            {edicao ? (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] px-3 py-2.5 text-sm text-[var(--pp-text)]">
                <Building2 className="h-4 w-4 text-[#012E46]" aria-hidden="true" />
                <span>{lojas.find((l) => String(l.id) === String(form.lojaId))?.nome || `Empresa #${form.lojaId}`}</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {lojas.map((l) => (
                  <Opcao key={l.id} selecionada={String(form.lojaId) === String(l.id)} onClick={() => { patch("lojaId", l.id); marcar("lojaId"); }}>
                    <Building2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="pp-cabe text-sm font-semibold">{l.nome}</span>
                  </Opcao>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <Rotulo icone={User}>Nome *</Rotulo>
          <input value={form.nome} onChange={(e) => patch("nome", e.target.value)} onBlur={() => marcar("nome")}
            placeholder="Ex.: Carlos Souza" autoComplete="off" aria-label="Nome"
            className={`${CAMPO_INPUT_CLS} ${mostrar("nome") ? CAMPO_ERRO : ""}`} />
          {mostrar("nome") && <Erro>{erros.nome}</Erro>}
        </div>

        <div>
          <Rotulo icone={ShieldCheck}>Cargo *</Rotulo>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CARGOS_FISCAL_CAIXA.map((c) => {
              const sel = form.cargo === c.id;
              return (
                <Opcao key={c.id} selecionada={sel} onClick={() => { patch("cargo", c.id); marcar("cargo"); }}>
                  <IconeCargo nome={c.id} className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{c.nome}</span>
                    <span className={`block text-xs ${sel ? "text-white/80" : "text-[var(--pp-text-muted)]"}`}>{c.descricao}</span>
                  </span>
                </Opcao>
              );
            })}
          </div>
          {mostrar("cargo") && <Erro>{erros.cargo}</Erro>}
        </div>

        <div className="grid gap-5 border-t border-[var(--pp-border)] pt-5 sm:grid-cols-2">
          <div>
            <Rotulo icone={KeyRound}>PIN de liberação</Rotulo>
            <Ajuda>{edicao && form.temPin ? "Já tem PIN cadastrado — deixe em branco para manter." : "4 a 8 dígitos numéricos."}</Ajuda>
            <input value={form.pin} onChange={(e) => patch("pin", e.target.value.replace(/\D/g, "").slice(0, 8))} onBlur={() => marcar("pin")}
              inputMode="numeric" type="password" autoComplete="off" aria-label="PIN de liberação"
              placeholder={edicao && form.temPin ? "•••• (manter atual)" : "Ex.: 1234"}
              className={`${CAMPO_INPUT_CLS} max-w-[220px] text-center tracking-[0.3em] placeholder:tracking-normal ${mostrar("pin") ? CAMPO_ERRO : ""}`} />
            {mostrar("pin") && <Erro>{erros.pin}</Erro>}
          </div>

          <div>
            <Rotulo icone={CreditCard}>Cartão de liberação</Rotulo>
            <Ajuda>{edicao && form.temCartao ? "Já tem cartão — gere um novo ou leia outro para substituir." : "Gere um código, ou passe um cartão/QR no leitor (USB, modo teclado)."}</Ajuda>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={gerarCartao} className={`${BTN_SECUNDARIO} !px-3 !py-2 !text-xs`}>
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> Gerar novo código
              </button>
              <button type="button" onClick={() => setLendoCartao((v) => !v)}
                className={`${BTN_SECUNDARIO} !px-3 !py-2 !text-xs ${lendoCartao ? "!border-[#F38525] !bg-[#F38525] !text-[#012E46]" : ""}`}>
                <ScanLine className="h-3.5 w-3.5" aria-hidden="true" /> {lendoCartao ? "Aguardando leitura…" : "Ler no leitor"}
              </button>
            </div>
            <input value={form.cartaoCodigo} onChange={(e) => patch("cartaoCodigo", e.target.value)} onBlur={() => marcar("cartaoCodigo")}
              placeholder={edicao && form.temCartao ? "(manter cartão atual)" : "Ou digite/cole o código aqui"} autoComplete="off" aria-label="Código do cartão"
              className={`${CAMPO_INPUT_CLS} mt-2 font-mono ${mostrar("cartaoCodigo") ? CAMPO_ERRO : ""}`} />
            {mostrar("cartaoCodigo") && <Erro>{erros.cartaoCodigo}</Erro>}
          </div>
        </div>

        {form.cartaoCodigo && qrUrl && (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] p-3">
            <img src={qrUrl} alt="QR Code do cartão" className="h-20 w-20 shrink-0 rounded" />
            <p className="text-xs text-[var(--pp-text-muted)]">
              QR Code deste código — imprima ou mostre na tela para liberar pelo leitor de QR.
              <span className="mt-1 block font-mono text-[11px] font-semibold text-[var(--pp-text)]">{form.cartaoCodigo}</span>
            </p>
          </div>
        )}

        {avisos.credencial && (
          <div className="rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-4 py-3 text-xs text-[#B45309]" role="status">{avisos.credencial}</div>
        )}

        {edicao && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pp-border)] px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-[var(--pp-text)]">{form.ativo ? "Ativo" : "Inativo"}</p>
              <p className="text-xs text-[var(--pp-text-muted)]">Autorizadores inativos não conseguem liberar nada no caixa.</p>
            </div>
            <button type="button" role="switch" aria-checked={form.ativo} aria-label="Autorizador ativo" onClick={() => patch("ativo", !form.ativo)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${form.ativo ? "bg-[#2F9E52]" : "bg-[#CBD5DA]"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${form.ativo ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </div>
        )}

        {erroServidor && <div className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] px-4 py-3 text-sm text-[#C81E4A]" role="alert">{erroServidor}</div>}
      </div>
    </PrimeModal>
  );
}

// ── Modal "Testar liberação" — confirma que o PIN/cartão cadastrado funciona ──
function TestarLiberacaoModal({ lojaId, onFechar }) {
  const [tipo, setTipo] = useState("pin");
  const [credencial, setCredencial] = useState("");
  const [lendoCartao, setLendoCartao] = useState(true);
  const [verificando, setVerificando] = useState(false);
  const [resultado, setResultado] = useState(null);

  const verificar = useCallback(async (valor, tipoForcado) => {
    const usar = tipoForcado || tipo;
    const v = String(valor ?? credencial).trim();
    if (!v) return;
    setVerificando(true);
    setResultado(null);
    try {
      const r = await verificarAutorizadorCaixa({ lojaId, credencial: v, tipo: usar });
      setResultado(r);
    } finally {
      setVerificando(false);
    }
  }, [tipo, credencial, lojaId]);

  const aoLerCartao = useCallback((codigo) => { setCredencial(codigo); verificar(codigo, "cartao"); }, [verificar]);
  useLeitorCartao(tipo === "cartao" && lendoCartao, aoLerCartao);

  const aba = (ativa) => `rounded-xl border px-3 py-2 text-xs font-semibold transition ${ativa ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[#012E46] hover:bg-[#F7F9FA]"}`;

  return (
    <PrimeModal titulo="Testar liberação" subtitulo="Confirma se o PIN ou o cartão cadastrado libera o caixa." onFechar={onFechar} maxWidth="max-w-sm">
      <div className="mb-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => { setTipo("pin"); setResultado(null); }} className={aba(tipo === "pin")}>PIN</button>
        <button type="button" onClick={() => { setTipo("cartao"); setResultado(null); setLendoCartao(true); }} className={aba(tipo === "cartao")}>Cartão / QR</button>
      </div>
      {tipo === "pin" ? (
        <form onSubmit={(e) => { e.preventDefault(); verificar(); }}>
          <input value={credencial} onChange={(e) => setCredencial(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" type="password" autoFocus
            aria-label="PIN a testar" placeholder="Digite o PIN" className={`${CAMPO_INPUT_CLS} text-center text-lg tracking-[0.3em] placeholder:text-sm placeholder:tracking-normal`} />
          <button type="submit" disabled={!pinValido(credencial) || verificando} className={`${BTN_PRIMARIO} mt-3 w-full`}>
            {verificando ? "Verificando…" : "Verificar"}
          </button>
        </form>
      ) : (
        <div className="rounded-xl border border-dashed border-[#D0D5DD] p-4 text-center text-sm text-[var(--pp-text-muted)]">
          <ScanLine className="mx-auto mb-2 h-6 w-6" aria-hidden="true" />
          Passe o cartão no leitor ou escaneie o QR Code agora.
        </div>
      )}
      {resultado && (
        <div className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${resultado.ok ? "border-[#BFE3CB] bg-[#F2FBF5] text-[#1F7A3E]" : "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] text-[#C81E4A]"}`} role="status">
          {resultado.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> : <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />}
          {resultado.ok ? `Liberado — ${resultado.autorizador?.nome} (${rotuloCargo(resultado.autorizador?.cargo)})` : resultado.code === "TOO_MANY_ATTEMPTS" ? PIN_BLOQUEADO : "Credencial não encontrada."}
        </div>
      )}
    </PrimeModal>
  );
}

// Pílula de credencial (PIN / cartão): verde quando definida, cinza quando não.
function Credencial({ ligada, icone: Icone, children }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${ligada ? "border-[#BFE3CB] bg-[#F2FBF5] text-[#1F7A3E]" : "border-[var(--pp-border)] bg-[#F7F9FA] text-[#8798A1]"}`}>
      <Icone className="h-3 w-3" aria-hidden="true" /> {children}
    </span>
  );
}

// ── Tela principal ───────────────────────────────────────────────────────
export default function FiscalCaixaAdmin({ lojaInfo, isSuperAdmin = false, lojas = [] }) {
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [modal, setModal] = useState(null); // { modo:'novo'|'editar', autorizador? }
  const [testando, setTestando] = useState(null); // autorizador
  const [confirmarExcluir, setConfirmarExcluir] = useState(null); // autorizador
  const [excluindo, setExcluindo] = useState(null);

  const lojaFiltro = isSuperAdmin ? null : (lojaInfo?.id ?? null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      setLista(await listarAutorizadoresCaixa(lojaFiltro));
    } catch {
      setErro("Não foi possível carregar os autorizadores de caixa.");
    } finally {
      setCarregando(false);
    }
  }, [lojaFiltro]);

  useEffect(() => { carregar(); }, [carregar]); // eslint-disable-line react-hooks/set-state-in-effect -- carga inicial da lista (e recarga ao trocar de loja)

  async function salvar(dados) {
    await salvarAutorizadorCaixa(dados);
    await carregar();
  }

  async function excluir(a) {
    setConfirmarExcluir(null);
    setExcluindo(a.id);
    try {
      await excluirAutorizadorCaixa(a.id);
      await carregar();
    } catch {
      setErro("Não foi possível excluir. Tente novamente.");
    } finally {
      setExcluindo(null);
    }
  }

  const vazio = !carregando && lista.length === 0;
  const ativos = lista.filter((a) => a.ativo).length;
  const botaoIcone = "shrink-0 rounded-xl border p-2 transition disabled:opacity-50";

  return (
    <div className="space-y-3">
      <PageHeader
        icone={<ShieldCheck />}
        titulo="Fiscal de Caixa"
        descricao="Cadastre quem pode liberar ações do caixa (estorno, desconto e acréscimo acima do limite) por PIN ou cartão/QR Code."
        indicadores={lista.length > 0
          ? [{ valor: lista.length, rotulo: lista.length === 1 ? "cadastrado" : "cadastrados" }, { valor: ativos, rotulo: ativos === 1 ? "ativo" : "ativos", tom: "ok" }]
          : [{ valor: 0, rotulo: "cadastrados" }]}
        acao={<PrimeButton onClick={() => setModal({ modo: "novo" })}><Plus className="h-4 w-4" /> Novo autorizador</PrimeButton>}
      />

      {erro && <div className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] px-4 py-3 text-sm text-[#C81E4A]" role="alert">{erro}</div>}

      {carregando ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] bg-white py-10 text-sm text-[var(--pp-text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Carregando…
        </div>
      ) : vazio ? (
        <EmptyState
          icone={<ShieldCheck />}
          titulo="Nenhum autorizador cadastrado ainda."
          dica="Cadastre o fiscal de caixa, operador, supervisor ou gerente que vai liberar ações no caixa."
          acao={<PrimeButton onClick={() => setModal({ modo: "novo" })}><Plus className="h-4 w-4" /> Novo autorizador</PrimeButton>}
        />
      ) : (
        <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
          <ul className="space-y-2">
            {lista.map((a) => (
              <li key={a.id} data-testid="autorizador-linha"
                className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[var(--pp-border)] p-2.5 transition hover:border-[#012E46]/30 ${a.ativo ? "bg-white" : "bg-[#F7F9FA]"}`}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${a.ativo ? "bg-[#012E46]/[0.07] text-[#012E46]" : "bg-[#E8EDF0] text-[#8798A1]"}`}>
                  <IconeCargo nome={a.cargo} className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className={`pp-cabe text-sm font-semibold ${a.ativo ? "text-[var(--pp-text)]" : "text-[#667085]"}`}>{a.nome}</p>
                  <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{rotuloCargo(a.cargo)}{a.ativo ? "" : " · inativo"}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Credencial ligada={a.temPin} icone={KeyRound}>{a.temPin ? "PIN definido" : "Sem PIN"}</Credencial>
                  <Credencial ligada={a.temCartao} icone={CreditCard}>{a.temCartao ? `•••• ${a.cartaoUltimos4}` : "Sem cartão"}</Credencial>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  {(a.temPin || a.temCartao) && (
                    <button type="button" onClick={() => setTestando(a)} aria-label={`Testar liberação de ${a.nome}`} title="Testar liberação"
                      className={`${botaoIcone} border-[var(--pp-border)] text-[#012E46] hover:bg-[#F7F9FA]`}>
                      <ScanLine className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  <button type="button" onClick={() => setModal({ modo: "editar", autorizador: a })} aria-label={`Editar ${a.nome}`} title="Editar"
                    className={`${botaoIcone} border-[var(--pp-border)] text-[#012E46] hover:bg-[#F7F9FA]`}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => setConfirmarExcluir(a)} disabled={excluindo === a.id} aria-label={`Excluir ${a.nome}`} title="Excluir"
                    className={`${botaoIcone} border-[rgba(200,30,74,0.25)] text-[#C81E4A] hover:bg-[rgba(200,30,74,0.08)]`}>
                    {excluindo === a.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {modal && (
        <AutorizadorFormModal
          modo={modal.modo}
          autorizador={modal.autorizador}
          lojaInfo={lojaInfo}
          isSuperAdmin={isSuperAdmin}
          lojas={lojas}
          onSalvar={salvar}
          onFechar={() => setModal(null)}
        />
      )}
      {testando && (
        <TestarLiberacaoModal lojaId={testando.lojaId} onFechar={() => setTestando(null)} />
      )}
      {confirmarExcluir && (
        <PrimeModal
          titulo="Excluir autorizador?"
          subtitulo="Esta ação não pode ser desfeita."
          onFechar={() => setConfirmarExcluir(null)}
          maxWidth="max-w-sm"
          footer={(
            <>
              <button type="button" onClick={() => setConfirmarExcluir(null)} className={BTN_SECUNDARIO}>Cancelar</button>
              <button type="button" data-testid="autorizador-excluir-confirmar" onClick={() => excluir(confirmarExcluir)}
                className="rounded-xl bg-[#C81E4A] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#A8173D] active:scale-95">Sim, excluir</button>
            </>
          )}
        >
          <p className="text-sm text-[var(--pp-text-body)]">
            Deseja excluir <b className="font-semibold">{confirmarExcluir.nome}</b>? Essa pessoa deixa de poder liberar ações no caixa. Se for algo temporário, prefira deixá-la inativa.
          </p>
        </PrimeModal>
      )}
    </div>
  );
}
