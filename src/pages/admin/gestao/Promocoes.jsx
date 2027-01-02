import { useState } from "react";
import SeletorDiasSemana from "../../../components/common/SeletorDiasSemana.jsx";
import { horaCurta } from "../../../lib/periodos.js";
import { TIPOS_PROMOCAO, promoResumoDesconto, relogioDaLoja, rotuloDoTipo } from "../../../app/promocaoRegras.js";
import { inteiro } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Botao, Campo, Chave, Detalhe, Faixas, Linha, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { AvisoGeral, CampoReais, Excluir } from "../../../components/painel/PecasDeCadastro.jsx";
import { data, erroDaPromocao, situacaoDaPromocao } from "./promocoes.js";
import { numeroDeTexto } from "../../../lib/valorEmReais.js";

const UNIDADE = ["promoção", "promoções"];
// Produtos da promoção: a lista nova (produtoIds) ou o produtoId antigo.
const idsDeProdutos = (p) => (Array.isArray(p?.produtoIds) && p.produtoIds.length ? p.produtoIds : p?.produtoId ? [p.produtoId] : []);
const juntar = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`);

const SITUACAO = { agora: ["Valendo agora", "bom"], depois: ["Agendada", "atencao"], fim: ["Encerrada", ""], pausada: ["Pausada", ""] };

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
function quando(p) {
  const dias = Array.isArray(p.diasSemana) && p.diasSemana.length > 0 && p.diasSemana.length < 7 ? juntar(p.diasSemana.map((d, i) => (i ? DIAS[d].toLowerCase() : DIAS[d]))) : "Todos os dias";
  const horas = p.horaInicio && p.horaFim ? `das ${horaCurta(p.horaInicio)} às ${horaCurta(p.horaFim)}` : p.horaInicio ? `a partir das ${horaCurta(p.horaInicio)}` : p.horaFim ? `até as ${horaCurta(p.horaFim)}` : "";
  const datas = p.dataInicio && p.dataFim ? `de ${data(p.dataInicio)} a ${data(p.dataFim)}` : p.dataInicio ? `desde ${data(p.dataInicio)}` : p.dataFim ? `até ${data(p.dataFim)}` : "";
  return [dias, horas, datas].filter(Boolean).join(", ");
}

const inicial = (p) => ({
  nome: p?.nome || "", descricao: p?.descricao || "", tipo: p?.tipo || "percentual", descontoPercent: p?.descontoPercent ?? "", descontoValor: p?.descontoValor ?? "",
  produtoIds: idsDeProdutos(p), categoriaId: p?.categoriaId || "", dataInicio: p?.dataInicio || "", dataFim: p?.dataFim || "", horaInicio: p?.horaInicio || "", horaFim: p?.horaFim || "",
  diasSemana: Array.isArray(p?.diasSemana) ? p.diasSemana : [], mostrarCardapio: p?.mostrarCardapio !== false, mostrarTablet: p?.mostrarTablet !== false, ativo: p?.ativo !== false,
});

function Formulario({ fuso, promocao, produtos, categorias, salvar, fechar }) {
  const [f, setF] = useState(() => inicial(promocao));
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  const mudar = (parte) => setF((a) => ({ ...a, ...parte }));
  const campo = (nome) => ({ value: f[nome] || "", onChange: (e) => mudar({ [nome]: e.target.value }) });
  const livres = produtos.filter((p) => !f.produtoIds.includes(p.id));
  async function gravar(e) {
    e.preventDefault();
    const { data: hoje, horaMinuto } = relogioDaLoja(new Date(), fuso);
    const erro = erroDaPromocao(f, promocao, hoje, horaMinuto);
    if (erro) { setEstado({ salvando: false, aviso: { tipo: "erro", texto: erro } }); return; }
    setEstado({ salvando: true, aviso: null });
    if (!(await salvar(f))) setEstado({ salvando: false, aviso: { tipo: "erro", texto: "Não foi possível salvar a promoção." } });
  }
  const valor = numeroDeTexto(String(f.descontoValor));
  return (
    <Detalhe titulo={promocao ? promocao.nome : "Nova promoção"} sub="Diga o que é, quando vale e onde aparece." fechar={fechar}>
      <form className="op-campos" onSubmit={gravar}>
        <Campo rotulo="Nome" {...campo("nome")} placeholder="Terça em dobro" autoFocus={!promocao} />
        <Campo rotulo="Descrição" {...campo("descricao")} placeholder="Opcional" />
        <Campo rotulo="Tipo" {...campo("tipo")} opcoes={TIPOS_PROMOCAO.map((t) => [t.id, t.label])} />
        {f.tipo === "percentual" && <Campo rotulo="Desconto (%)" inputMode="decimal" value={f.descontoPercent} onChange={(e) => mudar({ descontoPercent: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") })} placeholder="10" />}
        {f.tipo === "valor" && <CampoReais id="ge-promo-valor" rotulo="Desconto em reais" valor={valor} mudar={(v) => mudar({ descontoValor: v ?? "" })} />}
        {f.tipo === "combo" && <CampoReais id="ge-promo-combo" rotulo="Preço do combo" valor={valor} mudar={(v) => mudar({ descontoValor: v ?? "" })} ajuda="O cliente leva todos os produtos abaixo por este valor." />}
        <div>
          <Campo rotulo="Produtos" value="" disabled={!livres.length} onChange={(e) => { const id = Number(e.target.value); if (id) mudar({ produtoIds: [...f.produtoIds, id] }); }} opcoes={[["", livres.length ? "Incluir produto" : "Todos incluídos"], ...livres.map((p) => [p.id, p.name])]} ajuda={f.produtoIds.length ? "" : "Sem produto nem categoria, vale para todos."} />
          {f.produtoIds.length > 0 && <ul className="ge-chips" aria-label="Produtos da promoção">{f.produtoIds.map((id) => { const nome = produtos.find((p) => p.id === id)?.name || `Produto ${id}`; return <li key={id}>{nome}<button type="button" aria-label={`Tirar ${nome}`} onClick={() => mudar({ produtoIds: f.produtoIds.filter((x) => x !== id) })}>×</button></li>; })}</ul>}
        </div>
        <Campo rotulo="Categoria" value={f.categoriaId} onChange={(e) => mudar({ categoriaId: e.target.value ? Number(e.target.value) : "" })} opcoes={[["", "Nenhuma"], ...categorias.map((c) => [c.id, c.nome])]} />
        <div className="op-duas"><Campo rotulo="Começa em" type="date" {...campo("dataInicio")} /><Campo rotulo="Termina em" type="date" {...campo("dataFim")} /><Campo rotulo="Das" type="time" {...campo("horaInicio")} /><Campo rotulo="Até" type="time" {...campo("horaFim")} /></div>
        <div><h3>Dias</h3><SeletorDiasSemana selecionados={f.diasSemana} onToggle={(d) => mudar({ diasSemana: f.diasSemana.includes(d) ? f.diasSemana.filter((x) => x !== d) : [...f.diasSemana, d].sort() })} /></div>
        <div><h3>Onde aparece</h3><div className="ge-chaves"><Chave rotulo="Cardápio do cliente" ligada={f.mostrarCardapio} mudar={(v) => mudar({ mostrarCardapio: v })} /><Chave rotulo="Tablet" ligada={f.mostrarTablet} mudar={(v) => mudar({ mostrarTablet: v })} /></div></div>
        <Aviso aviso={estado.aviso} />
        <button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar promoção"}</button>
      </form>
    </Detalhe>
  );
}

/** Gestão › Promoções: o que vale agora, o que está marcado e o que já passou. */
export default function Promocoes({ fuso, promocoes = [], produtos = [], categoriasDb = [], addPromocao, editarPromocao, togglePromocao, removerPromocao, telas, irPara }) {
  const [faixa, setFaixa] = useState("todas");
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState(null); // { nova } | { id }
  const [excluir, setExcluir] = useState(null);
  const [aviso, setAviso] = useState(null);
  const agora = new Date();
  const todas = promocoes.map((p) => ({ ...p, sit: situacaoDaPromocao(p, agora, fuso) })).sort((a, b) => ["agora", "depois", "pausada", "fim"].indexOf(a.sit) - ["agora", "depois", "pausada", "fim"].indexOf(b.sit) || a.nome.localeCompare(b.nome, "pt-BR"));
  const passa = { todas: (p) => p.sit === "agora" || p.sit === "depois", agora: (p) => p.sit === "agora", depois: (p) => p.sit === "depois", paradas: (p) => p.sit === "fim" || p.sit === "pausada" };
  const quantas = (f) => inteiro(todas.filter(passa[f]).length);
  const termo = busca.trim().toLowerCase();
  const lista = todas.filter(passa[faixa]).filter((p) => (!tipo || p.tipo === tipo) && (!termo || `${p.nome} ${p.descricao || ""} ${rotuloDoTipo(p.tipo)}`.toLowerCase().includes(termo)));
  const editando = vista?.id != null && promocoes.find((p) => p.id === vista.id);
  const abrir = (v) => { setAviso(null); setVista(v); };
  const valePara = (p) => [juntar(idsDeProdutos(p).map((id) => produtos.find((x) => x.id === id)?.name).filter(Boolean)), categoriasDb.find((c) => c.id === p.categoriaId)?.nome].filter(Boolean).join(" e ") || "Todos os produtos";
  const ondeAparece = (p) => juntar([p.mostrarCardapio && "no cardápio", p.mostrarTablet && "no tablet"].filter(Boolean));
  async function salvar(f) {
    const ok = editando ? await editarPromocao(editando.id, f) : await addPromocao(f);
    if (ok) { setVista(null); setAviso({ tipo: "ok", texto: editando ? "Promoção atualizada." : "Promoção criada." }); }
    return ok;
  }
  return (
    <Tela id="promocoes" titulo="Promoções" apoio="O que vale hoje e o que já está marcado" telas={telas} irPara={irPara} aberto={!!(vista?.nova || editando)} acoes={<Botao onClick={() => abrir({ nova: true })}>Nova promoção</Botao>}>
      {todas.length > 0 && <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todas", nome: "No calendário", valor: quantas("todas"), nota: "valendo e agendadas" }, { id: "agora", nome: "Valendo agora", valor: quantas("agora"), nota: "o cliente já vê" },
        { id: "depois", nome: "Agendadas", valor: quantas("depois"), nota: "entram no dia e na hora" }, { id: "paradas", nome: "Paradas", valor: quantas("paradas"), nota: "pausadas e encerradas" },
      ]} />}
      <AvisoGeral aviso={aviso} />
      <div className="rs-corpo">
        <Quadro className="rs-pesquisa" titulo={faixa === "paradas" ? "Pausadas e encerradas" : "Promoções"} apoio={plural(lista.length, UNIDADE)} busca={busca} buscar={todas.length > 1 ? setBusca : undefined} dica="Nome da promoção"
          acoes={todas.length > 1 && <select className="rs-filtro pp-controle-livre" aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Tipo: todos</option>{TIPOS_PROMOCAO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>}>
          <ul className="op-linhas" aria-label="Promoções">
            {lista.map((p) => {
              const resumo = promoResumoDesconto(p).replace("% OFF", "% de desconto").replace(/^− /, "Desconto de ");
              return (
                <Linha key={p.id} titulo={p.nome} situacao={SITUACAO[p.sit][0]} tom={SITUACAO[p.sit][1]} texto={`${resumo}. ${valePara(p)}`} extra={`${quando(p)}. ${ondeAparece(p) ? `Aparece ${ondeAparece(p)}` : "Oculta para o cliente"}`}>
                  <Botao variante="ghost" aria-label={`Editar ${p.nome}`} onClick={() => abrir({ id: p.id })}>Editar</Botao>
                  <Botao variante="ghost" aria-label={`${p.ativo ? "Pausar" : "Ligar"} ${p.nome}`} onClick={() => togglePromocao(p.id)}>{p.ativo ? "Pausar" : "Ligar"}</Botao>
                  <Botao variante="danger" aria-label={`Excluir ${p.nome}`} onClick={() => setExcluir(p)}>Excluir</Botao>
                </Linha>
              );
            })}
          </ul>
          {!lista.length && (todas.length ? <Vazio>Nenhuma promoção aqui. Mude a busca ou o filtro.</Vazio> : <Vazio titulo="Nenhuma promoção cadastrada.">Crie a primeira para destacar uma oferta no cardápio e no tablet.</Vazio>)}
        </Quadro>
        {(vista?.nova || editando) && <Formulario key={editando ? editando.id : "nova"} fuso={fuso} promocao={editando || null} produtos={produtos} categorias={categoriasDb} salvar={salvar} fechar={() => setVista(null)} />}
      </div>
      {excluir && <Excluir titulo="Excluir promoção?" nome={excluir.nome} excluir={async () => { await removerPromocao(excluir.id); }} fechar={() => setExcluir(null)} />}
    </Tela>
  );
}
