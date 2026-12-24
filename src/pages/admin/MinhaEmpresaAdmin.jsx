import { useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Package, User } from "lucide-react";
import { PageHeader, EmptyState } from "../../components/Prime";
import { IconEmpresa } from "../../components/PrimeIcons";
import LojaCadastroModal from "../../components/admin/loja/LojaCadastroModal";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { emailVisivel } from "../../lib/usuarioForm";
import { totalPedido } from "../../lib/relatorios/analiseVendas.js";

const PRODUTOS_POR_PAGINA = 10;
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";
const BTN_SECUNDARIO = "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--pp-border)]";

const rotuloAcesso = (u) => (u?.usuario ? `@${u.usuario}` : emailVisivel(u?.email));

function Selo({ ativo, sim = "Ativo", nao = "Inativo" }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${ativo ? "bg-[rgba(94,140,49,0.12)] text-[#3F6420]" : "bg-[#F2F4F5] text-[var(--pp-text-muted)]"}`}>
      {ativo ? sim : nao}
    </span>
  );
}

function Linha({ icone = null, titulo, apoio = "", ativo, sim, nao }) {
  return (
    <li data-testid="empresa-linha" className="flex items-center gap-3 px-3 py-2.5">
      {icone}
      <div className="min-w-0 flex-1">
        <p className="pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</p>
        {apoio && <p className="min-w-0 text-xs text-[var(--pp-text-muted)] [overflow-wrap:anywhere]">{apoio}</p>}
      </div>
      <Selo ativo={ativo} sim={sim} nao={nao} />
    </li>
  );
}

const Lista = ({ children }) => <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">{children}</ul>;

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
          <button type="button" className={BTN_SECUNDARIO} disabled={atual === 1} onClick={() => setPagina(atual - 1)}>
            <ChevronLeft size={15} aria-hidden="true" />Anterior
          </button>
          <p className="text-xs text-[var(--pp-text-muted)]" data-testid="produtos-pagina">Página {atual} de {total}</p>
          <button type="button" className={BTN_SECUNDARIO} disabled={atual === total} onClick={() => setPagina(atual + 1)}>
            Próxima<ChevronRight size={15} aria-hidden="true" />
          </button>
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
    <section className={CARTAO}>
      <div role="tablist" aria-label="Cadastros da empresa" className="flex flex-wrap gap-1 rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] p-1">
        {abas.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
            className={`min-h-10 rounded-lg px-3.5 text-[13px] font-semibold transition ${aba === a.id ? "bg-[#012E46] text-white" : "text-[#667085] hover:text-[#012E46]"}`}>
            {a.rotulo} <span className="tabular-nums opacity-70">{a.itens.length}</span>
          </button>
        ))}
      </div>

      <div className="mt-3" role="tabpanel">
        {atual.itens.length === 0 && <EmptyState titulo={atual.vazio} dica="" />}
        {atual.itens.length > 0 && aba === "usuarios" && (
          <Lista>
            {usuarios.map((u) => (
              <Linha key={u.id} icone={<IconeLinha><User size={16} /></IconeLinha>} titulo={u.name}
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
          <button type="button" className={BTN_SECUNDARIO} onClick={() => setFiscalAberto(true)}>
            <FileText size={15} aria-hidden="true" />Cadastro fiscal da empresa
          </button>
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
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="pp-cabe text-2xl font-semibold text-[#012E46]">{lojaInfo.nome}</h2>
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

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="empresa-indicadores">
        {indicadores.map(([rotulo, valor]) => (
          <div key={rotulo} className={`pp-cartao-valor ${CARTAO}`}>
            <p className={ROTULO}>{rotulo}</p>
            <p className="pp-valor-cartao mt-1 font-semibold tabular-nums text-[#012E46] [overflow-wrap:anywhere]">{valor}</p>
          </div>
        ))}
      </section>

      <Cadastro lojaInfo={lojaInfo} usuarios={usuarios} produtos={produtos} formasPagamento={formasPagamento} categoriasDb={categoriasDb} comandas={comandas} />
    </main>
  );
}
