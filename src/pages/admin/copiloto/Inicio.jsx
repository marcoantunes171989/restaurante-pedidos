// Tela inicial do Copiloto: a pergunta, as perguntas prontas e as ideias para vender mais.
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { PERIODOS_DO_COPILOTO } from "./contexto.js";
import { PERGUNTAS, TEMAS } from "./motor.js";

export function CaixaDePergunta({ texto, setTexto, enviar, periodo, setPeriodo }) {
  return (
    <form onSubmit={enviar} className="dp-cartao ci-caixa" role="search">
      <label htmlFor="copiloto-pergunta" className="ci-titulo">O que você quer saber da sua loja?</label>
      <input id="copiloto-pergunta" className="ci-campo pp-controle-livre" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} autoComplete="off" placeholder="Ex.: quanto vendi no sábado?" />
      <div className="ci-caixa-pe">
        <select aria-label="Período" value={periodo} onChange={(e) => setPeriodo(e.target.value)} className="ci-periodo pp-controle-livre">
          {PERIODOS_DO_COPILOTO.map((p) => <option key={p.id} value={p.id}>{/^\d/.test(p.rotulo) ? `Últimos ${p.rotulo}` : p.rotulo}</option>)}
        </select>
        <button type="submit" className="ci-bt ci-enviar">Perguntar</button>
      </div>
    </form>
  );
}

/** No celular, um assunto por vez; nas telas maiores, os quatro lado a lado. */
function PerguntasProntas({ perguntar }) {
  const [tema, setTema] = useState(0);
  return (
    <section className="dp-cartao" aria-label="Perguntas prontas">
      <div className="ci-abas" role="group" aria-label="Assunto">
        {TEMAS.map((t, i) => <button key={t.nome} type="button" aria-pressed={i === tema} onClick={() => setTema(i)}>{t.nome}</button>)}
      </div>
      <div className="ci-temas">
        {TEMAS.map((t, i) => (
          <div key={t.nome} className={i === tema ? "ci-tema-aberto" : undefined}>
            <h2>{t.nome}</h2>
            {t.perguntas.map((id) => <button key={id} type="button" className="ci-pergunta" onClick={() => perguntar(PERGUNTAS[id])}><span>{PERGUNTAS[id]}</span><ChevronRight size={15} aria-hidden="true" /></button>)}
          </div>
        ))}
      </div>
    </section>
  );
}

function Desenho({ ideia }) {
  if (ideia.semana) {
    const maior = Math.max(...ideia.semana.map((d) => d.valor));
    return (
      <div className="ci-semana" aria-hidden="true">
        {ideia.semana.map((d) => <span key={d.id} className={d.fraco ? "ci-fraco" : undefined}><i style={{ height: `${Math.round((d.valor / maior) * 64)}px` }} />{d.rotulo}</span>)}
      </div>
    );
  }
  if (ideia.margem) {
    const sobra = Math.min(100, Math.max(0, ideia.margem.sobra));
    return (
      <div className="ci-margem">
        <div aria-hidden="true"><span style={{ flex: 100 - sobra }} />{sobra > 0 && <span className="ci-sobra" style={{ flex: sobra }} />}</div>
        <p className="dp-linha"><span className="dp-apoio">Custo {ideia.margem.custo}</span><b>{ideia.margem.texto}</b></p>
      </div>
    );
  }
  return <ul className="ci-nomes">{ideia.nomes.map((n) => <li key={n.nome} className="dp-linha"><span>{n.nome}</span><span className="dp-apoio">{n.extra}</span></li>)}</ul>;
}

export function Ideias({ ideias, perguntar, podeAbrir, abrir }) {
  if (!ideias.length) return null;
  return (
    <section aria-labelledby="copiloto-ideias">
      <h2 id="copiloto-ideias" className="ci-titulo">Ideias para vender mais</h2>
      <div className="ci-ideias">
        {ideias.map((i) => {
          const destino = (i.destinos || []).find(podeAbrir);
          const agir = i.pergunta ? () => perguntar(i.pergunta) : destino && (() => abrir(destino));
          return (
            <article key={i.id} className="dp-cartao">
              <h3>{i.titulo}</h3>
              <p className="dp-detalhe">{i.detalhe}</p>
              <Desenho ideia={i} />
              {agir && <button type="button" className="ci-bt" onClick={agir}>{i.acao}</button>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default function Inicio({ caixa, ideias, perguntar, podeAbrir, abrir }) {
  return (
    <>
      <CaixaDePergunta {...caixa} />
      <PerguntasProntas perguntar={perguntar} />
      <Ideias ideias={ideias} perguntar={perguntar} podeAbrir={podeAbrir} abrir={abrir} />
    </>
  );
}
