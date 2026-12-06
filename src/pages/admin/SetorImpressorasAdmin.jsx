import { useMemo, useRef, useState } from "react";
import { Printer, Wifi, HardDrive, Share2, FlaskConical } from "lucide-react";
import { PageHeader, PrimeButton } from "../../components/Prime";
import { IconBusca } from "../../components/PrimeIcons";
import {
  TIPOS_IMPRESSORA,
  htmlTesteImpressora,
  rotuloTipoImpressora,
} from "../../lib/impressaoCozinha";
import { abrirCupomTermico } from "../pdv/pdvCuponsTermicos";
import { listarImpressorasDoSistema } from "../../lib/fiscal/qzTray";
import { imprimirViaAcbr } from "../../lib/fiscal/acbrEscPos";

// 160 cortava a observação no meio da frase, sem nenhum aviso (parecia que o
// campo "não aceitava" a descrição) — 300 dá espaço de sobra e o contador
// abaixo do campo avisa quando chegar perto do limite.
const OBSERVACAO_MAX = 300;

const FORM_VAZIO = { nome: "", destino: "", tipo: "local", observacao: "", impressaoAuto: true, ativo: true };

const inp = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2.5 text-sm text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] placeholder:text-[var(--pp-text-muted)]";
const lbl = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const toggleRow = "flex items-center justify-between rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(1,46,70,0.04)]";

function placeholderDestino(tipo) {
  return tipo === "compartilhada" ? "\\\\SERVIDOR\\NomeDaFila" : tipo === "rede" ? "192.168.0.50:9100" : "Nome da impressora no Windows / CUPS";
}
function dicaDestino(tipo) {
  return tipo === "compartilhada"
    ? "Use o caminho UNC do compartilhamento (\\\\PC\\Fila). A máquina do Pedido Prime precisa enxergar a fila."
    : tipo === "rede"
      ? "IP da impressora térmica na rede, com porta (padrão 9100 em muitas Epson/Bematech)."
      : "Mesmo nome exibido em Configurações → Impressoras do sistema operacional desta máquina.";
}

/**
 * Formulário de impressora — UMA tela só, reaproveitada tanto para cadastrar quanto para editar
 * (antes eram dois modais com campos quase iguais, mas escritos por extenso duas vezes: rótulo,
 * dica do destino e contador da observação já tinham ficado diferentes entre os dois). `form` é o
 * rascunho em edição (nunca a impressora salva direto); salva/testa só quando o operador confirma.
 */
function ImpressoraFormModal({ modo, form, onChange, onSalvar, onTestar, onFechar, salvando }) {
  const titulo = modo === "criar" ? "Nova impressora" : "Editar impressora";
  const textoSalvar = modo === "criar" ? (salvando ? "Salvando…" : "Cadastrar impressora") : (salvando ? "Salvando…" : "Salvar alterações");
  const set = (campo, valor) => onChange({ ...form, [campo]: valor });
  const nomeRef = useRef(null);
  const enterSalva = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSalvar(); } };

  // "Destino do driver" digitado de memória raramente bate 100% com o nome completo do driver no
  // Windows/CUPS (ex.: cadastra "MP-4200 TH", o Windows chama "Bematech MP-4200 TH (Cópia 1)") — e
  // isso faz o QZ Tray não achar a impressora na hora de imprimir, mesmo instalada e certa. Esta
  // lista vem do QZ Tray desta máquina (só funciona com ele instalado/aberto aqui, no navegador de
  // quem está cadastrando) e deixa clicar no nome exato em vez de digitar.
  const [impressorasSistema, setImpressorasSistema] = useState(null); // null = nunca buscou
  const [buscandoSistema, setBuscandoSistema] = useState(false);
  async function buscarImpressorasDoSistema() {
    setBuscandoSistema(true);
    try { setImpressorasSistema(await listarImpressorasDoSistema()); } finally { setBuscandoSistema(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="impressora-modal-titulo">
      <button aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl border border-[var(--pp-border)] bg-white shadow-2xl sm:max-w-md sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[rgba(243,133,37,0.12)] text-[#F38525]"><Printer className="h-[18px] w-[18px]" /></span>
            <h4 id="impressora-modal-titulo" className="page-title text-base font-semibold text-[var(--pp-text)]">{titulo}</h4>
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-lg text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)]">✕</button>
        </div>

        <div className="space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
          <div>
            <label className={lbl}>Nome amigável *</label>
            <input ref={nomeRef} value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Cozinha 80mm, Bar, Caixa" className={inp} autoFocus onKeyDown={enterSalva} />
          </div>
          <div>
            <label className={lbl}>Tipo de instalação *</label>
            <select value={form.tipo} onChange={(e) => set("tipo", e.target.value)} className={inp}>
              {TIPOS_IMPRESSORA.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className={lbl}>Destino do driver *</label>
            <input value={form.destino} onChange={(e) => set("destino", e.target.value)} placeholder={placeholderDestino(form.tipo)} className={inp} onKeyDown={enterSalva} />
            <p className="mt-1 text-[11px] leading-4 text-[var(--pp-text-muted)]">{dicaDestino(form.tipo)}</p>
            {form.tipo === "local" ? (
              <div className="mt-2">
                <button type="button" onClick={buscarImpressorasDoSistema} disabled={buscandoSistema} className="text-[11px] font-semibold text-[#F38525] underline decoration-dotted underline-offset-2 disabled:opacity-50">
                  {buscandoSistema ? "Procurando nesta máquina…" : "Ver o nome exato pelo QZ Tray desta máquina"}
                </button>
                {impressorasSistema !== null && (
                  impressorasSistema.length ? (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {impressorasSistema.map((nomeReal) => (
                        <button key={nomeReal} type="button" onClick={() => set("destino", nomeReal)} className="rounded-full border border-[var(--pp-border)] bg-white px-2.5 py-1 text-[11px] text-[var(--pp-text)] transition hover:border-[#F38525] hover:bg-[rgba(243,133,37,0.08)]">
                          {nomeReal}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Nenhuma impressora encontrada — confira se o QZ Tray está instalado e aberto neste computador.</p>
                  )
                )}
              </div>
            ) : null}
          </div>
          <div>
            <label className={lbl}>Observação</label>
            <textarea value={form.observacao} maxLength={OBSERVACAO_MAX} rows={2} onChange={(e) => set("observacao", e.target.value)} placeholder="Ex.: USB na estação da chapa; fila compartilhada do notebook do bar" className={`${inp} resize-none`} />
            <p className={`mt-1 text-right text-[11px] ${form.observacao.length >= OBSERVACAO_MAX ? "font-semibold text-[#B45309]" : "text-[var(--pp-text-muted)]"}`}>
              {form.observacao.length}/{OBSERVACAO_MAX}{form.observacao.length >= OBSERVACAO_MAX ? " — limite atingido" : ""}
            </p>
          </div>
          <div className={toggleRow}>
            <span className="text-sm font-semibold text-[var(--pp-text-body)]">Impressão automática</span>
            <button type="button" onClick={() => set("impressaoAuto", !form.impressaoAuto)} className={`relative h-6 w-11 shrink-0 rounded-full transition ${form.impressaoAuto ? "bg-[#2F9E52]" : "bg-[var(--pp-border)]"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${form.impressaoAuto ? "left-[22px]" : "left-0.5"}`} />
            </button>
            <span className={`w-14 shrink-0 text-right text-xs font-semibold ${form.impressaoAuto ? "text-[#2F9E52]" : "text-[var(--pp-text-muted)]"}`}>{form.impressaoAuto ? "Ativa" : "Manual"}</span>
          </div>
          <div className={toggleRow}>
            <span className="text-sm font-semibold text-[var(--pp-text-body)]">Status</span>
            <button type="button" onClick={() => set("ativo", !form.ativo)} className={`relative h-6 w-11 shrink-0 rounded-full transition ${form.ativo ? "bg-[#2F9E52]" : "bg-[var(--pp-border)]"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${form.ativo ? "left-[22px]" : "left-0.5"}`} />
            </button>
            <span className={`w-14 shrink-0 text-right text-xs font-semibold ${form.ativo ? "text-[#2F9E52]" : "text-[var(--pp-text-muted)]"}`}>{form.ativo ? "Ativo" : "Inativo"}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[var(--pp-border)] px-5 py-4 sm:px-6">
          <PrimeButton onClick={onSalvar} disabled={salvando} className="w-full sm:w-auto sm:flex-1"><span className="text-lg leading-none">{modo === "criar" ? "+" : ""}</span> {textoSalvar}</PrimeButton>
          <button type="button" onClick={onTestar} className="flex-1 rounded-xl border border-[rgba(243,133,37,0.3)] bg-white px-4 py-2.5 text-sm font-semibold text-[#F38525] transition hover:bg-[rgba(243,133,37,0.08)] sm:flex-none">Testar</button>
          <button type="button" onClick={onFechar} className="flex-1 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] sm:flex-none">Cancelar</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Cadastro de impressoras (driver local, IP/rede ou compartilhamento).
 * Usado por categorias (obrigatório) e produtos (opcional) para roteamento
 * da impressão automática e testes de apontamento.
 */
export default function SetorImpressorasAdmin({
  impressoras = [],
  categorias = [],
  produtos = [],
  api = null,
  lojaInfo = null,
  notify = () => {},
}) {
  // Um único rascunho pros dois fluxos (cadastrar e editar): "modo" distingue o que o Salvar faz.
  // Antes eram dois modais com estado e JSX separados — o rótulo do nome, a dica do destino e o
  // contador da observação tinham ficado diferentes entre os dois sem ninguém perceber.
  const [form, setForm] = useState(null); // { modo: "criar"|"editar", id?, nome, destino, tipo, observacao, impressaoAuto, ativo }
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [confirmar, setConfirmar] = useState(null);
  const [salvandoFiscal, setSalvandoFiscal] = useState(null); // campo em gravação (nfce|nfe|balcao) para desabilitar o checkbox

  // Aviso padrão do sistema (App.jsx): centralizado, acima da barra lateral, mesma tipografia em
  // toda tela admin — nunca mais um aviso "só desta tela".
  const aviso = (tipoMsg, texto) => notify(tipoMsg === "ok" ? "success" : "error", texto);

  const lista = useMemo(
    () => [...impressoras].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.nome).localeCompare(String(b.nome), "pt-BR")),
    [impressoras],
  );
  const termo = busca.trim().toLowerCase();
  const filtrados = termo
    ? lista.filter((i) => `${i.nome} ${i.destino} ${i.tipo} ${i.observacao || ""}`.toLowerCase().includes(termo))
    : lista;

  const ativas = lista.filter((i) => i.ativo !== false).length;
  const comAuto = lista.filter((i) => i.ativo !== false && i.impressaoAuto !== false).length;

  const categoriasVinculadas = (id) => categorias.filter((c) => String(c.impressoraId) === String(id)).length;
  const produtosVinculados = (id) => produtos.filter((p) => String(p.impressoraId) === String(id)).length;

  // Impressão automática de documentos fiscais/balcão (migration 241, agora aceitando mais de
  // uma impressora por documento): cada impressora ATIVA marcada pra um tipo recebe a sua própria
  // cópia, impressa sozinha, assim que a venda fecha — útil com mais de um caixa/estação com
  // impressora própria. Marcar/desmarcar uma não mexe nas outras.
  const DOCUMENTOS_AUTO = [
    { campo: "imprimeNfce", rotulo: "NFC-e", dica: "Impressoras que imprimem sozinhas a NFC-e (uma cópia cada) quando a SEFAZ autoriza a venda." },
    { campo: "imprimeNfe", rotulo: "NF-e", dica: "Impressoras que imprimem sozinhas a NF-e (uma cópia cada) quando a SEFAZ autoriza a venda." },
    { campo: "imprimeVendaBalcao", rotulo: "Venda Balcão", dica: "Impressoras que imprimem sozinhas o cupom do cliente (uma cópia cada) nas vendas sem nota fiscal." },
    { campo: "imprimeComprovante", rotulo: "Comprovante (mesa/comanda)", dica: "Impressoras que imprimem sozinhas (sem diálogo) quando o caixa clica em \"Imprimir comprovante\"/\"Cupom simplificado\" ou usa as teclas P/C, ao fechar mesa ou comanda." },
  ];
  const impressorasAtivasDoCampo = (campo) => lista.filter((i) => i.ativo !== false && i[campo]);

  async function alternarImpressoraFiscal(campo, imp) {
    setSalvandoFiscal(`${campo}:${imp.id}`);
    try {
      await api?.editar(imp.id, { [campo]: !imp[campo] });
      aviso("ok", !imp[campo] ? "Impressão automática configurada." : "Impressora removida desta impressão automática.");
    } catch (e) {
      aviso("erro", e?.message || "Não foi possível salvar a impressora automática.");
    } finally {
      setSalvandoFiscal(null);
    }
  }

  const nomeDuplicado = (n, exceto = null) =>
    impressoras.some((i) => i.id !== exceto && (i.nome || "").trim().toLowerCase() === n.trim().toLowerCase());

  const abrirCriar = () => setForm({ modo: "criar", ...FORM_VAZIO });
  const abrirEditar = (imp) => setForm({
    modo: "editar", id: imp.id, nome: imp.nome || "", destino: imp.destino || "", tipo: imp.tipo || "local",
    observacao: imp.observacao || "", impressaoAuto: imp.impressaoAuto !== false, ativo: imp.ativo !== false, ordem: imp.ordem,
  });
  const fecharModal = () => setForm(null);

  async function salvar() {
    const n = form.nome.trim();
    const d = form.destino.trim();
    if (!n) { aviso("erro", "Informe o nome da impressora."); return; }
    if (!d) { aviso("erro", "Informe o destino do driver (obrigatório para o teste e a impressão)."); return; }
    if (nomeDuplicado(n, form.id ?? null)) { aviso("erro", "Já existe uma impressora com esse nome."); return; }
    setSalvando(true);
    try {
      if (form.modo === "criar") {
        await api?.add({ nome: n, destino: d, tipo: form.tipo, observacao: form.observacao.trim(), impressaoAuto: form.impressaoAuto, ativo: form.ativo, ordem: impressoras.length });
        aviso("ok", "Impressora cadastrada. Faça um teste de impressão.");
      } else {
        await api?.editar(form.id, { nome: n, destino: d, tipo: form.tipo, observacao: form.observacao.trim(), impressaoAuto: form.impressaoAuto, ativo: form.ativo, ordem: form.ordem ?? 0 });
        aviso("ok", "Impressora atualizada.");
      }
      setForm(null);
    } catch (e) {
      aviso("erro", e?.message || "Não foi possível salvar a impressora.");
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtivo(imp, ativo) {
    try {
      await api?.editar(imp.id, { ativo });
      aviso("ok", ativo ? "Impressora reativada." : "Impressora inativada.");
    } catch {
      aviso("erro", "Não foi possível alterar o status.");
    }
    setConfirmar(null);
  }

  // Tenta primeiro pelo ACBrMonitor (emulador de impressora não fiscal, via QZ Tray — pedido do
  // usuário, 06/12/2026): sai direto na impressora que o ACBrMonitor já tem configurada, sem
  // diálogo nenhum. Sem QZ Tray instalado/aberto nesta máquina (ou sem o ACBrMonitor rodando
  // nele), cai no jeito de sempre (abre a janela e o Windows/CUPS pergunta qual impressora usar).
  async function testar(imp) {
    const titulo = `Teste — ${imp.nome || "Impressora"}`;
    const corpo = htmlTesteImpressora(imp, lojaInfo);
    const viaAcbr = await imprimirViaAcbr(corpo, { destino: imp.destino });
    if (viaAcbr.ok) { aviso("ok", `Saiu sozinho pelo ACBrMonitor, destino "${imp.destino}" — sem perguntar nada.`); return; }
    const ok = await abrirCupomTermico(titulo, corpo);
    if (!ok) { aviso("erro", "Pop-up bloqueado. Permita pop-ups e tente de novo."); return; }
    if (viaAcbr.erro === "QZ_INDISPONIVEL") {
      aviso("ok", "Janela de impressão aberta — escolha a fila apontada no destino. (QZ Tray não está instalado/aberto nesta máquina, ou o ACBrMonitor não está rodando nele: sem isso, a impressão não sai sozinha.)");
      return;
    }
    // QZ Tray respondeu (conectado) mas o ACBrMonitor não imprimiu — mostra o motivo de verdade,
    // senão a falha fica "muda" e parece só um pop-up/Windows pedindo a impressora.
    aviso("erro", `QZ Tray respondeu, mas o ACBrMonitor não imprimiu sozinho: ${viaAcbr.erro || "motivo não informado"}. Janela de impressão aberta como alternativa — escolha a fila apontada no destino.`);
  }

  const iconeTipo = (t) => {
    if (t === "rede") return <Wifi className="h-4 w-4" />;
    if (t === "compartilhada") return <Share2 className="h-4 w-4" />;
    return <HardDrive className="h-4 w-4" />;
  };

  return (
    <main className="space-y-5">
      <PageHeader
        icone={<Printer className="h-6 w-6" />}
        titulo="Setor Impressoras"
        descricao="Cadastre o apontamento do driver (instalado na máquina ou compartilhamento na rede), teste a impressão e vincule nas categorias/produtos."
        indicadores={[
          { valor: lista.length, rotulo: lista.length === 1 ? "impressora" : "impressoras" },
          { valor: ativas, rotulo: "ativas", tom: "ok" },
          { valor: comAuto, rotulo: "com auto-print", tom: "gold" },
          { valor: categorias.filter((c) => c.impressoraId).length, rotulo: "categorias vinculadas" },
        ]}
        acao={<PrimeButton onClick={abrirCriar}><span className="text-lg leading-none">+</span> Cadastrar impressora</PrimeButton>}
      />

      {/* Listagem (largura total) — cadastro e edição abrem na mesma tela (ImpressoraFormModal) */}
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Impressoras cadastradas</h4>
            <p className="text-xs text-[var(--pp-text-muted)]">Gerencie apontamentos e testes.</p>
          </div>
          <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{filtrados.length} de {lista.length}</span>
        </div>

        <div className="relative mt-4">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar impressora, destino ou tipo..." className={`${inp} pl-11`} />
        </div>

        {lista.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[var(--pp-border)] py-12 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#F38525]"><Printer className="h-7 w-7" /></span>
            <p className="mt-3 font-semibold text-[var(--pp-text)]">Nenhuma impressora cadastrada.</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-[var(--pp-text-muted)]">Cadastre ao menos uma para vincular nas categorias e liberar a impressão automática.</p>
            <button onClick={abrirCriar} className="btn-laranja mt-4 rounded-xl px-5 py-2.5 text-sm font-semibold text-[#012E46]">Cadastrar impressora</button>
          </div>
        ) : filtrados.length === 0 ? (
          <p className="mt-6 py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma impressora encontrada para &quot;{busca}&quot;.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {filtrados.map((imp) => {
              const ativo = imp.ativo !== false;
              return (
                <div key={imp.id} className={`rounded-2xl border p-3.5 transition sm:p-4 ${ativo ? "border-[var(--pp-border)] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.04)] hover:border-[rgba(1,46,70,0.24)]" : "border-[var(--pp-border)] bg-white opacity-70"}`}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[rgba(1,46,70,0.2)] bg-[rgba(1,46,70,0.06)] text-[#012E46] sm:h-11 sm:w-11">
                        {iconeTipo(imp.tipo)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="page-title truncate text-sm font-semibold text-[var(--pp-text)]">{imp.nome}</p>
                          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ativo ? "border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.1)] text-[#2F9E52]" : "border-[var(--pp-border)] bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>
                            {ativo ? "Ativa" : "Inativa"}
                          </span>
                          <span className="rounded-full border border-[var(--pp-border)] bg-[rgba(1,46,70,0.05)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pp-text-body)]">
                            {rotuloTipoImpressora(imp.tipo)}
                          </span>
                          {DOCUMENTOS_AUTO.filter((d) => imp[d.campo]).map((d) => (
                            <span key={d.campo} className="rounded-full border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] px-2 py-0.5 text-[10px] font-semibold text-[#F38525]">
                              Auto: {d.rotulo}
                            </span>
                          ))}
                        </div>
                        <p className="mt-1 break-all font-mono text-[11px] text-[var(--pp-text-body)]">{imp.destino || "—"}</p>
                        {imp.observacao ? <p className="mt-0.5 break-words text-xs text-[var(--pp-text-muted)]">{imp.observacao}</p> : null}
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--pp-text-muted)]">
                          <span>{imp.impressaoAuto === false ? "Impressão manual" : "Impressão automática"}</span>
                          <span><b className="font-semibold text-[#012E46]">{categoriasVinculadas(imp.id)}</b> categoria(s)</span>
                          <span><b className="font-semibold text-[#012E46]">{produtosVinculados(imp.id)}</b> produto(s) com override</span>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:flex sm:shrink-0 sm:flex-wrap">
                      <button type="button" onClick={() => testar(imp)} className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(243,133,37,0.3)] bg-white px-3 py-1.5 text-xs font-semibold text-[#F38525] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(243,133,37,0.08)] sm:col-span-1">
                        <FlaskConical className="h-3.5 w-3.5" /> Testar impressão
                      </button>
                      <button type="button" onClick={() => abrirEditar(imp)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)]">Editar</button>
                      {ativo
                        ? <button type="button" onClick={() => setConfirmar(imp)} className="rounded-xl border border-[rgba(200,30,74,0.24)] bg-white px-3 py-1.5 text-xs font-semibold text-[#C81E4A] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(200,30,74,0.08)]">Inativar</button>
                        : <button type="button" onClick={() => alternarAtivo(imp, true)} className="rounded-xl border border-[rgba(47,158,82,0.3)] bg-white px-3 py-1.5 text-xs font-semibold text-[#2F9E52] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(47,158,82,0.08)]">Ativar</button>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {categorias.some((c) => !c.impressoraId && c.active !== false) && (
          <p className="mt-4 rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-4 py-3 text-xs text-[#F38525]">
            Há categorias ativas sem impressora. Vincule em <b className="font-semibold">Gestão → Categorias</b> para a impressão automática funcionar.
            {categorias.filter((c) => !c.impressoraId && c.active !== false).slice(0, 3).map((c) => ` “${c.nome}”`).join(",")}
          </p>
        )}
      </div>

      {/* Impressão automática de NFC-e, NF-e e Venda Balcão */}
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
        <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Impressão automática de NFC-e, NF-e, Venda Balcão e Comprovante</h4>
        <p className="text-xs text-[var(--pp-text-muted)]">
          Marque, para cada documento, qual(is) impressora(s) cadastrada(s) recebem a venda assim que ela fecha no caixa — sem
          precisar clicar em &quot;Imprimir&quot;. Pode marcar mais de uma: cada impressora marcada recebe a sua própria cópia, útil
          com mais de um caixa/estação com impressora própria. Sem nenhuma marcada, mantém o comportamento de sempre: o operador
          imprime pelo botão na tela de sucesso. A impressora também precisa estar com &quot;Impressão automática&quot; ligada
          (toggle do cadastro).
        </p>
        {lista.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--pp-text-muted)]">Cadastre uma impressora acima para liberar esta configuração.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {DOCUMENTOS_AUTO.map((d) => {
              const marcadas = new Set(impressorasAtivasDoCampo(d.campo).map((i) => i.id));
              return (
                <div key={d.campo} className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
                  <p className="text-sm font-semibold text-[var(--pp-text)]">{d.rotulo}</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-[var(--pp-text-muted)]">{d.dica}</p>
                  <div className="mt-2 space-y-1.5">
                    {lista.filter((i) => i.ativo !== false).length === 0 && (
                      <p className="text-[11px] text-[var(--pp-text-muted)]">Nenhuma impressora ativa.</p>
                    )}
                    {lista.filter((i) => i.ativo !== false).map((i) => {
                      const marcada = marcadas.has(i.id);
                      const ocupado = salvandoFiscal === `${d.campo}:${i.id}`;
                      return (
                        <label key={i.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[13px] transition ${marcada ? "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.08)]" : "border-[var(--pp-border)] bg-white"} ${ocupado ? "opacity-60" : "cursor-pointer hover:border-[rgba(1,46,70,0.24)]"}`}>
                          <input type="checkbox" checked={marcada} disabled={ocupado} onChange={() => alternarImpressoraFiscal(d.campo, i)} className="h-4 w-4 accent-[#F38525]" />
                          <span className="min-w-0 flex-1 truncate font-semibold text-[var(--pp-text)]">{i.nome}</span>
                          {i.impressaoAuto === false && <span className="shrink-0 text-[10px] font-semibold text-[#B45309]">ligue o toggle</span>}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Como configurar rápido (largura total, informativo) */}
      <div className="rounded-[2rem] border border-[rgba(243,133,37,0.25)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
        <h4 className="page-title text-sm font-semibold text-[#F38525]">Como configurar rápido</h4>
        <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-5 text-[var(--pp-text-body)]">
          <li>Instale ou compartilhe a impressora no Windows/Linux da estação.</li>
          <li>Cadastre aqui o nome e o destino (driver, IP ou \\\\PC\\Fila).</li>
          <li>Clique em <b className="font-semibold">Testar impressão</b> e selecione a fila correta na janela do sistema.</li>
          <li>Vincule a impressora na <b className="font-semibold">categoria</b> (obrigatório) e, se precisar, no produto (opcional).</li>
          <li>Acompanhe pendentes/reimpressão em <b className="font-semibold">Impressões Setores</b>.</li>
        </ol>
      </div>

      {form && (
        <ImpressoraFormModal
          modo={form.modo}
          form={form}
          onChange={setForm}
          onSalvar={salvar}
          onTestar={() => testar(form)}
          onFechar={fecharModal}
          salvando={salvando}
        />
      )}

      {confirmar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button aria-label="Fechar" onClick={() => setConfirmar(null)} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="relative w-full max-w-md rounded-3xl border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
            <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Inativar impressora?</h4>
            <p className="mt-2 text-sm leading-6 text-[var(--pp-text-muted)]">Ela deixa de aparecer na seleção de categorias/produtos. Histórico da fila de impressão é preservado.</p>
            <p className="mt-3 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] px-3 py-2 text-sm font-semibold text-[var(--pp-text)]">{confirmar.nome}</p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={() => alternarAtivo(confirmar, false)} className="order-1 flex-1 rounded-xl bg-[#C81E4A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B01A40] sm:order-1">Confirmar inativação</button>
              <button type="button" onClick={() => setConfirmar(null)} className="order-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] sm:order-2">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
