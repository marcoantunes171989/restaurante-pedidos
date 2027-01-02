// Financeiro → Fornecedores (migration 407): o cadastro e o resumo de quanto se compra, se deve e se paga a cada um.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { CarregandoTexto } from "../../components/Estados.jsx";
import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, SemResultado, Situacao } from "../../components/Lista.jsx";
import Paginacao from "../../components/Paginacao.jsx";
import { EmptyState, PageHeader, PrimeButton } from "../../components/Prime.jsx";
import FornecedorForm from "../../components/admin/fornecedores/FornecedorForm.jsx";
import ResumoFornecedores from "../../components/admin/fornecedores/ResumoFornecedores.jsx";
import { buscarFornecedores } from "../../lib/fornecedores.js";
import { buscarCadastro } from "../../lib/fornecedoresApi.js";
import { mascaraDocumentoFiscal } from "../../lib/masks.js";

const POR_PAGINA = 50;
const FILTROS = [["ativos", "Ativos", (f) => f.ativo], ["inativos", "Inativos", (f) => !f.ativo], ["todos", "Todos", () => true]];
const AVISOS = {
  ausente: "Falta uma atualização do banco para usar Fornecedores. As contas seguem normais.",
  falhou: "Não foi possível carregar os fornecedores. Recarregue a página.",
};
// O número não quebra no meio: sem espaço, desce inteiro.
function Detalhe({ f }) {
  const numeros = [f.documento && mascaraDocumentoFiscal(f.documento), f.telefone].filter(Boolean);
  if (numeros.length) return numeros.map((x, i) => <span key={x}>{i > 0 && " · "}<span className="whitespace-nowrap">{x}</span></span>);
  return [f.contato && `Contato: ${f.contato}`, f.observacao].filter(Boolean).join(" · ") || "Sem documento";
}

/**
 * `onVerContas({ fornecedor, situacao, periodo })`: abre Contas a Pagar só daquele fornecedor; "sem" para as contas sem fornecedor.
 * `periodoDaVolta`: o período em que o Resumo estava, para reabrir nele ao voltar das contas.
 */
export default function FornecedoresAdmin({ lojaId, periodoDaVolta = null, onVerContas }) {
  const [visao, setVisao] = useState(periodoDaVolta ? "resumo" : "cadastro");
  const [periodo, setPeriodo] = useState(periodoDaVolta || { id: "mes", ini: "", fim: "" });
  const [{ situacao, lista }, setDados] = useState({ situacao: "carregando", lista: [] });
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("ativos");
  const [pagina, setPagina] = useState(1);
  const [janela, setJanela] = useState(null); // { fornecedor }, nulo no cadastro novo
  const [feito, setFeito] = useState(null); // { texto }

  useEffect(() => {
    let vivo = true;
    buscarCadastro(lojaId).then((d) => { if (vivo) setDados(d); });
    return () => { vivo = false; };
  }, [lojaId]);
  useEffect(() => {
    if (!feito) return undefined;
    const t = setTimeout(() => setFeito(null), 3000);
    return () => clearTimeout(t);
  }, [feito]);

  const filtrar = (mudar) => (v) => { mudar(v); setPagina(1); };
  const visiveis = buscarFornecedores(lista.filter(FILTROS.find(([id]) => id === filtro)[2]), busca);
  const pagAtual = Math.min(pagina, Math.max(1, Math.ceil(visiveis.length / POR_PAGINA)));
  const novo = <PrimeButton onClick={() => setJanela({ fornecedor: null })}><Plus className="h-4 w-4" aria-hidden="true" /> Novo fornecedor</PrimeButton>;
  function pronto(f, texto) {
    setDados((d) => ({ ...d, lista: [...d.lista.filter((x) => x.id !== f.id), f].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }));
    setJanela(null);
    setFeito({ texto });
  }

  return (
    <main className="space-y-5">
      <PageHeader titulo="Fornecedores" descricao="De quem a empresa compra e para quem paga." acao={situacao === "ok" && visao === "cadastro" ? novo : null} />
      <div role="tablist" aria-label="Visões de Fornecedores" className="flex gap-1 border-b border-[var(--pp-border)]">
        {[["cadastro", "Cadastro"], ["resumo", "Resumo"]].map(([id, nome]) => (
          <button key={id} type="button" role="tab" aria-selected={visao === id} onClick={() => setVisao(id)}
            className={`-mb-px min-h-11 border-b-2 px-4 text-sm font-semibold transition ${visao === id ? "border-[var(--pp-destaque)] text-[#012E46]" : "border-transparent text-[var(--pp-text-muted)] hover:text-[#012E46]"}`}>{nome}</button>
        ))}
      </div>
      {feito && <p role="status" className="rounded-xl border border-[var(--pp-success-border)] bg-[var(--pp-success-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--pp-success-text)]">{feito.texto}</p>}
      {visao === "resumo" ? <ResumoFornecedores lojaId={lojaId} periodo={periodo} onPeriodo={setPeriodo} onVerContas={(escolha) => onVerContas({ ...escolha, periodo })} />
        : situacao === "carregando" ? <CarregandoTexto rotulo="Carregando fornecedores…" />
        : situacao !== "ok" ? <p role="alert" className="rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.10)] px-4 py-2.5 text-sm font-semibold text-[#012E46]">{AVISOS[situacao]}</p>
        : lista.length === 0 ? <EmptyState titulo="Nenhum fornecedor" dica="Cadastre o primeiro e escolha o nome dele ao lançar uma conta a pagar." acao={novo} />
        : (
          <>
            <BarraDaLista>
              <CampoBusca rotulo="Buscar por nome ou CNPJ/CPF" placeholder="Buscar por nome ou CNPJ/CPF" valor={busca} onMudar={filtrar(setBusca)} />
              <FiltroContado valor={filtro} onMudar={filtrar(setFiltro)} opcoes={FILTROS.map(([id, nome, passa]) => [id, nome, lista.filter(passa).length])} />
            </BarraDaLista>
            <ul className={CLASSE_LISTA} aria-label="Fornecedores">
              {visiveis.length === 0 && <li><SemResultado>Nenhum fornecedor encontrado. Mude a busca ou o filtro.</SemResultado></li>}
              {visiveis.slice((pagAtual - 1) * POR_PAGINA, pagAtual * POR_PAGINA).map((f) => (
                <li key={f.id} className={CLASSE_LINHA} data-testid="fornecedor">
                  <div className="min-w-0 flex-[1_1_12rem]">
                    <p className="break-words text-sm font-semibold text-[var(--pp-text)]">{f.nome}</p>
                    <p className="break-words text-[13px] text-[var(--pp-text-muted)]"><Detalhe f={f} /></p>
                  </div>
                  {!f.ativo && <Situacao>Inativo</Situacao>}
                  <AcoesDaLinha><AcaoDaLinha aria-label={`Editar ${f.nome}`} onClick={() => setJanela({ fornecedor: f })}>Editar</AcaoDaLinha></AcoesDaLinha>
                </li>
              ))}
            </ul>
            <Paginacao pagina={pagAtual} totalPaginas={Math.ceil(visiveis.length / POR_PAGINA)} total={visiveis.length} porPagina={POR_PAGINA} onMudar={setPagina} rotulo="fornecedores" />
          </>
        )}
      {janela && <FornecedorForm key={janela.fornecedor?.id ?? "novo"} lojaId={lojaId} lista={lista} fornecedor={janela.fornecedor} onFechar={() => setJanela(null)} onPronto={pronto} onAbrir={(f) => setJanela({ fornecedor: f })} />}
    </main>
  );
}
