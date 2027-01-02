// A resposta de uma pergunta: a conclusão, o gráfico ou a lista, o que fazer e para onde ir.
import { useState } from "react";
import { telefoneWhats } from "../../../lib/crmWhatsapp.js";
import GraficoBarras from "../../../components/painel/GraficoBarras.jsx";
import { reais } from "../../../components/painel/valores.js";
import { useResposta } from "./useResposta.js";

const CLIENTES_A_VISTA = 5;

function Barras({ itens }) {
  const maior = Math.max(...itens.map((x) => x.valor), 0) || 1;
  const principal = itens.findIndex((x) => x.valor === maior);
  return (
    <ul className="dp-lista ci-barras">
      {itens.map((x, i) => (
        <li key={x.nome}>
          <p className="dp-linha"><span>{x.nome}</span><span className="ci-valor">{x.extra && <span className="dp-apoio">{x.extra}</span>}<b>{x.escrito ?? reais(x.valor)}</b></span></p>
          <div className="dp-trilho" aria-hidden="true"><span className={i === principal ? "ci-maior" : undefined} style={{ width: `${(Math.max(0, x.valor) / maior) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

const Linhas = ({ itens }) => (
  <ul className="ci-linhas">
    {itens.map((l, i) => <li key={`${l.nome}-${i}`}><span>{l.nome}{l.extra && <span className="dp-detalhe">{l.extra}</span>}</span>{l.valor && <b>{l.valor}</b>}</li>)}
  </ul>
);

const primeiroNome = (nome) => (/\d{4}/.test(nome) ? "" : nome.split(/\s+/)[0]);
const personalizar = (texto, c) => { const nome = primeiroNome(c.nome); return texto.replace(/,?\s*\{nome\}/g, (trecho) => (nome ? trecho.replace("{nome}", nome) : "")); };

/** Quem parou de comprar: escolher, ajustar a mensagem e abrir cada conversa no WhatsApp. O sistema não envia nada sozinho. */
function Clientes({ pessoas, lojaNome, onRevisar, revisando }) {
  const [todos, setTodos] = useState(false);
  const [fora, setFora] = useState(() => new Set());
  const [mensagem, setMensagem] = useState(`Oi, {nome}! Aqui é da ${lojaNome || "nossa loja"}. Faz um tempinho que você não aparece. Que tal fazer um pedido esta semana?`);
  const [abertas, setAbertas] = useState(() => new Set());
  const aVista = todos ? pessoas : pessoas.slice(0, CLIENTES_A_VISTA);
  const escolhidos = aVista.filter((c) => c.telefone && !fora.has(c.chave));
  const alternar = (conjunto, chave) => { const novo = new Set(conjunto); if (!novo.delete(chave)) novo.add(chave); return novo; };

  if (revisando) {
    return (
      <>
        <p className="ci-aviso">Toque em cada cliente para abrir a conversa com a mensagem pronta. Quem envia é você, no WhatsApp.</p>
        <ul className="ci-linhas">
          {escolhidos.map((c) => (
            <li key={c.chave}>
              <span>{c.nome}<span className="dp-detalhe">{personalizar(mensagem, c)}</span></span>
              <a className="ci-bt" href={`https://wa.me/${telefoneWhats(c.telefone)}?text=${encodeURIComponent(personalizar(mensagem, c))}`} target="_blank" rel="noopener noreferrer"
                onClick={() => setAbertas((a) => new Set(a).add(c.chave))} aria-label={`Abrir WhatsApp de ${c.nome}`}>{abertas.has(c.chave) ? "Abrir de novo" : "Abrir WhatsApp"}</a>
            </li>
          ))}
        </ul>
        <div className="ci-acoes"><button type="button" className="ci-bt" onClick={() => onRevisar(false)}>Voltar</button></div>
      </>
    );
  }
  return (
    <>
      <div className="ci-clientes">
        <ul className="ci-linhas">
          {aVista.map((c) => (
            <li key={c.chave}>
              <label>
                <input type="checkbox" checked={!!c.telefone && !fora.has(c.chave)} disabled={!c.telefone} onChange={() => setFora((f) => alternar(f, c.chave))} />
                <span>{c.nome}<span className="dp-detalhe">{c.dias} dias sem comprar{!c.telefone && ", sem telefone"}</span></span>
              </label>
              <b>{reais(c.gasto)}</b>
            </li>
          ))}
        </ul>
        <div className="ci-mensagem">
          <label htmlFor="copiloto-mensagem">Mensagem</label>
          <textarea id="copiloto-mensagem" className="pp-controle-livre" rows={5} maxLength={600} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
          <p className="dp-detalhe">Nada é enviado sem você confirmar.</p>
        </div>
      </div>
      <div className="ci-acoes">
        <button type="button" className="ci-bt ci-principal" disabled={!escolhidos.length || !mensagem.trim()} onClick={() => onRevisar(true)}>Revisar envio para {escolhidos.length}</button>
        {pessoas.length > CLIENTES_A_VISTA && <button type="button" className="ci-bt" onClick={() => setTodos(!todos)}>{todos ? "Ver só os 5 primeiros" : `Ver os ${pessoas.length} clientes`}</button>}
      </div>
    </>
  );
}

const emTexto = (r) => [
  r.titulo, r.texto,
  ...(r.barras || []).map((x) => `${x.nome}: ${x.escrito ?? reais(x.valor)}`),
  ...(r.linhas || []).map((l) => [l.nome, l.extra, l.valor].filter(Boolean).join(", ")),
  r.fazer && `O que fazer: ${r.fazer}`, r.base,
].filter(Boolean).join("\n");

export default function Resposta({ mensagem, dados, lojaNome, podeAbrir, abrir }) {
  const r = useResposta(mensagem, dados);
  const [copia, setCopia] = useState("Copiar");
  const [revisando, setRevisando] = useState(false);
  const destino = (r.abrir?.destinos || []).find(podeAbrir);
  const copiar = () => Promise.resolve().then(() => navigator.clipboard.writeText(emTexto(r))).then(() => setCopia("Copiado"), () => setCopia("Não foi possível copiar"));

  return (
    <article className="dp-cartao ci-resposta" data-testid="copiloto-resposta">
      <h2>{r.titulo}</h2>
      <p className="ci-texto">{r.texto}</p>
      {r.colunas && <GraficoBarras emLinha titulo={r.colunas.rotulo} melhor={r.colunas.melhor} pontos={r.colunas.pontos} />}
      {r.barras?.length > 0 && <Barras itens={r.barras} />}
      {r.linhas?.length > 0 && <Linhas itens={r.linhas} />}
      {r.pessoas && <Clientes pessoas={r.pessoas} lojaNome={lojaNome} revisando={revisando} onRevisar={setRevisando} />}
      {r.fazer && <p className="ci-fazer"><b>O que fazer:</b> {r.fazer}</p>}
      {!r.pessoas && !r.semResposta && (
        <div className="ci-acoes">
          {destino && <button type="button" className="ci-bt ci-principal" onClick={() => abrir(destino)}>{r.abrir.acao}</button>}
          <button type="button" className="ci-bt" onClick={copiar} aria-live="polite">{copia}</button>
        </div>
      )}
      {r.base && <p className="dp-detalhe ci-base">{r.base}</p>}
    </article>
  );
}
