import { useState } from "react";
import { Receipt } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { PageHeader, FilterChip } from "../../components/Prime";
import AlertasFiscais from "../../components/fiscal/AlertasFiscais";
import { useAlertasFiscais } from "../../hooks/useAlertasFiscais";
import LojaFiscalBiblioteca from "../../components/admin/fiscal/tributacao/BibliotecaRegras.jsx";
import LojaFiscalMinhaLoja from "../../components/admin/fiscal/tributacao/MinhaLoja.jsx";
import LojaFiscalSugestoes from "../../components/admin/fiscal/tributacao/SugestoesSegmento.jsx";
import LojaFiscalProdutos from "../../components/admin/fiscal/tributacao/ProdutosTributacao.jsx";

// ════════════════════════════════════════════════════════════
//  CONFIGURAÇÃO FISCAL DA LOJA (migration 087) — importa da Central,
//  edita localmente e recebe aviso de nova versão (nunca automático).
// ════════════════════════════════════════════════════════════
export default function LojaFiscalConfig({ importadas = [], regras = [], versoes = [], api = null, templates = [], templateRegras = [], produtos = [], ctxFiscal = {}, emitenteFiscalApi = null, lojaInfo = null, abaInicial = null, onIrTela = null }) {
  // "produtos:pendentes" = vindo do assistente: abre a aba Produtos já filtrada nos que faltam regra fiscal.
  const [aba, setAba] = useState(abaInicial === "produtos:pendentes" ? "produtos" : (abaInicial || "minha"));
  const publicadaDe = (regraId) => versoes.find((v) => v.regraId === regraId && v.status === "publicada") || null;
  const publicadas = regras.filter((r) => r.status === "publicada");
  const importadaDe = (regraId) => importadas.find((i) => i.regraGlobalId === regraId) || null;
  // Atualização disponível: a Central publicou versão > a última avaliada pela loja.
  const atualizacaoDe = (imp) => {
    const pub = publicadaDe(imp.regraGlobalId);
    if (!pub) return null;
    const checada = imp.ultimaVersaoChecada ?? imp.versaoImportada ?? 0;
    return pub.versao > checada ? pub : null;
  };
  const pendentes = importadas.filter((i) => atualizacaoDe(i)).length;

  const abas = [
    { id: "minha", label: "Minha loja", badge: importadas.length || null },
    { id: "produtos", label: "Produtos", badge: produtos.filter((p) => p.lojaFiscalRegraId).length || null },
    { id: "sugestoes", label: "Sugestões por segmento", badge: templates.filter((t) => t.ativo !== false).length || null },
    { id: "biblioteca", label: "Biblioteca Fiscal Prime", badge: publicadas.length || null },
  ];

  // E9 parte 2: alertas fiscais da loja no topo da Tributação.
  const alertasFiscaisLoja = useAlertasFiscais({ supabase, lojaId: lojaInfo?.id ?? null, ativo: !!emitenteFiscalApi });

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<Receipt />}
        titulo="Tributação"
        descricao={`Regras fiscais da ${lojaInfo?.nome || "sua loja"}: importe as regras publicadas pela Central Fiscal Prime e vincule aos produtos. O que você ajusta aqui é local — nunca altera a Central nem outra loja.`}
        indicadores={[
          { valor: importadas.length, rotulo: "regras na loja" },
          { valor: importadas.filter((i) => i.customizada).length, rotulo: "customizadas" },
          { valor: pendentes, rotulo: "atualizações disponíveis", tom: pendentes ? "alerta" : "ok" },
        ]}
      />

      <AlertasFiscais alertas={alertasFiscaisLoja} onIr={(destino) => {
        const tela = { notas: "notas-fiscais", emissao: "emissao-fiscal", ibpt: "tributos-ibpt" }[destino];
        if (tela && onIrTela) onIrTela(tela); else setAba(destino);
      }} />

      {pendentes > 0 && aba !== "minha" && (
        <button onClick={() => setAba("minha")} className="w-full rounded-2xl border border-[rgba(243, 133, 37,0.35)] bg-[rgba(243, 133, 37,0.08)] px-4 py-3 text-left text-[13px] font-semibold text-[#F38525]">
          {pendentes} atualização(ões) fiscal(is) disponível(is) — revise em “Minha loja”.
        </button>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Seções da Tributação">
        {abas.map((t) => (
          <FilterChip key={t.id} size="sm" selected={aba === t.id} onClick={() => setAba(t.id)}
            label={t.badge ? `${t.label} (${t.badge})` : t.label} />
        ))}
      </div>

      {aba === "minha" && <LojaFiscalMinhaLoja importadas={importadas} atualizacaoDe={atualizacaoDe} api={api} />}
      {aba === "produtos" && <LojaFiscalProdutos produtos={produtos} importadas={importadas} ctxFiscal={ctxFiscal} api={api} soPendentesInicial={abaInicial === "produtos:pendentes"} />}
      {aba === "sugestoes" && <LojaFiscalSugestoes templates={templates} templateRegras={templateRegras} regras={regras} publicadaDe={publicadaDe} importadaDe={importadaDe} api={api} lojaId={lojaInfo?.id} />}
      {aba === "biblioteca" && <LojaFiscalBiblioteca publicadas={publicadas} publicadaDe={publicadaDe} importadaDe={importadaDe} api={api} />}
    </main>
  );
}
