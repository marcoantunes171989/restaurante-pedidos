import { useState } from "react";
import { EmptyState, PrimeButton } from "../../../Prime";
import { AcaoDaLinha, AcoesDaLinha, CampoBusca, CLASSE_LINHA, CLASSE_LISTA } from "../../../Lista.jsx";
import Confirmacao from "../../Confirmacao.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { LojaRegraVerModal, CompararVersaoModal, EditarLojaRegraModal } from "./RegraModais.jsx";
import { useFiltroLista } from "../cadastros/useFiltroLista.js";

// Minha loja: regras importadas — editar local, aviso + comparar/atualizar.
export default function LojaFiscalMinhaLoja({ importadas = [], atualizacaoDe, api }) {
  const [editar, setEditar] = useState(null);
  const [comparar, setComparar] = useState(null); // { imp, nova }
  const [excluir, setExcluir] = useState(null);
  const [ver, setVer] = useState(null);
  const f = useFiltroLista(importadas, (r) => `${r.regraNome || ""} ${r.cfopCodigo || ""} ${r.ncmCodigo || ""}`);

  if (importadas.length === 0) {
    return <EmptyState titulo="Nenhuma regra na sua loja" dica="Vá à Biblioteca Fiscal Prime e importe uma regra publicada para começar." />;
  }
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-[var(--pp-text-muted)]">Cópias desta loja. Ajuste com a orientação do contador; a Central não muda.</p>
      <CampoBusca rotulo="Buscar na minha loja" placeholder="Nome da regra, CFOP ou NCM" valor={f.busca} onMudar={f.setBusca} />
      <ul className={CLASSE_LISTA}>
        {f.visiveis.map((imp) => {
          const nova = atualizacaoDe(imp);
          const nome = imp.regraNome || "Regra importada";
          return (
            <li key={imp.id} className={CLASSE_LINHA}>
              <div className="min-w-0 flex-[1_1_18rem]">
                <p className="break-words text-sm font-medium text-[var(--pp-text)]">{nome}</p>
                <p className="text-[13px] text-[var(--pp-text-muted)]">{[`versão ${imp.versaoImportada}`, imp.customizada && "ajustada nesta loja", imp.cfopCodigo && `CFOP ${imp.cfopCodigo}`, (imp.cstIcms || imp.csosn) && `ICMS ${imp.cstIcms || imp.csosn}, ${Number(imp.icmsAliquota || 0).toFixed(2).replace(".", ",")}%`].filter(Boolean).join(" · ")}</p>
                {nova && <p className="text-[13px] font-semibold text-[#8A5200]">A Central publicou a versão {nova.versao}.</p>}
              </div>
              {nova && <PrimeButton onClick={() => setComparar({ imp, nova })} compacto>Comparar e decidir</PrimeButton>}
              <AcoesDaLinha>
                <AcaoDaLinha onClick={() => setVer({ titulo: nome, dados: imp })} aria-label={`Ver ${nome}`}>Ver</AcaoDaLinha>
                <AcaoDaLinha onClick={() => setEditar(imp)} aria-label={`Editar ${nome}`}>Editar</AcaoDaLinha>
                <AcaoDaLinha perigo onClick={() => setExcluir(imp)} aria-label={`Remover ${nome}`}>Remover</AcaoDaLinha>
              </AcoesDaLinha>
            </li>
          );
        })}
        {f.filtrados.length === 0 && <li className="px-4 py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma regra com essa busca.</li>}
      </ul>
      <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="regra(s)" />

      {ver && <LojaRegraVerModal titulo={ver.titulo} dados={ver.dados} onFechar={() => setVer(null)} />}
      {editar && <EditarLojaRegraModal imp={editar} api={api} onFechar={() => setEditar(null)} />}
      {comparar && <CompararVersaoModal imp={comparar.imp} nova={comparar.nova} api={api} onFechar={() => setComparar(null)} />}
      {excluir && (
        <Confirmacao titulo="Remover regra da loja?" mensagem={`Remover "${excluir.regraNome}" da configuração da sua loja? Isto não afeta a Central. Você pode importá-la novamente depois.`}
          confirmar="Sim, remover" onConfirmar={() => { api.excluir(excluir.id); setExcluir(null); }} onFechar={() => setExcluir(null)} />
      )}
    </div>
  );
}
