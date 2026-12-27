import { useState } from "react";
import { CircleHelp, Landmark } from "lucide-react";
import { PageHeader, PrimeButton, FilterChip } from "../../components/Prime";
import AlertasFiscais from "../../components/fiscal/AlertasFiscais";
import { useAlertasFiscais } from "../../hooks/useAlertasFiscais";
import FiscalNcmLista from "../../components/admin/fiscal/cadastros/NcmLista.jsx";
import FiscalIcmsLista from "../../components/admin/fiscal/cadastros/IcmsLista.jsx";
import { FiscalCfopLista, FiscalCestLista, FiscalTribLista } from "../../components/admin/fiscal/cadastros/ListasSimples.jsx";
import FiscalLoteView from "../../components/admin/fiscal/cadastros/LoteView.jsx";
import FiscalHistoricoView from "../../components/admin/fiscal/cadastros/HistoricoView.jsx";
import FiscalAjuda from "../../components/admin/fiscal/cadastros/AjudaFiscal.jsx";

export default function FiscalAdmin({ supabase = null, ncm = [], carregandoNcm = false, icms = [], cfop = [], pis = [], cofins = [], ipi = [], cest = [], loteLog = [], api = null, produtos = [], categoriasDb = [], lojaInfo = null, onIr = null }) {
  const [aba, setAba] = useState("ncm");
  const [ajuda, setAjuda] = useState(false);
  // Status real da SEFAZ (certificado, notas com problema) — nada de "consultar NCM/CFOP na SEFAZ": essa
  // consulta não existe (NCM é tabela da Receita, CFOP é tabela do CONFAZ). O NCM já é validado ao vivo na
  // base nacional (CampoFiscalValidado); aqui mostramos a situação real da emissão, com atalho para Emissão.
  const alertasSefaz = useAlertasFiscais({ supabase, lojaId: lojaInfo?.id ?? null, ativo: !!supabase });
  if (!api) return null;

  // Contagens de vínculo (para exibir impacto e valorizar a reutilização)
  const produtosPorNcm = (id) => produtos.filter((p) => String(p.ncmId ?? "") === String(id)).length;
  const ncmsPorIcms    = (id) => ncm.filter((n) => String(n.icmsId ?? "") === String(id)).length;
  const produtosPorIcms = (id) => {
    const ids = new Set(ncm.filter((n) => String(n.icmsId ?? "") === String(id)).map((n) => String(n.id)));
    return produtos.filter((p) => ids.has(String(p.ncmId ?? ""))).length;
  };
  const produtosPorCampo = (campo, id) => produtos.filter((p) => String(p[campo] ?? "") === String(id)).length;

  const abas = [
    { id: "ncm", label: "NCM", badge: carregandoNcm ? null : ncm.length },
    { id: "icms", label: "Regras de ICMS", badge: icms.length },
    { id: "cfop", label: "CFOP", badge: cfop.length },
    { id: "pis", label: "PIS", badge: pis.length },
    { id: "cofins", label: "COFINS", badge: cofins.length },
    { id: "ipi", label: "IPI", badge: ipi.length },
    { id: "cest", label: "CEST", badge: cest.length },
    { id: "lote", label: "Atualização em lote" },
    { id: "historico", label: "Histórico", badge: loteLog.length || null },
  ];

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<Landmark />}
        titulo="Cadastros Fiscais"
        descricao="Cadastros fiscais modulares e reutilizáveis. Configure a tributação uma vez e vincule aos produtos por NCM (Produto → NCM → Regra de ICMS)."
        indicadores={[
          { valor: carregandoNcm ? "—" : ncm.length, rotulo: ncm.length === 1 ? "NCM" : "NCMs" },
          { valor: icms.length, rotulo: "regras de ICMS" },
          { valor: produtos.filter((p) => p.ncmId).length, rotulo: "produtos vinculados", tom: "ok" },
        ]}
        acao={<PrimeButton variante="ghost" onClick={() => setAjuda(true)}><CircleHelp className="h-4 w-4" aria-hidden="true" /> Como usar</PrimeButton>}
      />

      <AlertasFiscais alertas={alertasSefaz} onIr={(destino) => onIr?.(destino)} />

      {/* Sub-navegação dos cadastros fiscais */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Cadastros fiscais">
        {abas.map((t) => (
          <FilterChip key={t.id} size="sm" selected={aba === t.id} onClick={() => setAba(t.id)}
            label={t.badge ? `${t.label} (${t.badge})` : t.label} />
        ))}
      </div>

      {aba === "ncm"    && <FiscalNcmLista ncm={ncm} carregando={carregandoNcm} icms={icms} api={api} produtos={produtos} produtosPorNcm={produtosPorNcm} />}
      {aba === "icms"   && <FiscalIcmsLista icms={icms} api={api} ncmsPorIcms={ncmsPorIcms} produtosPorIcms={produtosPorIcms} />}
      {aba === "cfop"   && <FiscalCfopLista cfop={cfop} api={api} usoDe={(id) => produtosPorCampo("cfopId", id)} />}
      {aba === "pis"    && <FiscalTribLista tipo="PIS" itens={pis} api={{ add: api.addPis, editar: api.editarPis, remover: api.removerPis }} usoDe={(id) => produtosPorCampo("pisId", id)} />}
      {aba === "cofins" && <FiscalTribLista tipo="COFINS" itens={cofins} api={{ add: api.addCofins, editar: api.editarCofins, remover: api.removerCofins }} usoDe={(id) => produtosPorCampo("cofinsId", id)} />}
      {aba === "ipi"    && <FiscalTribLista tipo="IPI" itens={ipi} api={{ add: api.addIpi, editar: api.editarIpi, remover: api.removerIpi }} usoDe={(id) => produtosPorCampo("ipiId", id)} />}
      {aba === "cest"   && <FiscalCestLista cest={cest} api={api} usoDe={(id) => produtosPorCampo("cestId", id)} />}
      {aba === "lote"   && <FiscalLoteView produtos={produtos} categoriasDb={categoriasDb} ncm={ncm} icms={icms} cfop={cfop} pis={pis} cofins={cofins} ipi={ipi} cest={cest} aplicarLote={api.aplicarLote} />}
      {aba === "historico" && <FiscalHistoricoView loteLog={loteLog} listas={{ ncm, cfop, cest, pis, cofins, ipi }} reverter={api.reverterLote} prever={api.preverReversao} />}

      {ajuda && <FiscalAjuda contexto={{ empresa: lojaInfo?.nome, ncm: ncm.length, icms: icms.length, produtos: produtos.length }} onFechar={() => setAjuda(false)} />}
    </main>
  );
}
