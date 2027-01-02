import { useMemo, useState } from "react";
import { impressoraDoProduto } from "../../../lib/impressaoCozinha.js";
import { inteiro } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Alerta, Botao, Campo, Chave, Detalhe, Faixas, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";

const PRODUTO = ["produto", "produtos"];
const mesmoTexto = (a, b) => (a || "").trim().toLowerCase() === b.trim().toLowerCase();
const ativo = (s) => s.ativo !== false;

/** O que falta e por onde passa cada setor: produtos, pedidos em preparo e impressora (regra em lib/impressaoCozinha.js). */
function montarSetores(setores, produtos, orders, categorias, impressoras) {
  const cadastro = { setores, categories: categorias, impressoras };
  const setorDoItem = new Map(produtos.filter((p) => p.setorId).map((p) => [p.name, p.setorId]));
  return [...setores].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((s) => {
    const dele = produtos.filter((p) => p.setorId === s.id);
    const imprime = dele.map((p) => impressoraDoProduto(p, cadastro)?.nome);
    const propria = impressoras.find((i) => ativo(i) && String(i.id) === String(s.impressoraId))?.nome || "";
    return { ...s, quantos: dele.length, emPreparo: orders.filter((o) => o.status === "preparing" && (o.items || []).some((i) => setorDoItem.get(i.name) === s.id)).length, impressoras: [...new Set(imprime.filter(Boolean))], semImpressora: imprime.filter((i) => !i).length, propria, emOutra: imprime.filter((i) => i && i !== propria).length };
  });
}
const sobreImpressora = (s) => (s.propria ? `Sai na impressora ${s.propria}${s.emOutra ? `. ${plural(s.emOutra, ["produto sai", "produtos saem"])} em outra` : ""}` : !s.quantos ? "Nenhum produto ainda" : !s.impressoras.length ? "Sem impressora" : `Sai na impressora ${s.impressoras.join(" e ")}${s.semImpressora ? `. ${plural(s.semImpressora, PRODUTO)} sem impressora` : ""}`);

function Cadastro({ setor, impressoras, gravar, fechar }) {
  const [f, setF] = useState({ nome: setor?.nome || "", descricao: setor?.descricao || "", impressora: String(setor?.impressoraId ?? ""), ativo: setor ? ativo(setor) : true });
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  async function salvar(e) {
    e.preventDefault();
    setEstado({ salvando: true, aviso: null });
    const erro = await gravar(f);
    setEstado({ salvando: false, aviso: erro ? { tipo: "erro", texto: erro } : null });
  }
  return (
    <Detalhe titulo={setor ? `Editar ${setor.nome}` : "Novo setor"} sub="O setor organiza a fila da cozinha." fechar={fechar}>
      <form className="op-campos" onSubmit={salvar}>
        <Campo rotulo="Nome do setor" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Chapa, bar, pizzaria" autoFocus={!setor} />
        <Campo rotulo="Descrição" linhas={2} maxLength={120} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="O que é preparado aqui" />
        <Campo rotulo="Impressora do setor" value={f.impressora} onChange={(e) => setF({ ...f, impressora: e.target.value })} ajuda="Produto com impressora própria sai na dele."
          opcoes={[["", "Usar a da categoria"], ...impressoras.filter((i) => ativo(i) || String(i.id) === f.impressora).map((i) => [String(i.id), ativo(i) ? i.nome : `${i.nome} (inativa)`])]} />
        <Chave rotulo={f.ativo ? "Ativo" : "Inativo, só no histórico"} ligada={f.ativo} mudar={(v) => setF({ ...f, ativo: v })} />
        <Aviso aviso={estado.aviso} />
        <button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar setor"}</button>
      </form>
    </Detalhe>
  );
}

// Um produto fica em um setor só: marcar aqui o tira do setor em que estava.
function Produtos({ setor, setores, produtos, impressoras, salvar, fechar }) {
  const [marcados, setMarcados] = useState(() => new Set(produtos.filter((p) => p.setorId === setor.id).map((p) => p.id)));
  const [busca, setBusca] = useState("");
  const [salvando, setSalvando] = useState(false);
  const termo = busca.trim().toLowerCase();
  const peso = (p) => (!p.setorId ? 0 : p.setorId === setor.id ? 1 : 2);
  const [ordem] = useState(() => new Map(produtos.map((p) => [p.id, peso(p)])));
  const lista = [...produtos].sort((a, b) => (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0) || String(a.name).localeCompare(String(b.name), "pt-BR")).filter((p) => !termo || `${p.name} ${p.category || ""}`.toLowerCase().includes(termo));
  const alternar = (id) => setMarcados((atual) => { const novo = new Set(atual); if (!novo.delete(id)) novo.add(id); return novo; });
  async function gravar() {
    const mudou = produtos.filter((p) => marcados.has(p.id) !== (p.setorId === setor.id)).map((p) => [p.id, marcados.has(p.id) ? setor.id : null]);
    setSalvando(true);
    await salvar(mudou);
    setSalvando(false);
  }
  const onde = (p) => (p.active === false ? "inativo" : !p.setorId ? "sem setor" : p.setorId === setor.id ? "" : setores.find((s) => s.id === p.setorId)?.nome || "outro setor");
  const propria = (p) => { const i = p.impressoraId != null && impressoras.find((x) => String(x.id) === String(p.impressoraId)); return i ? `impressora ${i.nome}` : ""; };
  return (
    <Detalhe titulo={`Produtos de ${setor.nome}`} sub={`Marque o que é feito neste setor. ${plural(marcados.size, ["marcado", "marcados"])}.`} fechar={fechar}>
      <input type="search" className="wz-campo pp-controle-livre" aria-label="Buscar produto" placeholder="Nome ou categoria" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {lista.length ? <ul className="op-marcas op-rolagem">{lista.map((p) => <li key={p.id}><label><input type="checkbox" checked={marcados.has(p.id)} onChange={() => alternar(p.id)} /><span>{p.name}</span><span className="dp-detalhe">{[onde(p), propria(p)].filter(Boolean).join(", ")}</span></label></li>)}</ul> : <Vazio>Nenhum produto encontrado.</Vazio>}
      <Botao disabled={salvando} onClick={gravar}>{salvando ? "Salvando" : "Salvar produtos"}</Botao>
    </Detalhe>
  );
}

/** Operação › Setores de Produtos: quem prepara cada produto e a fila de cada setor. */
export default function Setores({ setores = [], produtos = [], orders = [], categorias = [], impressoras = [], api, vincularProduto = async () => {}, irParaCozinha = () => {}, telas, irPara }) {
  const [faixa, setFaixa] = useState("todos");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState(null); // { novo } | { id, editar } | { id }
  const [aviso, setAviso] = useState(null);
  const todos = useMemo(() => montarSetores(setores, produtos, orders, categorias, impressoras), [setores, produtos, orders, categorias, impressoras]);
  const passa = { todos: () => true, fila: (s) => s.emPreparo > 0, sem: (s) => ativo(s) && s.quantos > 0 && s.semImpressora > 0, inativos: (s) => !ativo(s) };
  const quantos = (f) => todos.filter(passa[f]).length;
  const termo = busca.trim().toLowerCase();
  const lista = todos.filter(passa[faixa]).filter((s) => !termo || `${s.nome} ${s.descricao || ""}`.toLowerCase().includes(termo));
  const semSetor = produtos.filter((p) => !p.setorId && p.active !== false);
  const setor = vista?.id != null && todos.find((s) => s.id === vista.id);
  const fechar = () => setVista(null);
  const abrir = (v) => { setAviso(null); setVista(v); };

  // Devolve o que impediu de salvar, para aparecer junto do formulário.
  async function gravar(f) {
    const nome = f.nome.trim();
    if (!nome) return "Informe o nome do setor.";
    if (setores.some((s) => s.id !== setor?.id && mesmoTexto(s.nome, nome))) return "Já existe um setor com esse nome.";
    const dados = { nome, descricao: f.descricao.trim(), ativo: f.ativo, ordem: setor ? setor.ordem ?? 0 : setores.length };
    // A impressora só vai quando muda: nada é regravado à toa.
    const impressoraId = f.impressora ? Number(f.impressora) : null;
    if (impressoraId !== (setor?.impressoraId ?? null)) dados.impressoraId = impressoraId;
    try { await (setor ? api?.editar(setor.id, dados) : api?.add(dados)); } catch { return "Não foi possível salvar o setor."; }
    setVista(null); setAviso({ tipo: "ok", texto: setor ? "Setor atualizado." : "Setor criado. Agora marque os produtos dele." });
    return "";
  }
  async function vincular(mudancas) {
    try { for (const [produto, id] of mudancas) await vincularProduto(produto, id); setAviso({ tipo: "ok", texto: "Produtos atualizados." }); } catch { setAviso({ tipo: "erro", texto: "Não foi possível salvar os produtos." }); }
    setVista(null);
  }
  const primeiro = todos.find(ativo);

  return (
    <Tela id="setores" titulo="Setores de Produtos" apoio="Quem prepara cada produto" telas={telas} irPara={irPara} aberto={!!vista} acoes={<Botao onClick={() => abrir({ novo: true })}>Novo setor</Botao>}>
      {todos.length > 0 && <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todos", nome: "Setores", valor: inteiro(todos.length), nota: quantos("inativos") ? plural(quantos("inativos"), ["inativo", "inativos"]) : "todos ativos" },
        { id: "fila", nome: "Com pedido agora", valor: inteiro(quantos("fila")), nota: plural(todos.reduce((t, s) => t + s.emPreparo, 0), ["pedido em preparo", "pedidos em preparo"]) },
        { id: "sem", nome: "Falta impressora", valor: inteiro(quantos("sem")), nota: quantos("sem") ? "aparece só na tela" : "todos imprimem" },
        ...(quantos("inativos") ? [{ id: "inativos", nome: "Inativos", valor: inteiro(quantos("inativos")), nota: "só no histórico" }] : []),
      ]} />}
      {aviso && <div className="wz-aviso-geral" style={{ marginBottom: 16 }}><Aviso aviso={aviso} /></div>}
      {semSetor.length > 0 && primeiro && (
        <Alerta titulo={`${plural(semSetor.length, PRODUTO)} sem setor`} acao="Escolher o setor" ir={() => abrir({ id: primeiro.id })}>
          {semSetor.slice(0, 3).map((p) => p.name).join(", ")}{semSetor.length > 3 && ` e mais ${semSetor.length - 3}`}. Não entram na fila de nenhum setor.
        </Alerta>
      )}
      <div className="rs-corpo">
        <Quadro className="rs-pesquisa" titulo="Setores da cozinha" apoio="Cada produto vai para a fila do seu setor" busca={busca} buscar={todos.length > 1 ? setBusca : undefined} dica="Nome do setor">
          <ul className="op-setores" aria-label="Setores">
            {lista.map((s) => (
              <li key={s.id} className={`op-setor${setor && setor.id === s.id ? " op-aberto" : ""}`} data-setor={s.nome}>
                <p className="dp-linha"><b>{s.nome}</b><span className="dp-detalhe">{ativo(s) ? "Ativo" : "Inativo"}</span></p>
                <p className="dp-detalhe">{[plural(s.quantos, PRODUTO), s.descricao].filter(Boolean).join(". ")}</p>
                <p className="op-fila"><b>{s.emPreparo}</b><span className="dp-detalhe">em preparo agora</span><button type="button" className="rs-link" onClick={() => irParaCozinha(s.id)} aria-label={`Ver ${s.nome} na cozinha`}>Ver na cozinha</button></p>
                <p className={`dp-detalhe${s.quantos > 0 && !s.impressoras.length ? " op-ruim" : ""}`}>{sobreImpressora(s)}</p>
                <div className="op-botoes"><Botao variante="ghost" onClick={() => abrir({ id: s.id })}>Produtos</Botao><Botao variante="ghost" onClick={() => abrir({ id: s.id, editar: true })}>Editar</Botao></div>
              </li>
            ))}
          </ul>
          {!lista.length && (todos.length ? <Vazio>Nenhum setor aqui. Mude a busca ou o filtro.</Vazio> : <Vazio titulo="Nenhum setor cadastrado ainda.">Crie setores como chapa, bar e pizzaria para separar a fila da cozinha.</Vazio>)}
        </Quadro>
        {vista?.novo && <Cadastro key="novo" impressoras={impressoras} gravar={gravar} fechar={fechar} />}
        {setor && (vista.editar ? <Cadastro key={`e${setor.id}`} setor={setor} impressoras={impressoras} gravar={gravar} fechar={fechar} /> : <Produtos key={setor.id} setor={setor} setores={setores} produtos={produtos} impressoras={impressoras} salvar={vincular} fechar={fechar} />)}
      </div>
    </Tela>
  );
}
