import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, SemResultado, Situacao } from "../../components/Lista.jsx";
import { PageHeader, EmptyState, PrimeButton, PrimeModal } from "../../components/Prime";
import { IconPromocao } from "../../components/PrimeIcons";
import ConfirmModal from "../../components/ConfirmModal.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";

const CLASSE_ROTULO = "mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";
const CLASSE_SELECT = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]";

const FORM_VAZIO = {
  codigo: "", descricao: "", tipo: "percentual", valor: "", minimoCompra: "",
  quantidadeTotal: "", inicioEm: "", fimEm: "", horaInicio: "", horaFim: "",
  canal: "ambos", ativo: true,
};

const ROTULO_CANAL = { interno: "Interno (mesa)", externo: "Externo (delivery)" };

// "1.234,50" ou "10,5" → número; texto inválido vira 0.
function lerValor(texto) {
  const s = String(texto);
  return Number(s.replace(/\./g, "").replace(",", ".")) || Number(s.replace(",", ".")) || 0;
}

// Quanto ainda pode ser usado (null = ilimitado).
function saldoDoCupom(c) {
  return c.quantidadeTotal == null ? null : Math.max(0, c.quantidadeTotal - (c.quantidadeUsada || 0));
}

// Cupom salvo → valores dos campos do formulário.
function formularioDoCupom(c) {
  return {
    codigo: c.codigo, descricao: c.descricao || "", tipo: c.tipo, valor: String(c.valor),
    minimoCompra: c.minimoCompra ? String(c.minimoCompra) : "",
    quantidadeTotal: c.quantidadeTotal == null ? "" : String(c.quantidadeTotal),
    inicioEm: c.inicioEm ? String(c.inicioEm).slice(0, 10) : "",
    fimEm: c.fimEm ? String(c.fimEm).slice(0, 10) : "",
    horaInicio: c.horaInicio || "",
    horaFim: c.horaFim || "",
    canal: c.canal || "ambos",
    ativo: c.ativo,
  };
}

// Formulário → dados enviados ao salvar (datas ganham hora; código em maiúsculas).
function dadosParaSalvar(form) {
  return {
    ...form,
    codigo: String(form.codigo).trim().toUpperCase(),
    canal: form.canal || "ambos",
    horaInicio: form.horaInicio || "",
    horaFim: form.horaFim || "",
    inicioEm: form.inicioEm ? `${form.inicioEm}T00:00:00` : null,
    fimEm: form.fimEm ? `${form.fimEm}T23:59:59` : null,
  };
}

function CampoCupom({ label, valor, onChange, placeholder = "", tipo = "text" }) {
  return (
    <div>
      <label className={CLASSE_ROTULO}>{label}</label>
      <input
        aria-label={label}
        type={tipo}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none transition placeholder:text-[var(--pp-text-muted)] focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]"
      />
    </div>
  );
}

function CampoOpcoes({ label, valor, onChange, opcoes }) {
  return (
    <div>
      <label className={CLASSE_ROTULO}>{label}</label>
      <select aria-label={label} value={valor} onChange={(e) => onChange(e.target.value)} className={CLASSE_SELECT}>
        {opcoes.map(([v, texto]) => <option key={v} value={v}>{texto}</option>)}
      </select>
    </div>
  );
}

const cupomEsgotado = (c) => { const s = saldoDoCupom(c); return s != null && s <= 0; };
const FILTROS = [
  ["todos", "Todos", () => true],
  ["ativos", "Ativos", (c) => c.ativo !== false],
  ["inativos", "Inativos", (c) => c.ativo === false],
  ["esgotados", "Esgotados", cupomEsgotado],
];

function LinhaDoCupom({ cupom: c, onEditar, onAlternar, onExcluir }) {
  const restantes = saldoDoCupom(c);
  const esgotado = cupomEsgotado(c);
  const dia = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
  const uso = [
    c.quantidadeTotal != null ? `${c.quantidadeUsada || 0} de ${c.quantidadeTotal} usados, ${restantes} disponíveis` : `${c.quantidadeUsada || 0} usados, sem limite`,
    ROTULO_CANAL[c.canal] || "Interno e externo",
    c.minimoCompra > 0 && `Mínimo ${formatCurrency(c.minimoCompra)}`,
  ].filter(Boolean).join(" · ");
  const quando = [
    (c.inicioEm || c.fimEm) && `${dia(c.inicioEm)} a ${dia(c.fimEm)}`,
    (c.horaInicio || c.horaFim) && `${c.horaInicio || "00:00"} às ${c.horaFim || "23:59"}`,
  ].filter(Boolean).join(" · ");
  return (
    <li className={CLASSE_LINHA} data-cupom={c.codigo}>
      <div className="min-w-0 flex-[1_1_16rem]">
        <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{c.codigo} <span className="font-normal text-[var(--pp-text-muted)]">· {c.tipo === "valor" ? formatCurrency(c.valor) : `${c.valor}%`}{c.descricao && ` · ${c.descricao}`}</span></p>
        <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{uso}</p>
        {quando && <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{quando}</p>}
      </div>
      <span className="w-24 shrink-0"><Situacao tom={!c.ativo ? "neutro" : esgotado ? "erro" : "ok"}>{!c.ativo ? "Inativo" : esgotado ? "Esgotado" : "Ativo"}</Situacao></span>
      <AcoesDaLinha>
        <AcaoDaLinha onClick={onEditar}>Editar</AcaoDaLinha>
        <AcaoDaLinha onClick={onAlternar} className="sm:w-20">{c.ativo ? "Desativar" : "Ativar"}</AcaoDaLinha>
        <AcaoDaLinha perigo onClick={onExcluir} title="Excluir" aria-label={`Excluir cupom ${c.codigo}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></AcaoDaLinha>
      </AcoesDaLinha>
    </li>
  );
}

function AvisoDoCupom({ aviso }) {
  if (!aviso) return null;
  return (
    <p role={aviso.tipo === "ok" ? "status" : "alert"}
      className={`rounded-xl border px-3 py-2 text-sm font-semibold ${aviso.tipo === "ok"
        ? "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"
        : "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]"}`}>
      {aviso.texto}
    </p>
  );
}

/**
 * Cupons de desconto por loja (migration 075). A quantidade cadastrada aqui é
 * o estoque do cupom: o caixa só consegue aplicar enquanto houver saldo, e o
 * consumo é conferido de novo no banco na hora de fechar a conta.
 */
export default function CuponsAdmin({ cupons = [], cuponsErro = "", addCupom, editarCupom, toggleCupom, removerCupom }) {
  const [form, setForm] = useState(FORM_VAZIO);
  const [editandoId, setEditandoId] = useState(null);
  const [formAberto, setFormAberto] = useState(false); // janela de cadastro e edição
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [salvando, setSalvando] = useState(false);
  // Feedback na própria tela — o toast global fica atrás do Admin fullscreen. { tipo: 'ok'|'erro', texto }
  const [feedback, setFeedback] = useState(null);
  // Só o sucesso some sozinho (2 s); erro fica até o usuário agir. Cada setFeedback cria um objeto
  // novo, então o cleanup cancela o timer da mensagem anterior antes de armar o novo.
  useEffect(() => {
    if (!feedback || feedback.tipo !== "ok") return undefined;
    const timer = setTimeout(() => setFeedback(null), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);
  // Exclusão: cupom pendente de confirmação, trava de clique duplo e erro do servidor
  // (ex.: cupom_possui_usos) mostrado DENTRO do modal, que só fecha após sucesso.
  const [excluirAlvo, setExcluirAlvo] = useState(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState("");

  const emEdicao = editandoId != null;
  const percentualInvalido = form.tipo === "percentual" && lerValor(form.valor) > 100;
  const podeSalvar = String(form.codigo).trim().length >= 3 && lerValor(form.valor) > 0 && !percentualInvalido && !salvando;
  const termo = busca.trim().toLowerCase();
  const passaNoFiltro = FILTROS.find(([id]) => id === filtro)[2];
  const visiveis = cupons.filter((c) => passaNoFiltro(c) && (!termo || `${c.codigo} ${c.descricao || ""}`.toLowerCase().includes(termo)));

  const mudar = (campo) => (valor) => setForm({ ...form, [campo]: valor });
  const avisar = (tipo, texto) => setFeedback({ tipo, texto });

  function iniciarEdicao(c) {
    setFeedback(null);
    setEditandoId(c.id);
    setForm(formularioDoCupom(c));
    setFormAberto(true);
  }
  function iniciarCadastro() {
    setFeedback(null);
    setEditandoId(null);
    setForm(FORM_VAZIO);
    setFormAberto(true);
  }
  function fecharFormulario() {
    if (salvando) return; // não fecha no meio da gravação
    setFormAberto(false);
    setEditandoId(null);
    setForm(FORM_VAZIO);
    setFeedback(null);
  }

  async function salvar() {
    if (!podeSalvar) {
      avisar("erro", percentualInvalido ? "O desconto percentual não pode ultrapassar 100%." : "Preencha o código (mín. 3 caracteres) e o valor do desconto.");
      return;
    }
    if (form.inicioEm && form.fimEm && form.fimEm < form.inicioEm) {
      avisar("erro", "A data final não pode ser anterior à data inicial.");
      return;
    }
    setSalvando(true);
    setFeedback(null);
    try {
      const dados = dadosParaSalvar(form);
      const r = emEdicao ? await editarCupom(editandoId, dados) : await addCupom(dados);
      // Compatível com retorno antigo (true) e novo ({ ok, erro }).
      if (r === true || r?.ok === true) {
        setForm(FORM_VAZIO);
        setEditandoId(null);
        setFormAberto(false);
        avisar("ok", emEdicao
          ? "Cupom atualizado no banco."
          : r?.local ? `Cupom ${dados.codigo} criado em modo local.` : `Cupom ${dados.codigo} criado e gravado no banco.`);
      } else {
        avisar("erro", r?.erro || "Não foi possível salvar o cupom. Tente de novo.");
      }
    } catch (e) {
      avisar("erro", "Erro inesperado: " + (e?.message || e));
    } finally {
      setSalvando(false);
    }
  }

  async function aoAlternar(c) {
    const r = await toggleCupom(c.id);
    if (r && r.ok === false) {
      avisar("erro", r.erro || "Falha ao alterar status.");
      return;
    }
    avisar("ok", c.ativo ? "Cupom desativado." : "Cupom ativado.");
  }
  function pedirExclusao(c) {
    setErroExclusao("");
    setExcluirAlvo(c);
  }
  function cancelarExclusao() {
    if (excluindo) return; // não fecha no meio de uma chamada em andamento
    setExcluirAlvo(null);
    setErroExclusao("");
  }
  async function confirmarExclusao() {
    if (!excluirAlvo || excluindo) return; // trava clique duplo
    setExcluindo(true);
    setErroExclusao("");
    const r = await removerCupom(excluirAlvo.id);
    setExcluindo(false);
    if (r && r.ok === false) {
      // Mantém o modal aberto (ex.: cupom_possui_usos); o cupom continua na lista.
      setErroExclusao(r.erro || "Não foi possível excluir o cupom.");
      return;
    }
    setExcluirAlvo(null);
    avisar("ok", "Cupom excluído.");
  }

  return (
    <main className="space-y-5">
      <PageHeader titulo="Cupons" descricao="Crie códigos de desconto, controle limites de uso e defina onde e quando cada benefício poderá ser aplicado."
        acao={<PrimeButton onClick={iniciarCadastro}><Plus className="h-4 w-4" aria-hidden="true" /> Novo cupom</PrimeButton>} />

      {!formAberto && <AvisoDoCupom aviso={feedback} />}

      {formAberto && (
        <PrimeModal titulo={emEdicao ? "Editar cupom" : "Novo cupom"} onFechar={fecharFormulario} maxWidth="max-w-2xl"
          footer={(
            <>
              <PrimeButton variante="ghost" onClick={fecharFormulario}>Cancelar</PrimeButton>
              <PrimeButton disabled={!podeSalvar} carregando={salvando} onClick={salvar}>
                {salvando ? "Salvando…" : emEdicao ? "Salvar cupom" : "Criar cupom"}
              </PrimeButton>
            </>
          )}>
          <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoCupom label="Código" valor={form.codigo} onChange={(v) => mudar("codigo")(v.toUpperCase().replace(/\s/g, ""))} placeholder="PRIME10" />
          <CampoOpcoes label="Tipo de desconto" valor={form.tipo} onChange={mudar("tipo")}
            opcoes={[["percentual", "Percentual (%)"], ["valor", "Valor fixo (R$)"]]} />
          <CampoCupom label={form.tipo === "valor" ? "Desconto (R$)" : "Desconto (%)"} valor={form.valor} onChange={mudar("valor")} placeholder={form.tipo === "valor" ? "10,00" : "10"} />
          <CampoCupom label="Consumo mínimo (R$)" valor={form.minimoCompra} onChange={mudar("minimoCompra")} placeholder="0,00" />
          <CampoCupom label="Quantidade disponível" valor={form.quantidadeTotal} onChange={(v) => mudar("quantidadeTotal")(v.replace(/\D/g, ""))} placeholder="vazio = ilimitado" />
          <CampoOpcoes label="Utilização" valor={form.canal} onChange={mudar("canal")}
            opcoes={[["ambos", "Interno e externo"], ["interno", "Somente interno (mesa)"], ["externo", "Somente externo (delivery)"]]} />
          <CampoCupom label="Válido de" tipo="date" valor={form.inicioEm} onChange={mudar("inicioEm")} />
          <CampoCupom label="Válido até" tipo="date" valor={form.fimEm} onChange={mudar("fimEm")} />
          <CampoCupom label="Horário inicial" tipo="time" valor={form.horaInicio} onChange={mudar("horaInicio")} />
          <CampoCupom label="Horário final" tipo="time" valor={form.horaFim} onChange={mudar("horaFim")} />
          <CampoCupom label="Descrição" valor={form.descricao} onChange={mudar("descricao")} placeholder="Campanha Pedido Prime" />
        </div>
        {percentualInvalido && <p className="mt-3 rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.12)] px-3 py-2 text-xs font-semibold text-[#012E46]">O percentual máximo permitido é 100%.</p>}
            <AvisoDoCupom aviso={feedback} />
            <p className="text-[13px] leading-5 text-[var(--pp-text-muted)]">O caixa confere utilização, datas, horário, consumo mínimo e quantidade ao aplicar e de novo no fechamento. Horário vazio vale o dia todo.</p>
          </div>
        </PrimeModal>
      )}

      {cuponsErro ? (
        <div className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[rgba(200,30,74,0.12)] text-[#C81E4A]"><IconPromocao /></span>
          <p className="mt-3 font-semibold text-[#C81E4A]">Falha ao carregar os cupons.</p>
          <p className="mx-auto max-w-md px-4 text-sm text-[#C81E4A]">{cuponsErro}</p>
        </div>
      ) : cupons.length === 0 ? (
        <EmptyState icone={<IconPromocao />} titulo="Nenhum cupom cadastrado." dica="Crie um código para o caixa aplicar no fechamento da conta." />
      ) : (
        <>
          <BarraDaLista>
            <CampoBusca rotulo="Buscar cupom" placeholder="Buscar cupom" valor={busca} onMudar={setBusca} />
            <FiltroContado valor={filtro} onMudar={setFiltro} opcoes={FILTROS.map(([id, nome, passa]) => [id, nome, cupons.filter(passa).length])} />
          </BarraDaLista>
          <ul className={CLASSE_LISTA} aria-label="Cupons">
          {visiveis.length === 0 && <li><SemResultado>Nenhum cupom encontrado.</SemResultado></li>}
          {visiveis.map((c) => (
            <LinhaDoCupom key={c.id} cupom={c} onEditar={() => iniciarEdicao(c)} onAlternar={() => aoAlternar(c)} onExcluir={() => pedirExclusao(c)} />
          ))}
          </ul>
        </>
      )}

      {excluirAlvo && (
        <ConfirmModal tema="claro"
          titulo="Excluir cupom?"
          mensagem={<>Você está prestes a excluir o cupom <b className="font-semibold text-[var(--pp-text)]">{excluirAlvo.codigo}</b>.<br />Esta ação não poderá ser desfeita.</>}
          confirmar="Excluir cupom"
          processando={excluindo}
          textoProcessando="Excluindo..."
          erro={erroExclusao}
          focoInicial
          escFecha
          onConfirmar={confirmarExclusao}
          onCancelar={cancelarExclusao}
        />
      )}
    </main>
  );
}
