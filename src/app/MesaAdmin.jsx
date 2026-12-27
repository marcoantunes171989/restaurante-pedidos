// Cadastro de mesas do painel: indicadores, busca, lista paginada com situação
// (disponível, ocupada, inativa) e as janelas de cadastro e edição. Mesa não é
// excluída: o ciclo de vida é só ativar e desativar, para preservar o histórico.
import { MapPin, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { CAMPO_INPUT_CLS, CampoRotulado, PageHeader, PrimeButton, PrimeModal } from "../components/Prime";
import { IconBusca, IconMesas } from "../components/PrimeIcons";
import {
  CAMPO_BUSCA_ARREDONDADO_2XL, CARTAO_FILTROS_MESA, CARTAO_USUARIO,
  MESA_BOTAO_BASE, MESA_BOTAO_LIVRE, MESA_BOTAO_OCUPADA, MESA_LIVRE, PETROLEO,
} from "../lib/estilosAdmin.js";
import { formatCurrency } from "../lib/formatCurrency.js";
import { orderTotal } from "./pedidoUtil";

const MESAS_POR_PAGINA = 10;
const doisDigitos = (n) => String(n).padStart(2, "0");
const rotuloDaMesa = (mesa) => `Mesa ${doisDigitos(mesa.numero)}`;
const soDigitos = (texto, limite) => texto.replace(/[^0-9]/g, "").slice(0, limite);
const BOTAO_DA_PAGINA = "flex h-9 min-w-9 items-center justify-center rounded-lg";

function CartaoDeResumo({ rotulo, valor, cor }) {
  return (
    <div className={CARTAO_USUARIO}>
      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums" style={{ color: cor }}>{valor}</p>
    </div>
  );
}

function SituacaoVazia({ erro, semMesas, aoCadastrar }) {
  if (erro) {
    return (
      <div className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] py-10 text-center">
        <p className="font-semibold text-[#C81E4A]">Falha ao carregar as mesas.</p>
        <p className="mx-auto mt-1 max-w-md px-4 text-sm text-[#A0173B]">{erro}</p>
      </div>
    );
  }
  if (!semMesas) return null;
  return (
    <div className="rounded-xl border border-dashed border-[var(--pp-border)] py-10 text-center">
      <p className="text-sm text-[var(--pp-text-muted)]">Nenhuma mesa cadastrada.</p>
      <PrimeButton onClick={aoCadastrar} className="mt-3"><Plus className="h-4 w-4" aria-hidden="true" />Cadastrar mesa</PrimeButton>
    </div>
  );
}

// Mesa ocupada ganha destaque em laranja sólido com texto petróleo (.pp-mesa-ocupada).
function LinhaDaMesa({ m, abertos, valorAberto, aoAlternar, aoEditar }) {
  const ocupada = abertos > 0;
  const ativa = m.active !== false;
  const situacao = ocupada ? "Ocupada" : !ativa ? "Inativa" : "Disponível";
  const corDaSituacao = ocupada ? "bg-white/25 text-white" : !ativa ? "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]" : "bg-[rgba(47,158,82,0.12)] text-[#1F7A3D]";
  const corDoBotaoAtiva = ativa
    ? (ocupada ? "bg-white text-[#1F7A3D]" : "bg-[#1F7A3D] text-white")
    : "border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.04)]";
  return (
    <div className={`flex flex-wrap items-center gap-2.5 rounded-xl border p-2.5 transition ${ocupada ? "pp-mesa-ocupada" : MESA_LIVRE}`}>
      <span className={`flex h-10 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-semibold ${ocupada ? "bg-white/20 text-white" : "bg-[rgba(1,46,70,0.06)] text-[#012E46]"}`}>
        {doisDigitos(m.numero)}
      </span>
      <div className="min-w-0 flex-[1_1_8rem]">
        <p className={`pp-cabe text-sm font-semibold leading-tight ${ocupada ? "text-white" : "text-[var(--pp-text)]"}`}>{m.nome || rotuloDaMesa(m)}</p>
        <p className={`text-xs ${ocupada ? "text-white/85" : "text-[var(--pp-text-muted)]"}`}>
          {m.capacidade
            ? `${m.capacidade} lugares`
            : "Capacidade não definida"}
          {m.localizacao && <span> · <MapPin className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{m.localizacao}</span>}
          {ocupada && <span className="ml-1.5 rounded-full bg-white/20 px-1.5 py-0.5 font-semibold text-white">{abertos} pedido(s) · {formatCurrency(valorAberto)}</span>}
        </p>
      </div>
      <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold sm:inline ${corDaSituacao}`}>{situacao}</span>
      <button onClick={aoAlternar} aria-pressed={ativa}
        className={`min-h-9 shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${corDoBotaoAtiva}`}>
        {ativa ? "Ativa" : "Inativa"}
      </button>
      <button onClick={aoEditar} title="Editar mesa" aria-label="Editar mesa"
        className={`${MESA_BOTAO_BASE} ${ocupada ? MESA_BOTAO_OCUPADA : MESA_BOTAO_LIVRE}`}>
        <Pencil className="h-4 w-4" aria-hidden="true" />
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
      <p className="text-xs text-[var(--pp-text-muted)]">Página {paginaAtual} de {totalPaginas} · {total} mesas</p>
      <div className="flex items-center gap-1.5">
        <PrimeButton onClick={() => irPara((p) => Math.max(1, p - 1))} disabled={paginaAtual <= 1} aria-label="Página anterior" variante="ghost" compacto>‹</PrimeButton>
        {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((n) => (
          <button key={n} aria-current={n === paginaAtual ? "page" : undefined} onClick={() => irPara(n)}
            className={`${BOTAO_DA_PAGINA} px-2 text-xs font-semibold transition ${n === paginaAtual ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>{n}</button>
        ))}
        <PrimeButton onClick={() => irPara((p) => Math.min(totalPaginas, p + 1))} disabled={paginaAtual >= totalPaginas} aria-label="Próxima página" variante="ghost" compacto>›</PrimeButton>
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
        acao={<PrimeButton onClick={abrirCadastro}><Plus className="h-4 w-4" aria-hidden="true" /> Cadastrar mesa</PrimeButton>}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <CartaoDeResumo rotulo="Total de mesas" valor={mesas.length} cor={PETROLEO} />
        <CartaoDeResumo rotulo="Disponíveis" valor={disponiveis} cor="#1F7A3D" />
        <CartaoDeResumo rotulo="Ocupadas" valor={ocupadas} cor="#8A5200" />
        <CartaoDeResumo rotulo="Inativas" valor={inativas} cor="var(--pp-text-muted)" />
      </div>

      <div className={CARTAO_FILTROS_MESA}>
        <div
          className="relative mb-4"
        >
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input aria-label="Buscar por número ou nome" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder="Buscar por número ou nome..."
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

export function MesaFormCampos({ form, setForm, onEnter }) {
  const mudar = (campo, valor) => setForm({ ...form, [campo]: valor });
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <CampoRotulado rotulo="Número *">
          <input autoFocus value={form.numero} onChange={(e) => mudar("numero", soDigitos(e.target.value, 3))}
            onKeyDown={(e) => { if (e.key === "Enter") onEnter?.(); }}
            type="tel" inputMode="numeric" placeholder="Ex.: 1" className={CAMPO_INPUT_CLS} />
        </CampoRotulado>
        <CampoRotulado rotulo="Capacidade">
          <input value={form.capacidade} onChange={(e) => mudar("capacidade", soDigitos(e.target.value, 2))}
            type="tel" inputMode="numeric" placeholder="Nº de lugares" className={CAMPO_INPUT_CLS} />
        </CampoRotulado>
      </div>
      <CampoRotulado rotulo="Nome / Identificação">
        <input value={form.nome} onChange={(e) => mudar("nome", e.target.value)} placeholder="Ex.: Varanda, VIP, Área externa" className={CAMPO_INPUT_CLS} />
      </CampoRotulado>
      <CampoRotulado rotulo="Localização">
        <input value={form.localizacao} onChange={(e) => mudar("localizacao", e.target.value)} placeholder="Ex.: Salão principal, 2º andar, próximo à janela" className={CAMPO_INPUT_CLS} />
      </CampoRotulado>
    </>
  );
}

// Moldura comum das janelas de cadastro e de edição da mesa.
function JanelaDaMesa({ titulo, nota, form, setForm, valido, aoEnter, aoCancelar, aoSalvar, rotuloSalvar }) {
  return (
    <PrimeModal titulo={titulo} onFechar={aoCancelar} maxWidth="max-w-md"
      footer={(
        <>
          <PrimeButton onClick={aoCancelar} variante="ghost">Cancelar</PrimeButton>
          <PrimeButton onClick={aoSalvar} disabled={!valido}>{rotuloSalvar}</PrimeButton>
        </>
      )}>
      <div className="space-y-3">
        <MesaFormCampos form={form} setForm={setForm} onEnter={aoEnter} />
        <p className="text-xs text-[var(--pp-text-muted)]">{nota}</p>
      </div>
    </PrimeModal>
  );
}

const numeroValido = (form) => parseInt(form.numero, 10) > 0;

export function MesaCadastroModal({ onSalvar, onFechar }) {
  const [form, setForm] = useState({ numero: "", nome: "", capacidade: "", localizacao: "" });
  const valido = numeroValido(form);
  return (
    <JanelaDaMesa titulo="Nova mesa" nota="A mesa ficará disponível imediatamente no tablet e no QR Code do cliente."
      form={form} setForm={setForm} valido={valido} aoEnter={() => valido && onSalvar(form)}
      aoCancelar={onFechar} aoSalvar={() => onSalvar(form)} rotuloSalvar="Cadastrar mesa" />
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
