import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { PageHeader } from "../../components/Prime";
import { AcaoDaLinha, FiltroContado } from "../../components/Lista.jsx";
import AlertasFiscais from "../../components/fiscal/AlertasFiscais";
import { useAlertasFiscais } from "../../hooks/useAlertasFiscais";
import { focoDasNotas } from "../../lib/fiscal/painelFiscal";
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
    { id: "sugestoes", label: "Sugestões", badge: templates.filter((t) => t.ativo !== false).length || null },
    { id: "biblioteca", label: "Biblioteca", badge: publicadas.length || null },
  ];

  // E9 parte 2: alertas fiscais da loja no topo da Tributação.
  const alertasFiscaisLoja = useAlertasFiscais({ supabase, lojaId: lojaInfo?.id ?? null, ativo: !!emitenteFiscalApi });

  return (
    <main className="space-y-5">
      <PageHeader
        titulo="Tributação"
        descricao={`Regras fiscais da ${lojaInfo?.nome || "sua loja"}: importe as regras publicadas pela Central Fiscal Prime e vincule aos produtos. O que você ajusta aqui vale só para esta loja.`}
      />

      <AlertasFiscais alertas={alertasFiscaisLoja} onIr={(destino, alerta) => {
        const tela = { notas: "notas-fiscais", emissao: "emissao-fiscal", ibpt: "tributos-ibpt" }[destino];
        if (tela && onIrTela) onIrTela(tela, focoDasNotas(alerta)); else setAba(destino);
      }} />

      {pendentes > 0 && aba !== "minha" && (
        <div className="flex flex-wrap items-center gap-x-3">
          <p className="text-sm font-semibold text-[#8A5200]">{pendentes === 1 ? "1 regra tem versão nova." : `${pendentes} regras têm versão nova.`}</p>
          <AcaoDaLinha onClick={() => setAba("minha")}>Revisar em Minha loja</AcaoDaLinha>
        </div>
      )}

      <FiltroContado rotulo="Seções da Tributação" valor={aba} onMudar={setAba} opcoes={abas.map((t) => [t.id, t.label, t.badge])} />

      {aba === "minha" && <LojaFiscalMinhaLoja importadas={importadas} atualizacaoDe={atualizacaoDe} api={api} />}
      {aba === "produtos" && <LojaFiscalProdutos produtos={produtos} importadas={importadas} ctxFiscal={ctxFiscal} api={api} soPendentesInicial={abaInicial === "produtos:pendentes"} />}
      {aba === "sugestoes" && <LojaFiscalSugestoes templates={templates} templateRegras={templateRegras} regras={regras} publicadaDe={publicadaDe} importadaDe={importadaDe} api={api} lojaId={lojaInfo?.id} />}
      {aba === "biblioteca" && <LojaFiscalBiblioteca publicadas={publicadas} publicadaDe={publicadaDe} importadaDe={importadaDe} api={api} />}
    </main>
  );
}
