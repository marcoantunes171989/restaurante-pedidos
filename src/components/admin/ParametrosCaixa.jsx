import { useEffect, useState } from "react";
import { PrimeButton, CAMPO_INPUT_CLS, CAMPO_LABEL_CLS } from "../Prime";
import {
  TETO_PERCENTUAL, buscarParametrosCaixa, configDoFormulario, formularioDosParametros, mensagemDeRecusaDoCaixa, salvarParametrosCaixa,
} from "../../lib/parametrosCaixa";
import { lerConfigTaxaServico } from "../../pages/pdv/pdvHelpers";
import AuditoriaMesmaPessoa from "./AuditoriaMesmaPessoa";
import ExigirPinSupervisor from "./ExigirPinSupervisor";
import RegrasDaTesouraria from "./RegrasDaTesouraria";
import ImpressaoComprovante from "./ImpressaoComprovante";
import { GrupoConfig, LinhaConfig } from "./LayoutConfig";
import { CarregandoTexto } from "../Estados.jsx";

// ════════════════════════════════════════════════════════════
//  Parâmetros › Parâmetros do caixa — por empresa, gravados no banco (migration 218).
//  Taxa de serviço e limites de desconto e acréscimo manual. O servidor confere tudo no fechamento.
// ════════════════════════════════════════════════════════════
const CAMPO = CAMPO_INPUT_CLS;
const ROTULO = CAMPO_LABEL_CLS;
const SIM_NAO = [["sim", "Sim"], ["nao", "Não"]];
const REGRAS =[["fixa", "Fixa"], ["opcional", "Opcional"], ["nao_cobrar", "Não cobrar"]];
const PARCIAL = [["proporcional_itens", "Proporcional aos itens"], ["proporcional_valor", "Proporcional ao valor"], ["manual", "Manual"], ["nao_ratear", "Não ratear"]];
const pct = String(TETO_PERCENTUAL).replace(".", ",");

function Escolha({ rotulo, opcoes, valor, onEscolher }) {
  return (
    <div role="group" aria-label={rotulo}>
      <span className={ROTULO}>{rotulo}</span>
      <div className="flex flex-wrap gap-2">
        {opcoes.map(([id, texto]) => (
          <button key={id} type="button" aria-pressed={valor === id} onClick={() => onEscolher(id)}
            className={`min-h-11 min-w-[7rem] flex-1 rounded-xl border px-3 text-center text-sm font-semibold ${valor === id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>{texto}</button>
        ))}
      </div>
    </div>
  );
}

function Limite({ nome, form, campoPct, campoValor, mudar }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className={ROTULO}>{nome} máximo em percentual (%)</span>
        <input className={CAMPO} inputMode="decimal" value={form[campoPct]} onChange={(e) => mudar({ [campoPct]: e.target.value })} placeholder={`até ${pct}`} data-testid={`param-${campoPct}`} />
      </label>
      <label className="block">
        <span className={ROTULO}>{nome} máximo em reais (R$)</span>
        <input className={CAMPO} inputMode="decimal" value={form[campoValor]} onChange={(e) => mudar({ [campoValor]: e.target.value })} placeholder="sem limite em reais" data-testid={`param-${campoValor}`} />
      </label>
    </div>
  );
}

/**
 * `semBanco`: o que mostrar quando o banco ainda não tem os parâmetros (migration 218 não rodada).
 * `financeiro`: linha do controle financeiro, que abre o grupo "Operação do caixa" em qualquer situação.
 */
export default function ParametrosCaixa({ supabase, lojaId, semBanco = null, financeiro = null }) {
  const [estado, setEstado] = useState({ fase: "carregando" });
  const [form, setForm] = useState(() => formularioDosParametros());
  const [gravado, setGravado] = useState(null); // último formulário do banco, para saber se há alteração
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    if (lojaId == null) return undefined;
    let ativo = true;
    buscarParametrosCaixa(supabase, lojaId)
      .then((p) => {
        if (!ativo) return;
        if (!p) { setEstado({ fase: "sem-banco" }); return; }
        // Primeira vez: começa com a taxa que este aparelho já usava, para a empresa só confirmar.
        const inicial = formularioDosParametros(p.definido ? p : { ...p, taxaServico: lerConfigTaxaServico(lojaId) });
        setForm(inicial);
        setGravado(inicial);
        setEstado({ fase: "pronto", definido: !!p.definido });
      })
      .catch((e) => { if (ativo) setEstado({ fase: "erro", texto: mensagemDeRecusaDoCaixa(e) || "Não foi possível carregar os parâmetros." }); });
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  const mudar = (patch) => { setForm((f) => ({ ...f, ...patch })); setAviso(null); };

  async function salvar(e) {
    e.preventDefault();
    const r = configDoFormulario(form);
    if (!r.ok) { setAviso({ tipo: "erro", texto: r.erro }); return; }
    setSalvando(true);
    try {
      const salvo = await salvarParametrosCaixa(supabase, lojaId, r.config);
      const novo = formularioDosParametros(salvo);
      setForm(novo);
      setGravado(novo);
      setEstado({ fase: "pronto", definido: true });
      setAviso({ tipo: "ok", texto: "Parâmetros salvos. Valem para todos os caixas desta empresa." });
    } catch (err) {
      setAviso({ tipo: "erro", texto: mensagemDeRecusaDoCaixa(err) || "Não foi possível salvar. Tente novamente." });
    } finally {
      setSalvando(false);
    }
  }

  const comFinanceiro = (conteudo) => (financeiro
    ? <div className="space-y-5"><GrupoConfig titulo="Operação do caixa">{financeiro}</GrupoConfig>{conteudo}</div>
    : conteudo);
  if (lojaId == null) return comFinanceiro(<p className="rounded-xl border border-[var(--pp-border)] bg-white p-4 text-sm text-[var(--pp-text-body)]">Selecione uma empresa para configurar o caixa.</p>);
  if (estado.fase === "carregando") return comFinanceiro(<CarregandoTexto rotulo="Carregando parâmetros…" />);
  if (estado.fase === "erro") return comFinanceiro(<p role="alert" className="rounded-xl border border-[#C81E4A]/30 bg-[#C81E4A]/10 p-4 text-sm text-[#A0173B]">{estado.texto}</p>);
  if (estado.fase === "sem-banco") return comFinanceiro(semBanco);

  const alterado = JSON.stringify(form) !== JSON.stringify(gravado);
  const descartar = () => { setForm(gravado); setAviso(null); };

  return (
    <div className="space-y-5">
      <GrupoConfig titulo="Operação do caixa">
        {financeiro}
        <ExigirPinSupervisor supabase={supabase} lojaId={lojaId} />
        <AuditoriaMesmaPessoa supabase={supabase} lojaId={lojaId} />
        <RegrasDaTesouraria supabase={supabase} lojaId={lojaId} />
        <ImpressaoComprovante supabase={supabase} lojaId={lojaId} />
      </GrupoConfig>
      <form onSubmit={salvar} className="space-y-3" data-testid="parametros-caixa">
        {!estado.definido && (
          <p className="rounded-xl border border-[#F38525]/40 bg-[#F38525]/10 p-3 text-sm text-[#012E46]">Esta empresa ainda não definiu os parâmetros. Confira e salve.</p>
        )}
        <GrupoConfig titulo="Valores da venda">
          <LinhaConfig titulo="Taxa de serviço" descricao="Aplicada no fechamento de contas de consumo no local. Retirada e entrega externas não têm taxa.">
            <Escolha rotulo="Cobrar taxa de serviço?" opcoes={SIM_NAO} valor={form.taxaAtiva ? "sim" : "nao"} onEscolher={(v) => mudar({ taxaAtiva: v === "sim" })} />
            <div className={`space-y-3 ${form.taxaAtiva ? "" : "pointer-events-none opacity-50"}`} aria-disabled={!form.taxaAtiva} data-testid="taxa-detalhes">
              <label className="block max-w-40">
                <span className={ROTULO}>Percentual da taxa (%)</span>
                <input className={CAMPO} inputMode="decimal" disabled={!form.taxaAtiva} value={form.taxaPercentual} onChange={(e) => mudar({ taxaPercentual: e.target.value })} data-testid="param-taxa" />
              </label>
              <Escolha rotulo="Regra de cobrança" opcoes={REGRAS} valor={form.taxaRegra} onEscolher={(v) => mudar({ taxaRegra: v })} />
              <Escolha rotulo="Estratégia no pagamento parcial" opcoes={PARCIAL} valor={form.taxaParcial} onEscolher={(v) => mudar({ taxaParcial: v })} />
            </div>
          </LinhaConfig>
          <LinhaConfig titulo="Limite de desconto" descricao={`Vale para o desconto manual do caixa, sobre a soma dos itens. Preenchendo percentual e reais, vale o menor. Nunca passa de ${pct}%, e a venda não pode ficar zerada.`}>
            <Limite nome="Desconto" form={form} campoPct="descontoPercentual" campoValor="descontoValor" mudar={mudar} />
          </LinhaConfig>
          <LinhaConfig titulo="Limite de acréscimo" descricao={`Vale para o acréscimo manual do caixa, sobre a soma dos itens. Preenchendo percentual e reais, vale o menor. Nunca passa de ${pct}%.`}>
            <Limite nome="Acréscimo" form={form} campoPct="acrescimoPercentual" campoValor="acrescimoValor" mudar={mudar} />
          </LinhaConfig>
        </GrupoConfig>
        {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${aviso.tipo === "erro" ? "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]" : "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]"}`}>{aviso.texto}</p>}
        <div className={`flex flex-wrap items-center justify-end gap-3 ${alterado ? "sticky bottom-3 z-10 rounded-xl border border-[var(--pp-border)] bg-white p-3 shadow-[0_6px_20px_rgba(1,46,70,0.12)]" : ""}`} data-testid="barra-salvar">
          {alterado && (
            <>
              <span className="mr-auto text-[13px] font-semibold text-[var(--pp-text-body)]">Alterações não salvas</span>
              <PrimeButton onClick={descartar} disabled={salvando} variante="ghost">Descartar</PrimeButton>
            </>
          )}
          <PrimeButton type="submit" disabled={salvando || (!alterado && estado.definido)}>{salvando ? "Salvando…" : "Salvar parâmetros"}</PrimeButton>
        </div>
      </form>
    </div>
  );
}
