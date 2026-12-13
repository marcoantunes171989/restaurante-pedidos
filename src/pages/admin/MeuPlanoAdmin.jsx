import { useState } from "react";
import { AlertTriangle, ArrowUpCircle, Check, Lock, MessageCircle } from "lucide-react";
import { PageHeader, CampoPeriodo, CAMPO_LABEL_CLS, CAMPO_INPUT_CLS, CAMPO_SELECT_CLS } from "../../components/Prime";
import { IconLicencas } from "../../components/PrimeIcons";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { statusAssinatura, modulosDoPlano, MODULOS_LABEL } from "../../lib/plans";

const PLANO_WHATS = "5518981465499"; // contato comercial Pedido Prime
const STATUS_PT = { active: "Ativa", trial: "Período de teste", overdue: "Em atraso", blocked: "Bloqueada", canceled: "Cancelada" };

const BTN_PRIMARIO = "inline-flex items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561]";
const BTN_SECUNDARIO = "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const TITULO = "text-base font-semibold tracking-tight text-[#012E46]";
const APOIO = "text-[13px] leading-5 text-[var(--pp-text-muted)]";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";

const TOM_SELO = {
  ok: "bg-[rgba(94,140,49,0.12)] text-[#3F6420]",
  trial: "bg-[rgba(243,133,37,0.12)] text-[#F38525]",
  alerta: "bg-[rgba(243,133,37,0.12)] text-[#F38525]",
  erro: "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]",
  neutro: "bg-[#F2F4F5] text-[var(--pp-text-muted)]",
};

// Data só com dia ("2027-03-10") é exibida como está: passar por new Date() a leria em UTC
// e mostraria o dia anterior no Brasil.
function dataBR(valor) {
  if (!valor) return "—";
  const soDia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  return soDia ? `${soDia[3]}/${soDia[2]}/${soDia[1]}` : new Date(valor).toLocaleDateString("pt-BR");
}

function permanencia(inicio) {
  if (!inicio) return "—";
  const d = new Date(inicio);
  const hoje = new Date();
  const dias = Math.floor((hoje - d) / 86400000);
  if (dias < 0) return "—";
  if (dias < 30) return `${dias} dia(s)`;
  const meses = (hoje.getFullYear() - d.getFullYear()) * 12 + (hoje.getMonth() - d.getMonth());
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  return anos > 0 ? `${anos} ano(s)${resto ? ` ${resto} mês(es)` : ""}` : `${meses} mês(es)`;
}

function Selo({ tom, children }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${TOM_SELO[tom] || TOM_SELO.neutro}`}>{children}</span>;
}

function Dado({ rotulo, valor, apoio = "", testid }) {
  return (
    <div data-testid={testid} className="min-w-0">
      <p className={ROTULO}>{rotulo}</p>
      <p className="mt-1 text-xl font-semibold leading-tight tabular-nums text-[#012E46]">{valor}</p>
      {apoio && <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{apoio}</p>}
    </div>
  );
}

function ResumoPlano({ planoAtual, assinaturaAtual }) {
  const st = statusAssinatura(assinaturaAtual);
  const valor = assinaturaAtual?.precoMensal ?? planoAtual?.precoBase ?? null;
  const preco = planoAtual?.precoBase != null
    ? `A partir de ${formatCurrency(planoAtual.precoBase)}/mês`
    : (planoAtual?.isPersonalizado ? "Sob consulta" : "Acesso completo");
  return (
    <section className={CARTAO} data-testid="plano-resumo">
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr_1fr] md:items-start">
        <div className="min-w-0 md:border-r md:border-[var(--pp-border)] md:pr-4">
          <p className={ROTULO}>Plano atual</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="text-xl font-semibold leading-tight text-[#012E46]">{planoAtual ? planoAtual.nome : "Não configurado"}</p>
            <Selo tom={st.tom}>{st.rotulo}</Selo>
          </div>
          <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{preco}</p>
        </div>
        <Dado testid="plano-validade" rotulo="Validade" valor={dataBR(assinaturaAtual?.dataFim)}
          apoio={st.diasTrial != null ? `Trial: ${Math.max(0, st.diasTrial)} dia(s)` : ""} />
        <Dado testid="plano-valor" rotulo="Valor contratado" valor={valor != null ? formatCurrency(valor) : "—"} apoio="por mês" />
      </div>
      {!planoAtual && (
        <p className="mt-4 rounded-xl bg-[#F7F9FA] px-4 py-3 text-[13px] text-[var(--pp-text-body)]">
          Sua empresa ainda não tem um plano vinculado — o acesso está <b className="text-[#3F6420]">completo</b>. Fale com a gente para enquadrar no plano ideal.
        </p>
      )}
    </section>
  );
}

function ModulosPlano({ planoAtual, planoModulos }) {
  const permitidos = modulosDoPlano(planoAtual, planoModulos); // null = todos
  const todos = Object.keys(MODULOS_LABEL);
  const liberados = permitidos ? todos.filter((s) => permitidos.includes(s)) : todos;
  const bloqueados = permitidos ? todos.filter((s) => !permitidos.includes(s)) : [];
  return (
    <section className={CARTAO}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={TITULO}>Módulos</h2>
        <p className={APOIO} data-testid="plano-contagem">
          {bloqueados.length === 0 ? "Todos os módulos estão liberados." : `${liberados.length} de ${todos.length} liberados`}
        </p>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2" data-testid="modulos-liberados">
        {liberados.map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text)]">
            <Check size={13} className="shrink-0 text-[#3F6420]" aria-hidden="true" />{MODULOS_LABEL[s]}
          </li>
        ))}
      </ul>
      {bloqueados.length > 0 && (
        <div className="mt-4 border-t border-[var(--pp-border)] pt-4">
          <p className={ROTULO}>Disponíveis em outro plano</p>
          <ul className="mt-2 flex flex-wrap gap-2" data-testid="modulos-bloqueados">
            {bloqueados.map((s) => (
              <li key={s} className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F5] px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-muted)]">
                <Lock size={12} className="shrink-0" aria-hidden="true" />{MODULOS_LABEL[s]}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// Somente administrador geral. A página recria o formulário (key) ao trocar de empresa ou de assinatura.
function GerenciarAssinatura({ assinaturaAtual, planos, lojaInfo, lojaAtual, definirAssinatura }) {
  const [form, setForm] = useState({
    planoId: assinaturaAtual?.planoId ?? "", status: assinaturaAtual?.status ?? "active",
    dataFim: assinaturaAtual?.dataFim ?? "", dataTrialFim: assinaturaAtual?.dataTrialFim ?? "",
    observacoes: assinaturaAtual?.observacoes ?? "",
  });
  const [erro, setErro] = useState("");
  // "Agora" capturado na abertura do formulário (para os dias de bloqueio).
  const [agora] = useState(() => Date.now());

  const planoSel = planos.find((p) => p.id === form.planoId) || null;
  const valorPlano = planoSel?.precoBase ?? null; // o valor mensal vem do plano (somente leitura)
  const emMeses = (n) => { const d = new Date(); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
  // Ao escolher "Período de teste", preenche o fim do trial com 3 meses (se vazio) — editável.
  const mudarStatus = (novo) => setForm((f) => ({ ...f, status: novo, dataTrialFim: (novo === "trial" && !f.dataTrialFim) ? emMeses(3) : f.dataTrialFim }));
  const diasTrial = (() => {
    if (form.status !== "trial" || !form.dataTrialFim) return null;
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const fim = new Date(form.dataTrialFim); fim.setHours(0, 0, 0, 0);
    return Math.round((fim - hoje) / 86400000);
  })();
  const bloqueadoDesde = (assinaturaAtual?.status === "blocked" && assinaturaAtual?.atualizadoEm) ? new Date(assinaturaAtual.atualizadoEm) : null;
  const diasBloqueado = bloqueadoDesde ? Math.max(0, Math.floor((agora - bloqueadoDesde.getTime()) / 86400000)) : null;

  function salvar(e) {
    e.preventDefault();
    if (!form.planoId) { setErro("Selecione um plano antes de salvar."); return; }
    if (form.status === "trial" && !form.dataTrialFim) { setErro("Informe a data de fim do período de teste (Trial)."); return; }
    if (form.status === "active") {
      if (!form.dataFim) { setErro("Informe a data de vencimento."); return; }
      const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
      const venc = new Date(form.dataFim); venc.setHours(0, 0, 0, 0);
      if (venc <= hoje) { setErro("A data de vencimento deve ser maior que a data atual."); return; }
    }
    setErro("");
    definirAssinatura(lojaAtual, {
      planoId: form.planoId || null,
      status: form.status,
      // No modo Trial, o vencimento segue o fim do trial; nos demais, mantém o campo.
      dataFim: form.status === "trial" ? (form.dataTrialFim || null) : (form.dataFim || null),
      dataTrialFim: form.dataTrialFim || null,
      precoMensal: valorPlano,
      observacoes: form.observacoes || "",
    });
  }

  const travado = "cursor-not-allowed opacity-60";
  const obrigatorio = <span className="text-[#C81E4A]">*</span>;
  return (
    <form className={CARTAO} onSubmit={salvar} noValidate data-testid="gerenciar-assinatura">
      <h2 className={TITULO}>Gerenciar assinatura</h2>
      <p className={`mt-0.5 ${APOIO}`}>
        {lojaInfo ? <>Só o administrador geral vê esta parte. Empresa em foco: <b className="font-semibold text-[#012E46]">{lojaInfo.nome}</b></> : "Selecione a empresa em foco no menu lateral."}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label className="block">
          <span className={CAMPO_LABEL_CLS}>Plano</span>
          <select name="plano" value={form.planoId} onChange={(e) => setForm({ ...form, planoId: e.target.value ? Number(e.target.value) : "" })} className={CAMPO_SELECT_CLS}>
            <option value="">— Sem plano (acesso completo) —</option>
            {planos.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.precoBase != null ? ` · ${formatCurrency(p.precoBase)}/mês` : ""}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={CAMPO_LABEL_CLS}>Status</span>
          <select name="status" value={form.status} onChange={(e) => mudarStatus(e.target.value)} className={CAMPO_SELECT_CLS}>
            {Object.entries(STATUS_PT).map(([s, l]) => <option key={s} value={s}>{l}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={CAMPO_LABEL_CLS}>Valor mensal (do plano)</span>
          <input type="text" name="valor" readOnly disabled value={valorPlano != null ? formatCurrency(valorPlano) : "—"} className={`${CAMPO_INPUT_CLS} ${travado}`} />
        </label>
        <label className="block">
          <span className={CAMPO_LABEL_CLS}>Fim do trial {form.status === "trial" && obrigatorio}</span>
          <input type="date" name="trial" disabled={form.status !== "trial"} value={form.dataTrialFim || ""} onChange={(e) => setForm({ ...form, dataTrialFim: e.target.value })} className={`${CAMPO_INPUT_CLS} ${form.status !== "trial" ? travado : ""}`} />
          {diasTrial != null && (
            <span className={`mt-1 block text-[11px] font-semibold ${diasTrial < 0 ? "text-[#C81E4A]" : diasTrial <= 7 ? "text-[#F38525]" : "text-[#3F6420]"}`}>
              {diasTrial < 0 ? `Trial vencido há ${Math.abs(diasTrial)} dia(s) — acesso bloqueado` : `Faltam ${diasTrial} dia(s) para o vencimento`}
            </span>
          )}
        </label>
        <label className="block">
          <span className={CAMPO_LABEL_CLS}>Vencimento {form.status === "active" && obrigatorio}{form.status === "trial" && " (igual ao fim do trial)"}</span>
          <input type="date" name="vencimento" disabled={form.status === "trial"} value={(form.status === "trial" ? form.dataTrialFim : form.dataFim) || ""} onChange={(e) => setForm({ ...form, dataFim: e.target.value })} className={`${CAMPO_INPUT_CLS} ${form.status === "trial" ? travado : ""}`} />
        </label>
        {form.status === "blocked" && (
          <div className="grid grid-cols-2 gap-3" data-testid="bloqueio-info">
            <label className="block">
              <span className={CAMPO_LABEL_CLS}>Bloqueada em</span>
              <input type="text" readOnly disabled value={bloqueadoDesde ? bloqueadoDesde.toLocaleDateString("pt-BR") : "Ao salvar"} className={`${CAMPO_INPUT_CLS} ${travado}`} />
            </label>
            <label className="block">
              <span className={CAMPO_LABEL_CLS}>Dias bloqueada</span>
              <input type="text" readOnly disabled value={diasBloqueado != null ? `${diasBloqueado} dia(s)` : "—"} className={`${CAMPO_INPUT_CLS} ${travado}`} />
            </label>
          </div>
        )}
      </div>
      <label className="mt-3 block">
        <span className={CAMPO_LABEL_CLS}>Observação {(form.status === "overdue" || form.status === "blocked") && "(motivo do bloqueio)"}</span>
        <textarea name="observacoes" rows={2} value={form.observacoes || ""} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} placeholder="Descreva o motivo do bloqueio ou o pagamento pendente (o cliente vê na mensagem)." className={`${CAMPO_INPUT_CLS} resize-none`} />
      </label>
      {form.status === "overdue" && (
        <p className="mt-2 text-xs font-semibold text-[#F38525]">Ao salvar como "Em atraso", a empresa terá 7 dias com aviso aos usuários; depois o acesso é bloqueado automaticamente.</p>
      )}
      {erro && (
        <p role="alert" className="mt-3 flex items-center gap-2 rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-4 py-2.5 text-[13px] font-semibold text-[#C81E4A]">
          <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />{erro}
        </p>
      )}
      <div className="mt-4 flex justify-end">
        <button type="submit" className={`${BTN_PRIMARIO} w-full sm:w-auto`}>Salvar assinatura</button>
      </div>
    </form>
  );
}

// Somente administrador geral: recorrência e permanência de todas as empresas.
function ClientesAssinaturas({ assinaturas, planos, lojas }) {
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const nomeLoja = (id) => lojas.find((l) => l.id === id)?.nome || `Empresa #${id}`;
  const nomePlano = (id) => planos.find((p) => p.id === id)?.nome || "—";
  const linhas = assinaturas
    .map((a) => ({ ...a, inicio: a.dataInicio || a.atualizadoEm || null }))
    .filter((a) => !(ini && (!a.dataFim || a.dataFim < ini)) && !(fim && (!a.dataFim || a.dataFim > fim)))
    .sort((x, y) => new Date(x.inicio || 0) - new Date(y.inicio || 0));
  const ativos = linhas.filter((a) => a.status === "active" || a.status === "trial").length;
  const receita = linhas.filter((a) => a.status === "active").reduce((s, a) => s + (a.precoMensal || 0), 0);
  const tomDe = (status) => ({ active: "ok", trial: "trial", overdue: "alerta" }[status] || "erro");

  return (
    <section className={CARTAO} data-testid="clientes-assinaturas">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className={TITULO}>Recorrência e permanência dos clientes</h2>
          <p className={`mt-0.5 ${APOIO}`}>Desde quando cada empresa usa o sistema e o próximo vencimento (cobrança mensal).</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <CampoPeriodo className="contents" ini={ini} fim={fim} onIniChange={setIni} onFimChange={setFim} rotuloIni="Vencimento de" />
          {(ini || fim) && <button type="button" onClick={() => { setIni(""); setFim(""); }} className={BTN_SECUNDARIO}>Limpar</button>}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[["Clientes", linhas.length], ["Ativos ou em teste", ativos], ["Receita mensal (ativos)", formatCurrency(receita)]].map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-xl bg-[#F7F9FA] px-4 py-3"><Dado rotulo={rotulo} valor={valor} /></div>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--pp-border)]">
        <table className="w-full min-w-[680px] text-left text-[13px]">
          <thead className="bg-[#F7F9FA] text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">
            <tr>
              <th className="px-3 py-2.5">Empresa</th><th className="px-3 py-2.5">Plano</th><th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Cliente desde</th><th className="px-3 py-2.5 text-right">Valor/mês</th><th className="px-3 py-2.5">Próx. vencimento</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--pp-border)]">
            {linhas.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-[var(--pp-text-muted)]">Nenhuma assinatura no período selecionado.</td></tr>}
            {linhas.map((a) => (
              <tr key={a.id} data-testid="assinatura-linha" className="text-[var(--pp-text-body)]">
                <td className="px-3 py-2.5 font-semibold text-[var(--pp-text)]">{nomeLoja(a.lojaId)}</td>
                <td className="px-3 py-2.5">{nomePlano(a.planoId)}</td>
                <td className="px-3 py-2.5"><Selo tom={tomDe(a.status)}>{STATUS_PT[a.status] || a.status}</Selo></td>
                <td className="px-3 py-2.5">{dataBR(a.inicio)}<span className="block text-xs text-[var(--pp-text-muted)]">{permanencia(a.inicio)}</span></td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--pp-text)]">{a.precoMensal != null ? formatCurrency(a.precoMensal) : "—"}</td>
                <td className="px-3 py-2.5">{dataBR(a.dataFim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function MeuPlanoAdmin({ planoAtual, assinaturaAtual, planos = [], planoModulos = [], lojaInfo, isSuperAdmin = false, lojaAtual, definirAssinatura = async () => {}, assinaturas = [], lojas = [] }) {
  const falar = (msg) => window.open(`https://wa.me/${PLANO_WHATS}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconLicencas />}
        titulo="Meu Plano"
        descricao="Plano contratado, status da assinatura e módulos liberados para a sua empresa."
        acao={(
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_SECUNDARIO} onClick={() => falar(`Olá! Sou da empresa ${lojaInfo?.nome || ""} e preciso de suporte com o Pedido Prime.`)}>
              <MessageCircle size={15} aria-hidden="true" />Falar com suporte
            </button>
            <button type="button" className={BTN_PRIMARIO} onClick={() => falar(`Olá! Sou da empresa ${lojaInfo?.nome || ""} e quero fazer upgrade do meu plano no Pedido Prime.`)}>
              <ArrowUpCircle size={15} aria-hidden="true" />Solicitar upgrade
            </button>
          </div>
        )}
      />

      <ResumoPlano planoAtual={planoAtual} assinaturaAtual={assinaturaAtual} />
      <ModulosPlano planoAtual={planoAtual} planoModulos={planoModulos} />

      {isSuperAdmin && (
        <>
          <GerenciarAssinatura key={`${lojaAtual ?? "sem-loja"}-${assinaturaAtual?.id ?? "nova"}`}
            assinaturaAtual={assinaturaAtual} planos={planos} lojaInfo={lojaInfo} lojaAtual={lojaAtual} definirAssinatura={definirAssinatura} />
          <ClientesAssinaturas assinaturas={assinaturas} planos={planos} lojas={lojas} />
        </>
      )}
    </main>
  );
}
