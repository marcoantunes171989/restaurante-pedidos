import { useMemo, useState } from "react";
import { Cartao } from "../../../components/painel/Cartao.jsx";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { Barras } from "../resultados/Painel.jsx";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Botao, Campo, Chave, Detalhe, Faixas, Linha, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { AvisoGeral, Excluir } from "../../../components/painel/PecasDeCadastro.jsx";
import { vendasPorProduto } from "./vendas.js";

const PRODUTO = ["produto", "produtos"];
const ativa = (c) => c.active !== false;
const mesmo = (a, b) => String(a) === String(b);

/** O vínculo é por categoriaId (migration 068); produto antigo, sem ele, cai no nome. */
const produtosDa = (c, produtos) => produtos.filter((p) => (p.categoriaId != null ? mesmo(p.categoriaId, c.id) : p.category === c.nome));

function Formulario({ categoria, setores, impressoras, gravar, alternar, produtos, fechar }) {
  const [f, setF] = useState({ nome: categoria?.nome || "", setorId: String(categoria?.setorId ?? ""), impressoraId: String(categoria?.impressoraId ?? "") });
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  const opcoes = (l, id) => l.filter((i) => i.ativo !== false || String(i.id) === id).map((i) => [String(i.id), i.nome]);
  const numero = (v) => (v ? Number(v) : "");
  const impressorasAtivas = opcoes(impressoras, f.impressoraId);
  async function salvar(e) {
    e.preventDefault();
    const falta = !f.nome.trim() ? "Informe o nome da categoria." : !f.impressoraId ? (impressorasAtivas.length ? "Escolha a impressora da categoria." : "Cadastre uma impressora em Operação, Impressoras, antes de continuar.") : "";
    if (falta) { setEstado({ salvando: false, aviso: { tipo: "erro", texto: falta } }); return; }
    setEstado({ salvando: true, aviso: null });
    if (!(await gravar({ nome: f.nome, setorId: numero(f.setorId), impressoraId: numero(f.impressoraId) }))) setEstado({ salvando: false, aviso: { tipo: "erro", texto: "Não foi possível salvar a categoria." } });
  }
  return (
    <Detalhe titulo={categoria ? `Editar ${categoria.nome}` : "Nova categoria"} sub="O item sai na impressora do produto; sem ela, na do setor; sem as duas, na da categoria." fechar={fechar}>
      <form className="op-campos" onSubmit={salvar}>
        <Campo rotulo="Nome da categoria" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Lanches, bebidas, porções" autoFocus={!categoria} />
        <Campo rotulo="Impressora" value={f.impressoraId} onChange={(e) => setF({ ...f, impressoraId: e.target.value })} opcoes={[["", "Escolha a impressora"], ...impressorasAtivas]} ajuda="Obrigatória. É a reserva quando o produto e o setor não têm." />
        <Campo rotulo="Setor" value={f.setorId} onChange={(e) => setF({ ...f, setorId: e.target.value })} opcoes={[["", "Sem setor"], ...opcoes(setores, f.setorId)]} ajuda="Separa a fila da cozinha. O setor do produto vale antes." />
        {categoria && <Chave rotulo={ativa(categoria) ? "No cardápio" : "Fora do cardápio"} ligada={ativa(categoria)} mudar={alternar} />}
        <Aviso aviso={estado.aviso} />
        <button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar categoria"}</button>
      </form>
      {categoria && <div><h3>{plural(produtos.length, PRODUTO)}</h3>{produtos.length > 0 && <ul className="op-itens op-rolagem">{produtos.map((p) => <li key={p.id}><span>{p.name}{p.active === false && <span className="dp-detalhe">pausado</span>}</span><span>{reais(p.price)}</span></li>)}</ul>}</div>}
    </Detalhe>
  );
}

/** Gestão › Categorias: como o cardápio é dividido, para onde cada parte vai na cozinha e quanto vende. */
export default function Categorias({ categoriasDb = [], produtos = [], orders = [], setores = [], impressoras = [], addCategoria, toggleCategoria, removerCategoria, editarCategoriaCampos = async () => {}, telas, irPara }) {
  const [faixa, setFaixa] = useState("todas");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState(null); // { nova } | { id }
  const [excluir, setExcluir] = useState(null);
  const [aviso, setAviso] = useState(null);
  const vendas = useMemo(() => vendasPorProduto(orders), [orders]);
  const nomeDe = (lista, id) => (id == null || id === "" ? "" : lista.find((x) => mesmo(x.id, id))?.nome || "");
  const todas = useMemo(() => categoriasDb.map((c) => { const dela = produtosDa(c, produtos); return { ...c, dela, vendeu: dela.reduce((t, p) => t + vendas.de(p).valor, 0) }; }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [categoriasDb, produtos, vendas]);
  const passa = { todas: () => true, semSetor: (c) => ativa(c) && !c.setorId, inativas: (c) => !ativa(c) };
  const quantas = (f) => todas.filter(passa[f]).length;
  const termo = busca.trim().toLowerCase();
  const lista = todas.filter(passa[faixa]).filter((c) => !termo || [c.nome, nomeDe(setores, c.setorId), nomeDe(impressoras, c.impressoraId)].join(" ").toLowerCase().includes(termo));
  const editando = vista?.id != null && todas.find((c) => c.id === vista.id);
  const abrir = (v) => { setAviso(null); setVista(v); };
  const ordenados = useMemo(() => produtos.filter((p) => p.active !== false).map((p) => ({ nome: p.name, valor: vendas.de(p).quantidade, sobra: Number(p.cost) > 0 ? (Number(p.precoPromocional) || Number(p.price) || 0) - Number(p.cost) : 0 })), [produtos, vendas]);
  const blocos = [
    ["Vendas em 30 dias", todas.filter((c) => c.vendeu > 0).sort((a, b) => b.vendeu - a.vendeu).slice(0, 6).map((c) => ({ nome: c.nome, valor: c.vendeu })), reais],
    ["Produtos mais vendidos", ordenados.filter((p) => p.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 5), inteiro],
    ["O que mais sobra por venda", ordenados.filter((p) => p.sobra > 0).sort((a, b) => b.sobra - a.sobra).slice(0, 5).map((p) => ({ nome: p.nome, valor: p.sobra })), reais],
  ];

  async function gravar(f) {
    const ok = editando ? await editarCategoriaCampos(editando.id, f) : await addCategoria(f.nome, { setorId: f.setorId, impressoraId: f.impressoraId });
    if (ok) { setVista(null); setAviso({ tipo: "ok", texto: editando ? "Categoria atualizada." : "Categoria criada." }); }
    return ok;
  }

  return (
    <Tela id="categorias" titulo="Categorias" apoio="Como o cardápio é dividido" telas={telas} irPara={irPara} aberto={!!(vista?.nova || editando)} acoes={<Botao onClick={() => abrir({ nova: true })}>Nova categoria</Botao>}>
      {todas.length > 0 && <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todas", nome: "Categorias", valor: inteiro(todas.length), nota: plural(todas.filter(ativa).length, ["ativa", "ativas"]) },
        { id: "semSetor", nome: "Sem setor", valor: inteiro(quantas("semSetor")), nota: quantas("semSetor") ? "fora da fila da cozinha" : "todas na fila da cozinha" },
        { id: "inativas", nome: "Inativas", valor: inteiro(quantas("inativas")), nota: "fora do cardápio" },
      ]} />}
      <AvisoGeral aviso={aviso} />
      <div className="rs-corpo">
        <Quadro className="rs-pesquisa" titulo="Categorias" apoio="Vendas dos últimos 30 dias" busca={busca} buscar={todas.length > 1 ? setBusca : undefined} dica="Nome, setor ou impressora">
          <ul className="op-linhas" aria-label="Categorias">
            {lista.map((c) => {
              const setor = nomeDe(setores, c.setorId), impressora = nomeDe(impressoras, c.impressoraId);
              return (
                <Linha key={c.id} titulo={c.nome} situacao={!ativa(c) ? "Inativa" : setor ? "Ativa" : "Sem setor"} tom={!ativa(c) ? "" : setor ? "bom" : "atencao"} texto={plural(c.dela.length, PRODUTO)} valor={c.vendeu > 0 && reais(c.vendeu)}
                  extra={[setor && `Setor ${setor}`, impressora ? `impressora ${impressora}` : "sem impressora"].filter(Boolean).join(", ").replace(/^./, (l) => l.toUpperCase())}>
                  <Botao variante="ghost" aria-label={`Editar ${c.nome}`} onClick={() => abrir({ id: c.id })}>Editar</Botao>
                  <Botao variante="ghost" aria-label={`${ativa(c) ? "Inativar" : "Ativar"} ${c.nome}`} onClick={() => toggleCategoria(c.id)}>{ativa(c) ? "Inativar" : "Ativar"}</Botao>
                  <Botao variante="danger" aria-label={`Excluir ${c.nome}`} onClick={() => { if (c.dela.length) setAviso({ tipo: "erro", texto: `${c.nome} tem ${plural(c.dela.length, PRODUTO)}. Mude a categoria deles ou só inative a categoria.` }); else setExcluir(c); }}>Excluir</Botao>
                </Linha>
              );
            })}
          </ul>
          {!lista.length && (todas.length ? <Vazio>Nenhuma categoria aqui. Mude a busca ou o filtro.</Vazio> : <Vazio titulo="Nenhuma categoria cadastrada.">Crie a primeira para organizar o cardápio.</Vazio>)}
        </Quadro>
        {(vista?.nova || editando) && <Formulario key={editando ? editando.id : "nova"} categoria={editando || null} setores={setores} impressoras={impressoras} produtos={editando ? editando.dela : []} gravar={gravar} alternar={() => toggleCategoria(editando.id)} fechar={() => setVista(null)} />}
      </div>
      {blocos.some(([, itens]) => itens.length > 0) && <div className="op-tres">{blocos.map(([titulo, itens, texto]) => <Cartao key={titulo} titulo={titulo} vazio={!itens.length}><Barras itens={itens} texto={texto} /></Cartao>)}</div>}
      {excluir && <Excluir titulo="Excluir categoria?" nome={excluir.nome} excluir={async () => { await removerCategoria(excluir.id); }} fechar={() => setExcluir(null)} />}
    </Tela>
  );
}
