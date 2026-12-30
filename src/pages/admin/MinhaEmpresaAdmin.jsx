import { CLASSE_LISTA, FiltroContado, Numeros, Situacao } from "../../components/Lista.jsx";
import { useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Package } from "lucide-react";
import { PageHeader, EmptyState, PrimeButton } from "../../components/Prime";
import { IconEmpresa } from "../../components/PrimeIcons";
import LojaCadastroModal from "../../components/admin/loja/LojaCadastroModal";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { emailVisivel } from "../../lib/usuarioForm";
import { totalPedido } from "../../lib/relatorios/analiseVendas.js";

const PRODUTOS_POR_PAGINA = 10;
const CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const ROTULO = "text-[13px] text-[var(--pp-text-muted)]";

const rotuloAcesso = (u) => (u?.usuario ? `@${u.usuario}` : emailVisivel(u?.email));

function Selo({ ativo, sim = "Ativo", nao = "Inativo" }) {
  return <Situacao tom={ativo ? "ok" : "neutro"}>{ativo ? sim : nao}</Situacao>;
}

function Linha({ icone = null, titulo, apoio = "", ativo, sim, nao }) {
  return (
    <li data-testid="empresa-linha" className="flex items-center gap-3 px-4 py-2.5">
      {icone}
      <div className="min-w-0 flex-1">
        <p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{titulo}</p>
        {apoio && <p className="min-w-0 text-[13px] text-[var(--pp-text-muted)] [overflow-wrap:anywhere]">{apoio}</p>}
      </div>
      <Selo ativo={ativo} sim={sim} nao={nao} />
    </li>
  );
}

const Lista = ({ children }) => <ul className={CLASSE_LISTA}>{children}</ul>;

const IconeLinha = ({ children }) => (
  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true">{children}</span>
);

function FotoProduto({ url }) {
  const [falhou, setFalhou] = useState(false);
  if (!url || falhou) return <IconeLinha><Package size={16} /></IconeLinha>;
  return <img src={url} alt="" onError={() => setFalhou(true)} className="h-9 w-9 shrink-0 rounded-xl object-cover" />;
}

function ListaProdutos({ produtos }) {
  const [pagina, setPagina] = useState(1);
  const total = Math.max(1, Math.ceil(produtos.length / PRODUTOS_POR_PAGINA));
  const atual = Math.min(pagina, total);
  const inicio = (atual - 1) * PRODUTOS_POR_PAGINA;
  return (
    <>
      <Lista>
        {produtos.slice(inicio, inicio + PRODUTOS_POR_PAGINA).map((p) => (
          <Linha key={p.id} icone={<FotoProduto url={p.imageUrl} />} titulo={p.name} apoio={`${p.category} · ${formatCurrency(p.price)}`} ativo={p.active !== false} />
        ))}
      </Lista>
      {total > 1 && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <PrimeButton variante="ghost" disabled={atual === 1} onClick={() => setPagina(atual - 1)}>
            <ChevronLeft size={15} aria-hidden="true" />Anterior
          </PrimeButton>
          <p className="text-xs text-[var(--pp-text-muted)]" data-testid="produtos-pagina">Página {atual} de {total}</p>
          <PrimeButton variante="ghost" disabled={atual === total} onClick={() => setPagina(atual + 1)}>
            Próxima<ChevronRight size={15} aria-hidden="true" />
          </PrimeButton>
        </div>
      )}
    </>
  );
}

function Cadastro({ lojaInfo, usuarios, produtos, formasPagamento, categoriasDb, comandas }) {
  const [aba, setAba] = useState("usuarios");
  const abas = [
    { id: "usuarios", rotulo: "Usuários", itens: usuarios, vazio: "Nenhum usuário cadastrado." },
    { id: "produtos", rotulo: "Produtos", itens: produtos, vazio: "Nenhum produto cadastrado." },
    { id: "categorias", rotulo: "Categorias", itens: categoriasDb, vazio: "Nenhuma categoria cadastrada." },
    { id: "pagamentos", rotulo: "Pagamentos", itens: formasPagamento, vazio: "Nenhuma forma de pagamento cadastrada." },
    { id: "comandas", rotulo: "Comandas", itens: comandas, vazio: "Nenhuma comanda gerada." },
  ];
  const atual = abas.find((a) => a.id === aba);

  return (
    <section className="space-y-3">
      <FiltroContado rotulo="Cadastros da empresa" valor={aba} onMudar={setAba} opcoes={abas.map((a) => [a.id, a.rotulo, a.itens.length])} />

      <div>
        {atual.itens.length === 0 && <EmptyState titulo={atual.vazio} dica="" />}
        {atual.itens.length > 0 && aba === "usuarios" && (
          <Lista>
            {usuarios.map((u) => (
              <Linha key={u.id} titulo={u.name}
                apoio={[rotuloAcesso(u), u.role].filter(Boolean).join(" · ")} ativo={u.active !== false} />
            ))}
          </Lista>
        )}
        {atual.itens.length > 0 && aba === "produtos" && <ListaProdutos key={lojaInfo.id} produtos={produtos} />}
        {atual.itens.length > 0 && aba === "categorias" && (
          <Lista>
            {categoriasDb.map((c) => <Linha key={c.id} titulo={c.nome} ativo={c.active !== false} sim="Ativa" nao="Inativa" />)}
          </Lista>
        )}
        {atual.itens.length > 0 && aba === "pagamentos" && (
          <Lista>
            {formasPagamento.map((f) => (
              <Linha key={f.id} titulo={f.nome} apoio={`${f.tipo}${f.permiteTroco ? " · troco" : ""}`} ativo={f.active !== false} sim="Ativa" nao="Inativa" />
            ))}
          </Lista>
        )}
        {atual.itens.length > 0 && aba === "comandas" && (
          <ul className="flex max-h-72 flex-wrap gap-2 overflow-y-auto">
            {comandas.map((c) => (
              <li key={c.codigo} data-testid="empresa-comanda" title={c.ativo === false ? "Comanda inativa" : "Comanda ativa"}
                className={`rounded-lg border border-[var(--pp-border)] px-2.5 py-1.5 font-mono text-xs font-semibold ${c.ativo === false ? "bg-[#F2F4F5] text-[var(--pp-text-muted)] line-through" : "bg-white text-[var(--pp-text)]"}`}>
                {c.codigo}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function MinhaEmpresaAdmin({ lojaInfo, usuarios = [], produtos = [], formasPagamento = [], categoriasDb = [], comandas = [], orders = [], emitenteFiscalApi = null }) {
  const [fiscalAberto, setFiscalAberto] = useState(false);
  if (!lojaInfo) {
    return (
      <main className="space-y-3">
        <PageHeader icone={<IconEmpresa />} titulo="Minha Empresa" descricao="Cadastro da sua empresa no Pedido Prime." />
        <EmptyState icone={<IconEmpresa />} titulo="Seu usuário ainda não está vinculado a nenhuma empresa." dica="Solicite ao administrador geral." />
      </main>
    );
  }

  const pagos = orders.filter((o) => o.paymentStatus === "paid" && o.status !== "cancelled");
  const ativosDe = (lista) => lista.filter((i) => i.active !== false).length;
  const indicadores = [
    ["Faturamento total", formatCurrency(pagos.reduce((s, o) => s + totalPedido(o), 0))],
    ["Pedidos pagos", pagos.length],
    ["Produtos ativos", `${ativosDe(produtos)} / ${produtos.length}`],
    ["Usuários ativos", `${ativosDe(usuarios)} / ${usuarios.length}`],
  ];
  const dados = [
    ["Prefixo das comandas", lojaInfo.prefixo],
    ["Identificador", `#${lojaInfo.id}`],
    ["Responsável", lojaInfo.nomeResponsavel],
    ["E-mail", lojaInfo.email],
    ["Segmento", lojaInfo.segmento],
  ].filter(([, valor]) => valor);

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconEmpresa />}
        titulo="Minha Empresa"
        descricao="Cadastro da sua empresa. Quem cria e altera empresas é o administrador geral."
        acao={emitenteFiscalApi && (
          <PrimeButton variante="ghost" onClick={() => setFiscalAberto(true)}>
            <FileText size={15} aria-hidden="true" />Cadastro fiscal da empresa
          </PrimeButton>
        )}
      />

      {fiscalAberto && emitenteFiscalApi && (
        <LojaCadastroModal
          mode="edit"
          loja={lojaInfo}
          emitenteApi={emitenteFiscalApi}
          operacaoEditavel={false}
          onSalvarOperacional={(id, d) => emitenteFiscalApi.salvarIdentidade(id, { nome: d.nome, documento: d.documento })}
          onFechar={() => setFiscalAberto(false)}
        />
      )}

      <section className={CARTAO} data-testid="empresa-dados">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="pp-cabe text-lg font-semibold text-[#012E46]">{lojaInfo.nome}</h2>
          <Selo ativo={lojaInfo.active !== false} sim="Ativa" nao="Inativa" />
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {dados.map(([rotulo, valor]) => (
            <div key={rotulo} className="min-w-0">
              <dt className={ROTULO}>{rotulo}</dt>
              <dd className="mt-0.5 break-words text-[13px] font-semibold text-[var(--pp-text)]">{valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div data-testid="empresa-indicadores"><Numeros rotulo="Números da empresa" itens={indicadores.map(([rotulo, valor]) => ({ rotulo, valor }))} /></div>

      <Cadastro lojaInfo={lojaInfo} usuarios={usuarios} produtos={produtos} formasPagamento={formasPagamento} categoriasDb={categoriasDb} comandas={comandas} />
    </main>
  );
}
