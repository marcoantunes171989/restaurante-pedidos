import { lazy, Suspense, useState } from "react";
import { PageHeader, FilterChip, CAMPO_INPUT_CLS, CAMPO_LABEL_CLS } from "../../components/Prime";
import { IconConfig } from "../../components/PrimeIcons";
import ParametrosCaixa from "../../components/admin/ParametrosCaixa";
import CampoSimNao from "../../components/admin/CampoSimNao";
import ControleFinanceiroCaixa from "../../components/admin/ControleFinanceiroCaixa";
import ImpressaoQzTray from "../../components/admin/ImpressaoQzTray";
import MetaFaturamento from "../../components/admin/MetaFaturamento";
import TurnosDoDia from "../../components/admin/TurnosDoDia";
import RegraDoFornecedor from "../../components/admin/RegraDoFornecedor";
import ParametroQrLogin from "../../components/admin/ParametroQrLogin";
import { GrupoConfig, LinhaConfig } from "../../components/admin/LayoutConfig";
import { ehAdministrador } from "../../lib/telasExternasFiscais.js";
import { CarregandoTexto } from "../../components/Estados.jsx";

const AtalhosCaixaAdmin = lazy(() => import("./AtalhosCaixaAdmin"));

// ════════════════════════════════════════════════════════════
//  Admin — Parâmetros (abas Geral e Financeiro)
//  Geral: grupos "Operação do caixa", "Valores da venda", "Metas" e, só para administrador, o passo a
//  passo do QZ Tray. Financeiro: atalhos do caixa.
//  Saiu do App.jsx; recebe o cliente `supabase` por prop (só os parâmetros do caixa usam).
// ════════════════════════════════════════════════════════════

// ── Taxa de serviço — parametrização por empresa ──
// TODO: mover para coluna própria em `tab_lojas` (JSONB) quando existir
// migration para isso; por ora, persistida localmente por empresa (mesmo
// padrão dos favoritos), sem exigir alteração de banco.
const TAXA_SERVICO_DEFAULT = { enabled: true, percent: 10, chargingRule: "opcional", partialStrategy: "proporcional_itens" };
function lerConfigTaxaServico(lojaId) {
  try { return { ...TAXA_SERVICO_DEFAULT, ...JSON.parse(localStorage.getItem(`pedidoPrime:taxaServico:${lojaId || "geral"}`) || "{}") }; }
  catch { return TAXA_SERVICO_DEFAULT; }
}
function salvarConfigTaxaServico(lojaId, cfg) {
  try { localStorage.setItem(`pedidoPrime:taxaServico:${lojaId || "geral"}`, JSON.stringify(cfg)); } catch { /* sem localStorage (modo privado) */ }
}

// Taxa de serviço guardada neste navegador: só aparece quando a empresa ainda não tem parâmetros no banco.
function TaxaServicoLocal({ lojaId }) {
  const [taxaCfg, setTaxaCfg] = useState(() => lerConfigTaxaServico(lojaId));
  function atualizarTaxa(patch) {
    setTaxaCfg((cur) => { const novo = { ...cur, ...patch }; salvarConfigTaxaServico(lojaId, novo); return novo; });
  }
  return (
    <GrupoConfig titulo="Valores da venda">
      <LinhaConfig titulo="Taxa de serviço" descricao="Como a taxa é sugerida no caixa e aplicada no fechamento.">
      <CampoSimNao rotulo="Cobrar taxa de serviço?" valor={taxaCfg.enabled} onChange={(v) => atualizarTaxa({ enabled: v })} />
      <label className="block max-w-60">
        <span className={CAMPO_LABEL_CLS}>Percentual da taxa (%)</span>
        <input type="number" min="0" max="100" step="1" value={taxaCfg.percent}
          onChange={(e) => atualizarTaxa({ percent: Math.max(0, Number(e.target.value) || 0) })}
          className={CAMPO_INPUT_CLS} />
      </label>
      <div>
        <span className={CAMPO_LABEL_CLS}>Regra de cobrança</span>
        <div className="flex flex-wrap gap-2">
          {[["fixa", "Fixa"], ["opcional", "Opcional"], ["nao_cobrar", "Não cobrar"]].map(([id, label]) => (
            <FilterChip key={id} size="sm" selected={taxaCfg.chargingRule === id} label={label} onClick={() => atualizarTaxa({ chargingRule: id })} />
          ))}
        </div>
      </div>
      <div>
        <span className={CAMPO_LABEL_CLS}>Estratégia no pagamento parcial</span>
        <div className="flex flex-wrap gap-2">
          {[["proporcional_itens", "Proporcional aos itens"], ["proporcional_valor", "Proporcional ao valor"], ["manual", "Manual"], ["nao_ratear", "Não ratear"]].map(([id, label]) => (
            <FilterChip key={id} size="sm" selected={taxaCfg.partialStrategy === id} label={label} onClick={() => atualizarTaxa({ partialStrategy: id })} />
          ))}
        </div>
      </div>
      </LinhaConfig>
    </GrupoConfig>
  );
}

// A aba "Atalhos do caixa" vem da barra da Central de Configurações (ver centralConfiguracoes.js).
export default function ConfiguracoesAdmin({ lojaInfo, currentUser = null, supabase = null, atalhos = false, caixaPolitica = null, pdvsCaixa = [], caixaAberto = null, salvarPoliticaCaixa = null, avisarCaixa = () => {} }) {
  if (atalhos) {
    return (
      <main>
        <Suspense fallback={<CarregandoTexto />}>
          <AtalhosCaixaAdmin lojaInfo={lojaInfo} />
        </Suspense>
      </main>
    );
  }
  const financeiro = salvarPoliticaCaixa && lojaInfo?.id != null ? (
    <ControleFinanceiroCaixa politica={caixaPolitica} pdvs={pdvsCaixa} caixaAberto={caixaAberto} lojaId={lojaInfo.id}
      onSalvar={salvarPoliticaCaixa} podeEditar={ehAdministrador(currentUser)} avisar={avisarCaixa} />
  ) : null;
  return (
    <main className="w-full max-w-5xl space-y-6">
      <PageHeader
        icone={<IconConfig />}
        titulo="Parâmetros"
        descricao="Como o caixa funciona, quanto pode ser cobrado, a meta de faturamento e como imprimir."
      />
      <ParametrosCaixa key={lojaInfo?.id ?? "sem-loja"} supabase={supabase} lojaId={lojaInfo?.id ?? null}
        financeiro={financeiro} semBanco={<TaxaServicoLocal lojaId={lojaInfo?.id} />} />
      <RegraDoFornecedor key={`fornecedor-${lojaInfo?.id ?? "sem-loja"}`} lojaId={lojaInfo?.id ?? null} />
      <MetaFaturamento key={`meta-${lojaInfo?.id ?? "sem-loja"}`} supabase={supabase} lojaId={lojaInfo?.id ?? null}
        podeEditar={ehAdministrador(currentUser)} />
      <TurnosDoDia key={`turnos-${lojaInfo?.id ?? "sem-loja"}`} supabase={supabase} lojaId={lojaInfo?.id ?? null}
        podeEditar={ehAdministrador(currentUser)} />
      <ParametroQrLogin key={`qr-${lojaInfo?.id ?? "sem-loja"}`} supabase={supabase} lojaId={lojaInfo?.id ?? null}
        podeEditar={ehAdministrador(currentUser)} />
      {ehAdministrador(currentUser) && (
        <GrupoConfig titulo="Impressão automática (QZ Tray)">
          <ImpressaoQzTray />
        </GrupoConfig>
      )}
    </main>
  );
}
