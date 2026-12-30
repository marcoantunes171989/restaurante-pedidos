import { useState } from "react";
import { EmptyState, PrimeButton } from "../../../Prime";
import { AcaoDaLinha, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../../Lista.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { LojaRegraVerModal } from "./RegraModais.jsx";
import { useFiltroLista } from "../cadastros/useFiltroLista.js";

// Biblioteca: regras publicadas da Central → Visualizar / Importar.
export default function LojaFiscalBiblioteca({ publicadas = [], publicadaDe, importadaDe, api }) {
  const [ver, setVer] = useState(null); // versão a visualizar
  const f = useFiltroLista(publicadas, (r) => `${r.nome} ${r.segmento || ""} ${r.regime || ""}`);
  async function importar(regra) {
    const pub = publicadaDe(regra.id); if (!pub || !api) return;
    await api.importar({ regraGlobalId: regra.id, regraNome: regra.nome, versao: pub.versao, snapshot: pub });
  }
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-[var(--pp-text-muted)]">Regras publicadas pela Central. Importar cria uma cópia editável para a sua loja.</p>
      <CampoBusca rotulo="Buscar regra publicada" placeholder="Nome, segmento ou regime" valor={f.busca} onMudar={f.setBusca} />
      {f.filtrados.length === 0 ? (
        <EmptyState titulo={f.busca ? "Nenhuma regra com essa busca" : "Nenhuma regra publicada"} dica={f.busca ? "Tente outro nome." : "A Central Fiscal ainda não publicou regras para importar."} />
      ) : (
        <><ul className={CLASSE_LISTA}>
          {f.visiveis.map((r) => {
            const pub = publicadaDe(r.id); const imp = importadaDe(r.id);
            return (
              <li key={r.id} className={CLASSE_LINHA}>
                <div className="min-w-0 flex-[1_1_18rem]">
                  <p className="break-words text-sm font-medium text-[var(--pp-text)]">{r.nome}</p>
                  <p className="text-[13px] text-[var(--pp-text-muted)]">{[r.segmento, r.regime, pub && `versão ${pub.versao}`, pub?.fonte].filter(Boolean).join(" · ")}</p>
                </div>
                {imp && <Situacao tom="ok">Importada, versão {imp.versaoImportada}</Situacao>}
                <AcaoDaLinha className="max-sm:-ml-2.5" onClick={() => setVer({ titulo: `${r.nome}, versão ${pub?.versao}`, dados: pub })} aria-label={`Ver ${r.nome}`}>Ver</AcaoDaLinha>
                <PrimeButton onClick={() => importar(r)} variante="ghost" compacto aria-label={`${imp ? "Importar de novo" : "Importar"} ${r.nome}`}>{imp ? "Importar de novo" : "Importar"}</PrimeButton>
              </li>
            );
          })}
        </ul>
          <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="regra(s)" /></>
      )}
      {ver && <LojaRegraVerModal titulo={ver.titulo} dados={ver.dados} onFechar={() => setVer(null)} />}
    </div>
  );
}
