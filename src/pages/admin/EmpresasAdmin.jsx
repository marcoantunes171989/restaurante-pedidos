import { AcaoDaLinha, BarraDaLista, CampoBusca, CLASSE_LISTA, FiltroContado, Situacao } from "../../components/Lista.jsx";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { PageHeader, EmptyState, PrimeButton } from "../../components/Prime";
import { IconEmpresas } from "../../components/PrimeIcons";
import ChaveSituacao from "../../components/admin/ChaveSituacao";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import LojaCadastroModal from "../../components/admin/loja/LojaCadastroModal";
import { formatarDoc } from "../../lib/formatarDoc.js";
import { soDigitos } from "../../lib/mascaras.js";

const POR_PAGINA = 20;
const MODOS = { interno: "Uso interno", externo: "Uso externo", ambos: "Interno e externo" };

const rotuloDocumento = (doc) => (doc ? `${soDigitos(doc).length === 11 ? "CPF" : "CNPJ"} ${formatarDoc(doc)}` : "Sem CNPJ/CPF");

export default function EmpresasAdmin({ lojas = [], toggleLoja, editarLoja, lojaInfo, criarEmpresa, emitenteFiscalApi = null }) {
  const [emEdicao, setEmEdicao] = useState(null);
  const [inativar, setInativar] = useState(null);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [textoBusca, setTextoBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [pagina, setPagina] = useState(1);

  const ativas = lojas.filter((l) => l.active !== false).length;
  const passa = {
    todas: () => true,
    ativas: (l) => l.active !== false,
    inativas: (l) => l.active === false,
    suspensas: (l) => !!l.licencaBloqueada,
  };
  const filtros = [["todas", "Todas", lojas.length], ["ativas", "Ativas", ativas], ["inativas", "Inativas", lojas.length - ativas], ["suspensas", "Licença suspensa", lojas.filter(passa.suspensas).length]];

  const termo = textoBusca.trim().toLowerCase();
  const digitos = soDigitos(termo);
  const lista = lojas.filter(passa[filtro]).filter((l) => !termo
    || `${l.nome} ${l.prefixo}`.toLowerCase().includes(termo)
    || (digitos.length >= 3 && soDigitos(l.documento).includes(digitos)));
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const visiveis = lista.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconEmpresas />}
        titulo="Empresas"
        descricao="Cadastro das empresas, prefixos de comanda e situação. A empresa em foco é a escolhida no menu lateral."
        acao={(
          <PrimeButton  onClick={() => setCadastroAberto(true)}>
            <Plus size={16} aria-hidden="true" />Cadastrar empresa
          </PrimeButton>
        )}
      />

      <BarraDaLista>
        <FiltroContado rotulo="Filtrar empresas" valor={filtro} onMudar={(id) => { setFiltro(id); setPagina(1); }} opcoes={filtros} />
        <CampoBusca rotulo="Buscar empresa" placeholder="Nome, prefixo ou CNPJ/CPF" valor={textoBusca} onMudar={(v) => { setTextoBusca(v); setPagina(1); }} />
      </BarraDaLista>
        <div>
          {lista.length === 0 && (
            <EmptyState icone={<IconEmpresas />}
              titulo={lojas.length ? "Nenhuma empresa encontrada." : "Nenhuma empresa cadastrada."}
              dica={lojas.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar empresa."} />
          )}
          {lista.length > 0 && (
            <ul className={CLASSE_LISTA}>
              {visiveis.map((l) => {
                const emFoco = lojaInfo?.id === l.id;
                const ativa = l.active !== false;
                return (
                  <li key={l.id} data-testid="empresa-item" className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">
                        <span className="min-w-0 break-words">{l.nome}</span>
                        {emFoco && <Situacao tom="acao">Em foco</Situacao>}
                        {l.licencaBloqueada && <Situacao tom="erro">Licença suspensa</Situacao>}
                      </p>
                      <p className="break-words text-[13px] text-[var(--pp-text-muted)]">
                        Comandas <span className="font-mono font-semibold text-[#012E46]">{l.prefixo}-000001</span> · {rotuloDocumento(l.documento)} · {MODOS[l.modoUso] || MODOS.interno}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-2">
                      <div className="mr-auto sm:mr-2">
                        <ChaveSituacao ligada={ativa} rotulo={`Empresa ${l.nome} ativa`} textos={["Ativa", "Inativa"]}
                          desabilitada={ativa && emFoco} dica={ativa && emFoco ? "A empresa em foco não pode ser inativada" : undefined}
                          onAlternar={() => (ativa ? setInativar(l) : toggleLoja(l.id))} />
                      </div>
                      <AcaoDaLinha aria-label={`Editar ${l.nome}`} onClick={() => setEmEdicao(l)}>Editar</AcaoDaLinha>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {paginas > 1 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <PrimeButton variante="ghost" disabled={atual === 1} onClick={() => setPagina(atual - 1)}><ChevronLeft size={15} aria-hidden="true" />Anterior</PrimeButton>
              <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="empresas-pagina">Página {atual} de {paginas} · {lista.length} empresas</p>
              <PrimeButton variante="ghost" disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>Próxima<ChevronRight size={15} aria-hidden="true" /></PrimeButton>
            </div>
          )}
        </div>

      {cadastroAberto && (
        <LojaCadastroModal mode="create" emitenteApi={emitenteFiscalApi} onCriarEmpresa={criarEmpresa} lojasExistentes={lojas} onFechar={() => setCadastroAberto(false)} />
      )}
      {emEdicao && (
        <LojaCadastroModal mode="edit" loja={emEdicao} emitenteApi={emitenteFiscalApi} onSalvarOperacional={(id, d) => editarLoja(id, d)} lojasExistentes={lojas} onFechar={() => setEmEdicao(null)} />
      )}
      {inativar && (
        <Confirmacao titulo="Inativar empresa?" confirmar="Inativar"
          mensagem={`Deseja inativar a empresa "${inativar.nome}" (${inativar.prefixo})? Produtos, pedidos e usuários são preservados, nada é apagado e dá para reativar quando quiser.`}
          onConfirmar={() => toggleLoja(inativar.id)} onFechar={() => setInativar(null)} />
      )}
    </main>
  );
}
