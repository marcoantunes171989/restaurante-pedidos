import { useEffect, useState } from "react";
import { Clock, Copy, Crown, Download, Eye, MessageCircle, Phone, Repeat, SlidersHorizontal, UserPlus, Users, Wallet } from "lucide-react";
import { BarraDeAcoes, BotaoAcao, Cartao, Composicao, Dado, GradeIndicadores, GraficoColunas, Indicador, Paginador, Ranking, Vazio } from "../../components/graficos/Graficos.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { baixarCsv } from "../../lib/relatorios/exportacao.js";
import { mediana } from "../../lib/relatorios/analiseVendas.js";
import { statusMap } from "../statusPedido";
import { CupomNaoFiscalModal } from "./CupomNaoFiscalModal.jsx";
import { CLIENTE_STATUS, CLIENTE_TIER } from "./coresDosEmblemas.js";
import { ModalVisualizarCupom } from "./cupomVisual.jsx";
import { BadgeCliente, IconAcaoCliente } from "./emblemas.jsx";
import { CAMPO_FILTRO, ROTULO_FILTRO } from "./estilosDosRelatorios.js";
import { DropdownSelect } from "./menusFlutuantes.jsx";
import { ClientePerfilPainel } from "./perfilCliente.jsx";
import { analisarClientes, filtrarClientes, ordenarClientes, POR_PAGINA_CLIENTES, CAMPOS_DE_TEXTO } from "./analiseClientes.js";

// ── Relatório de clientes ─────────────────────────────────────

const COR_STATUS_CLIENTE = { novo: "#012E46", recorrente: "#2F9E52", recuperado: "#2A6F92", ativo: "#5591B0", risco: "#F38525", inativo: "#C81E4A", semDados: "#667085" };
const SITUACOES_NA_ORDEM = ["novo", "recorrente", "recuperado", "ativo", "risco", "inativo", "semDados"];
const COLUNAS_CLIENTES = [
  ["cliente", "Cliente"], ["pedidosPeriodo", "Pedidos"], ["faturamentoPeriodo", "No período"], ["ticketPeriodo", "Ticket"],
  ["faturamentoTotal", "Histórico"], ["diasSemComprar", "Sem comprar"], ["status", "Status"], ["classificacao", "Classe"],
];
const FILTROS_VAZIOS = {
  status: "todos", classe: "todas", canal: "todos", forma: "todas",
  gastoMin: "", gastoMax: "", ticketMin: "", ticketMax: "", pedidosMin: "", diasMin: "",
};
const SEM_TELEFONE = "Sem telefone válido cadastrado";

// Telefone válido = DDD + número (10 ou 11 dígitos); devolve só os dígitos.
function digitosDoTelefone(telefone) {
  const digitos = String(telefone || "").replace(/\D/g, "");
  return digitos.length >= 10 && digitos.length <= 11 ? digitos : null;
}

const textoDiasSemComprar = (c) => {
  if (c.diasSemComprar == null) return "—";
  return c.diasSemComprar === 0 ? "hoje" : `${c.diasSemComprar} dia(s)`;
};
const textoClientes = (n) => `${n} cliente(s)`;

function CampoFiltroTexto({ rotulo, valor, aoMudar, dica, modo = "decimal" }) {
  const permitido = modo === "decimal" ? /[^\d.,]/g : /[^\d]/g;
  return (
    <div>
      <label className={ROTULO_FILTRO}>{rotulo}</label>
      <input value={valor} onChange={(e) => aoMudar(e.target.value.replace(permitido, ""))} placeholder={dica} inputMode={modo} className={CAMPO_FILTRO} aria-label={rotulo} />
    </div>
  );
}

function CampoFiltroLista({ rotulo, valor, aoSelecionar, opcoes }) {
  return (
    <div>
      <label className={ROTULO_FILTRO}>{rotulo}</label>
      <DropdownSelect ariaLabel={rotulo} valor={valor} onSelecionar={aoSelecionar} className={`${CAMPO_FILTRO} flex items-center justify-between text-left`} opcoes={opcoes} />
    </div>
  );
}

const opcoesDe = (primeira, lista) => [primeira, ...lista.map((valor) => ({ valor, rotulo: valor }))];
const opcoesDoMapa = (primeira, mapa) => [primeira, ...Object.keys(mapa).map((chave) => ({ valor: chave, rotulo: mapa[chave].label }))];

function PainelDeFiltros({ filtros, definir, canais, formas, ativos, aoLimpar }) {
  return (
    <div className="pp-anim-fade mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
      <CampoFiltroLista rotulo="Status" valor={filtros.status} aoSelecionar={(v) => definir("status", v)} opcoes={opcoesDoMapa({ valor: "todos", rotulo: "Todos" }, CLIENTE_STATUS)} />
      <CampoFiltroLista rotulo="Classificação" valor={filtros.classe} aoSelecionar={(v) => definir("classe", v)} opcoes={opcoesDoMapa({ valor: "todas", rotulo: "Todas" }, CLIENTE_TIER)} />
      <CampoFiltroLista rotulo="Canal" valor={filtros.canal} aoSelecionar={(v) => definir("canal", v)} opcoes={opcoesDe({ valor: "todos", rotulo: "Todos" }, canais)} />
      <CampoFiltroLista rotulo="Forma de pagamento" valor={filtros.forma} aoSelecionar={(v) => definir("forma", v)} opcoes={opcoesDe({ valor: "todas", rotulo: "Todas" }, formas)} />
      <CampoFiltroTexto rotulo="Gasto mínimo" valor={filtros.gastoMin} aoMudar={(v) => definir("gastoMin", v)} dica="R$ 0" />
      <CampoFiltroTexto rotulo="Gasto máximo" valor={filtros.gastoMax} aoMudar={(v) => definir("gastoMax", v)} dica="R$ 999" />
      <CampoFiltroTexto rotulo="Ticket mínimo" valor={filtros.ticketMin} aoMudar={(v) => definir("ticketMin", v)} dica="R$ 0" />
      <CampoFiltroTexto rotulo="Ticket máximo" valor={filtros.ticketMax} aoMudar={(v) => definir("ticketMax", v)} dica="R$ 999" />
      <CampoFiltroTexto rotulo="Pedidos (mín.)" valor={filtros.pedidosMin} aoMudar={(v) => definir("pedidosMin", v)} dica="0" modo="numeric" />
      <CampoFiltroTexto rotulo="Dias sem comprar (mín.)" valor={filtros.diasMin} aoMudar={(v) => definir("diasMin", v)} dica="0" modo="numeric" />
      {ativos && <button type="button" onClick={aoLimpar} className="col-span-2 text-left text-xs font-semibold text-[#012E46] underline lg:col-span-4">Limpar filtros</button>}
    </div>
  );
}

function BotoesDoCliente({ cliente: c, carregandoAcao, aoVerPerfil, aoWhatsApp, aoCopiarTelefone, aoCopiarCadastro }) {
  const temTelefone = !!digitosDoTelefone(c.telefone);
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <IconAcaoCliente icone={<Eye className="h-4 w-4" />} label="Ver perfil" onClick={() => aoVerPerfil(c)} />
      <IconAcaoCliente icone={<MessageCircle className="h-4 w-4" />} label={temTelefone ? "Enviar WhatsApp" : SEM_TELEFONE} disabled={!temTelefone} onClick={() => aoWhatsApp(c)} />
      <IconAcaoCliente icone={<Phone className="h-4 w-4" />} label={temTelefone ? "Copiar telefone" : SEM_TELEFONE} disabled={!temTelefone} carregando={carregandoAcao === `telefone:${c.cliente}`} onClick={() => aoCopiarTelefone(c)} />
      <IconAcaoCliente icone={<Copy className="h-4 w-4" />} label="Copiar cadastro" carregando={carregandoAcao === `cadastro:${c.cliente}`} onClick={() => aoCopiarCadastro(c)} />
    </div>
  );
}

function CartoesDeClientes({ clientes, botoes, aoVerPerfil }) {
  return (
    <ul className="grid gap-2 md:grid-cols-2 xl:hidden">
      {clientes.map((c) => (
        <li key={c.cliente} className="min-w-0 rounded-xl border border-[var(--pp-border)] p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-[1_1_9rem]">
              <button type="button" onClick={() => aoVerPerfil(c)} className="text-left text-sm font-semibold text-[#012E46] [overflow-wrap:anywhere]">{c.cliente}</button>
              <p className="text-[11px] text-[var(--pp-text-muted)]">{c.telefone || "Sem telefone"}</p>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-1"><BadgeCliente mapa={CLIENTE_STATUS} chave={c.status} /><BadgeCliente mapa={CLIENTE_TIER} chave={c.classificacao} /></div>
          </div>
          <dl className="my-2 grid grid-cols-2 gap-2 min-[380px]:grid-cols-3">
            <Dado rotulo="No período">{formatCurrency(c.faturamentoPeriodo)}</Dado>
            <Dado rotulo="Pedidos">{c.pedidosPeriodo}</Dado>
            <Dado rotulo="Última">{textoDiasSemComprar(c)}</Dado>
          </dl>
          {botoes(c)}
        </li>
      ))}
    </ul>
  );
}

function TabelaDeClientes({ clientes, ordenacao, aoOrdenar, botoes, aoVerPerfil }) {
  const sentidoAria = (campo) => {
    if (ordenacao.campo !== campo) return "none";
    return ordenacao.dir === "asc" ? "ascending" : "descending";
  };
  const setaDaColuna = (campo) => {
    if (ordenacao.campo !== campo) return "";
    return ordenacao.dir === "desc" ? " ▼" : " ▲";
  };
  return (
    <table className="hidden w-full border-collapse text-[13px] xl:table">
      <thead className="text-[10px] uppercase tracking-wider text-[var(--pp-text-muted)]">
        <tr>
          {COLUNAS_CLIENTES.map(([campo, rotulo]) => (
            <th key={campo} aria-sort={sentidoAria(campo)} className="border-b border-[var(--pp-border)] px-2 py-2 text-left">
              <button type="button" onClick={() => aoOrdenar(campo)} className="font-semibold uppercase hover:text-[#012E46]">{rotulo}{setaDaColuna(campo)}</button>
            </th>
          ))}
          <th className="border-b border-[var(--pp-border)] px-2 py-2 text-left">Ações</th>
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {clientes.map((c) => (
          <tr key={c.cliente} onClick={() => aoVerPerfil(c)} className="cursor-pointer border-b border-[#F1F4F6] hover:bg-[rgba(1,46,70,0.04)]">
            <td className="px-2 py-2"><span className="block font-semibold text-[#012E46]">{c.cliente}</span><span className="block text-[11px] text-[var(--pp-text-muted)]">{c.telefone || "—"}</span></td>
            <td className="px-2 py-2 text-[var(--pp-text-body)]">{c.pedidosPeriodo}</td>
            <td className="px-2 py-2 font-semibold text-[#012E46]">{formatCurrency(c.faturamentoPeriodo)}</td>
            <td className="px-2 py-2 text-[var(--pp-text-muted)]">{formatCurrency(c.ticketPeriodo)}</td>
            <td className="px-2 py-2 text-[var(--pp-text-body)]">{formatCurrency(c.faturamentoTotal)}</td>
            <td className="px-2 py-2 text-[var(--pp-text-muted)]">{textoDiasSemComprar(c)}</td>
            <td className="px-2 py-2"><BadgeCliente mapa={CLIENTE_STATUS} chave={c.status} /></td>
            <td className="px-2 py-2"><BadgeCliente mapa={CLIENTE_TIER} chave={c.classificacao} /></td>
            <td className="px-2 py-2">{botoes(c)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ListaDeAcoesSugeridas({ acoes, aoAbrir }) {
  if (acoes.length === 0) return <Vazio titulo="Nenhuma ação pendente." dica="Sem clientes em risco no período." />;
  return (
    <ul className="space-y-2">
      {acoes.map((grupo) => (
        <li key={grupo.id} className="rounded-xl border border-[var(--pp-border)] p-3">
          <p className="flex items-baseline justify-between gap-2 text-[13px] font-semibold text-[#012E46]"><span>{grupo.titulo}</span><span>{grupo.lista.length}</span></p>
          <p className="text-xs text-[var(--pp-text-muted)]">{grupo.acao}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {grupo.lista.slice(0, 4).map((c) => (
              <button key={c.cliente} type="button" onClick={() => aoAbrir(c)} className="max-w-full pp-cabe rounded-full border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.04)]">{c.cliente}</button>
            ))}
            {grupo.lista.length > 4 && <span className="self-center text-[11px] text-[var(--pp-text-muted)]">+{grupo.lista.length - 4}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function AvisoFlutuante({ aviso }) {
  const erro = aviso.tipo === "error";
  return (
    <div
      role="status"
      aria-live="polite"
      className="pp-anim-fade fixed bottom-5 left-1/2 z-[200] w-[calc(100%-2.5rem)] max-w-sm -translate-x-1/2 rounded-xl border bg-white px-4 py-3 text-xs font-semibold shadow-[0_12px_32px_rgba(13,27,42,0.16)]"
      style={{ borderColor: erro ? "#C81E4A" : "#2F9E52", color: erro ? "#C81E4A" : "#1F7A3D" }}
    >
      {aviso.texto}
    </div>
  );
}

export function RelatorioClientes({ orders, products, filtrados, periodo, ini, fim, lojaInfo }) {
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState({ campo: "faturamentoPeriodo", dir: "desc" });
  const [filtros, setFiltros] = useState(FILTROS_VAZIOS);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [perfil, setPerfil] = useState(null);
  const [aviso, setAviso] = useState({ texto: "", tipo: "success" });
  const [carregandoAcao, setCarregandoAcao] = useState(null);
  const [pedidoVisualizar, setPedidoVisualizar] = useState(null);
  const [cupomSel, setCupomSel] = useState(null);

  const definirFiltro = (campo, valor) => setFiltros((atuais) => ({ ...atuais, [campo]: valor }));

  const analise = analisarClientes({ orders, products, filtrados, periodo, ini, fim, agora: Date.now() });
  const { ranking, resumo, acoes, canais, formas } = analise;

  const clientesFiltrados = filtrarClientes(ranking, { busca, ...filtros }, analise.pedidosPorTelefone);
  const ordenados = ordenarClientes(clientesFiltrados, ordenacao);
  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / POR_PAGINA_CLIENTES));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = ordenados.slice((paginaAtual - 1) * POR_PAGINA_CLIENTES, paginaAtual * POR_PAGINA_CLIENTES);
  const { status, classe, canal, forma, gastoMin, gastoMax, ticketMin, ticketMax, pedidosMin, diasMin } = filtros;
  useEffect(() => { setPagina(1); }, [periodo, ini, fim, busca, status, classe, canal, forma, gastoMin, gastoMax, ticketMin, ticketMax, pedidosMin, diasMin, ordenacao]);

  const filtrosAtivos = status !== "todos" || classe !== "todas" || canal !== "todos" || forma !== "todas"
    || !!gastoMin || !!gastoMax || !!ticketMin || !!ticketMax || !!pedidosMin || !!diasMin;

  function ordenarPor(campo) {
    setOrdenacao((atual) => (atual.campo === campo
      ? { campo, dir: atual.dir === "desc" ? "asc" : "desc" }
      : { campo, dir: "desc" }));
  }

  function mostrarAviso(texto, tipo = "success") {
    setAviso({ texto, tipo });
    setTimeout(() => setAviso({ texto: "", tipo: "success" }), 2000);
  }
  async function copiarParaAreaDeTransferencia(chaveAcao, texto, mensagemOk) {
    setCarregandoAcao(chaveAcao);
    try {
      await navigator.clipboard.writeText(texto);
      mostrarAviso(mensagemOk);
    } catch {
      mostrarAviso("Não foi possível copiar.", "error");
    } finally {
      setCarregandoAcao(null);
    }
  }
  function copiarTelefone(c) {
    if (!digitosDoTelefone(c.telefone)) { mostrarAviso("Cliente sem telefone válido cadastrado.", "error"); return; }
    copiarParaAreaDeTransferencia(`telefone:${c.cliente}`, c.telefone, "Telefone copiado.");
  }
  function copiarCadastro(c) {
    const linhas = [
      `Nome: ${c.cliente}`, `Telefone: ${c.telefone || "—"}`, `Total de pedidos: ${c.totalPedidosVida}`,
      `Faturamento: ${formatCurrency(c.faturamentoTotal)}`, `Ticket médio: ${formatCurrency(c.ticketMedioVida)}`,
      `Última compra: ${c.ultima ? c.ultima.toLocaleDateString("pt-BR") : "—"}`, `Status: ${CLIENTE_STATUS[c.status]?.label || c.status}`,
    ];
    copiarParaAreaDeTransferencia(`cadastro:${c.cliente}`, linhas.join("\n"), "Cadastro copiado.");
  }
  function abrirWhatsApp(c) {
    const digitos = digitosDoTelefone(c.telefone);
    if (!digitos) { mostrarAviso("Cliente sem telefone válido cadastrado.", "error"); return; }
    const mensagem = `Olá, ${c.cliente}. Tudo bem? Estamos entrando em contato pelo Pedido Prime.`;
    window.open(`https://wa.me/55${digitos}?text=${encodeURIComponent(mensagem)}`, "_blank");
  }
  function exportarHistorico(c) {
    if (!c.ultimosPedidos?.length) { mostrarAviso("Este cliente não tem pedidos para exportar.", "error"); return; }
    baixarCsv(
      `historico-${c.cliente.replace(/[^a-z0-9]+/gi, "-")}.csv`,
      ["Cupom", "Data", "Valor", "Status", "Mesa/Canal", "Itens", "Forma de pagamento"],
      c.ultimosPedidos.map((p) => [
        p.id, p.quando ? p.quando.toLocaleString("pt-BR") : "", Number(p.valor.toFixed(2)), statusMap[p.status]?.label || p.status,
        p.pedidoObj?.table || "Balcão", p.pedidoObj?.items?.reduce((s, it) => s + it.quantity, 0) || 0, p.pedidoObj?.pagamentoForma || "",
      ]),
    );
    mostrarAviso("Histórico exportado.");
  }
  function exportarClientes() {
    baixarCsv(
      `relatorio-clientes-${periodo}.csv`,
      ["Cliente", "Telefone", "Pedidos no período", "Faturamento no período", "Pedidos na vida", "Faturamento histórico", "Ticket médio", "Margem estimada", "Primeira compra", "Última compra", "Status", "Classificação", "Canal", "Forma de pagamento"],
      ordenados.map((c) => [
        c.cliente, c.telefone || "", c.pedidosPeriodo, Number(c.faturamentoPeriodo.toFixed(2)), c.totalPedidosVida, Number(c.faturamentoTotal.toFixed(2)), Number(c.ticketMedioVida.toFixed(2)), Number(c.lucroGerado.toFixed(2)),
        c.primeira ? c.primeira.toLocaleDateString("pt-BR") : "", c.ultima ? c.ultima.toLocaleDateString("pt-BR") : "", CLIENTE_STATUS[c.status]?.label || c.status, CLIENTE_TIER[c.classificacao]?.label || "", c.canalPredominante, c.formaPagamentoFavorita || "",
      ]),
    );
  }

  const botoes = (c) => (
    <BotoesDoCliente cliente={c} carregandoAcao={carregandoAcao} aoVerPerfil={setPerfil} aoWhatsApp={abrirWhatsApp} aoCopiarTelefone={copiarTelefone} aoCopiarCadastro={copiarCadastro} />
  );
  const abrirPorNome = (nome) => setPerfil(ranking.find((c) => c.cliente === nome) || null);

  // Indicadores do topo.
  const contar = (condicao) => ranking.filter(condicao).length;
  const faixa = (rotulo, condicao) => ({ rotulo, valor: contar(condicao) });
  const { recorrentes, intervalosEntreCompras, concentracaoTopo: topo, pagosIdentificados, faturamentoIdentificado } = analise;
  const semPeriodo = periodo === "tudo";
  const faixasFrequencia = [
    faixa("1", (c) => c.totalPedidosVida === 1),
    faixa("2–4", (c) => c.totalPedidosVida >= 2 && c.totalPedidosVida <= 4),
    faixa("5–10", (c) => c.totalPedidosVida >= 5 && c.totalPedidosVida <= 10),
    faixa("11+", (c) => c.totalPedidosVida > 10),
  ];
  const faixasTicket = [
    faixa("até 30", (c) => c.ticketMedioVida > 0 && c.ticketMedioVida <= 30),
    faixa("30–70", (c) => c.ticketMedioVida > 30 && c.ticketMedioVida <= 70),
    faixa("70–150", (c) => c.ticketMedioVida > 70 && c.ticketMedioVida <= 150),
    faixa("150+", (c) => c.ticketMedioVida > 150),
  ];
  const situacaoDaBase = SITUACOES_NA_ORDEM
    .map((s) => ({
      rotulo: s === "semDados" ? "Sem data" : CLIENTE_STATUS[s].label,
      valor: contar((c) => c.status === s),
      cor: COR_STATUS_CLIENTE[s],
    }))
    .filter((parte) => parte.valor > 0);

  return (
    <div className="space-y-3">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportarClientes} disabled={!ordenados.length}>Exportar CSV</BotaoAcao>
      </BarraDeAcoes>
      {aviso.texto && <AvisoFlutuante aviso={aviso} />}

      <GradeIndicadores colunas={6}>
        <Indicador rotulo="Clientes identificados" valor={ranking.length.toLocaleString("pt-BR")} icone={Users} detalhe="Com nome ou telefone no pedido" />
        <Indicador rotulo="Clientes novos" valor={semPeriodo ? "—" : contar((c) => c.status === "novo")} icone={UserPlus} detalhe={semPeriodo ? "Escolha um período" : "Primeira compra no período"} />
        <Indicador rotulo="Fidelização" valor={ranking.length ? `${Math.round((recorrentes.length / ranking.length) * 100)}%` : "—"} icone={Repeat} detalhe={`${recorrentes.length} compraram mais de uma vez`} />
        <Indicador rotulo="Valor médio por cliente" valor={ranking.length ? formatCurrency(ranking.reduce((s, c) => s + c.faturamentoTotal, 0) / ranking.length) : "—"} icone={Wallet} detalhe="Histórico completo" />
        <Indicador rotulo="Intervalo entre compras" valor={intervalosEntreCompras.length ? `${Math.round(mediana(intervalosEntreCompras))} dia(s)` : "—"} icone={Clock} detalhe="Mediana de quem voltou" />
        <Indicador rotulo="Concentração" valor={topo ? `${Math.round(topo.participacao)}%` : "—"} icone={Crown} detalhe={topo ? `das vendas vêm de ${topo.clientes} cliente(s) (top 20%)` : "Sem vendas identificadas"} />
      </GradeIndicadores>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Vendas com cliente identificado" descricao="Quanto do faturamento dá para acompanhar">
          <Composicao
            vazio="Nenhuma venda no período."
            partes={[
              { rotulo: "Identificadas", valor: faturamentoIdentificado, cor: "#012E46", detalhe: `${pagosIdentificados.length} pedido(s)` },
              { rotulo: "Sem identificação", valor: Math.max(0, resumo.faturamento - faturamentoIdentificado), cor: "#F38525", detalhe: `${resumo.qtdPagos - pagosIdentificados.length} pedido(s) · peça nome ou telefone no fechamento` },
            ]}
          />
        </Cartao>
        <Cartao titulo="Situação da base" descricao="Clientes que compraram no período">
          <Composicao formatar={textoClientes} vazio="Sem clientes identificados." partes={situacaoDaBase} />
        </Cartao>
        <Cartao titulo="Frequência de compra" descricao="Pedidos de cada cliente em todo o histórico">
          <GraficoColunas formatar={textoClientes} formatarEixo={(v) => v} destacarMaior={false} rotuloMaior="Mais comum" dados={faixasFrequencia} />
        </Cartao>
        <Cartao titulo="Faixa de ticket" descricao="Ticket médio de cada cliente (R$)">
          <GraficoColunas formatar={textoClientes} formatarEixo={(v) => v} destacarMaior={false} rotuloMaior="Mais comum" dados={faixasTicket} />
        </Cartao>
        <Cartao titulo="Clientes que mais compraram" descricao="No período · toque para abrir o perfil">
          <Ranking
            vazio="Sem clientes identificados no período."
            aoClicar={(item) => abrirPorNome(item.chave)}
            itens={analise.maisValiosos.map((c) => ({ chave: c.cliente, rotulo: c.cliente, valor: c.faturamentoPeriodo, detalhe: `${c.pedidosPeriodo} pedido(s)${c.produtoFavorito ? ` · prefere ${c.produtoFavorito}` : ""}` }))}
          />
        </Cartao>
        <Cartao titulo="Ações sugeridas" descricao="Quem procurar e por quê">
          <ListaDeAcoesSugeridas acoes={acoes} aoAbrir={setPerfil} />
        </Cartao>
      </div>

      <Cartao titulo="Todos os clientes" descricao={`${ordenados.length} cliente(s) identificado(s) no período`}>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row">
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, telefone, Pedido Nº, pix, externo…" aria-label="Buscar cliente" className={`${CAMPO_FILTRO} min-w-0 flex-1`} />
          <BotaoAcao icone={SlidersHorizontal} ativo={mostrarFiltros || filtrosAtivos} aria-expanded={mostrarFiltros} onClick={() => setMostrarFiltros((v) => !v)}>Filtros{filtrosAtivos ? " •" : ""}</BotaoAcao>
        </div>
        {mostrarFiltros && (
          <PainelDeFiltros filtros={filtros} definir={definirFiltro} canais={canais} formas={formas} ativos={filtrosAtivos} aoLimpar={() => setFiltros(FILTROS_VAZIOS)} />
        )}

        {visiveis.length === 0 ? (
          <Vazio titulo={ranking.length ? "Nenhum cliente encontrado." : "Nenhum cliente identificado no período."} dica={ranking.length ? "Ajuste a busca ou os filtros." : undefined} />
        ) : (
          <>
            <label className="mb-2 block xl:hidden">
              <span className={ROTULO_FILTRO}>Ordenar por</span>
              <select
                value={ordenacao.campo}
                onChange={(e) => setOrdenacao({ campo: e.target.value, dir: CAMPOS_DE_TEXTO.includes(e.target.value) ? "asc" : "desc" })}
                className={CAMPO_FILTRO}
              >
                {COLUNAS_CLIENTES.map(([campo, rotulo]) => <option key={campo} value={campo}>{rotulo}</option>)}
              </select>
            </label>
            <CartoesDeClientes clientes={visiveis} botoes={botoes} aoVerPerfil={setPerfil} />
            <TabelaDeClientes clientes={visiveis} ordenacao={ordenacao} aoOrdenar={ordenarPor} botoes={botoes} aoVerPerfil={setPerfil} />
          </>
        )}
        <Paginador pagina={paginaAtual} total={ordenados.length} porPagina={POR_PAGINA_CLIENTES} onMudar={setPagina} rotulo="cliente(s)" />
      </Cartao>

      {perfil && (
        <ClientePerfilPainel
          cliente={perfil}
          onFechar={() => setPerfil(null)}
          onWhatsApp={abrirWhatsApp}
          onCopiarTelefone={copiarTelefone}
          onAbrirCupom={setPedidoVisualizar}
          onExportarHistorico={exportarHistorico}
        />
      )}
      {pedidoVisualizar && (
        <ModalVisualizarCupom
          pedido={pedidoVisualizar}
          lojaInfo={lojaInfo}
          custoPorNome={analise.custoPorNome}
          onFechar={() => setPedidoVisualizar(null)}
          onReimprimir={() => { setCupomSel(pedidoVisualizar); setPedidoVisualizar(null); }}
          onEnviar={() => { setCupomSel(pedidoVisualizar); setPedidoVisualizar(null); }}
        />
      )}
      {cupomSel && <CupomNaoFiscalModal pedido={cupomSel} lojaInfo={lojaInfo} onFechar={() => setCupomSel(null)} />}
    </div>
  );
}
