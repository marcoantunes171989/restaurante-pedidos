import { useMemo, useState } from "react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { pedidoCombinaBuscaCompleta } from "../../../lib/buscaPedido.js";
import { rotuloNumeroPedido } from "../../../lib/numeroPedido.js";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";
import { somaDosItens } from "../../../lib/valorDoItem.js";
import { Cartao } from "../../../components/painel/Cartao.jsx";
import { inteiro, pct, reais } from "../../../components/painel/valores.js";
import { Barras } from "../resultados/Painel.jsx";
import { dias, plural } from "../../../components/painel/formatos.js";
import TabelaDaTela from "../resultados/TabelaDaTela.jsx";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Alerta, Botao, Campo, Detalhe, Faixas, Pares, Tela } from "../../../components/painel/Pecas.jsx";
import { AvisoGeral } from "../../../components/painel/PecasDeCadastro.jsx";
import Campanha from "./Campanha.jsx";
import { GRUPOS, REGRAS_PADRAO, formatarTelefone, linkWhats, montarClientes, quandoFoi, resumoDosClientes } from "./clientes.js";

const UNIDADE = ["cliente", "clientes"];
const FILTRAR = { todos: () => true, fiel: (c) => c.fiel, sumiu: (c) => c.sumiu, risco: (c) => c.risco, novo: (c) => c.grupo === "novo" };
const NOMES = { todos: "Quem compra de você", fiel: "Clientes fiéis", sumiu: "Quem sumiu", risco: "Demorando a voltar", novo: "Clientes novos" };
const faixaDe = (v, limites, nomes) => nomes[limites.findIndex((l) => v <= l)] || nomes.at(-1);
const COLUNAS = [
  { id: "nome", titulo: "Cliente", de: (c) => c.nome, sub: (c) => formatarTelefone(c.telefone), largo: true },
  { id: "ultima", titulo: "Última compra", de: (c) => quandoFoi(c.diasSem), ordem: (c) => c.ultimo, ruim: (c) => c.sumiu },
  { id: "pedidos", titulo: "Pedidos", tipo: "inteiro", de: (c) => c.quantos }, { id: "porPedido", titulo: "Por pedido", tipo: "reais", de: (c) => c.porPedido },
  { id: "gasto", titulo: "Gastou", tipo: "reais", de: (c) => c.gasto, forte: true },
  { id: "grupo", titulo: "Situação", de: (c) => GRUPOS[c.grupo][0], filtro: true, todos: "todas", ruim: (c) => c.grupo === "sumiu" },
  { id: "telefone", titulo: "Telefone", de: (c) => formatarTelefone(c.telefone), soExcel: true }, { id: "costuma", titulo: "Costuma pedir", de: (c) => c.costuma, soExcel: true }, { id: "turno", titulo: "Horário", de: (c) => c.turno, soExcel: true },
  { id: "frequencia", titulo: "Quantidade", de: (c) => faixaDe(c.quantos, [0, 1, 3, 6], ["Nenhum pedido", "1 pedido", "2 a 3 pedidos", "4 a 6 pedidos", "Mais de 6 pedidos"]), filtro: true, todos: "todas", soExcel: true },
  { id: "pontos", titulo: "Pontos", tipo: "inteiro", de: (c) => c.pontos, soExcel: true },
];

function Pontos({ c, recompensas, lancar }) {
  const [valor, setValor] = useState("");
  const n = Number(valor) || 0;
  const ativas = recompensas.filter((r) => r.ativo !== false);
  const fazer = (pontos, tipo, texto, id) => { lancar(c.cliente.id, pontos, tipo, texto, id); setValor(""); };
  return (
    <div>
      <h3>{plural(c.pontos, ["ponto", "pontos"])} de fidelidade</h3>
      <div className="ge-linha" style={{ marginTop: 8 }}>
        <input className="wz-campo pp-controle-livre" inputMode="numeric" aria-label="Quantidade de pontos" placeholder="Quantos" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        <Botao variante="ghost" disabled={n <= 0} onClick={() => fazer(n, "adjust", "Ajuste manual")}>Dar</Botao><Botao variante="ghost" disabled={n <= 0 || n > c.pontos} onClick={() => fazer(-n, "redeem", "Resgate manual")}>Usar</Botao>
      </div>
      {ativas.length > 0 && <ul className="op-itens">{ativas.map((r) => <li key={r.id} style={{ alignItems: "center" }}><span>{r.nome}<span className="dp-detalhe">{plural(r.pontosNecessarios, ["ponto", "pontos"])}</span></span><Botao variante="ghost" disabled={c.pontos < r.pontosNecessarios} onClick={() => fazer(-r.pontosNecessarios, "redeem", `Resgate: ${r.nome}`, r.id)}>Trocar</Botao></li>)}</ul>}
    </div>
  );
}

function Ficha({ c, fechar, recompensas, lancarPontos, verComanda }) {
  const [quantos, setQuantos] = useState(5);
  return (
    <Detalhe titulo={c.nome} sub={`${formatarTelefone(c.telefone)}${c.cliente.criadoEm ? `. Cliente desde ${new Date(c.cliente.criadoEm).toLocaleDateString("pt-BR")}` : ""}`} fechar={fechar}>
      <Pares itens={[["Gastou no período", reais(c.gasto), true], ["Pedidos no período", inteiro(c.quantos)], ["Valor por pedido", reais(c.porPedido)], ["Última compra", quandoFoi(c.diasSem)], ...(c.intervalo != null ? [["Costuma voltar em", c.intervalo < 1 ? "menos de 1 dia" : dias(c.intervalo)]] : []), ...(c.costuma ? [["Costuma pedir", c.costuma], ["Horário", c.turno]] : []), ["Situação", GRUPOS[c.grupo][0]]]} />
      {c.telefone && <div className="op-botoes"><a className="rs-bt rs-principal" href={linkWhats(c.telefone)} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a></div>}
      {lancarPontos && <Pontos c={c} recompensas={recompensas} lancar={lancarPontos} />}
      <div>
        <h3>Pedidos do período</h3>
        {!c.pedidos.length && <p className="dp-detalhe">Nenhuma compra no período escolhido.</p>}
        <ul className="op-itens ge-itens">
          {c.pedidos.slice(0, quantos).map((o) => (
            <li key={o.id}><span>{verComanda ? <button type="button" className="rs-link" onClick={() => verComanda(o.id)}>{rotuloNumeroPedido(o)}</button> : rotuloNumeroPedido(o)}<span className="dp-detalhe">{new Date(o.createdAtISO).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}. {o.paymentStatus === "paid" ? "Pago" : "Em aberto"}. {(o.items || []).map((i) => `${i.quantity} ${i.name}`).join(", ")}</span></span><span>{reais(somaDosItens(o.items))}</span></li>
          ))}
        </ul>
        {c.pedidos.length > quantos && <Botao variante="ghost" onClick={() => setQuantos(quantos + 20)}>Ver mais</Botao>}
      </div>
    </Detalhe>
  );
}

function Regras({ regras, salvar, fechar }) {
  const [f, setF] = useState(() => ({ vipPedidos: String(regras.vipPedidos), vipValor: String(regras.vipValor), inatividadeDias: String(regras.inatividadeDias) }));
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  const campo = (nome) => ({ inputMode: "numeric", value: f[nome], onChange: (e) => setF({ ...f, [nome]: e.target.value.replace(/\D/g, "").slice(0, 6) }) });
  async function gravar(e) {
    e.preventDefault();
    setEstado({ salvando: true, aviso: null });
    const ok = await salvar(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Math.max(1, Number(v) || 0)])));
    if (ok === false) setEstado({ salvando: false, aviso: { tipo: "erro", texto: "Não foi possível salvar as regras." } });
  }
  return (
    <Detalhe titulo="Regras" sub="Como o sistema separa fiéis e sumidos." fechar={fechar}>
      <form className="op-campos" onSubmit={gravar}>
        <Campo rotulo="Fiel a partir de quantos pedidos" {...campo("vipPedidos")} />
        <Campo rotulo="Ou gastando a partir de (R$)" {...campo("vipValor")} ajuda="Basta atingir um dos dois no período." />
        <Campo rotulo="Sumiu depois de quantos dias sem comprar" {...campo("inatividadeDias")} />
        <Aviso aviso={estado.aviso} />
        <div className="op-botoes"><button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar regras"}</button><Botao variante="ghost" onClick={() => setF(Object.fromEntries(Object.entries(REGRAS_PADRAO).map(([k, v]) => [k, String(v)])))}>Voltar ao padrão</Botao></div>
      </form>
    </Detalhe>
  );
}

/** Gestão › Clientes: quem compra, quem voltou e quem sumiu, em todos os canais. */
export default function Clientes({ lojaId = null, campanhaApi, clientes = [], orders = [], fidTransacoes = [], fidRecompensas = [], lancarPontos = null, configCrm = {}, salvarConfigCrm = async () => {}, verComanda, nomeLoja, telas, irPara }) {
  const [faixa, setFaixa] = useState("todos");
  const [vista, setVista] = useState(null); // { id } | { regras }
  const [campanha, setCampanha] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [periodo, setPeriodo] = useState("30");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [agora] = useState(() => Date.now());
  const regras = useMemo(() => ({ ...REGRAS_PADRAO, ...(configCrm || {}) }), [configCrm]);
  const todos = useMemo(() => montarClientes({ clientes, orders, transacoes: fidTransacoes, regras, periodo, ini, fim, agora }), [clientes, orders, fidTransacoes, regras, periodo, ini, fim, agora]);
  const resumo = useMemo(() => resumoDosClientes(todos), [todos]);
  const linhas = useMemo(() => todos.filter(FILTRAR[faixa]), [todos, faixa]);
  const quantos = (f) => inteiro(todos.filter(FILTRAR[f]).length);
  const rotulo = rotuloPeriodoSelecionado(periodo, ini, fim);
  const tabela = useMemo(() => ({
    titulo: NOMES[faixa], unidade: UNIDADE, busca: "Nome, telefone ou pedido", abre: "cliente", linhas, colunas: COLUNAS, combina: (c, busca) => c.pedidos.some((o) => pedidoCombinaBuscaCompleta(o, busca)),
    vazio: clientes.length ? "Nenhum cliente aqui. Mude o filtro ou o período." : "Os clientes entram aqui quando pedem com nome e telefone, pelo WhatsApp ou pelo cardápio externo.",
    noCelular: (c) => ({ detalhe: [GRUPOS[c.grupo][0], c.quantos > 0 && plural(c.quantos, ["pedido", "pedidos"]), c.diasSem != null && `Última compra ${quandoFoi(c.diasSem)}`, c.costuma && `Pede ${c.costuma}`].filter(Boolean).join(". "), ruim: c.sumiu }),
  }), [faixa, linhas, clientes.length]);
  const c = vista?.id && todos.find((x) => x.id === vista.id);
  // Só quem já comprou mais de uma vez: quem comprou uma vez e não voltou não é "bom cliente que sumiu".
  const perdidos = todos.filter((x) => x.sumiu && x.noHistorico >= 2);
  const nomes = perdidos.slice(0, 2).map((x) => x.nome);

  return (
    <Tela id="crm" titulo="Clientes" apoio="Quem compra, quem voltou e quem sumiu" telas={telas} irPara={irPara} aberto={!!(c || vista?.regras)}
      acoes={<><FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} /><Botao onClick={() => setCampanha(true)}>Criar campanha</Botao></>}>
      <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todos", nome: "Clientes", valor: inteiro(todos.length), nota: `${plural(resumo.compraram, ["comprou", "compraram"])} no período` }, { id: "fiel", nome: "Fiéis", valor: quantos("fiel"), nota: "compram sempre" },
        { id: "risco", nome: "Demorando", valor: quantos("risco"), nota: "mais que o costume" }, { id: "sumiu", nome: "Sumidos", valor: quantos("sumiu"), nota: `há mais de ${dias(regras.inatividadeDias)}` }, { id: "novo", nome: "Novos", valor: quantos("novo"), nota: "primeira compra" },
      ]} />
      <AvisoGeral aviso={aviso} />
      {faixa === "todos" && perdidos.length > 0 && (
        <Alerta titulo={perdidos.length === 1 ? "1 cliente que voltava sumiu" : `${inteiro(perdidos.length)} clientes que voltavam sumiram`} acao="Ver quem são" ir={() => { setFaixa("sumiu"); setVista(null); }}>
          {nomes.join(" e ")}{perdidos.length > 2 && ` e mais ${perdidos.length - 2}`}. Não compram há mais de {dias(regras.inatividadeDias)}.
        </Alerta>
      )}
      <div className="rs-corpo">
        <TabelaDaTela key={faixa} aba={faixa} tabela={tabela} abrirLinha={(l) => { setAviso(null); setVista({ id: l.id }); }} aberta={c ? c.id : undefined} sobre={() => [["Empresa", nomeLoja || "Restaurante"], ["Período", rotulo]]} />
        {c && <Ficha key={c.id} c={c} fechar={() => setVista(null)} recompensas={fidRecompensas} lancarPontos={lancarPontos} verComanda={verComanda} />}
        {vista?.regras && <Regras regras={regras} fechar={() => setVista(null)} salvar={async (f) => { const ok = await salvarConfigCrm(f); if (ok !== false) { setVista(null); setAviso({ tipo: "ok", texto: "Regras atualizadas." }); } return ok; }} />}
      </div>
      <div className="op-tres">
        <Cartao titulo="Quem mais comprou" vazio={!resumo.compraram}><Barras itens={todos.filter((x) => x.gasto > 0).slice(0, 5).map((x) => ({ nome: x.nome, valor: x.gasto }))} /></Cartao>
        <Cartao titulo="O que eles mais pedem" vazio={!resumo.itens.length}><Barras itens={resumo.itens} texto={inteiro} /></Cartao>
        <Cartao titulo="Quem volta">
          <Pares itens={[["Compraram no período", inteiro(resumo.compraram)], ["Voltaram a comprar", resumo.taxa == null ? "—" : `${inteiro(resumo.voltaram)} (${pct(resumo.taxa)})`], ["Tempo entre compras", resumo.intervalo == null ? "—" : dias(resumo.intervalo)], ["Gasto total", reais(resumo.gasto), true]]} />
          <div className="op-botoes" style={{ marginTop: 14 }}><Botao variante="ghost" onClick={() => setVista({ regras: true })}>Mudar as regras</Botao></div>
        </Cartao>
      </div>
      {campanha && <Campanha lojaId={lojaId} api={campanhaApi} clientes={linhas} segmento={NOMES[faixa]} fechar={() => setCampanha(false)} />}
    </Tela>
  );
}
