import { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import { ROTULO_ORIGEM } from "../../../lib/whatsappAutomatico";
import { Aviso, Botao } from "../../../components/painel/Pagina.jsx";
import { comDias, concluida, hora, nomeDe, tempoDaConversa } from "./conversas.js";

function Balao({ m }) {
  if (m.dia) return <p className="dp-detalhe wz-dia">{m.dia}</p>;
  if (m.origem === "sistema") return <p className="dp-detalhe wz-dia">{m.texto}</p>;
  const nosso = m.direcao !== "entrada";
  const quem = nosso ? `${ROTULO_ORIGEM[m.origem] || m.origem}, ` : "";
  return <div className={`wz-balao${nosso ? " wz-nosso" : ""}`}>{m.texto}<span className="dp-detalhe">{quem}{hora(m.criado_em)}</span></div>;
}

function Topo({ c, assumiu, ocupado, voltar, verCliente, origem, acoes, podeConcluir, meta, agora, eu }) {
  const tempo = tempoDaConversa(c, meta, agora);
  const atende = c.responsavel_nome && c.responsavel_nome !== eu ? c.responsavel_nome : "Você";
  const quem = concluida(c) ? "Conversa concluída" : assumiu ? (atende === "Você" ? "Você está atendendo" : `${atende} está atendendo`) : tempo.tom ? "Ninguém assumiu" : "O robô está respondendo";
  const aparelho = [origem?.aparelho?.rotulo, origem?.regiao?.uf].filter(Boolean).join(", ");
  return (
    <header className="wz-topo">
      <Botao variante="ghost" className="wz-so-celular" onClick={voltar} aria-label="Voltar para as conversas"><ArrowLeft size={18} aria-hidden="true" /></Botao>
      <div className="wz-quem"><h2 className="pp-titulo-item">{nomeDe(c)}</h2><p className={`dp-detalhe${tempo.tom === "passou" ? " wz-passou" : ""}`}>{[quem, tempo.tom && tempo.texto].filter(Boolean).join(", ")}{aparelho && <span data-testid="origem-resumo">{`. ${aparelho}`}</span>}</p></div>
      <Botao variante="ghost" className="wz-ver-cliente" onClick={verCliente}>Cliente</Botao>
      <div className="wz-topo-acoes">
        {!concluida(c) && (assumiu ? <Botao variante="ghost" disabled={!!ocupado} onClick={acoes.devolver}>Devolver ao robô</Botao> : <Botao disabled={!!ocupado} onClick={acoes.assumir}>Atender</Botao>)}
        {podeConcluir && <Botao variante="ghost" disabled={!!ocupado} onClick={concluida(c) ? acoes.reabrir : acoes.concluir}>{concluida(c) ? "Reabrir" : "Concluir"}</Botao>}
      </div>
    </header>
  );
}

function TopoDaNova({ nova, mudar, voltar }) {
  return (
    <header className="wz-topo">
      <Botao variante="ghost" onClick={voltar} aria-label="Voltar para as conversas"><ArrowLeft size={18} aria-hidden="true" /></Botao>
      <div className="wz-botoes wz-quem">
        <input className="wz-campo pp-controle-livre" value={nova.numero} onChange={(e) => mudar({ ...nova, numero: e.target.value.replace(/\D/g, "").slice(0, 13) })} placeholder="DDD + número" inputMode="numeric" aria-label="Número do cliente" />
        <input className="wz-campo pp-controle-livre" value={nova.nome} onChange={(e) => mudar({ ...nova, nome: e.target.value.slice(0, 80) })} placeholder="Nome, se souber" aria-label="Nome do cliente" />
      </div>
    </header>
  );
}

/** A conversa aberta (ou a nova): mensagens, respostas prontas e o campo de escrever. */
export default function Conversa({ c, nova, mudarNova, mensagens, prontas, criarProntas, sugestao, texto, escrever, enviar, ocupado, aviso, voltar, ...topo }) {
  const area = useRef(null);
  const campo = useRef(null);
  // Mensagem nova ou outra conversa: mostra o fim, sem mexer na rolagem da página.
  useEffect(() => { const el = area.current; if (el) el.scrollTop = el.scrollHeight; }, [mensagens.length, c?.id, nova]);
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [texto]);

  if (!c && !nova) return <section className="wz-quadro wz-conversa" aria-label="Conversa"><p className="wz-vazio"><b>Escolha uma conversa</b>Responda pelo WhatsApp da loja ou assuma o lugar do robô.</p></section>;
  return (
    <section className="wz-quadro wz-conversa" aria-label="Conversa">
      {nova ? <TopoDaNova nova={nova} mudar={mudarNova} voltar={voltar} /> : <Topo c={c} ocupado={ocupado} voltar={voltar} {...topo} />}
      {c?.precisa_equipe && !concluida(c) && <p className="wz-pediu"><span className="dp-ponto" aria-hidden="true" />{c.precisa_equipe_motivo || "Precisa da equipe"}</p>}
      <div ref={area} className="wz-mensagens" aria-live="polite">
        {nova && <p className="dp-detalhe wz-dia">Use só com clientes que pediram contato. Mensagens em massa podem bloquear o número.</p>}
        {comDias(mensagens).map((m) => <Balao key={m.id} m={m} />)}
      </div>
      <div className="wz-responder">
        <Aviso aviso={aviso} />
        {sugestao && !texto && <div className="wz-sugestao"><p><span className="dp-detalhe">Resposta sugerida</span>{sugestao}</p><Botao variante="ghost" onClick={() => { escrever(sugestao); campo.current?.focus(); }}>Usar</Botao></div>}
        {prontas.length > 0 && <div className="wz-prontas" role="group" aria-label="Respostas prontas">{prontas.map((r, i) => <button key={`${r.titulo}-${i}`} type="button" title={r.texto} onClick={() => escrever(texto ? `${texto}\n${r.texto}` : r.texto)}>{r.titulo}</button>)}</div>}
        {!prontas.length && criarProntas && <button type="button" className="wz-criar" onClick={criarProntas}>Criar respostas prontas</button>}
        <div className="wz-escrever">
          <textarea ref={campo} rows={1} className="wz-campo pp-controle-livre" aria-label="Mensagem" placeholder="Escreva a resposta" value={texto} onChange={(e) => escrever(e.target.value.slice(0, 4000))}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); } }} />
          <Botao disabled={!texto.trim() || !!ocupado || (!!nova && nova.numero.length < 10)} onClick={enviar}>{ocupado === "enviar" ? "Enviando" : "Enviar"}</Botao>
        </div>
      </div>
    </section>
  );
}
