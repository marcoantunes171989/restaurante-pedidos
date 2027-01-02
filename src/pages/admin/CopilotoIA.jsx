import { useEffect, useMemo, useRef, useState } from "react";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import Inicio from "./copiloto/Inicio.jsx";
import Resposta from "./copiloto/Resposta.jsx";
import { novaMensagem } from "./copiloto/contexto.js";
import { LIMITE_DA_CONVERSA, buscarConversas, guardarPergunta, porDia } from "./copiloto/historico.js";
import { montarIdeias } from "./copiloto/ideias.js";
import { PERGUNTAS } from "./copiloto/motor.js";
import { useResposta } from "./copiloto/useResposta.js";
import "../../components/painel/estilos/base.css";
import "./copiloto/copiloto.css";

const SEM_PESQUISAS = [];

function Conversas({ conversas, atual, abrir, erro, className }) {
  return (
    <aside className={`dp-cartao ${className}`} aria-label="Conversas">
      <h2>Conversas</h2>
      {erro && <p className="dp-detalhe dp-ruim" role="alert">{erro}</p>}
      {!conversas.length && !erro && <p className="dp-detalhe">As suas perguntas aparecem aqui.</p>}
      {porDia(conversas).map(({ dia, conversas: lista }) => (
        <div key={dia}>
          <p className="dp-detalhe">{dia}</p>
          {lista.map((c) => <button key={c.id} type="button" className="ci-pergunta" aria-current={c.id === atual ? "true" : undefined} onClick={() => abrir(c.id)}><span>{c.mensagens[0].pergunta}</span></button>)}
        </div>
      ))}
    </aside>
  );
}

function Seguir({ mensagem, dados, perguntar }) {
  const r = useResposta(mensagem, dados);
  return (
    <div className="ci-seguir" role="group" aria-label="Continue perguntando">
      {r.seguir.map((id) => <button key={id} type="button" className="ci-bt" onClick={() => perguntar(PERGUNTAS[id])}>{PERGUNTAS[id]}</button>)}
    </div>
  );
}

/**
 * Copiloto IA (docs/dev/copiloto-ia.md): perguntas sobre a loja em foco, respondidas com os dados já carregados, sem custo.
 * As conversas ficam guardadas por usuário e abrem em qualquer aparelho.
 */
export default function CopilotoIA({ orders = [], products = [], pesquisas = SEM_PESQUISAS, supabase = null, lojaId = null, lojaNome = "", telaLiberada = () => false, irPara = () => {}, irParaRelatorio = () => {} }) {
  const [periodo, setPeriodo] = useState("30");
  const [texto, setTexto] = useState("");
  const [conversas, setConversas] = useState([]);
  const [atual, setAtual] = useState(null);
  const [lista, setLista] = useState(false);
  const [erroDoHistorico, setErroDoHistorico] = useState("");
  const ultima = useRef(null);
  const dados = useDadosVendas();

  // As perguntas feitas enquanto o histórico carrega continuam na lista.
  useEffect(() => {
    let ativo = true;
    buscarConversas(supabase, lojaId).then(
      (salvas) => { if (ativo) setConversas((c) => [...c, ...salvas.filter((s) => !c.some((x) => x.id === s.id))]); },
      () => { if (ativo) setErroDoHistorico("Não foi possível carregar as conversas anteriores."); },
    );
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  const conversa = conversas.find((c) => c.id === atual) || null;
  const quantas = conversa?.mensagens.length || 0;
  useEffect(() => { if (quantas) ultima.current?.scrollIntoView?.({ block: "start" }); }, [atual, quantas]);

  const daLoja = useMemo(() => ({ orders, products, pesquisas }), [orders, products, pesquisas]);
  const ideias = useMemo(() => (conversa ? [] : montarIdeias({ orders, products })), [conversa, orders, products]);

  function perguntar(pergunta) {
    const m = novaMensagem(pergunta, periodo);
    const continua = conversa && conversa.mensagens.length < LIMITE_DA_CONVERSA;
    const id = continua ? conversa.id : crypto.randomUUID();
    setConversas((c) => (continua ? c.map((x) => (x.id === id ? { ...x, mensagens: [...x.mensagens, m] } : x)) : [{ id, mensagens: [m] }, ...c]));
    setAtual(id);
    setTexto("");
    setLista(false);
    guardarPergunta(supabase, lojaId, id, m).then(() => setErroDoHistorico(""), () => setErroDoHistorico("A última pergunta não foi guardada no histórico."));
  }
  const enviar = (e) => { e.preventDefault(); const pergunta = texto.trim(); if (pergunta) perguntar(pergunta); };
  const abrirConversa = (id) => { setAtual(id); setLista(false); };
  const abrir = (destino) => { const [tela, sub] = destino.split(":"); if (sub) irParaRelatorio(sub); else irPara(tela); };
  const podeAbrir = (destino) => telaLiberada(destino.split(":")[0]);
  const painel = { conversas, atual, abrir: abrirConversa, erro: erroDoHistorico };

  return (
    <div className="-m-4 flex min-h-[calc(100%+2rem)] flex-col sm:-m-5 sm:min-h-[calc(100%+2.5rem)] lg:-m-6 lg:min-h-[calc(100%+3rem)]">
      <div className="dp ci">
        <div className={`dp-pagina${conversa ? " ci-conversando" : ""}`}>
          <header className="dp-cabeca">
            <h1>Copiloto IA</h1>
            <div className="ci-topo">
              <button type="button" className="ci-bt ci-ver-conversas" aria-expanded={lista} onClick={() => setLista(!lista)}>Conversas</button>
              {conversa && <button type="button" className="ci-bt" aria-label="Nova conversa" onClick={() => { setAtual(null); setLista(false); }}>Nova<span className="ci-so-grande">&nbsp;conversa</span></button>}
            </div>
          </header>
          {dados.erro && <div className="dp-aviso-erro"><AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} /></div>}
          <div className="ci-corpo">
            <div className="ci-meio">
              {lista && <Conversas {...painel} className="ci-gaveta" />}
              {dados.carregando && orders.length === 0 ? <Carregando /> : !conversa ? (
                <Inicio caixa={{ texto, setTexto, enviar, periodo, setPeriodo }} ideias={ideias} perguntar={perguntar} podeAbrir={podeAbrir} abrir={abrir} />
              ) : (
                <>
                  <div className="ci-conversa" aria-live="polite">
                    {conversa.mensagens.map((m, i) => (
                      <div key={m.em + i} ref={i === quantas - 1 ? ultima : undefined} className="ci-troca">
                        <p className="ci-balao">{m.pergunta}</p>
                        <Resposta mensagem={m} dados={daLoja} lojaNome={lojaNome} podeAbrir={podeAbrir} abrir={abrir} />
                      </div>
                    ))}
                    <Seguir mensagem={conversa.mensagens.at(-1)} dados={daLoja} perguntar={perguntar} />
                  </div>
                  <form onSubmit={enviar} className="ci-outra" role="search">
                    <label htmlFor="copiloto-outra" className="sr-only">Faça outra pergunta</label>
                    <input id="copiloto-outra" className="ci-campo pp-controle-livre" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} autoComplete="off" placeholder="Faça outra pergunta" />
                    <button type="submit" className="ci-bt ci-enviar">Perguntar</button>
                  </form>
                </>
              )}
            </div>
            {conversa && <Conversas {...painel} className="ci-lateral" />}
          </div>
        </div>
      </div>
    </div>
  );
}
