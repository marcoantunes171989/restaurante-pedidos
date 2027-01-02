import { useMemo, useState } from "react";
import { impressoraDoProduto } from "../../../lib/impressaoCozinha.js";
import { canaisOcultos, semFoto, semParametroFiscal } from "../../../lib/listaProdutos.js";
import { fallbackImage } from "../../../lib/fallbackImage.js";
import { inteiro, pct, reais } from "../../../components/painel/valores.js";
import { dias, plural } from "../../../components/painel/formatos.js";
import TabelaDaTela from "../resultados/TabelaDaTela.jsx";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Alerta, Botao, Campo, Chave, Detalhe, Faixas, Pares, Tela } from "../../../components/painel/Pecas.jsx";
import { AvisoGeral, CampoReais, Foto } from "../../../components/painel/PecasDeCadastro.jsx";
import { DIAS_DE_ALERTA, MARGEM_BAIXA, montarProduto, vendasPorProduto } from "./vendas.js";

const UNIDADE = ["produto", "produtos"];
const CANAIS = [["visivelTablet", "Tablet"], ["visivelQr", "QR Code"], ["visivelExterno", "Cardápio externo"]];
const FILTRAR = { todos: (x) => x.ativo, acabando: (x) => x.acabando, margem: (x) => x.ativo && x.margem != null && x.margem < MARGEM_BAIXA, foto: (x) => x.ativo && semFoto(x.p, fallbackImage), pausados: (x) => !x.ativo };
const TITULOS = { todos: "No cardápio", acabando: "Estoque acabando", margem: `Margem abaixo de ${MARGEM_BAIXA}%`, foto: "Sem foto", pausados: "Pausados" };
const dura = (x) => (x.estoque <= 0 ? "acabou" : x.dura == null ? "sem venda em 30 dias" : x.dura < 1 ? "acaba hoje" : `dura ${dias(x.dura)}`);
const noEstoque = (x) => (x.estoque == null ? "Não controla" : `${inteiro(x.estoque)} un., ${dura(x)}`);

const colunasDe = (usaFiscal) => [
  { id: "nome", titulo: "Produto", de: (x) => x.nome, sub: (x) => x.p.category, foto: (x) => <Foto produto={x.p} />, largo: true },
  { id: "preco", titulo: "Preço", tipo: "reais", de: (x) => x.preco, forte: true },
  { id: "margem", titulo: "Margem", tipo: "pct", de: (x) => x.margem, ruim: FILTRAR.margem },
  { id: "vendidos", titulo: "Vendidos", tipo: "inteiro", de: (x) => x.vendidos },
  { id: "estoque", titulo: "Estoque", de: noEstoque, ordem: (x) => x.estoque, ruim: (x) => x.acabando },
  { id: "categoria", titulo: "Categoria", de: (x) => x.p.category || "Sem categoria", filtro: true, todos: "todas", soExcel: true },
  { id: "custo", titulo: "Custo", tipo: "reais", de: (x) => x.custo || null, soExcel: true }, { id: "vendeu", titulo: "Vendeu em 30 dias", tipo: "reais", de: (x) => x.vendeu, soExcel: true },
  { id: "promocao", titulo: "Promoção", de: (x) => (Number(x.p.precoPromocional) > 0 ? "Com preço promocional" : ""), soExcel: true },
  { id: "oculto", titulo: "Oculto em", de: (x) => canaisOcultos(x.p).join(", "), soExcel: true },
  ...(usaFiscal ? [{ id: "fiscal", titulo: "Fiscal", de: (x) => (semParametroFiscal(x.p) ? "Sem parâmetro fiscal" : "Completo"), filtro: true, todos: "todos", soExcel: true }] : []),
];

// Ajuste rápido: só o que mudou é gravado. Nome, foto, adicionais e nota fiscal ficam no cadastro completo.
function Ajuste({ x, setores, impressoras, categorias, salvar, fechar, completo, opcoes, excluir, pausar }) {
  const { p } = x;
  const inicial = { price: Number(p.price) || null, cost: Number(p.cost) || null, estoque: String(p.estoque ?? 0), setorId: String(p.setorId ?? ""), impressoraId: String(p.impressoraId ?? ""), ...Object.fromEntries(CANAIS.map(([c]) => [c, p[c] !== false])) };
  const [f, setF] = useState(inicial);
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  const mudar = (campo) => (v) => setF((a) => ({ ...a, [campo]: v }));
  const doSetor = impressoraDoProduto({ ...p, setorId: f.setorId ? Number(f.setorId) : null, impressoraId: null }, { setores, categories: categorias, impressoras });
  const seguir = doSetor ? `Seguir ${doSetor.origem === "setor" ? "o setor" : "a categoria"} (${doSetor.nome})` : "Seguir o setor";
  const ativos = (l, id) => l.filter((i) => i.ativo !== false || String(i.id) === id).map((i) => [String(i.id), i.nome]);
  const mudou = Object.keys(inicial).filter((c) => f[c] !== inicial[c]);
  async function gravar(e) {
    e.preventDefault();
    if (!(f.price > 0)) { setEstado({ salvando: false, aviso: { tipo: "erro", texto: "Informe um preço de venda maior que zero." } }); return; }
    const ler = { price: (v) => v, cost: (v) => v || 0, estoque: (v) => Number(v) || 0, setorId: (v) => (v ? Number(v) : null), impressoraId: (v) => (v ? Number(v) : null) };
    setEstado({ salvando: true, aviso: null });
    const ok = await salvar(Object.fromEntries(mudou.map((c) => [c, ler[c] ? ler[c](f[c]) : f[c]])));
    if (!ok) setEstado({ salvando: false, aviso: { tipo: "erro", texto: "Não foi possível salvar. Tente de novo." } });
  }
  return (
    <Detalhe titulo={p.name} sub={p.category} fechar={fechar}>
      <Pares itens={[["Sobra por venda", x.custo ? reais(x.preco - x.custo) : "Falta o custo", true], ["Vendeu em 30 dias", reais(x.vendeu)], ...(Number(p.precoPromocional) > 0 ? [["Na promoção", reais(x.preco)]] : [])]} />
      <form className="op-campos" onSubmit={gravar}>
        <CampoReais id="ge-preco" rotulo="Preço de venda" valor={f.price} mudar={mudar("price")} />
        <CampoReais id="ge-custo" rotulo="Custo" valor={f.cost} mudar={mudar("cost")} />
        {p.controlaEstoque && <Campo rotulo="Estoque" inputMode="numeric" value={f.estoque} onChange={(e) => mudar("estoque")(e.target.value.replace(/\D/g, "").slice(0, 7))} />}
        <Campo rotulo="Setor" value={f.setorId} onChange={(e) => mudar("setorId")(e.target.value)} opcoes={[["", "O da categoria"], ...ativos(setores, f.setorId)]} />
        <Campo rotulo="Impressora" value={f.impressoraId} onChange={(e) => mudar("impressoraId")(e.target.value)} opcoes={[["", seguir], ...ativos(impressoras, f.impressoraId)]} ajuda="A escolhida aqui vale antes da do setor." />
        <div><h3>Onde vende</h3><div className="ge-chaves">{CANAIS.map(([c, nome]) => <Chave key={c} rotulo={nome} ligada={f[c]} mudar={mudar(c)} />)}</div></div>
        <Aviso aviso={estado.aviso} />
        <div className="op-botoes"><button type="submit" className="rs-bt rs-principal" disabled={estado.salvando || !mudou.length}>{estado.salvando ? "Salvando" : "Salvar"}</button><Botao variante="ghost" onClick={completo}>Cadastro completo</Botao></div>
      </form>
      <div className="op-botoes">{opcoes && <Botao variante="ghost" onClick={opcoes}>Opções</Botao>}<Botao variante="ghost" onClick={pausar}>{x.ativo ? "Pausar" : "Voltar ao cardápio"}</Botao><Botao variante="danger" onClick={excluir}>Excluir</Botao></div>
    </Detalhe>
  );
}

/** Gestão › Produtos: preço, margem, vendas e estoque de cada um. `cadastro`: as janelas de cadastro completo e de exclusão. */
export default function Produtos({ produtos = [], orders = [], categorias = [], setores = [], impressoras = [], usaParametroFiscal = false, ajustar, alternar, novo, completo, opcoes, excluir, cadastro, nomeLoja, telas, irPara }) {
  const [faixa, setFaixa] = useState("todos");
  const [aberto, setAberto] = useState(null);
  const [aviso, setAviso] = useState(null);
  const vendas = useMemo(() => vendasPorProduto(orders), [orders]);
  const todos = useMemo(() => produtos.map((p) => montarProduto(p, vendas)).sort((a, b) => b.vendidos - a.vendidos || a.nome.localeCompare(b.nome, "pt-BR")), [produtos, vendas]);
  const quantos = (f) => todos.filter(FILTRAR[f]).length;
  const linhas = useMemo(() => todos.filter(FILTRAR[faixa]), [todos, faixa]);
  const tabela = useMemo(() => ({
    titulo: TITULOS[faixa], unidade: UNIDADE, busca: "Nome ou categoria", abre: "produto", semPeriodo: true, linhas, colunas: colunasDe(usaParametroFiscal), aviso: "Vendas dos últimos 30 dias",
    vazio: produtos.length ? "Nenhum produto aqui." : "Nenhum produto cadastrado. Para começar basta nome, categoria e preço.",
    noCelular: (x) => ({ foto: <Foto produto={x.p} />, ruim: x.acabando, detalhe: [x.p.category, plural(x.vendidos, ["vendido", "vendidos"]), x.estoque != null ? noEstoque(x) : x.margem != null && `margem de ${pct(x.margem)}`].filter(Boolean).join(", ") }),
  }), [faixa, linhas, usaParametroFiscal, produtos.length]);
  const x = aberto != null && todos.find((i) => i.id === aberto);
  const falta = todos.filter(FILTRAR.acabando).sort((a, b) => (a.dura ?? 999) - (b.dura ?? 999) || b.vendidos - a.vendidos)[0];
  const fechar = () => setAberto(null);
  const abrir = (id) => { setAviso(null); setAberto(id); };
  const categoriasEmUso = new Set(todos.filter(FILTRAR.todos).map((i) => i.p.category)).size;

  return (
    <Tela id="products" titulo="Produtos" apoio="Preço, estoque e onde cada um vende" telas={telas} irPara={irPara} aberto={!!x} acoes={<Botao onClick={novo}>Novo produto</Botao>}>
      {produtos.length > 0 && <Faixas valor={faixa} mudar={(f) => { setFaixa(f); fechar(); }} itens={[
        { id: "todos", nome: "No cardápio", valor: inteiro(quantos("todos")), nota: `em ${plural(categoriasEmUso, ["categoria", "categorias"])}` },
        { id: "acabando", nome: "Estoque acabando", valor: inteiro(quantos("acabando")), nota: `menos de ${DIAS_DE_ALERTA} dias` },
        { id: "margem", nome: "Margem baixa", valor: inteiro(quantos("margem")), nota: `abaixo de ${MARGEM_BAIXA}%` },
        { id: "foto", nome: "Sem foto", valor: inteiro(quantos("foto")), nota: "aparecem sem imagem" },
        { id: "pausados", nome: "Pausados", valor: inteiro(quantos("pausados")), nota: "fora do cardápio" },
      ]} />}
      <AvisoGeral aviso={aviso} />
      {falta && faixa === "todos" && (
        <Alerta titulo={`${falta.nome} ${falta.estoque <= 0 ? "acabou" : falta.dura == null ? "está no estoque mínimo" : falta.dura < 1 ? "acaba hoje" : `acaba em ${dias(falta.dura)}`}`} acao="Ajustar estoque" ir={() => abrir(falta.id)}>
          {falta.estoque <= 0 ? "O estoque está zerado." : `${falta.estoque === 1 ? "Resta" : "Restam"} ${plural(falta.estoque, ["unidade", "unidades"])}${falta.porDia >= 1 ? ` e ${Math.round(falta.porDia) === 1 ? "sai" : "saem"} ${inteiro(falta.porDia)} por dia` : ""}.`}
        </Alerta>
      )}
      <div className="rs-corpo">
        <TabelaDaTela key={faixa} aba={faixa} tabela={tabela} abrirLinha={(l) => abrir(l.id)} aberta={x ? x.id : undefined} sobre={() => [["Empresa", nomeLoja || "Restaurante"], ["Vendas", "dos últimos 30 dias"]]} />
        {x && <Ajuste key={x.id} x={x} setores={setores} impressoras={impressoras} categorias={categorias} fechar={fechar} completo={() => completo(x.p)} opcoes={opcoes && (() => opcoes(x.p))} excluir={() => excluir(x.p)}
          pausar={() => { alternar(x.p); fechar(); setAviso({ tipo: "ok", texto: x.ativo ? `${x.nome} saiu do cardápio.` : `${x.nome} voltou ao cardápio.` }); }}
          salvar={async (campos) => { const ok = await ajustar(x.id, campos); if (ok) { fechar(); setAviso({ tipo: "ok", texto: `${x.nome} atualizado.` }); } return ok; }} />}
      </div>
      {cadastro}
    </Tela>
  );
}
