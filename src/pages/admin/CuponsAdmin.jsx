import { useEffect, useState } from "react";
import { PageHeader, EmptyState } from "../../components/Prime";
import { IconPromocao } from "../../components/PrimeIcons";
import ConfirmModal from "../../components/ConfirmModal.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";

const CLASSE_ROTULO = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";
const CLASSE_SELECT = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]";
const CLASSE_SOMBRA_CARTAO = "shadow-[0_1px_2px_rgba(1,46,70,0.05)]";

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

function CartaoCupom({ cupom: c, onEditar, onAlternar, onExcluir }) {
  const restantes = saldoDoCupom(c);
  const esgotado = restantes != null && restantes <= 0;
  const canalLabel = ROTULO_CANAL[c.canal] || "Interno e externo";
  return (
    <article className={`flex flex-col rounded-[1.5rem] border bg-white p-5 ${CLASSE_SOMBRA_CARTAO} transition hover:-translate-y-0.5 hover:shadow-md ${c.ativo && !esgotado ? "border-[rgba(1,46,70,0.35)]" : "border-[var(--pp-border)] opacity-75"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="pp-cabe font-semibold tracking-wide text-[#012E46]">{c.codigo}</p>
          <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{c.descricao || "Sem descrição"}</p>
        </div>
        <span className="shrink-0 rounded-lg bg-[rgba(243,133,37,0.12)] px-2.5 py-1 text-xs font-semibold text-[var(--pp-laranja)]">
          {c.tipo === "valor" ? formatCurrency(c.valor) : `${c.valor}%`}
        </span>
      </div>
      <ul className="mt-3 flex-1 space-y-1 text-xs leading-5 text-[var(--pp-text-muted)]">
        <li>Utilização: <strong className="text-[#012E46]">{canalLabel}</strong></li>
        <li>Usados: <strong className="text-[#012E46]">{c.quantidadeUsada || 0}</strong>{c.quantidadeTotal != null ? ` de ${c.quantidadeTotal}` : " (ilimitado)"}</li>
        {restantes != null && <li className={esgotado ? "text-[#C81E4A]" : ""}>Disponíveis: <strong>{restantes}</strong></li>}
        {c.minimoCompra > 0 && <li>Mínimo: {formatCurrency(c.minimoCompra)}</li>}
        {(c.inicioEm || c.fimEm) && (
          <li>
            Vigência: {c.inicioEm ? new Date(c.inicioEm).toLocaleDateString("pt-BR") : "—"}
            {" → "}
            {c.fimEm ? new Date(c.fimEm).toLocaleDateString("pt-BR") : "—"}
          </li>
        )}
        {(c.horaInicio || c.horaFim) && (
          <li>
            Horário: {c.horaInicio || "00:00"} → {c.horaFim || "23:59"}
          </li>
        )}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--pp-border)] pt-3">
        <button type="button" onClick={onEditar} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.04)]">Editar</button>
        <button type="button" onClick={onAlternar} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">{c.ativo ? "Desativar" : "Ativar"}</button>
        <button type="button" onClick={onExcluir} className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-3 py-2 text-xs font-semibold text-[#C81E4A] hover:bg-[rgba(200,30,74,0.16)]">Excluir</button>
      </div>
    </article>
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
  const totalAtivos = cupons.filter((c) => c.ativo !== false).length;
  const totalEsgotados = cupons.filter((c) => { const s = saldoDoCupom(c); return s != null && s <= 0; }).length;

  const mudar = (campo) => (valor) => setForm({ ...form, [campo]: valor });
  const avisar = (tipo, texto) => setFeedback({ tipo, texto });

  function iniciarEdicao(c) {
    setFeedback(null);
    setEditandoId(c.id);
    setForm(formularioDoCupom(c));
  }
  function cancelarEdicao() {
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
      <PageHeader icone={<IconPromocao />} titulo="Cupons" descricao="Crie códigos de desconto, controle limites de uso e defina onde e quando cada benefício poderá ser aplicado."
        indicadores={[
          { valor: cupons.length, rotulo: cupons.length === 1 ? "cupom" : "cupons" },
          { valor: totalAtivos, rotulo: "ativos", tom: "ok" },
          { valor: cupons.length - totalAtivos, rotulo: "inativos" },
          { valor: totalEsgotados, rotulo: "esgotados", tom: totalEsgotados ? "erro" : "gold" },
        ]} />

      <section className={`rounded-[1.75rem] border border-[var(--pp-border)] bg-white p-4 ${CLASSE_SOMBRA_CARTAO} sm:p-5`} aria-label={emEdicao ? "Editar cupom" : "Novo cupom"}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div><h3 className="text-base font-semibold text-[#012E46]">{emEdicao ? "Editar cupom" : "Novo cupom"}</h3><p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Campos com regras de aplicação são conferidos novamente no fechamento.</p></div>
          {emEdicao && <span className="rounded-full bg-[rgba(1,46,70,0.08)] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#012E46]">Modo de edição</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
        {percentualInvalido && <p className="mt-3 rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.12)] px-3 py-2 text-xs font-semibold text-[var(--pp-laranja)]">O percentual máximo permitido é 100%.</p>}
        {feedback && (
          <p
            role="status"
            className={`mt-3 rounded-xl border px-3 py-2 text-sm font-semibold ${
              feedback.tipo === "ok"
                ? "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"
                : "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]"
            }`}
          >
            {feedback.texto}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!podeSalvar}
            onClick={salvar}
            className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#012E46] px-5 text-sm font-semibold text-white transition hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:bg-[rgba(1,46,70,0.12)] disabled:text-[var(--pp-text-muted)]"
          >
            {salvando ? "Salvando…" : emEdicao ? "Salvar cupom" : "Criar cupom"}
          </button>
          {emEdicao && (
            <button
              type="button"
              onClick={cancelarEdicao}
              className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2 text-sm font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.04)]"
            >
              Cancelar
            </button>
          )}
        </div>
        <p className="mt-3 rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2 text-[11px] leading-5 text-[var(--pp-text-muted)]"><b className="text-[#012E46]">Como funciona:</b> o código é salvo em maiúsculas. O PDV valida canal, vigência, horário, consumo mínimo e quantidade ao aplicar e no fechamento. Horário vazio significa qualquer hora do dia.</p>
      </section>

      {cuponsErro ? (
        <div className={`rounded-[2rem] border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] py-14 text-center ${CLASSE_SOMBRA_CARTAO}`}>
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgba(200,30,74,0.12)] text-[#C81E4A]"><IconPromocao /></span>
          <p className="mt-3 font-semibold text-[#C81E4A]">Falha ao carregar os cupons.</p>
          <p className="mx-auto max-w-md px-4 text-sm text-[#C81E4A]">{cuponsErro}</p>
        </div>
      ) : cupons.length === 0 ? (
        <EmptyState icone={<IconPromocao />} titulo="Nenhum cupom cadastrado." dica="Crie um código para o caixa aplicar no fechamento da conta." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cupons.map((c) => (
            <CartaoCupom key={c.id} cupom={c} onEditar={() => iniciarEdicao(c)} onAlternar={() => aoAlternar(c)} onExcluir={() => pedirExclusao(c)} />
          ))}
        </div>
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
