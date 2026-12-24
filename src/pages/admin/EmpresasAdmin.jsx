import { useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Search } from "lucide-react";
import { PageHeader, EmptyState, FilterChip } from "../../components/Prime";
import { IconEmpresas } from "../../components/PrimeIcons";
import ChaveSituacao from "../../components/admin/ChaveSituacao";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import LojaCadastroModal from "../../components/admin/loja/LojaCadastroModal";
import { formatarDoc } from "../../lib/formatarDoc.js";
import { soDigitos } from "../../lib/mascaras.js";

const POR_PAGINA = 20;
const MODOS = { interno: "Uso interno", externo: "Uso externo", ambos: "Interno e externo" };

const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561]";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";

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
        descricao={lojaInfo ? `Empresa em foco: ${lojaInfo.nome} (${lojaInfo.prefixo}).` : "Cadastro das empresas, prefixos de comanda e situação."}
        acao={(
          <button type="button" className={BTN_PRIMARIO} onClick={() => setCadastroAberto(true)}>
            <Plus size={16} aria-hidden="true" />Cadastrar empresa
          </button>
        )}
      />

      <section className={CARTAO}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar empresas">
            {filtros.map(([id, rotulo, total]) => (
              <FilterChip key={id} size="sm" label={`${rotulo} (${total})`} selected={filtro === id} onClick={() => { setFiltro(id); setPagina(1); }} />
            ))}
          </div>
          <div className="relative flex-1">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
            <input value={textoBusca} onChange={(e) => { setTextoBusca(e.target.value); setPagina(1); }} aria-label="Buscar empresa" placeholder="Buscar por nome, prefixo ou CNPJ/CPF"
              className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
          </div>
        </div>

        <div className="mt-3">
          {lista.length === 0 && (
            <EmptyState icone={<IconEmpresas />}
              titulo={lojas.length ? "Nenhuma empresa encontrada." : "Nenhuma empresa cadastrada."}
              dica={lojas.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar empresa."} />
          )}
          {lista.length > 0 && (
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
              {visiveis.map((l) => {
                const emFoco = lojaInfo?.id === l.id;
                const ativa = l.active !== false;
                return (
                  <li key={l.id} data-testid="empresa-item" className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[var(--pp-text)]">
                        <span className="min-w-0 break-words">{l.nome}</span>
                        {emFoco && <span className="rounded-full bg-[#012E46]/[0.07] px-2 py-0.5 text-[10px] font-semibold text-[#012E46]">ATUAL</span>}
                        {l.licencaBloqueada && <span className="rounded-full bg-[rgba(200,30,74,0.1)] px-2 py-0.5 text-[11px] font-semibold text-[#C81E4A]">Licença suspensa</span>}
                      </p>
                      <p className="break-words text-xs text-[var(--pp-text-muted)]">
                        Comandas <span className="font-mono font-semibold text-[#012E46]">{l.prefixo}-000001</span> · {rotuloDocumento(l.documento)} · {MODOS[l.modoUso] || MODOS.interno}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-2">
                      <div className="mr-auto sm:mr-2">
                        <ChaveSituacao ligada={ativa} rotulo={`Empresa ${l.nome} ativa`} textos={["Ativa", "Inativa"]}
                          desabilitada={ativa && emFoco} dica={ativa && emFoco ? "A empresa em foco não pode ser inativada" : undefined}
                          onAlternar={() => (ativa ? setInativar(l) : toggleLoja(l.id))} />
                      </div>
                      <button type="button" aria-label={`Editar ${l.nome}`} title="Editar dados e fiscal" onClick={() => setEmEdicao(l)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[#012E46] transition hover:border-[#012E46]">
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {paginas > 1 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === 1} onClick={() => setPagina(atual - 1)}><ChevronLeft size={15} aria-hidden="true" />Anterior</button>
              <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="empresas-pagina">Página {atual} de {paginas} · {lista.length} empresas</p>
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>Próxima<ChevronRight size={15} aria-hidden="true" /></button>
            </div>
          )}
        </div>
      </section>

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
