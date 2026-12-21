import { useState } from "react";
import { FlaskConical, HardDrive, Printer, Share2, Wifi } from "lucide-react";
import { PageHeader, PrimeButton, CAMPO_INPUT_CLS, CAMPO_LABEL_CLS, CAMPO_SELECT_CLS } from "../../components/Prime";
import { IconBusca as IconeLupa } from "../../components/PrimeIcons";
import { TIPOS_IMPRESSORA, htmlTesteImpressora, rotuloTipoImpressora } from "../../lib/impressaoCozinha";
import { abrirCupomTermico } from "../pdv/pdvCuponsTermicos";
import { listarImpressorasDoSistema } from "../../lib/fiscal/qzTray";
import { imprimirViaAcbr } from "../../lib/fiscal/acbrEscPos";

// 160 cortava a observação no meio da frase, sem nenhum aviso (parecia que o
// campo "não aceitava" a descrição) — 300 dá espaço de sobra e o contador
// abaixo do campo avisa quando chegar perto do limite.
const OBSERVACAO_MAX = 300;

const ESPACAMENTO_DA_TELA = "space-y-5";
const TITULO_DA_TELA = "Setor Impressoras";
const DESCRICAO_DA_TELA = "Cadastre o apontamento do driver (instalado na máquina ou compartilhamento na rede), teste a impressão e vincule nas categorias/produtos.";

const FORM_VAZIO = { nome: "", destino: "", tipo: "local", observacao: "", impressaoAuto: true, ativo: true };

const inp = CAMPO_INPUT_CLS;
const lbl = CAMPO_LABEL_CLS;
const toggleRow = [
  "flex items-center justify-between rounded-xl border border-[var(--pp-border)]",
  "bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(1,46,70,0.04)]",
].join(" ");

// O que pedir no campo "Destino do driver" em cada tipo de instalação (o padrão é o driver local).
const DESTINO_LOCAL = {
  exemplo: "Nome da impressora no Windows / CUPS",
  dica: "Mesmo nome exibido em Configurações → Impressoras do sistema operacional desta máquina.",
};
const DESTINO_POR_TIPO = {
  compartilhada: {
    exemplo: "\\\\SERVIDOR\\NomeDaFila",
    dica: "Use o caminho UNC do compartilhamento (\\\\PC\\Fila). A máquina do Pedido Prime precisa enxergar a fila.",
  },
  rede: {
    exemplo: "192.168.0.50:9100",
    dica: "IP da impressora térmica na rede, com porta (padrão 9100 em muitas Epson/Bematech).",
  },
};

const OPCOES_DE_TIPO = TIPOS_IMPRESSORA.map((t) => <option key={t.id} value={t.id}>{t.label}</option>);

// Impressão automática de documentos fiscais/balcão (migration 241, agora aceitando mais de
// uma impressora por documento): cada impressora ATIVA marcada pra um tipo recebe a sua própria
// cópia, impressa sozinha, assim que a venda fecha — útil com mais de um caixa/estação com
// impressora própria. Marcar/desmarcar uma não mexe nas outras.
const DOCUMENTOS_AUTO = [
  { campo: "imprimeNfce", rotulo: "NFC-e", dica: "Impressoras que imprimem sozinhas a NFC-e (uma cópia cada) quando a SEFAZ autoriza a venda." },
  { campo: "imprimeNfe", rotulo: "NF-e", dica: "Impressoras que imprimem sozinhas a NF-e (uma cópia cada) quando a SEFAZ autoriza a venda." },
  { campo: "imprimeVendaBalcao", rotulo: "Venda Balcão", dica: "Impressoras que imprimem sozinhas o cupom do cliente (uma cópia cada) nas vendas sem nota fiscal." },
  {
    campo: "imprimeComprovante",
    rotulo: "Comprovante (mesa/comanda)",
    dica: [
      "Impressoras que imprimem sozinhas (sem diálogo) quando o caixa clica em",
      "\"Imprimir comprovante\"/\"Cupom simplificado\" ou usa as teclas P/C, ao fechar mesa ou comanda.",
    ].join(" "),
  },
];

const ICONE_DO_TIPO = { rede: Wifi, compartilhada: Share2 };

const estaAtiva = (imp) => imp.ativo !== false;
const categoriaSemImpressora = (c) => !c.impressoraId && c.active !== false;
const porOrdemENome = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.nome).localeCompare(String(b.nome), "pt-BR");
const vinculadosA = (registros, id) => registros.filter((r) => String(r.impressoraId) === String(id)).length;

// Rascunho do formulário a partir de uma impressora já cadastrada.
const rascunhoDe = (imp) => ({
  modo: "editar",
  id: imp.id,
  nome: imp.nome || "",
  destino: imp.destino || "",
  tipo: imp.tipo || "local",
  observacao: imp.observacao || "",
  impressaoAuto: imp.impressaoAuto !== false,
  ativo: estaAtiva(imp),
  ordem: imp.ordem,
});

// Chave liga/desliga (impressão automática e status do cadastro).
function Chave({ rotulo, rotuloAria, ligado, textoLigado, textoDesligado, onAlternar }) {
  return (
    <div className={toggleRow}>
      <span className="text-sm font-semibold text-[var(--pp-text-body)]">{rotulo}</span>
      <button type="button" role="switch" aria-checked={!!ligado} aria-label={rotuloAria} onClick={onAlternar} className={`relative h-6 w-11 shrink-0 rounded-full transition ${ligado ? "bg-[#2F9E52]" : "bg-[var(--pp-border)]"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ligado ? "left-[22px]" : "left-0.5"}`} />
      </button>
      <span className={`w-14 shrink-0 text-right text-xs font-semibold ${ligado ? "text-[#2F9E52]" : "text-[var(--pp-text-muted)]"}`}>{ligado ? textoLigado : textoDesligado}</span>
    </div>
  );
}

/**
 * O "Destino do driver" digitado de memória raramente coincide com o nome completo no
 * Windows/CUPS (cadastra "MP-4200 TH", o sistema chama "Bematech MP-4200 TH (Cópia 1)"), e o
 * QZ Tray deixa de achar a impressora na hora de imprimir. Esta lista vem do QZ Tray da própria
 * máquina (exige que esteja instalado e aberto no navegador de quem cadastra) e permite clicar
 * no nome exato. `impressorasSistema` fica null enquanto ninguém buscou.
 */
function useImpressorasDoSistema() {
  const [impressorasSistema, setImpressorasSistema] = useState(null);
  const [buscandoSistema, setBuscandoSistema] = useState(() => false);
  const buscarImpressorasDoSistema = async () => {
    setBuscandoSistema(true);
    try {
      setImpressorasSistema(await listarImpressorasDoSistema());
    } finally {
      setBuscandoSistema(false);
    }
  };
  return { impressorasSistema, buscandoSistema, buscarImpressorasDoSistema };
}

// Botão de busca no QZ Tray e, depois dela, os nomes encontrados (ou o aviso de lista vazia).
function SugestoesDoSistema({ impressoras, buscando, onBuscar, onEscolher }) {
  const buscou = impressoras !== null;
  return (
    <div className="mt-2">
      <button type="button" onClick={onBuscar} disabled={buscando} className="text-[11px] font-semibold text-[#F38525] underline decoration-dotted underline-offset-2 disabled:opacity-50">
        {buscando ? "Procurando nesta máquina…" : "Ver o nome exato pelo QZ Tray desta máquina"}
      </button>
      {buscou && impressoras.length > 0 && (
        <div
          className="mt-1.5 flex flex-wrap gap-1.5"
        >
          {impressoras.map((nomeReal) => (
            <button key={nomeReal} type="button" onClick={() => onEscolher(nomeReal)} className="rounded-full border border-[var(--pp-border)] bg-white px-2.5 py-1 text-[11px] text-[var(--pp-text)] transition hover:border-[#F38525] hover:bg-[rgba(243,133,37,0.08)]">
              {nomeReal}
            </button>
          ))}
        </div>
      )}
      {buscou && impressoras.length === 0 && (
        <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Nenhuma impressora encontrada — confira se o QZ Tray está instalado e aberto neste computador.</p>
      )}
    </div>
  );
}

/**
 * Formulário de impressora — UMA tela só, reaproveitada tanto para cadastrar quanto para editar
 * (antes eram dois modais com campos quase iguais, mas escritos por extenso duas vezes: rótulo,
 * dica do destino e contador da observação já tinham ficado diferentes entre os dois). `form` é o
 * rascunho em edição (nunca a impressora salva direto); salva/testa só quando o operador confirma.
 */
function ImpressoraFormModal({ modo, form, onChange, onSalvar, onTestar, onFechar, salvando }) {
  const criando = modo === "criar";
  const titulo = criando ? "Nova impressora" : "Editar impressora";
  const textoSalvar = salvando ? "Salvando…" : (criando ? "Cadastrar impressora" : "Salvar alterações");
  const set = (campo, valor) => onChange({ ...form, [campo]: valor });
  const destino = DESTINO_POR_TIPO[form.tipo] || DESTINO_LOCAL;
  const noLimite = form.observacao.length >= OBSERVACAO_MAX;
  const enterSalva = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSalvar(); } };

  const { impressorasSistema, buscandoSistema, buscarImpressorasDoSistema } = useImpressorasDoSistema();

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
          <CampoRotulado rotulo="Nome amigável *">
            <input value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Cozinha 80mm, Bar, Caixa" className={inp} autoFocus onKeyDown={enterSalva} />
          </CampoRotulado>
          <CampoRotulado rotulo="Tipo de instalação *">
            <select value={form.tipo} onChange={(e) => set("tipo", e.target.value)} className={CAMPO_SELECT_CLS}>
              {OPCOES_DE_TIPO}
            </select>
          </CampoRotulado>
          <CampoRotulado rotulo="Destino do driver *">
            <input value={form.destino} onChange={(e) => set("destino", e.target.value)} placeholder={destino.exemplo} className={inp} onKeyDown={enterSalva} />
            <p className="mt-1 text-[11px] leading-4 text-[var(--pp-text-muted)]">{destino.dica}</p>
            {form.tipo === "local" && (
              <SugestoesDoSistema
                impressoras={impressorasSistema}
                buscando={buscandoSistema}
                onBuscar={buscarImpressorasDoSistema}
                onEscolher={(nomeReal) => set("destino", nomeReal)}
              />
            )}
          </CampoRotulado>
          <CampoRotulado rotulo="Observação">
            <textarea value={form.observacao} maxLength={OBSERVACAO_MAX} rows={2} onChange={(e) => set("observacao", e.target.value)} placeholder="Ex.: USB na estação da chapa; fila compartilhada do notebook do bar" className={`${inp} resize-none`} />
            <p className={`mt-1 text-right text-[11px] ${noLimite ? "font-semibold text-[var(--pp-laranja)]" : "text-[var(--pp-text-muted)]"}`}>
              {form.observacao.length}/{OBSERVACAO_MAX}{noLimite ? " — limite atingido" : ""}
            </p>
          </CampoRotulado>
          <Chave rotulo="Impressão automática" rotuloAria="Impressão automática" ligado={form.impressaoAuto} textoLigado="Ativa" textoDesligado="Manual" onAlternar={() => set("impressaoAuto", !form.impressaoAuto)} />
          <Chave rotulo="Status" rotuloAria="Status da impressora" ligado={form.ativo} textoLigado="Ativo" textoDesligado="Inativo" onAlternar={() => set("ativo", !form.ativo)} />
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[var(--pp-border)] px-5 py-4 sm:px-6">
          <PrimeButton onClick={onSalvar} disabled={salvando} className="w-full sm:w-auto sm:flex-1"><span className="text-lg leading-none">{criando ? "+" : ""}</span> {textoSalvar}</PrimeButton>
          <button type="button" onClick={onTestar} className="flex-1 rounded-xl border border-[rgba(243,133,37,0.3)] bg-white px-4 py-2.5 text-sm font-semibold text-[#F38525] transition hover:bg-[rgba(243,133,37,0.08)] sm:flex-none">Testar</button>
          <button type="button" onClick={onFechar} className="flex-1 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] sm:flex-none">Cancelar</button>
        </div>
      </div>
    </div>
  );
}

function CampoRotulado({ rotulo, children }) {
  return (
    <div>
      <label className={lbl}>{rotulo}</label>
      {children}
    </div>
  );
}

function SemImpressoras({ onCadastrar }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-[var(--pp-border)] py-12 text-center">
      <span
        className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#F38525]"
      ><Printer className="h-7 w-7" /></span>
      <p className="mt-3 font-semibold text-[var(--pp-text)]">Nenhuma impressora cadastrada.</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-[var(--pp-text-muted)]">Cadastre ao menos uma para vincular nas categorias e liberar a impressão automática.</p>
      <button onClick={onCadastrar} className="btn-laranja mt-4 rounded-xl px-5 py-2.5 text-sm font-semibold text-[#012E46]">Cadastrar impressora</button>
    </div>
  );
}

function CartaoImpressora({ imp, categorias, produtos, onTestar, onEditar, onInativar, onAtivar }) {
  const ativo = estaAtiva(imp);
  const Icone = ICONE_DO_TIPO[imp.tipo] || HardDrive;
  const moldura = ativo
    ? "border-[var(--pp-border)] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.04)] hover:border-[rgba(1,46,70,0.24)]"
    : "border-[var(--pp-border)] bg-white opacity-70";
  const selo = ativo
    ? "border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.1)] text-[#2F9E52]"
    : "border-[var(--pp-border)] bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]";

  return (
    <div className={`rounded-2xl border p-3.5 transition sm:p-4 ${moldura}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[rgba(1,46,70,0.2)] bg-[rgba(1,46,70,0.06)] text-[#012E46] sm:h-11 sm:w-11">
            <Icone className="h-4 w-4" />
          </span>
          <div
            className="min-w-0"
          >
            <div
              className="flex flex-wrap items-center gap-2"
            >
              <p className="page-title truncate text-sm font-semibold text-[var(--pp-text)]">{imp.nome}</p>
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${selo}`}>{ativo ? "Ativa" : "Inativa"}</span>
              <span className="rounded-full border border-[var(--pp-border)] bg-[rgba(1,46,70,0.05)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pp-text-body)]">{rotuloTipoImpressora(imp.tipo)}</span>
              {DOCUMENTOS_AUTO.filter((d) => imp[d.campo]).map((d) => (
                <span key={d.campo} className="rounded-full border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] px-2 py-0.5 text-[10px] font-semibold text-[#F38525]">
                  Auto: {d.rotulo}
                </span>
              ))}
            </div>
            <p className="mt-1 break-all font-mono text-[11px] text-[var(--pp-text-body)]">{imp.destino || "—"}</p>
            {imp.observacao ? <p className="mt-0.5 break-words text-xs text-[var(--pp-text-muted)]">{imp.observacao}</p> : null}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--pp-text-muted)]">
              <span>{`Impressão ${imp.impressaoAuto === false ? "manual" : "automática"}`}</span>
              <span><b className="font-semibold text-[#012E46]">{vinculadosA(categorias, imp.id)}</b> categoria(s)</span>
              <span><b className="font-semibold text-[#012E46]">{vinculadosA(produtos, imp.id)}</b> produto(s) com override</span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:shrink-0 sm:flex-wrap">
          <button type="button" onClick={() => onTestar(imp)} className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(243,133,37,0.3)] bg-white px-3 py-1.5 text-xs font-semibold text-[#F38525] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(243,133,37,0.08)] sm:col-span-1">
            <FlaskConical className="h-3.5 w-3.5" />{" Testar impressão"}
          </button>
          <button type="button" onClick={() => onEditar(imp)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)]">Editar</button>
          {ativo
            ? <button type="button" onClick={() => onInativar(imp)} className="rounded-xl border border-[rgba(200,30,74,0.24)] bg-white px-3 py-1.5 text-xs font-semibold text-[#C81E4A] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(200,30,74,0.08)]">Inativar</button>
            : <button type="button" onClick={() => onAtivar(imp)} className="rounded-xl border border-[rgba(47,158,82,0.3)] bg-white px-3 py-1.5 text-xs font-semibold text-[#2F9E52] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(47,158,82,0.08)]">Ativar</button>}
        </div>
      </div>
    </div>
  );
}

// Lembrete com até três nomes das categorias ativas que ainda não têm impressora.
function AvisoCategorias({ categorias }) {
  const pendentes = categorias.filter(categoriaSemImpressora);
  if (pendentes.length === 0) return null;
  return (
    <p
      className="mt-4 rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-4 py-3 text-xs text-[#F38525]"
    >
      Há categorias ativas sem impressora. Vincule em <b className="font-semibold">Gestão → Categorias</b> para a impressão automática funcionar.
      {pendentes.slice(0, 3).map((c) => ` “${c.nome}”`).join(",")}
    </p>
  );
}

function ImpressaoAutomaticaDocumentos({ impressoras, salvandoFiscal, onAlternar }) {
  const ativas = impressoras.filter(estaAtiva);
  return (
    <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
      <h4
        className="page-title text-base font-semibold text-[var(--pp-text)]"
      >Impressão automática de NFC-e, NF-e, Venda Balcão e Comprovante</h4>
      <p className="text-xs text-[var(--pp-text-muted)]">
        Marque, para cada documento, qual(is) impressora(s) cadastrada(s) recebem a venda assim que ela fecha no caixa — sem
        precisar clicar em &quot;Imprimir&quot;. Pode marcar mais de uma: cada impressora marcada recebe a sua própria cópia, útil
        com mais de um caixa/estação com impressora própria. Sem nenhuma marcada, mantém o comportamento de sempre: o operador
        imprime pelo botão na tela de sucesso. A impressora também precisa estar com &quot;Impressão automática&quot; ligada
        (toggle do cadastro).
      </p>
      {impressoras.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--pp-text-muted)]">Cadastre uma impressora acima para liberar esta configuração.</p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DOCUMENTOS_AUTO.map((d) => (
            <div key={d.campo} className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
              <p className="text-sm font-semibold text-[var(--pp-text)]">{d.rotulo}</p>
              <p className="mt-0.5 text-[11px] leading-4 text-[var(--pp-text-muted)]">{d.dica}</p>
              <div className="mt-2 space-y-1.5">
                {ativas.length === 0 && (
                  <p className="text-[11px] text-[var(--pp-text-muted)]">Nenhuma impressora ativa.</p>
                )}
                {ativas.map((i) => {
                  const marcada = Boolean(i[d.campo]);
                  const ocupado = salvandoFiscal === `${d.campo}:${i.id}`;
                  return (
                    <label key={i.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[13px] transition ${marcada ? "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.08)]" : "border-[var(--pp-border)] bg-white"} ${ocupado ? "opacity-60" : "cursor-pointer hover:border-[rgba(1,46,70,0.24)]"}`}>
                      <input type="checkbox" checked={marcada} disabled={ocupado} onChange={() => onAlternar(d.campo, i)} className="h-4 w-4 accent-[#F38525]" />
                      <span className="min-w-0 flex-1 truncate font-semibold text-[var(--pp-text)]">{i.nome}</span>
                      {i.impressaoAuto === false && <span className="shrink-0 text-[10px] font-semibold text-[var(--pp-laranja)]">ligue o toggle</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ComoConfigurar() {
  return (
    <div className="rounded-[2rem] border border-[rgba(243,133,37,0.25)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
      <h4
        className="page-title text-sm font-semibold text-[#F38525]"
      >Como configurar rápido</h4>
      <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-5 text-[var(--pp-text-body)]">
        <li>
          Instale ou compartilhe a impressora no Windows/Linux da estação.
        </li>
        <li>
          Cadastre aqui o nome e o destino (driver, IP ou \\\\PC\\Fila).
        </li>
        <li>Clique em <b className="font-semibold">Testar impressão</b> e selecione a fila correta na janela do sistema.</li>
        <li>Vincule a impressora na <b className="font-semibold">categoria</b> (obrigatório) e, se precisar, no produto (opcional).</li>
        <li>Acompanhe pendentes/reimpressão em <b className="font-semibold">Impressões Setores</b>.</li>
      </ol>
    </div>
  );
}

function ConfirmarInativacao({ impressora, onConfirmar, onCancelar }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button aria-label="Fechar" onClick={onCancelar} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div className="relative w-full max-w-md rounded-3xl border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
        <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Inativar impressora?</h4>
        <p className="mt-2 text-sm leading-6 text-[var(--pp-text-muted)]">Ela deixa de aparecer na seleção de categorias/produtos. Histórico da fila de impressão é preservado.</p>
        <p className="mt-3 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] px-3 py-2 text-sm font-semibold text-[var(--pp-text)]">{impressora.nome}</p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => onConfirmar(impressora)} className="order-1 flex-1 rounded-xl bg-[#C81E4A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B01A40] sm:order-1">Confirmar inativação</button>
          <button type="button" onClick={onCancelar} className="order-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] sm:order-2">Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// Tela "Setor Impressoras": cadastra as impressoras (driver local, IP na rede ou fila compartilhada).
// As categorias (obrigatório) e os produtos (opcional) apontam para elas, e é daí que sai o
// roteamento da impressão automática; os testes de impressão confirmam o apontamento.
export default function SetorImpressorasAdmin(props) {
  const { impressoras = [], categorias = [], produtos = [], api = null, lojaInfo = null, notify = () => {} } = props;
  // Um único rascunho pros dois fluxos (cadastrar e editar): "modo" distingue o que o Salvar faz.
  // Antes eram dois modais com estado e JSX separados — o rótulo do nome, a dica do destino e o
  // contador da observação tinham ficado diferentes entre os dois sem ninguém perceber.
  const [form, setForm] = useState(null); // { modo: "criar"|"editar", id?, nome, destino, tipo, observacao, impressaoAuto, ativo }
  const [gravando, setGravando] = useState(false);
  const [textoBusca, setTextoBusca] = useState("");
  const [paraInativar, setParaInativar] = useState(null);
  const [salvandoFiscal, setSalvandoFiscal] = useState(null); // campo em gravação (nfce|nfe|balcao) para desabilitar o checkbox

  // Aviso padrão do sistema (App.jsx): centralizado, acima da barra lateral, mesma tipografia em
  // toda tela admin — nunca mais um aviso "só desta tela".
  const avisarOk = (texto) => notify("success", texto);
  const avisarErro = (texto) => notify("error", texto);

  const lista = [...impressoras].sort(porOrdemENome);
  const termo = textoBusca.trim().toLowerCase();
  const bateComBusca = (i) => `${i.nome} ${i.destino} ${i.tipo} ${i.observacao || ""}`.toLowerCase().includes(termo);
  const filtrados = termo ? lista.filter(bateComBusca) : lista;
  const ativas = lista.filter(estaAtiva).length;
  const comAuto = lista.filter((i) => estaAtiva(i) && i.impressaoAuto !== false).length;

  async function alternarImpressoraFiscal(campo, imp) {
    setSalvandoFiscal(`${campo}:${imp.id}`);
    try {
      await api?.editar(imp.id, { [campo]: !imp[campo] });
      avisarOk(!imp[campo] ? "Impressão automática configurada." : "Impressora removida desta impressão automática.");
    } catch (e) {
      avisarErro(e?.message || "Não foi possível salvar a impressora automática.");
    } finally {
      setSalvandoFiscal(null);
    }
  }

  const nomeDuplicado = (nome, exceto) =>
    impressoras.some((i) => i.id !== exceto && (i.nome || "").trim().toLowerCase() === nome.toLowerCase());

  // Primeiro problema do rascunho, ou null quando pode salvar.
  function problemaDoRascunho(nome, destino) {
    if (!nome) return "Informe o nome da impressora.";
    if (!destino) return "Informe o destino do driver (obrigatório para o teste e a impressão).";
    if (nomeDuplicado(nome, form.id ?? null)) return "Já existe uma impressora com esse nome.";
    return null;
  }

  async function salvar() {
    if (gravando) return;
    const nome = form.nome.trim();
    const destino = form.destino.trim();
    const problema = problemaDoRascunho(nome, destino);
    if (problema) { avisarErro(problema); return; }

    const dados = { nome, destino, tipo: form.tipo, observacao: form.observacao.trim(), impressaoAuto: form.impressaoAuto, ativo: form.ativo };
    const cadastrando = form.modo === "criar";
    setGravando(true);
    try {
      if (cadastrando) await api?.add({ ...dados, ordem: impressoras.length });
      else await api?.editar(form.id, { ...dados, ordem: form.ordem ?? 0 });
      avisarOk(cadastrando ? "Impressora cadastrada. Faça um teste de impressão." : "Impressora atualizada.");
      setForm(null);
    } catch (falha) {
      avisarErro(falha?.message || "Não foi possível salvar a impressora.");
    }
    setGravando(false);
  }

  // Ativa ou inativa uma impressora; o diálogo de confirmação fecha de qualquer jeito no fim.
  async function mudarStatus(imp, ativo) {
    const gravarStatus = async () => { await api?.editar(imp.id, { ativo }); };
    const resultado = await gravarStatus().then(() => "ok", () => "falha");
    if (resultado === "falha") avisarErro("Não foi possível alterar o status.");
    else avisarOk(ativo ? "Impressora reativada." : "Impressora inativada.");
    setParaInativar(null);
  }

  // Tenta primeiro pelo ACBrMonitor (emulador de impressora não fiscal, via QZ Tray — pedido do
  // usuário, 06/12/2026): sai direto na impressora que o ACBrMonitor já tem configurada, sem
  // diálogo nenhum. Sem QZ Tray instalado/aberto nesta máquina (ou sem o ACBrMonitor rodando
  // nele), cai no jeito de sempre (abre a janela e o Windows/CUPS pergunta qual impressora usar).
  async function testar(imp) {
    const titulo = `Teste — ${imp.nome || "Impressora"}`;
    const corpo = htmlTesteImpressora(imp, lojaInfo);
    const viaAcbr = await imprimirViaAcbr(corpo, { destino: imp.destino });
    if (viaAcbr.ok) { avisarOk(`Saiu sozinho pelo ACBrMonitor, destino "${imp.destino}" — sem perguntar nada.`); return; }
    const ok = await abrirCupomTermico(titulo, corpo);
    if (!ok) { avisarErro("Pop-up bloqueado. Permita pop-ups e tente de novo."); return; }
    if (viaAcbr.erro === "QZ_INDISPONIVEL") {
      avisarOk("Janela de impressão aberta — escolha a fila apontada no destino. (QZ Tray não está instalado/aberto nesta máquina, ou o ACBrMonitor não está rodando nele: sem isso, a impressão não sai sozinha.)");
      return;
    }
    // QZ Tray respondeu (conectado) mas o ACBrMonitor não imprimiu — mostra o motivo de verdade,
    // senão a falha fica "muda" e parece só um pop-up/Windows pedindo a impressora.
    avisarErro(`QZ Tray respondeu, mas o ACBrMonitor não imprimiu sozinho: ${viaAcbr.erro || "motivo não informado"}. Janela de impressão aberta como alternativa — escolha a fila apontada no destino.`);
  }

  const abrirCriar = () => setForm({ modo: "criar", ...FORM_VAZIO });

  const categoriasVinculadas = categorias.filter((categoria) => categoria.impressoraId).length;
  const indicadoresDoTopo = [
    { valor: lista.length, rotulo: lista.length !== 1 ? "impressoras" : "impressora" },
    { rotulo: "ativas", valor: ativas, tom: "ok" },
    { rotulo: "com auto-print", valor: comAuto, tom: "gold" },
    { valor: categoriasVinculadas, rotulo: "categorias vinculadas" },
  ];

  const cabecalhoDaTela = {
    icone: <Printer className="h-6 w-6" />,
    titulo: TITULO_DA_TELA,
    descricao: DESCRICAO_DA_TELA,
    indicadores: indicadoresDoTopo,
    acao: <PrimeButton onClick={abrirCriar}><span className="text-lg leading-none">+</span> Cadastrar impressora</PrimeButton>,
  };

  return (
    <main className={ESPACAMENTO_DA_TELA}>
      <PageHeader {...cabecalhoDaTela} />

      {/* Listagem (largura total) — cadastro e edição abrem na mesma tela (ImpressoraFormModal) */}
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Impressoras cadastradas</h4>
            <p className="text-xs text-[var(--pp-text-muted)]">Gerencie apontamentos e testes.</p>
          </div>
          <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{filtrados.length} de {lista.length}</span>
        </div>

        <div
          className="relative mt-4"
        >
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]">
            <IconeLupa />
          </span>
          <input value={textoBusca} onChange={(e) => setTextoBusca(e.target.value)} placeholder="Buscar impressora, destino ou tipo..." className={`${inp} pl-11`} />
        </div>

        {lista.length === 0 && <SemImpressoras onCadastrar={abrirCriar} />}
        {lista.length > 0 && filtrados.length === 0 && (
          <p className="mt-6 py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma impressora encontrada para &quot;{textoBusca}&quot;.</p>
        )}
        {filtrados.length > 0 && (
          <div
            className="mt-4 space-y-3"
          >
            {filtrados.map((imp) => (
              <CartaoImpressora
                key={imp.id}
                imp={imp}
                categorias={categorias}
                produtos={produtos}
                onTestar={testar}
                onEditar={(alvo) => setForm(rascunhoDe(alvo))}
                onInativar={setParaInativar}
                onAtivar={(alvo) => mudarStatus(alvo, true)}
              />
            ))}
          </div>
        )}

        <AvisoCategorias categorias={categorias} />
      </div>

      <ImpressaoAutomaticaDocumentos impressoras={lista} salvandoFiscal={salvandoFiscal} onAlternar={alternarImpressoraFiscal} />

      <ComoConfigurar />

      {form && (
        <ImpressoraFormModal
          modo={form.modo}
          form={form}
          onChange={setForm}
          onSalvar={salvar}
          onTestar={() => testar(form)}
          onFechar={() => setForm(null)}
          salvando={gravando}
        />
      )}

      {paraInativar !== null && (
        <ConfirmarInativacao
          impressora={paraInativar}
          onConfirmar={(alvo) => mudarStatus(alvo, false)}
          onCancelar={() => setParaInativar(null)}
        />
      )}
    </main>
  );
}
