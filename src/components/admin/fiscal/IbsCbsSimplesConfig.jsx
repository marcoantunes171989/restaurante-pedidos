// Parâmetros do IBS/CBS por loja: Simples (CRT 1), excesso de sublimite (CRT 2) e regime normal (CRT 3). Desligado por padrão; os códigos e as alíquotas vêm do contador.
import CampoSimNao from "../CampoSimNao";
import { useState } from "react";
import { ATIVIDADES_SN, aliquotaDesatualizada, normalizarIbsCbsSn, pendenciasIbsCbsSn } from "../../../lib/fiscal/ibsCbsSimples";
import { aliquotasIbsCbs } from "../../../lib/fiscal/ibsCbsRegular";
import { salvarIbsCbsSn } from "../../../lib/fiscal/fiscalApi";
import { CAMPO_INPUT_CLS as CLASSE_CAMPO,
  CAMPO_LABEL_CLS as CLASSE_ROTULO,
  CAMPO_SELECT_CLS as CLASSE_SELECT, PrimeButton } from "../../Prime";

const soNumeros = (v, n) => v.replace(/\D/g, "").slice(0, n);
const percentual = (v) => v.replace(",", ".").replace(/[^0-9.]/g, "").slice(0, 8);

/** Regimes em que não há o que preencher aqui: explica em vez de esconder. */
export function IbsCbsOutroRegime({ crt }) {
  const texto = { 4: "Sua loja está cadastrada como MEI (CRT 4). Pela Nota Técnica 2026.005, o MEI não informa IBS e CBS na NF-e e na NFC-e. Não há nada para preencher aqui. Se a loja não for MEI, corrija o regime em Dados da Empresa." }[crt];
  if (!texto) return null;
  return (
    <section aria-labelledby="emissao-ibscbs-regime" data-testid="ibscbs-outro-regime">
      <h2 id="emissao-ibscbs-regime" className="text-lg font-semibold text-[#012E46]">IBS/CBS (Reforma Tributária)</h2>
      <p className="mt-1 text-sm text-[var(--pp-text-body)]">{texto}</p>
    </section>
  );
}

const TEXTOS = {
  1: { titulo: "IBS/CBS do Simples Nacional", sobre: "Para empresa do Simples (CRT 1) sem regime regular de IBS/CBS." },
  2: { titulo: "IBS/CBS do Simples com excesso de sublimite", sobre: "Para empresa do Simples com excesso de sublimite (CRT 2). O sistema calcula o IBS pela alíquota oficial; a CBS é a do Simples, com a alíquota do contador." },
  3: { titulo: "IBS/CBS do regime normal", sobre: "Para empresa do regime normal (CRT 3). O sistema calcula o IBS e a CBS pelas alíquotas oficiais e pela redução do cClassTrib." },
};
const pct = (n) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%`;

/** Alíquotas oficiais do ano, só para conferência. */
function AliquotasOficiais({ crt }) {
  const a = aliquotasIbsCbs();
  if (!a) return <p role="alert" className="text-xs font-semibold text-[#8A5200]">As alíquotas oficiais deste ano ainda não estão no sistema. Fale com o suporte antes de emitir.</p>;
  return <p data-testid="ibscbs-oficiais" className="text-xs text-[var(--pp-text-muted)]">Alíquotas oficiais deste ano: IBS estadual {pct(a.ibsUF)}, IBS municipal {pct(a.ibsMun)}{crt === "3" ? ` e CBS ${pct(a.cbs)}` : ""}. {a.cobranca ? "Os tributos já fazem parte do preço do cardápio: o cliente paga o mesmo valor." : "Até 28/02/2027 saem na nota só como informação, sem mudar valores."}</p>;
}

export default function IbsCbsSimplesConfig({ crt = "1", supabase, lojaId, config, onSalvo }) {
  const [x, setX] = useState(() => normalizarIbsCbsSn(config));
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState(null);
  const muda = (k, v) => setX((a) => ({ ...a, [k]: v }));
  const faltam = pendenciasIbsCbsSn(x, crt);
  const doSimples = crt !== "3";

  async function salvar(ev) {
    ev.preventDefault();
    if (x.ativo && faltam.length) { setMsg({ ok: false, texto: `Para ligar, preencha: ${faltam.join(", ")}.` }); return; }
    setSalvando(true);
    try {
      await salvarIbsCbsSn(supabase, lojaId, x);
      setMsg({ ok: true, texto: "Salvo." });
      await onSalvo?.();
    } catch (e) {
      setMsg({ ok: false, texto: e?.code === "MIGRACAO_PENDENTE" ? "Este recurso ainda não está instalado no banco (migration 205)." : e?.message || "Não foi possível salvar." });
    } finally { setSalvando(false); }
  }

  const entrada = (id, k, titulo, filtro, extra = {}) => (
    <div>
      <label htmlFor={id} className={CLASSE_ROTULO}>{titulo}</label>
      <input id={id} value={x[k]} onChange={(e) => muda(k, filtro(e.target.value))} className={CLASSE_CAMPO} inputMode="decimal" {...extra} />
    </div>
  );

  return (
    <section aria-labelledby="emissao-ibscbs" data-testid="ibscbs-simples">
      <h2 id="emissao-ibscbs" className="text-lg font-semibold text-[#012E46]">{TEXTOS[crt].titulo}</h2>
      <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">
        {TEXTOS[crt].sobre} Preencha com o contador: o sistema não escolhe os códigos.
        {doSimples ? " Ligado, as notas de homologação já levam os campos; as de produção, só a partir da data de início." : " No regime normal o destaque já é obrigatório: ligado, todas as notas levam os campos."}
      </p>
      <form onSubmit={salvar} className="mt-3 space-y-3">
        <CampoSimNao rotulo="Enviar IBS/CBS nas notas desta loja?" valor={x.ativo} onChange={(v) => muda("ativo", v)} testid="ibscbs-ativo" />
        <div className="grid gap-3 sm:grid-cols-3">
          {doSimples && <div>
            <label htmlFor="ibscbs-inicio" className={CLASSE_ROTULO}>Início em produção</label>
            <input id="ibscbs-inicio" type="date" value={x.inicio} onChange={(e) => muda("inicio", e.target.value)} className={CLASSE_CAMPO} />
          </div>}
          {entrada("ibscbs-cst", "cst", "CST IBS/CBS (3 números)", (v) => soNumeros(v, 3))}
          {entrada("ibscbs-class", "cClassTrib", "cClassTrib (6 números)", (v) => soNumeros(v, 6))}
          {doSimples && <div className="sm:col-span-3">
            <label htmlFor="ibscbs-ativ" className={CLASSE_ROTULO}>Atividade no Simples (cAtivSN)</label>
            <select id="ibscbs-ativ" value={x.cAtivSN} onChange={(e) => muda("cAtivSN", e.target.value)} className={CLASSE_SELECT}>
              <option value="">Escolha com o contador</option>
              {ATIVIDADES_SN.map(([v, r]) => <option key={v} value={v}>{v} — {r}</option>)}
            </select>
          </div>}
          {crt === "1" && entrada("ibscbs-pibs", "pIBSSN", "Alíquota efetiva do IBS (%)", percentual)}
          {doSimples && entrada("ibscbs-pcbs", "pCBSSN", "Alíquota efetiva da CBS (%)", percentual)}
          {doSimples && <div>
            <label htmlFor="ibscbs-mes" className={CLASSE_ROTULO}>Mês destas alíquotas</label>
            <input id="ibscbs-mes" type="month" value={x.mesAliquota} onChange={(e) => muda("mesAliquota", e.target.value)} className={CLASSE_CAMPO} />
          </div>}
        </div>
        {crt !== "1" && <AliquotasOficiais crt={crt} />}
        {doSimples && x.ativo && aliquotaDesatualizada(x) && (
          <p role="alert" className="text-xs font-semibold text-[#8A5200]">Estas alíquotas não são deste mês. Confirme os valores com o contador e atualize o mês.</p>
        )}
        <p className="text-xs text-[var(--pp-text-muted)]">
          {doSimples ? "A alíquota efetiva muda com a receita dos últimos 12 meses: revise todo mês. CST, cClassTrib e atividade informados no produto valem sobre estes." : "CST e cClassTrib informados no produto valem sobre estes. Comida preparada e bebida revendida costumam ter códigos diferentes: confirme com o contador."}
        </p>
        <PrimeButton type="submit" carregando={salvando}>{salvando ? "Salvando…" : "Salvar IBS/CBS"}</PrimeButton>
      </form>
      {msg && <p role="status" className={`mt-2 text-[13px] font-semibold ${msg.ok ? "text-[var(--pp-success)]" : "text-[var(--pp-danger)]"}`}>{msg.texto}</p>}
    </section>
  );
}
