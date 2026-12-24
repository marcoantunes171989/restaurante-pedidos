// Cadastro de mesas do painel: indicadores, busca, lista paginada com situação
// (disponível, ocupada, inativa) e as janelas de cadastro e edição. Mesa não é
// excluída: o ciclo de vida é só ativar e desativar, para preservar o histórico.
import { useState } from "react";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS, PageHeader, PrimeButton } from "../components/Prime";
import { IconBusca, IconMesas } from "../components/PrimeIcons";
import {
  BOTAO_FECHAR_JANELA, CAMPO_BUSCA_ARREDONDADO_2XL, CARTAO_FILTROS_MESA, CARTAO_INDICADOR,
  ICONE_MESA_LARANJA, LARANJA, MESA_BOTAO_BASE, MESA_BOTAO_LIVRE, MESA_BOTAO_OCUPADA, MESA_LIVRE, PETROLEO,
} from "../lib/estilosAdmin.js";
import { formatCurrency } from "../lib/formatCurrency.js";
import { orderTotal } from "./pedidoUtil";

const MESAS_POR_PAGINA = 10;
const doisDigitos = (n) => String(n).padStart(2, "0");
const rotuloDaMesa = (mesa) => `Mesa ${doisDigitos(mesa.numero)}`;
const soDigitos = (texto, limite) => texto.replace(/[^0-9]/g, "").slice(0, limite);
const BOTAO_DA_PAGINA = "flex h-8 min-w-[32px] items-center justify-center rounded-lg";
const BOTAO_DE_SETA = `${BOTAO_DA_PAGINA} border border-[var(--pp-border)] bg-white px-2 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:cursor-not-allowed disabled:opacity-40`;

// Ícone de mesa em linha, usado nos modais.
const IconMesaLinha = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <ellipse cx="12" cy="7" rx="8" ry="3" /><path d="M6 9v7M18 9v7M12 10v9" />
  </svg>
);

function CartaoDeResumo({ rotulo, valor, cor }) {
  return (
    <div className={CARTAO_INDICADOR}>
      <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums" style={{ color: cor }}>{valor}</p>
    </div>
  );
}

function SituacaoVazia({ erro, semMesas, aoCadastrar }) {
  if (erro) {
    return (
      <div className="rounded-2xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] py-10 text-center">
        <p className="font-semibold text-[#C81E4A]">Falha ao carregar as mesas.</p>
        <p className="mx-auto mt-1 max-w-md px-4 text-sm text-[#A0173B]">{erro}</p>
      </div>
    );
  }
  if (!semMesas) return null;
  return (
    <div className="rounded-2xl border border-dashed border-[var(--pp-border)] py-10 text-center">
      <p className="text-sm text-[var(--pp-text-muted)]">Nenhuma mesa cadastrada.</p>
      <button onClick={aoCadastrar} className="btn-laranja mt-3 rounded-xl px-4 py-2 text-xs font-semibold text-[#012E46]">+ Cadastrar mesa</button>
    </div>
  );
}

// Mesa ocupada ganha destaque em laranja sólido com texto branco.
function LinhaDaMesa({ m, abertos, valorAberto, aoAlternar, aoEditar }) {
  const ocupada = abertos > 0;
  const ativa = m.active !== false;
  const situacao = ocupada ? "Ocupada" : !ativa ? "Inativa" : "Disponível";
  const corDaSituacao = ocupada ? "bg-white/25 text-white" : !ativa ? "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]" : "bg-[rgba(47,158,82,0.12)] text-[#2F9E52]";
  const corDoBotaoAtiva = ativa
    ? (ocupada ? "bg-white text-[#2F9E52]" : "bg-[#2F9E52] text-white")
    : "border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.04)]";
  return (
    <div className={`flex flex-wrap items-center gap-2.5 rounded-2xl border p-2.5 transition ${ocupada ? "pp-mesa-ocupada" : MESA_LIVRE}`}>
      <span className={`flex h-10 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-semibold ${ocupada ? "bg-white/20 text-white" : "bg-[rgba(1,46,70,0.06)] text-[#012E46]"}`}>
        {doisDigitos(m.numero)}
      </span>
      <div className="min-w-0 flex-[1_1_8rem]">
        <p className={`pp-cabe text-sm font-semibold leading-tight ${ocupada ? "text-white" : "text-[var(--pp-text)]"}`}>{m.nome || rotuloDaMesa(m)}</p>
        <p className={`text-[11px] ${ocupada ? "text-white/85" : "text-[var(--pp-text-muted)]"}`}>
          {m.capacidade
            ? `${m.capacidade} lugares`
            : "Capacidade não definida"}
          {m.localizacao && <span> · 📍 {m.localizacao}</span>}
          {ocupada && <span className="ml-1.5 rounded-full bg-white/20 px-1.5 py-0.5 font-semibold text-white">{abertos} pedido(s) · {formatCurrency(valorAberto)}</span>}
        </p>
      </div>
      <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold sm:inline ${corDaSituacao}`}>{situacao}</span>
      <button onClick={aoAlternar}
        className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition active:scale-95 ${corDoBotaoAtiva}`}>
        {ativa ? "Ativa" : "Inativa"}
      </button>
      <button onClick={aoEditar} title="Editar mesa" aria-label="Editar mesa"
        className={`${MESA_BOTAO_BASE} ${ocupada ? MESA_BOTAO_OCUPADA : MESA_BOTAO_LIVRE}`}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
      </button>
      {/* Sem ação "Excluir": a exclusão física é proibida no backend (app_excluir_mesa
          sempre recusa — migration 122). O ciclo de vida é só Ativar/Desativar, que
          preserva o histórico. */}
    </div>
  );
}

function PaginacaoDasMesas({ paginaAtual, totalPaginas, total, irPara }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-3">
      <p className="text-[11px] text-[var(--pp-text-muted)]">Página {paginaAtual} de {totalPaginas} · {total} mesas</p>
      <div className="flex items-center gap-1.5">
        <button onClick={() => irPara((p) => Math.max(1, p - 1))} disabled={paginaAtual <= 1} aria-label="Página anterior" className={BOTAO_DE_SETA}>‹</button>
        {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((n) => (
          <button key={n} onClick={() => irPara(n)}
            className={`${BOTAO_DA_PAGINA} px-2 text-xs font-semibold transition ${n === paginaAtual ? "bg-[#F38525] text-[#012E46]" : "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>{n}</button>
        ))}
        <button onClick={() => irPara((p) => Math.min(totalPaginas, p + 1))} disabled={paginaAtual >= totalPaginas} aria-label="Próxima página" className={BOTAO_DE_SETA}>›</button>
      </div>
    </div>
  );
}

export function MesaAdmin({ mesas = [], mesasErro = "", addMesa, editarMesa, toggleMesa, orders = [] }) {
  const [busca, setBusca] = useState(""); // texto da busca por número ou nome
  const [pagina, setPagina] = useState(1);
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null);

  const termo = busca.trim().toLowerCase();
  const filtradas = termo ? mesas.filter((m) => `${doisDigitos(m.numero)} ${m.nome}`.toLowerCase().includes(termo)) : mesas;
  const ordenadas = [...filtradas].sort((a, b) => a.numero - b.numero);
  const totalPaginas = Math.max(1, Math.ceil(ordenadas.length / MESAS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const daPagina = ordenadas.slice((paginaAtual - 1) * MESAS_POR_PAGINA, paginaAtual * MESAS_POR_PAGINA);

  // Pedidos ainda não pagos nem cancelados da mesa (ela está ocupada enquanto houver algum).
  const abertosDaMesa = (mesa) => orders.filter((o) => o.table === rotuloDaMesa(mesa) && o.paymentStatus !== "paid" && o.status !== "cancelled");
  const qtdAbertos = (mesa) => abertosDaMesa(mesa).length;
  const valorAberto = (mesa) => abertosDaMesa(mesa).reduce((s, o) => s + orderTotal(o), 0);

  const disponiveis = mesas.filter((m) => m.active !== false && qtdAbertos(m) === 0).length;
  const ocupadas = mesas.filter((m) => m.active !== false && qtdAbertos(m) > 0).length;
  const inativas = mesas.filter((m) => m.active === false).length;

  async function salvarNova(dadosMesa) {
    if (await addMesa(dadosMesa)) setCriando(false);
  }
  const fecharCadastro = () => setCriando(false);
  const fecharEdicao = () => setEditando(null);
  const salvarEdicao = (dados) => {
    editarMesa(editando.id, dados);
    setEditando(null);
  };
  const abrirCadastro = () => setCriando(true);

  return (
    <main className="space-y-5">
      <PageHeader
        icone={<IconMesas />}
        titulo="Mesas"
        descricao="Controle as mesas disponíveis, ocupadas, inativas e vinculadas ao tablet ou QR Code."
        indicadores={[
          { valor: mesas.length, rotulo: mesas.length === 1 ? "mesa" : "mesas" },
          { valor: disponiveis, rotulo: "disponíveis", tom: "ok" },
          { valor: ocupadas, rotulo: "ocupadas", tom: "alerta" },
          { valor: inativas, rotulo: inativas === 1 ? "inativa" : "inativas" },
        ]}
        acao={<PrimeButton onClick={abrirCadastro}><span className="text-lg leading-none">+</span> Cadastrar mesa</PrimeButton>}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <CartaoDeResumo rotulo="Total de mesas" valor={mesas.length} cor={PETROLEO} />
        <CartaoDeResumo rotulo="Disponíveis" valor={disponiveis} cor="#2F9E52" />
        <CartaoDeResumo rotulo="Ocupadas" valor={ocupadas} cor={LARANJA} />
        <CartaoDeResumo rotulo="Inativas" valor={inativas} cor="#8A7D73" />
      </div>

      <div className={CARTAO_FILTROS_MESA}>
        <div
          className="relative mb-4"
        >
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder="Buscar por número ou nome..."
            className={CAMPO_BUSCA_ARREDONDADO_2XL} />
        </div>
        <div
          className="space-y-2"
        >
          <SituacaoVazia erro={mesasErro} semMesas={mesas.length === 0} aoCadastrar={abrirCadastro} />
          {!mesasErro && mesas.length > 0 && ordenadas.length === 0 && <p className="py-6 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma mesa encontrada.</p>}
          {daPagina.map((m) => (
            <LinhaDaMesa key={m.id} m={m} abertos={qtdAbertos(m)} valorAberto={valorAberto(m)}
              aoAlternar={() => toggleMesa(m.id)} aoEditar={() => setEditando(m)} />
          ))}
        </div>
        {totalPaginas > 1 && <PaginacaoDasMesas paginaAtual={paginaAtual} totalPaginas={totalPaginas} total={ordenadas.length} irPara={setPagina} />}
      </div>

      {criando && <MesaCadastroModal onSalvar={salvarNova} onFechar={fecharCadastro} />}
      {editando && <MesaEditModal mesa={editando} onSalvar={salvarEdicao} onFechar={fecharEdicao} />}
    </main>
  );
}

function CampoDaMesa({ rotulo, children }) {
  return <div><label className={CAMPO_LABEL_CLS}>{rotulo}</label>{children}</div>;
}

export function MesaFormCampos({ form, setForm, onEnter }) {
  const mudar = (campo, valor) => setForm({ ...form, [campo]: valor });
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <CampoDaMesa rotulo="Número *">
          <input autoFocus value={form.numero} onChange={(e) => mudar("numero", soDigitos(e.target.value, 3))}
            onKeyDown={(e) => { if (e.key === "Enter") onEnter?.(); }}
            type="tel" inputMode="numeric" placeholder="Ex.: 1" className={CAMPO_INPUT_CLS} />
        </CampoDaMesa>
        <CampoDaMesa rotulo="Capacidade">
          <input value={form.capacidade} onChange={(e) => mudar("capacidade", soDigitos(e.target.value, 2))}
            type="tel" inputMode="numeric" placeholder="Nº de lugares" className={CAMPO_INPUT_CLS} />
        </CampoDaMesa>
      </div>
      <CampoDaMesa rotulo="Nome / Identificação">
        <input value={form.nome} onChange={(e) => mudar("nome", e.target.value)} placeholder="Ex.: Varanda, VIP, Área externa" className={CAMPO_INPUT_CLS} />
      </CampoDaMesa>
      <CampoDaMesa rotulo="Localização">
        <input value={form.localizacao} onChange={(e) => mudar("localizacao", e.target.value)} placeholder="Ex.: Salão principal, 2º andar, próximo à janela" className={CAMPO_INPUT_CLS} />
      </CampoDaMesa>
    </>
  );
}

// Moldura comum das janelas de cadastro e de edição da mesa.
function JanelaDaMesa({ titulo, nota, form, setForm, valido, aoEnter, aoCancelar, aoSalvar, rotuloSalvar }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={aoCancelar}>
      <div onClick={(e) => e.stopPropagation()} className="flex w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[var(--pp-border)] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className={ICONE_MESA_LARANJA}><IconMesaLinha width={17} height={17} /></span>
            <h2 className="page-title text-base font-semibold text-[var(--pp-text)]">{titulo}</h2>
          </div>
          <button onClick={aoCancelar} aria-label="Fechar" className={BOTAO_FECHAR_JANELA}>✕</button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <MesaFormCampos form={form} setForm={setForm} onEnter={aoEnter} />
          <p className="text-[11px] text-[var(--pp-text-muted)]">{nota}</p>
        </div>
        <div className="flex shrink-0 gap-3 border-t border-[var(--pp-border)] px-5 py-3.5">
          <button onClick={aoCancelar} className="flex-1 rounded-xl border border-[var(--pp-border)] bg-white py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">Cancelar</button>
          <button onClick={aoSalvar} disabled={!valido}
            className="btn-laranja flex-[2] rounded-xl py-2.5 text-sm font-semibold text-[#012E46] transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50">
            {rotuloSalvar}
          </button>
        </div>
      </div>
    </div>
  );
}

const numeroValido = (form) => parseInt(form.numero, 10) > 0;

export function MesaCadastroModal({ onSalvar, onFechar }) {
  const [form, setForm] = useState({ numero: "", nome: "", capacidade: "", localizacao: "" });
  const valido = numeroValido(form);
  return (
    <JanelaDaMesa titulo="Nova mesa" nota="A mesa ficará disponível imediatamente no tablet e no QR Code do cliente."
      form={form} setForm={setForm} valido={valido} aoEnter={() => valido && onSalvar(form)}
      aoCancelar={onFechar} aoSalvar={() => onSalvar(form)} rotuloSalvar="+ Cadastrar mesa" />
  );
}

export function MesaEditModal({ mesa, onSalvar, onFechar }) {
  const [form, setForm] = useState({ numero: String(mesa.numero), nome: mesa.nome || "", capacidade: mesa.capacidade ? String(mesa.capacidade) : "", localizacao: mesa.localizacao || "" });
  const valido = numeroValido(form);
  const salvar = () => valido && onSalvar(form);
  return (
    <JanelaDaMesa titulo={`Editar mesa ${doisDigitos(mesa.numero)}`} nota="As alterações valem imediatamente no tablet e no QR Code do cliente."
      form={form} setForm={setForm} valido={valido} aoEnter={salvar}
      aoCancelar={onFechar} aoSalvar={salvar} rotuloSalvar="Salvar alterações" />
  );
}
