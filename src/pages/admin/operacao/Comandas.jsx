import { useMemo, useState } from "react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { useParametrosCaixa } from "../../../hooks/useParametrosCaixa";
import { pedidoCombinaBuscaCompleta } from "../../../lib/buscaPedido";
import { rotuloNumeroPedido } from "../../../lib/numeroPedido";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";
import { intervaloPeriodo } from "../../../lib/relatorios/analiseVendas.js";
import { supabase } from "../../../lib/supabase";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { baixarExcel } from "../../../components/painel/exportar.js";
import { plural } from "../../../components/painel/formatos.js";
import { BotoesDeExportar } from "../../../components/painel/Pesquisa.jsx";
import TabelaDaTela from "../resultados/TabelaDaTela.jsx";
import { Botao, Detalhe, Faixas, Itens, Pares, Passos, Tela } from "../../../components/painel/Pecas.jsx";
import { SITUACOES, etapasDaComanda, montarComanda, nomeDaMesa, resumoDosItens, tempo } from "./comandas.js";
import { abrirPdfDaComanda } from "./pdfDaComanda.js";

const UNIDADE = ["comanda", "comandas"];
const FILTRAR = {
  abertas: (c) => !c.encerrada, cozinha: (c) => c.sit === "aberta" || c.sit === "em_preparo", prontas: (c) => c.sit === "pronta", pagar: (c) => c.sit === "aguardando_pagamento", encerradas: (c) => c.encerrada,
};
const somar = (l) => l.reduce((t, c) => t + c.total, 0);
const ondeEsta = (c) => [nomeDaMesa(c.mesa), c.cliente].filter(Boolean).join(", ") || "Sem mesa";
const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

const colunasDe = (encerradas, media) => [
  { id: "comanda", titulo: "Comanda", de: (c) => c.nome }, { id: "mesa", titulo: "Mesa", de: ondeEsta }, { id: "itens", titulo: "Pedido", de: (c) => resumoDosItens(c.itens) },
  { id: "situacao", titulo: "Situação", de: (c) => SITUACOES[c.sit][0], ruim: (c) => c.sit === "cancelada", filtro: true, todos: "todas" },
  encerradas ? { id: "quando", titulo: "Abriu em", de: (c) => quando(c.desde), ordem: (c) => c.desde } : { id: "tempo", titulo: "Tempo", de: (c) => tempo(c.minutos), ordem: (c) => c.minutos, ruim: (c) => media > 0 && c.minutos > media * 1.5 },
  { id: "total", titulo: "Total", tipo: "reais", de: (c) => c.total, forte: true },
  { id: "origem", titulo: "Origem", de: (c) => (c.externa ? "Entrega e retirada" : "Na loja"), filtro: true, todos: "todas", soExcel: true },
  ...(encerradas ? [] : [{ id: "quando", titulo: "Abriu em", de: (c) => quando(c.desde), soExcel: true }]), { id: "duracao", titulo: "Duração", tipo: "minutos", de: (c) => c.minutos, soExcel: true },
  { id: "numero", titulo: "Pedido nº", de: (c) => rotuloNumeroPedido(c.pedido), soExcel: true }, { id: "codigo", titulo: "Código", de: (c) => c.codigo, soExcel: true },
  { id: "pagamento", titulo: "Pagamento", de: (c) => c.forma, soExcel: true }, { id: "subtotal", titulo: "Subtotal", tipo: "reais", de: (c) => c.subtotal, soExcel: true }, { id: "taxa", titulo: "Taxa de serviço", tipo: "reais", de: (c) => c.taxa, soExcel: true },
];

function DetalheDaComanda({ c, fechar, catDe, prefixoLoja, loja }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = () => Promise.resolve(navigator.clipboard?.writeText(c.codigo)).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1600); }).catch(() => {});
  const exportar = (formato) => (formato === "PDF" ? abrirPdfDaComanda(c, { catDe, prefixoLoja, origin: window.location.origin }) : baixarExcel(c.nome, [{
    nome: c.nome, linhas: c.itens, colunas: [{ id: "nome", titulo: "Item" }, { id: "qtd", titulo: "Quantidade", tipo: "inteiro" }, { id: "valor", titulo: "Valor", tipo: "reais" }, { id: "obs", titulo: "Observação" }],
  }], [["Empresa", loja], ["Mesa", ondeEsta(c)], ["Situação", SITUACOES[c.sit][0]], ["Subtotal", reais(c.subtotal)], ["Taxa de serviço", reais(c.taxa)], ["Total", reais(c.total)]]));
  const [nome, etapa] = SITUACOES[c.sit];
  const etapas = etapasDaComanda(c);
  return (
    <Detalhe titulo={c.nome} sub={[ondeEsta(c), c.nome.startsWith("Comanda") && rotuloNumeroPedido(c.pedido)].filter(Boolean).join(". ")} fechar={fechar}>
      <Passos etapa={etapa} texto={`${nome}, ${c.encerrada ? "durou" : "há"} ${tempo(c.minutos)}`} />
      <Itens itens={c.itens.map((i) => [`${i.qtd} ${i.nome}`, reais(i.valor), i.obs])} />
      <Pares itens={[["Subtotal", reais(c.subtotal)], ["Taxa de serviço", reais(c.taxa)], ["Total", reais(c.total), true], ...(c.forma ? [["Pagamento", c.forma]] : [])]} />
      {etapas.length > 0 && <div><h3>Quanto levou</h3><ul className="op-itens">{etapas.map(([etapaNome, min]) => <li key={etapaNome}><span>{etapaNome}</span><span>{tempo(min)}</span></li>)}</ul></div>}
      <div className="op-botoes"><BotoesDeExportar exportar={exportar} />{c.codigo && <Botao variante="ghost" onClick={copiar}>{copiado ? "Código copiado" : "Copiar código"}</Botao>}</div>
    </Detalhe>
  );
}

/** Operação › Comandas: cada pedido com situação, tempo e valor. Só leitura: receber e fechar fica no Caixa. `inicial`: id do pedido que outra tela mandou abrir. */
export default function Comandas({ orders = [], products = [], lojaPrefixo = "", lojaId = null, nomeLoja = "", telas, irPara, inicial = null }) {
  const [faixa, setFaixa] = useState("abertas");
  const [aberta, setAberta] = useState(inicial == null ? null : String(inicial));
  const [periodo, setPeriodo] = useState("hoje");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const { parametros } = useParametrosCaixa(supabase, lojaId);
  const todas = useMemo(() => orders.map((o) => montarComanda(o, parametros.taxaServico)).sort((a, b) => String(b.desde).localeCompare(String(a.desde))), [orders, parametros.taxaServico]);
  const catDe = useMemo(() => Object.fromEntries(products.filter((p) => p?.name).map((p) => [p.name, p.category || "Outros"])), [products]);

  const rotulo = rotuloPeriodoSelecionado(periodo, ini, fim);
  // Aberta aparece sempre, de qualquer dia: esquecer uma de ontem seria pior. O período vale para as encerradas.
  const recorte = useMemo(() => {
    const [de, ate] = intervaloPeriodo(periodo, ini, fim);
    return todas.filter((c) => !c.encerrada || (c.desde && new Date(c.desde) >= de && new Date(c.desde) <= ate));
  }, [todas, periodo, ini, fim]);
  const da = (f) => recorte.filter(FILTRAR[f]);
  const abertas = da("abertas");
  const media = abertas.length ? abertas.reduce((t, c) => t + (c.minutos || 0), 0) / abertas.length : 0;
  const vendoEncerradas = faixa === "encerradas";
  const linhas = useMemo(() => recorte.filter(FILTRAR[faixa]), [recorte, faixa]);
  const tabela = useMemo(() => ({
    titulo: vendoEncerradas ? "Comandas encerradas" : "Comandas abertas", unidade: UNIDADE, busca: "Comanda, mesa, cliente ou item", abre: "comanda", semPeriodo: !vendoEncerradas, linhas,
    total: linhas.length ? { total: somar(linhas) } : undefined, colunas: colunasDe(vendoEncerradas, media), combina: (c, busca) => pedidoCombinaBuscaCompleta(c.pedido, busca),
    noCelular: (c) => ({ detalhe: `${SITUACOES[c.sit][0]}, ${c.encerrada ? quando(c.desde) : `há ${tempo(c.minutos)}`}. ${ondeEsta(c)}. ${resumoDosItens(c.itens)}`, ruim: c.sit === "cancelada" }),
  }), [linhas, vendoEncerradas, media]);
  const comanda = aberta && todas.find((c) => c.id === aberta);
  const quantas = (f) => inteiro(da(f).length);

  return (
    <Tela id="comandas-gestao" titulo="Comandas" apoio="Pedidos das mesas e do balcão" telas={telas} irPara={irPara} aberto={!!comanda} className="op-comandas"
      acoes={vendoEncerradas && <FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />}>
      <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setAberta(null); }} itens={[
        { id: "abertas", nome: "Em aberto", valor: reais(somar(abertas)), nota: plural(abertas.length, UNIDADE) },
        { id: "cozinha", nome: "Na cozinha", valor: quantas("cozinha"), nota: "recebidas e em preparo" },
        { id: "prontas", nome: "Prontas", valor: quantas("prontas"), nota: "para levar à mesa" },
        { id: "pagar", nome: "Esperando pagar", valor: quantas("pagar"), nota: reais(somar(da("pagar"))) },
        { id: "encerradas", nome: "Encerradas", valor: quantas("encerradas"), nota: rotulo.toLowerCase() },
      ]} />
      <div className="rs-corpo">
        <TabelaDaTela key={faixa} aba={faixa} tabela={tabela} abrirLinha={(c) => setAberta(c.id)} aberta={comanda ? comanda.id : undefined}
          sobre={(semPeriodo) => [["Empresa", nomeLoja || "Restaurante"], semPeriodo ? ["Situação", "de agora"] : ["Período", rotulo]]} />
        {comanda && <DetalheDaComanda key={comanda.id} c={comanda} fechar={() => setAberta(null)} catDe={catDe} prefixoLoja={lojaPrefixo} loja={nomeLoja || "Restaurante"} />}
      </div>
    </Tela>
  );
}
