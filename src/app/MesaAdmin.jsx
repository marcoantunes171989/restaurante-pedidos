// Cadastro de mesas do painel: busca, filtro por situação com a quantidade (disponível,
// ocupada, inativa), lista paginada e as janelas de cadastro e edição. Mesa não é
// excluída: o ciclo de vida é só ativar e desativar (na edição), para preservar o histórico.
import { Plus } from "lucide-react";
import { useState } from "react";
import { AcaoDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, SemResultado, Situacao } from "../components/Lista.jsx";
import Paginacao from "../components/Paginacao.jsx";
import { CAMPO_INPUT_CLS, CampoRotulado, PageHeader, PrimeButton, PrimeModal } from "../components/Prime";
import { formatCurrency } from "../lib/formatCurrency.js";
import { orderTotal } from "./pedidoUtil";

const MESAS_POR_PAGINA = 10;
const doisDigitos = (n) => String(n).padStart(2, "0");
const rotuloDaMesa = (mesa) => `Mesa ${doisDigitos(mesa.numero)}`;
const soDigitos = (texto, limite) => texto.replace(/[^0-9]/g, "").slice(0, limite);

const SITUACAO = {
  disponivel: { nome: "Disponível", tom: "ok" },
  ocupada: { nome: "Ocupada", tom: "destaque" },
  inativa: { nome: "Inativa", tom: "neutro" },
};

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

// Sem ação "Excluir": a exclusão física é proibida no backend (app_excluir_mesa sempre
// recusa — migration 122). Mesa ocupada tem o fundo em laranja claro.
function LinhaDaMesa({ m, situacao, abertos, valorAberto, aoEditar }) {
  const { nome, tom } = SITUACAO[situacao];
  const detalhes = [
    m.capacidade ? `${m.capacidade} lugares` : null,
    m.localizacao || null,
    abertos > 0 ? `${abertos} pedido(s), ${formatCurrency(valorAberto)}` : null,
  ].filter(Boolean).join(" · ");
  return (
    <li className={`${CLASSE_LINHA} ${situacao === "ocupada" ? "bg-[var(--pp-destaque-soft)]" : ""}`}>
      <span className="w-7 shrink-0 text-base font-semibold tabular-nums text-[#012E46]">{doisDigitos(m.numero)}</span>
      <div className="min-w-0 flex-[1_1_5rem]">
        <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{m.nome || rotuloDaMesa(m)}</p>
        {detalhes && <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{detalhes}</p>}
      </div>
      <span className="shrink-0 sm:w-28"><Situacao tom={tom}>{nome}</Situacao></span>
      <AcaoDaLinha onClick={aoEditar} aria-label={`Editar mesa ${doisDigitos(m.numero)}`}>Editar</AcaoDaLinha>
    </li>
  );
}

export function MesaAdmin({ mesas = [], mesasErro = "", addMesa, editarMesa, toggleMesa, orders = [] }) {
  const [busca, setBusca] = useState(""); // texto da busca por número ou nome
  const [pagina, setPagina] = useState(1);
  const [criando, setCriando] = useState(false);
  const [filtro, setFiltro] = useState("todas");
  const [editandoId, setEditandoId] = useState(null);
  const editando = mesas.find((m) => m.id === editandoId) || null;

  const termo = busca.trim().toLowerCase();
  // Pedidos ainda não pagos nem cancelados da mesa (ela está ocupada enquanto houver algum).
  const abertosDaMesa = (mesa) => orders.filter((o) => o.table === rotuloDaMesa(mesa) && o.paymentStatus !== "paid" && o.status !== "cancelled");
  const qtdAbertos = (mesa) => abertosDaMesa(mesa).length;
  const valorAberto = (mesa) => abertosDaMesa(mesa).reduce((s, o) => s + orderTotal(o), 0);

  const situacaoDa = (m) => (m.active === false ? "inativa" : qtdAbertos(m) > 0 ? "ocupada" : "disponivel");
  const quantas = (situacao) => mesas.filter((m) => situacaoDa(m) === situacao).length;
  const filtradas = mesas
    .filter((m) => filtro === "todas" || situacaoDa(m) === filtro)
    .filter((m) => !termo || `${doisDigitos(m.numero)} ${m.nome}`.toLowerCase().includes(termo))
    .sort((a, b) => a.numero - b.numero);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / MESAS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const daPagina = filtradas.slice((paginaAtual - 1) * MESAS_POR_PAGINA, paginaAtual * MESAS_POR_PAGINA);
  const mudarBusca = (valor) => { setBusca(valor); setPagina(1); };
  const mudarFiltro = (valor) => { setFiltro(valor); setPagina(1); };

  async function salvarNova(dadosMesa) {
    if (await addMesa(dadosMesa)) setCriando(false);
  }
  const fecharCadastro = () => setCriando(false);
  const fecharEdicao = () => setEditandoId(null);
  const salvarEdicao = (dados) => {
    editarMesa(editandoId, dados);
    fecharEdicao();
  };
  const abrirCadastro = () => setCriando(true);

  return (
    <main className="space-y-5">
      <PageHeader
        titulo="Mesas"
        descricao="Controle as mesas disponíveis, ocupadas, inativas e vinculadas ao tablet ou QR Code."
        acao={<PrimeButton onClick={abrirCadastro}><Plus className="h-4 w-4" aria-hidden="true" /> Cadastrar mesa</PrimeButton>}
      />

      {mesasErro || mesas.length === 0 ? (
        <SituacaoVazia erro={mesasErro} semMesas={mesas.length === 0} aoCadastrar={abrirCadastro} />
      ) : (
        <>
          <BarraDaLista>
            <CampoBusca rotulo="Buscar por número ou nome" placeholder="Buscar por número ou nome" valor={busca} onMudar={mudarBusca} />
            <FiltroContado valor={filtro} onMudar={mudarFiltro} opcoes={[
              ["todas", "Todas", mesas.length],
              ["disponivel", "Disponíveis", quantas("disponivel")],
              ["ocupada", "Ocupadas", quantas("ocupada")],
              ["inativa", "Inativas", quantas("inativa")],
            ]} />
          </BarraDaLista>
          <ul className={CLASSE_LISTA} aria-label="Mesas">
            {filtradas.length === 0 && <li><SemResultado>Nenhuma mesa encontrada.</SemResultado></li>}
            {daPagina.map((m) => (
              <LinhaDaMesa key={m.id} m={m} situacao={situacaoDa(m)} abertos={qtdAbertos(m)} valorAberto={valorAberto(m)}
                aoEditar={() => setEditandoId(m.id)} />
            ))}
          </ul>
          <Paginacao pagina={paginaAtual} totalPaginas={totalPaginas} total={filtradas.length} porPagina={MESAS_POR_PAGINA} onMudar={setPagina} rotulo="mesas" />
        </>
      )}

      {criando && <MesaCadastroModal onSalvar={salvarNova} onFechar={fecharCadastro} />}
      {editando && <MesaEditModal key={editando.id} mesa={editando} abertos={qtdAbertos(editando)} onSalvar={salvarEdicao} onAlternar={() => toggleMesa(editando.id)} onFechar={fecharEdicao} />}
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
function JanelaDaMesa({ titulo, nota, form, setForm, valido, aoEnter, aoCancelar, aoSalvar, rotuloSalvar, children = null }) {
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
        {children}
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

// A situação muda na hora, sem depender de "Salvar alterações".
function SituacaoDaMesa({ ativa, abertos, onAlternar }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[var(--pp-text)]">{ativa ? "Mesa ativa" : "Mesa inativa"}</p>
        <p className="text-[13px] text-[var(--pp-text-muted)]">{ativa && abertos > 0 ? `Tem ${abertos} pedido(s) em aberto.` : "A mudança vale na hora."}</p>
      </div>
      <PrimeButton variante={ativa ? "danger" : "ghost"} onClick={onAlternar}>{ativa ? "Desativar mesa" : "Ativar mesa"}</PrimeButton>
    </div>
  );
}

export function MesaEditModal({ mesa, abertos = 0, onSalvar, onAlternar, onFechar }) {
  const [form, setForm] = useState({ numero: String(mesa.numero), nome: mesa.nome || "", capacidade: mesa.capacidade ? String(mesa.capacidade) : "", localizacao: mesa.localizacao || "" });
  const valido = numeroValido(form);
  const salvar = () => valido && onSalvar(form);
  return (
    <JanelaDaMesa titulo={`Editar mesa ${doisDigitos(mesa.numero)}`} nota="As alterações valem imediatamente no tablet e no QR Code do cliente."
      form={form} setForm={setForm} valido={valido} aoEnter={salvar}
      aoCancelar={onFechar} aoSalvar={salvar} rotuloSalvar="Salvar alterações">
      <SituacaoDaMesa ativa={mesa.active !== false} abertos={abertos} onAlternar={onAlternar} />
    </JanelaDaMesa>
  );
}
