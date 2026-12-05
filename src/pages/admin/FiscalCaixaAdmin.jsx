import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShieldCheck, BadgeCheck, Building2, User, Check, X, Loader2, Plus,
  Pencil, Trash2, KeyRound, CreditCard, QrCode, ScanLine, CheckCircle2, XCircle,
} from "lucide-react";
import { PageHeader, PrimeButton, EmptyState, StatusBadge } from "../../components/Prime";
import {
  listarAutorizadoresCaixa, salvarAutorizadorCaixa, excluirAutorizadorCaixa, verificarAutorizadorCaixa,
} from "../../lib/fiscalCaixaApi";
import {
  CARGOS_FISCAL_CAIXA, rotuloCargo, validarFiscalCaixaForm, gerarCodigoCartao,
  mensagemErroFiscalCaixa, pinValido,
} from "../../lib/fiscalCaixaForm";
import { criarBufferLeitorCartao } from "../../lib/leitorCartao";

const PETROLEO = "#012E46";
const LARANJA = "#F38525";
const BORDA = "#D1D5DB";
const VERDE = "#3F6420";
const VERMELHO = "#C81E4A";

const ICONES_CARGO = { ShieldCheck, BadgeCheck, Building2, User };
function IconeCargo({ nome, className }) {
  const Cmp = ICONES_CARGO[CARGOS_FISCAL_CAIXA.find((c) => c.id === nome)?.icone] || BadgeCheck;
  return <Cmp className={className} />;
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

  const secao = "rounded-xl border p-4 sm:p-5";
  const secaoStyle = { borderColor: BORDA, background: "#FFFFFF" };
  const inputBase = "w-full rounded-lg border bg-white px-3 py-2.5 text-sm text-[#111111] outline-none transition placeholder:text-[#9CA3AF] focus:ring-2 focus:ring-[#012E46]/30 focus:border-[#012E46]";
  const inputCls = (campo) => `${inputBase} ${mostrar(campo) ? "border-red-500" : ""}`;
  const tituloSecao = "mb-1 flex items-center gap-2 text-sm font-bold text-[#012E46]";

  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:items-center sm:p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="my-auto flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" style={{ maxHeight: "92vh", border: `1px solid ${BORDA}` }} role="dialog" aria-modal="true" aria-label={edicao ? "Editar autorizador" : "Novo autorizador"}>
        <div className="flex shrink-0 items-center justify-between border-b px-5 py-4" style={{ borderColor: BORDA }}>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: PETROLEO, color: "#FFFFFF" }}>
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#111111]">{edicao ? "Editar autorizador" : "Novo autorizador de caixa"}</h2>
              <p className="text-xs text-[#6B7280]">Nome, cargo e a credencial usada para liberações no caixa (PIN e/ou cartão).</p>
            </div>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-lg border p-2 text-[#6B7280] hover:bg-[#F3F4F6]" style={{ borderColor: BORDA }}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {isSuperAdmin && (
            <section className={secao} style={secaoStyle}>
              <div className={tituloSecao}><Building2 className="h-4 w-4" /> Empresa</div>
              {edicao ? (
                <div className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm" style={{ borderColor: BORDA, background: "#F9FAFB" }}>
                  <Building2 className="h-4 w-4" style={{ color: PETROLEO }} />
                  <span>{lojas.find((l) => String(l.id) === String(form.lojaId))?.nome || `Empresa #${form.lojaId}`}</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {lojas.map((l) => {
                    const sel = String(form.lojaId) === String(l.id);
                    return (
                      <button key={l.id} type="button" role="radio" aria-checked={sel} onClick={() => { patch("lojaId", l.id); marcar("lojaId"); }}
                        className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm font-semibold transition"
                        style={sel ? { background: PETROLEO, borderColor: PETROLEO, color: "#fff" } : { borderColor: BORDA, color: "#111111" }}>
                        <Building2 className="h-4 w-4 shrink-0" style={{ color: sel ? LARANJA : "#6B7280" }} />
                        <span className="truncate">{l.nome}</span>
                        {sel && <Check className="ml-auto h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <section className={secao} style={secaoStyle}>
            <div className={tituloSecao}><User className="h-4 w-4" /> Nome</div>
            <input value={form.nome} onChange={(e) => patch("nome", e.target.value)} onBlur={() => marcar("nome")}
              placeholder="Ex.: Carlos Souza" autoComplete="off" className={inputCls("nome")} />
            {mostrar("nome") && <p className="mt-1 text-xs text-red-600" role="alert">{erros.nome}</p>}
          </section>

          <section className={secao} style={secaoStyle}>
            <div className={tituloSecao}><ShieldCheck className="h-4 w-4" /> Cargo</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CARGOS_FISCAL_CAIXA.map((c) => {
                const sel = form.cargo === c.id;
                return (
                  <button key={c.id} type="button" role="radio" aria-checked={sel} onClick={() => { patch("cargo", c.id); marcar("cargo"); }}
                    className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition"
                    style={sel ? { background: PETROLEO, borderColor: PETROLEO, color: "#fff" } : { borderColor: BORDA, color: "#111111" }}>
                    <IconeCargo nome={c.id} className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{c.nome}</span>
                      <span className="block text-xs" style={{ color: sel ? "rgba(255,255,255,0.8)" : "#6B7280" }}>{c.descricao}</span>
                    </span>
                    {sel && <Check className="ml-auto h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
            {mostrar("cargo") && <p className="mt-1 text-xs text-red-600" role="alert">{erros.cargo}</p>}
          </section>

          <section className={secao} style={secaoStyle}>
            <div className={tituloSecao}><KeyRound className="h-4 w-4" /> PIN de liberação</div>
            <p className="mb-2 text-xs text-[#6B7280]">
              {edicao && form.temPin ? "Já tem PIN cadastrado — deixe em branco para manter." : "4 a 8 dígitos numéricos."}
            </p>
            <input value={form.pin} onChange={(e) => patch("pin", e.target.value.replace(/\D/g, "").slice(0, 8))} onBlur={() => marcar("pin")}
              inputMode="numeric" type="password" autoComplete="off" placeholder={edicao && form.temPin ? "•••• (manter atual)" : "Ex.: 1234"}
              className={`${inputCls("pin")} max-w-[200px] text-center tracking-[0.3em]`} />
            {mostrar("pin") && <p className="mt-1 text-xs text-red-600" role="alert">{erros.pin}</p>}
          </section>

          <section className={secao} style={secaoStyle}>
            <div className={tituloSecao}><CreditCard className="h-4 w-4" /> Cartão de liberação</div>
            <p className="mb-2 text-xs text-[#6B7280]">
              {edicao && form.temCartao ? "Já tem cartão cadastrado — gere um novo ou leia outro para substituir." : "Gere um código, ou passe um cartão/QR no leitor (USB, modo teclado)."}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={gerarCartao} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold text-[#111111] hover:bg-[#F3F4F6]" style={{ borderColor: BORDA }}>
                <QrCode className="h-3.5 w-3.5" /> Gerar novo código
              </button>
              <button type="button" onClick={() => setLendoCartao((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold"
                style={lendoCartao ? { background: LARANJA, borderColor: LARANJA, color: PETROLEO } : { borderColor: BORDA, color: "#111111" }}>
                <ScanLine className="h-3.5 w-3.5" /> {lendoCartao ? "Aguardando leitura…" : "Ler no leitor"}
              </button>
            </div>
            <input value={form.cartaoCodigo} onChange={(e) => patch("cartaoCodigo", e.target.value)} onBlur={() => marcar("cartaoCodigo")}
              placeholder={edicao && form.temCartao ? "(manter cartão atual)" : "Ou digite/cole o código aqui"} autoComplete="off"
              className={`${inputCls("cartaoCodigo")} mt-2 font-mono`} />
            {mostrar("cartaoCodigo") && <p className="mt-1 text-xs text-red-600" role="alert">{erros.cartaoCodigo}</p>}
            {form.cartaoCodigo && qrUrl && (
              <div className="mt-3 flex items-center gap-3 rounded-lg border p-3" style={{ borderColor: BORDA, background: "#F9FAFB" }}>
                <img src={qrUrl} alt="QR Code do cartão" className="h-20 w-20 shrink-0 rounded" />
                <p className="text-xs text-[#6B7280]">
                  QR Code deste código — imprima ou mostre na tela para liberar pelo leitor de QR.
                  <span className="mt-1 block font-mono text-[11px] font-semibold text-[#111111]">{form.cartaoCodigo}</span>
                </p>
              </div>
            )}
          </section>

          {avisos.credencial && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-800" role="status">{avisos.credencial}</div>
          )}

          {edicao && (
            <section className={secao} style={secaoStyle}>
              <div className={tituloSecao}><BadgeCheck className="h-4 w-4" /> Status</div>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#6B7280]">Autorizadores inativos não conseguem liberar nada no caixa.</p>
                <button type="button" role="switch" aria-checked={form.ativo} onClick={() => patch("ativo", !form.ativo)}
                  className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition" style={{ background: form.ativo ? PETROLEO : BORDA }}>
                  <span className="inline-block h-5 w-5 transform rounded-full bg-white transition" style={{ transform: form.ativo ? "translateX(22px)" : "translateX(2px)" }} />
                </button>
              </div>
              <p className="mt-1 text-sm font-semibold" style={{ color: form.ativo ? VERDE : VERMELHO }}>{form.ativo ? "Ativo" : "Inativo"}</p>
            </section>
          )}

          {erroServidor && <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{erroServidor}</div>}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t px-5 py-4" style={{ borderColor: BORDA }}>
          <button type="button" onClick={onFechar} disabled={salvando} className="rounded-lg border px-4 py-2.5 text-sm font-semibold text-[#111111] hover:bg-[#F3F4F6] disabled:opacity-50" style={{ borderColor: BORDA }}>Cancelar</button>
          <button type="button" onClick={submeter} disabled={!valido || salvando}
            className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50" style={{ background: PETROLEO, color: "#FFFFFF" }}>
            {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
            {salvando ? "Salvando..." : edicao ? "Salvar alterações" : "Cadastrar"}
          </button>
        </div>
      </div>
    </div>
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

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" role="dialog" aria-modal="true" aria-label="Testar liberação">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold text-[#111111]">Testar liberação</h3>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-lg border p-1.5 text-[#6B7280]" style={{ borderColor: BORDA }}><X className="h-4 w-4" /></button>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { setTipo("pin"); setResultado(null); }} className="rounded-lg border px-3 py-2 text-xs font-semibold" style={tipo === "pin" ? { background: PETROLEO, borderColor: PETROLEO, color: "#fff" } : { borderColor: BORDA }}>PIN</button>
          <button type="button" onClick={() => { setTipo("cartao"); setResultado(null); setLendoCartao(true); }} className="rounded-lg border px-3 py-2 text-xs font-semibold" style={tipo === "cartao" ? { background: PETROLEO, borderColor: PETROLEO, color: "#fff" } : { borderColor: BORDA }}>Cartão / QR</button>
        </div>
        {tipo === "pin" ? (
          <form onSubmit={(e) => { e.preventDefault(); verificar(); }}>
            <input value={credencial} onChange={(e) => setCredencial(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" type="password" autoFocus
              placeholder="Digite o PIN" className="w-full rounded-lg border px-3 py-2.5 text-center text-lg tracking-[0.3em]" style={{ borderColor: BORDA }} />
            <button type="submit" disabled={!pinValido(credencial) || verificando} className="mt-3 w-full rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50" style={{ background: PETROLEO }}>
              {verificando ? "Verificando…" : "Verificar"}
            </button>
          </form>
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-center text-sm text-[#6B7280]" style={{ borderColor: BORDA }}>
            <ScanLine className="mx-auto mb-2 h-6 w-6" />
            Passe o cartão no leitor ou escaneie o QR Code agora.
          </div>
        )}
        {resultado && (
          <div className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold ${resultado.ok ? "border-green-300 bg-green-50 text-green-700" : "border-red-300 bg-red-50 text-red-700"}`} role="status">
            {resultado.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
            {resultado.ok ? `Liberado — ${resultado.autorizador?.nome} (${rotuloCargo(resultado.autorizador?.cargo)})` : "Credencial não encontrada."}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Tela principal ───────────────────────────────────────────────────────
export default function FiscalCaixaAdmin({ lojaInfo, isSuperAdmin = false, lojas = [] }) {
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [modal, setModal] = useState(null); // { modo:'novo'|'editar', autorizador? }
  const [testando, setTestando] = useState(null); // autorizador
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

  useEffect(() => { carregar(); }, [carregar]);

  async function salvar(dados) {
    await salvarAutorizadorCaixa(dados);
    await carregar();
  }

  async function excluir(a) {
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

  return (
    <div className="space-y-4">
      <PageHeader
        icone={<ShieldCheck />}
        titulo="Fiscal de Caixa"
        descricao="Cadastre quem pode liberar ações do caixa (estorno, desconto e acréscimo acima do limite) por PIN ou cartão/QR Code."
        indicadores={[{ valor: lista.length, rotulo: "cadastrados" }]}
        acao={<PrimeButton onClick={() => setModal({ modo: "novo" })}><Plus className="h-4 w-4" /> Novo autorizador</PrimeButton>}
      />

      {erro && <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{erro}</div>}

      {carregando ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#E5E7EB] bg-white py-10 text-sm text-[#6B7280]">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </div>
      ) : vazio ? (
        <EmptyState
          icone={<ShieldCheck />}
          titulo="Nenhum autorizador cadastrado ainda."
          dica="Cadastre o fiscal de caixa, operador, supervisor ou gerente que vai liberar ações no caixa."
          acao={<PrimeButton onClick={() => setModal({ modo: "novo" })}><Plus className="h-4 w-4" /> Novo autorizador</PrimeButton>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lista.map((a) => (
            <article key={a.id} className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `${PETROLEO}12`, color: PETROLEO }}>
                    <IconeCargo nome={a.cargo} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#111111]">{a.nome}</p>
                    <p className="text-xs text-[#6B7280]">{rotuloCargo(a.cargo)}</p>
                  </div>
                </div>
                <StatusBadge tipo={a.ativo ? "ok" : "neutro"}>{a.ativo ? "Ativo" : "Inativo"}</StatusBadge>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 ${a.temPin ? "border-green-300 bg-green-50 text-green-700" : "border-[#E5E7EB] bg-[#F9FAFB] text-[#9CA3AF]"}`}>
                  <KeyRound className="h-3 w-3" /> {a.temPin ? "PIN definido" : "Sem PIN"}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 ${a.temCartao ? "border-green-300 bg-green-50 text-green-700" : "border-[#E5E7EB] bg-[#F9FAFB] text-[#9CA3AF]"}`}>
                  <CreditCard className="h-3 w-3" /> {a.temCartao ? `•••• ${a.cartaoUltimos4}` : "Sem cartão"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => setModal({ modo: "editar", autorizador: a })} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#F3F4F6]" style={{ borderColor: BORDA }}>
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </button>
                {(a.temPin || a.temCartao) && (
                  <button type="button" onClick={() => setTestando(a)} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#F3F4F6]" style={{ borderColor: BORDA }}>
                    <ScanLine className="h-3.5 w-3.5" /> Testar
                  </button>
                )}
                <button type="button" onClick={() => excluir(a)} disabled={excluindo === a.id} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-[#C81E4A] hover:bg-[rgba(200,30,74,0.08)] disabled:opacity-50" style={{ borderColor: "rgba(200,30,74,0.24)" }}>
                  <Trash2 className="h-3.5 w-3.5" /> {excluindo === a.id ? "Excluindo…" : "Excluir"}
                </button>
              </div>
            </article>
          ))}
        </div>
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
    </div>
  );
}
