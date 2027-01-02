/**
 * Conferência da Tesouraria (migration 401), às cegas: a pessoa conta, a contagem é gravada, e só então aparecem o
 * valor do sistema e o que o operador informou. Regras em docs/dev/tesouraria.md.
 */
import "./tesouraria.css";
import { useState } from "react";
import { fetchMovimentosCaixa } from "../../../lib/supabase.js";
import { buscarCaixasDaTesouraria, buscarCorrecoes, buscarResultado, comparar, explicarDiferencas, mensagemDaTesouraria } from "../../../lib/tesouraria.js";
import { inteiro } from "../../../components/painel/valores.js";
import { useAosPoucos } from "../../../components/painel/lista.js";
import { Botao, Faixas, Linha, Quadro, Tela, Vazio, VerMais } from "../../../components/painel/Pecas.jsx";
import { useConsulta } from "../relatorios/useConsulta.js";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import Contagem from "./Contagem.jsx";
import Resultado, { LinhaDaCorrecao } from "./Resultado.jsx";
import { DIAS_DO_RESUMO, comSinal, dadosDoCaixa, diaEHora, diasParado, manchete, naoBateu, nomeDoCaixa, porOperador, recentes, situacaoConferida, situacaoPendente, somarDiferencas } from "./contas.js";

const LIMITE = 200; // o do banco
const POR_VEZ_CORRECOES = 100;
const UNIDADE = ["caixa", "caixas"];
const A_CONFERIR = [
  { id: "caixa", titulo: "Caixa", de: (c) => c.pdv || "" }, { id: "operador", titulo: "Operador", de: (c) => c.operador || "" }, { id: "codigo", titulo: "Código", de: (c) => c.codigo || "" },
  { id: "fechou", titulo: "Fechou em", de: (c) => diaEHora(c.fechadoEm) }, { id: "situacao", titulo: "Situação", de: (c) => situacaoPendente(c)[0] },
];
const CONFERIDOS = [
  ...A_CONFERIR.slice(0, 4), { id: "quando", titulo: "Conferido em", de: (c) => diaEHora(c.conferidoEm) }, { id: "por", titulo: "Conferido por", de: (c) => c.conferidoPor || "" },
  { id: "situacao", titulo: "Resultado", de: (c) => (c.resultado ? (c.resultado.bateu ? "Bateu" : "Não bateu") : "Sem contagem") }, { id: "diferenca", titulo: "Diferença", tipo: "reais", de: (c) => c.resultado?.diferenca ?? null },
];
const CORRECOES = [
  { id: "quando", titulo: "Quando", de: (k) => diaEHora(k.quando) }, { id: "de", titulo: "De" }, { id: "para", titulo: "Para" }, { id: "valor", titulo: "Valor", tipo: "reais" },
  { id: "motivo", titulo: "Motivo" }, { id: "por", titulo: "Quem", de: (k) => k.por || "" }, { id: "venda", titulo: "Venda", de: (k) => [k.referencia, k.mesa].filter(Boolean).join(", ") },
];

async function buscarTudo(supabase, lojaId) {
  const [pendentes, conferidos] = await Promise.all([false, true].map((c) => buscarCaixasDaTesouraria(supabase, lojaId, c, LIMITE)));
  if (pendentes.ausente) return { ausente: true };
  return { pendentes: pendentes.caixas, total: pendentes.pendentes, conferidos: conferidos.caixas, correcoes: await buscarCorrecoes(supabase, lojaId) };
}

function Operadores({ caixas }) {
  const linhas = porOperador(caixas);
  return (
    <Quadro titulo="Diferenças por operador" apoio={`Caixas conferidos nos últimos ${DIAS_DO_RESUMO} dias`} className="te-tabela">
      {linhas.length ? (
        <div className="rs-rolar"><table className="rs-tabela">
          <thead><tr><th scope="col">Operador</th><th scope="col" className="rs-n">Não bateram</th><th scope="col" className="rs-n">Saldo</th></tr></thead>
          <tbody>{linhas.map((o) => <tr key={o.operador} data-testid="tesouraria-operador"><th scope="row">{o.operador}</th><td className="rs-n">{o.divergentes} de {o.caixas}</td><td className={`rs-n ${o.saldo < 0 ? "te-ruim" : o.saldo > 0 ? "te-atencao" : "te-bom"}`}>{comSinal(o.saldo)}</td></tr>)}</tbody>
        </table></div>
      ) : <Vazio>Aparece depois da primeira conferência.</Vazio>}
    </Quadro>
  );
}

function Lista({ dados, faixa, abrir, nomeLoja, anteriores, temMais, buscarMais }) {
  const [busca, setBusca] = useState("");
  const [tudo, setTudo] = useState(false); // como nos números do topo, abre nos últimos dias
  const deCorrecao = faixa === "correcoes";
  const aConferir = faixa === "pendentes";
  const daFaixa = deCorrecao ? [...dados.correcoes, ...anteriores] : aConferir ? dados.pendentes : faixa === "diferenca" ? dados.conferidos.filter(naoBateu) : dados.conferidos;
  const todos = aConferir || tudo ? daFaixa : recentes(daFaixa, deCorrecao ? "quando" : "conferidoEm");
  const termo = busca.trim().toLowerCase();
  const texto = (x) => (deCorrecao ? [x.de, x.para, x.motivo, x.por, x.referencia, x.mesa] : [x.pdv, x.operador, x.codigo, x.conferidoPor]).filter(Boolean).join(" ").toLowerCase();
  const lista = todos.filter((x) => !termo || texto(x).includes(termo));
  const [naTela, rodape] = useAosPoucos(lista, `${faixa}|${termo}`);
  const titulo = { pendentes: "Caixas a conferir", conferidos: "Caixas conferidos", diferenca: "Caixas com diferença", correcoes: "Correções de forma" }[faixa];
  const unidade = deCorrecao ? ["correção", "correções"] : UNIDADE;
  const vazio = { pendentes: "Nenhum caixa esperando conferência.", conferidos: "Nenhum caixa conferido neste período.", diferenca: "Nenhum caixa com diferença.", correcoes: "Nenhuma forma de pagamento corrigida." }[faixa];
  return (
    <Quadro titulo={titulo} apoio={`${plural(lista.length, unidade)}${aConferir || tudo ? "" : ` nos últimos ${DIAS_DO_RESUMO} dias`}`} busca={busca} buscar={todos.length > 1 ? setBusca : undefined} dica={deCorrecao ? "Motivo, venda ou pessoa" : "Operador, caixa ou código"}
      exportacao={{ titulo, unidade, colunas: deCorrecao ? CORRECOES : aConferir ? A_CONFERIR : CONFERIDOS, linhas: lista, loja: nomeLoja }}>
      <ul className="op-linhas" aria-label={titulo}>
        {deCorrecao ? naTela.map((k) => <LinhaDaCorrecao key={k.id} k={k} />) : naTela.map((c) => {
          const [situacao, tom] = aConferir ? situacaoPendente(c) : situacaoConferida(c);
          const nome = nomeDoCaixa(c);
          const acao = !aConferir ? "Ver" : c.contagens ? "Continuar" : "Contar";
          return (
            <Linha key={c.id} data-testid="tesouraria-caixa" titulo={nome} situacao={situacao} tom={tom} extra={`${dadosDoCaixa(c)}${aConferir ? "" : `. Conferido em ${diaEHora(c.conferidoEm)}${c.conferidoPor ? ` por ${c.conferidoPor}` : ""}`}`}>
              <Botao variante={aConferir ? "principal" : "ghost"} aria-label={`${acao}: ${nome}, ${c.codigo || c.id}`} onClick={() => abrir(c)}>{acao}</Botao>
            </Linha>
          );
        })}
      </ul>
      {!lista.length && <Vazio>{todos.length ? "Nada encontrado. Mude a busca." : vazio}</Vazio>}
      <VerMais {...rodape} />
      {daFaixa.length > todos.length && rodape.vistas >= rodape.total && <Botao variante="ghost" onClick={() => setTudo(true)}>Mostrar os anteriores</Botao>}
      {deCorrecao && tudo && temMais && rodape.vistas >= rodape.total && <Botao variante="ghost" onClick={buscarMais}>Buscar mais antigas</Botao>}
      {!deCorrecao && (aConferir ? dados.pendentes : dados.conferidos).length >= LIMITE && (aConferir || tudo) && <p className="dp-detalhe">Aparecem os {LIMITE} caixas mais recentes.</p>}
    </Quadro>
  );
}

function CaixaAberto({ caixa, abertura, supabase, formasPagamento, nomeLoja, lerMovimentos, onMudou, onVoltar }) {
  const jaContado = caixa.contagens > 0 || !!caixa.conferidoEm;
  const { dados, erro, atualizar } = useConsulta(() => (jaContado ? buscarResultado(supabase, caixa.id) : null), String(caixa.id));
  const [novo, setNovo] = useState(null);
  const [contando, setContando] = useState(!jaContado);
  const resultado = novo || dados;
  const resumo = resultado && comparar(resultado.formas);
  const analise = resultado && { resumo, ...explicarDiferencas(resumo.linhas) };
  const noResultado = !contando && analise;
  const titulo = noResultado && resultado.contagens ? manchete(resumo, analise.semExplicacao) : nomeDoCaixa(caixa);
  const voltar = () => (contando && resultado ? setContando(false) : onVoltar());
  return (
    <Tela id="caixa-tesouraria" className="te" titulo={titulo} apoio={noResultado && resultado.contagens ? `${nomeDoCaixa(caixa)}. ${dadosDoCaixa(caixa)}` : dadosDoCaixa(caixa)} acoes={<>
      {noResultado && resultado.situacao !== "conferido" && <Botao variante="ghost" className="op-branco" onClick={() => setContando(true)}>Contar de novo</Botao>}
      <Botao variante="ghost" className="op-branco" onClick={voltar}>{contando && resultado ? "Voltar ao resultado" : "Voltar à lista"}</Botao>
    </>}>
      {contando ? <Contagem caixa={caixa} supabase={supabase} onContado={(r) => { setNovo(r); setContando(false); onMudou(); }} />
        : erro ? <Falha erro={erro} tentar={atualizar} />
        : !resultado ? <p className="dp-vazio" role="status">Carregando a conferência…</p>
        : <Resultado key={resultado.contagens} resultado={resultado} analise={analise} onResultado={setNovo} supabase={supabase} caixa={caixa} abertura={abertura} nomeLoja={nomeLoja} lerMovimentos={lerMovimentos} formasPagamento={formasPagamento} onMudou={onMudou} onVoltar={onVoltar} />}
    </Tela>
  );
}

const Falha = ({ erro, tentar }) => <div className="dp-cartao op-alerta"><p><Aviso aviso={{ tipo: "erro", texto: mensagemDaTesouraria(erro) }} /></p><Botao variante="ghost" onClick={tentar}>Tentar de novo</Botao></div>;

/** `caixas`: os da empresa já carregados no painel; daqui sai só o fundo de abertura. */
export default function Tesouraria({ supabase, lojaId, nomeLoja, formasPagamento = [], caixas = [], lerMovimentos = fetchMovimentosCaixa }) {
  const [faixa, setFaixa] = useState("pendentes");
  const [caixa, setCaixa] = useState(null);
  const { dados, erro, atualizar } = useConsulta(() => buscarTudo(supabase, lojaId), String(lojaId));
  const [antigas, setAntigas] = useState({ lista: [], acabou: false, erro: null });
  const formas = formasPagamento.filter((f) => f.lojaId == null || f.lojaId === lojaId);

  async function buscarMais() {
    try {
      const ultima = [...dados.correcoes, ...antigas.lista].at(-1);
      const novas = await buscarCorrecoes(supabase, lojaId, ultima.id);
      setAntigas((a) => ({ lista: [...a.lista, ...novas], acabou: novas.length < POR_VEZ_CORRECOES, erro: null }));
    } catch (e) { setAntigas((a) => ({ ...a, erro: e })); }
  }

  if (caixa) return <CaixaAberto key={caixa.id} caixa={caixa} abertura={caixas.find((c) => c.id === caixa.id)?.valorAbertura ?? null} supabase={supabase} formasPagamento={formas} nomeLoja={nomeLoja} lerMovimentos={lerMovimentos} onMudou={atualizar} onVoltar={() => setCaixa(null)} />;

  const pronto = dados && !dados.ausente;
  const doMes = pronto ? recentes(dados.conferidos, "conferidoEm") : [];
  const divergentes = doMes.filter(naoBateu);
  const maisAntigo = pronto ? Math.max(0, ...dados.pendentes.map((c) => diasParado(c.fechadoEm))) : 0;
  const correcoesDoMes = pronto ? recentes(dados.correcoes, "quando").length : 0;
  const emDias = `em ${DIAS_DO_RESUMO} dias`;
  return (
    <Tela id="caixa-tesouraria" className="te" titulo="Conferência da tesouraria" apoio="Conte primeiro. O valor do sistema aparece depois.">
      {erro && <Falha erro={erro} tentar={atualizar} />}
      {!dados && !erro && <p className="dp-vazio" role="status">Carregando os caixas…</p>}
      {dados?.ausente && <div className="dp-cartao"><Vazio>Falta uma atualização do banco (401) para usar a conferência.</Vazio></div>}
      {pronto && <>
        <Faixas valor={faixa} mudar={setFaixa} itens={[
          { id: "pendentes", nome: "A conferir", valor: inteiro(dados.total), nota: !dados.total ? "tudo em dia" : maisAntigo > 1 ? `o mais antigo há ${maisAntigo} dias` : "" },
          { id: "conferidos", nome: "Conferidos", valor: inteiro(doMes.length), nota: emDias },
          { id: "diferenca", nome: "Com diferença", valor: inteiro(divergentes.length), nota: divergentes.length ? `${comSinal(somarDiferencas(divergentes))} ${emDias}` : emDias },
          { id: "correcoes", nome: "Correções de forma", valor: correcoesDoMes >= POR_VEZ_CORRECOES ? `${POR_VEZ_CORRECOES}+` : inteiro(correcoesDoMes), nota: emDias },
        ]} />
        {antigas.erro && <div className="te-aviso"><Aviso aviso={{ tipo: "erro", texto: mensagemDaTesouraria(antigas.erro) }} /></div>}
        <div className="te-duas te-lista">
          <div><Lista key={faixa} dados={dados} faixa={faixa} abrir={setCaixa} nomeLoja={nomeLoja} anteriores={antigas.lista} temMais={dados.correcoes.length === POR_VEZ_CORRECOES && !antigas.acabou} buscarMais={buscarMais} /></div>
          <div><Operadores caixas={doMes} /></div>
        </div>
      </>}
    </Tela>
  );
}
