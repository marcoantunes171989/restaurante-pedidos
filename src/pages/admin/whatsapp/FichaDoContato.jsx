import { useEffect, useRef, useState } from "react";
import { crmFunilApi } from "../../../lib/crmFunil";
import { ETAPAS, ETAPA_POR_ID, ORIGENS, mensagemSugerida, nomeDoContato, telefoneWhats } from "../../../lib/crmWhatsapp";
import { formatarNumeroWhats } from "../../../lib/whatsappAutomatico";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { Aviso, Botao } from "../../../components/painel/Pagina.jsx";
import { nomeDoCliente, situacaoDe } from "./clientes.js";
import { quando } from "./conversas.js";

const lerEtiquetas = (texto) => [...new Map(texto.split(",").map((t) => t.trim().slice(0, 30)).filter(Boolean).map((t) => [t.toLowerCase(), t])).values()].slice(0, 12);

/** O que já foi combinado com o contato nas oportunidades. Só aparece quando existe. */
function Historico({ lojaId, telefone, api }) {
  const [itens, setItens] = useState([]);
  useEffect(() => {
    let vivo = true;
    Promise.resolve(api.historico?.(lojaId, { telefone })).then((l) => { if (vivo && Array.isArray(l)) setItens(l); }).catch(() => {});
    return () => { vivo = false; };
  }, [api, lojaId, telefone]);
  if (!itens.length) return null;
  return (
    <div>
      <h3>Nas oportunidades</h3>
      <ul className="wz-notas">{itens.slice(0, 5).map((h) => <li key={h.id}><p>{h.texto}</p><p className="dp-detalhe">{[h.oportunidade, quando(h.criado_em)].filter(Boolean).join(", ")}</p></li>)}</ul>
    </div>
  );
}

/** A ficha de um contato, ao lado da lista: mensagem sugerida, cadastro e próximos passos. Uma mensagem por vez, sempre revisada. */
export default function FichaDoContato({ c, nomeLoja, lojaId, api, funilApi = crmFunilApi, salvo, fechar, abrirConversa, criarOportunidade }) {
  const quadro = useRef(null);
  const [msg, setMsg] = useState(() => mensagemSugerida(c, { loja: nomeLoja || "nossa loja" }));
  const [f, setF] = useState({
    etapa: c.etapa_manual || "", origem: c.origem_aquisicao || "", proximo: c.proximo_contato_em ? c.proximo_contato_em.slice(0, 10) : "",
    etiquetas: (c.tags || []).join(", "), observacao: c.observacao || "", naoChamar: Boolean(c.nao_contatar),
  });
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const mudar = (campo) => (e) => setF({ ...f, [campo]: e.target.value });
  useEffect(() => { quadro.current?.focus({ preventScroll: true }); }, []);

  async function executar(nome, acao, ok) {
    setOcupado(nome); setAviso(null);
    try { salvo({ telefone: c.telefone, ...(await acao()) }); setAviso({ onde: nome, tipo: "ok", texto: ok }); }
    catch (e) { setAviso({ onde: nome, tipo: "erro", texto: e.message || "Não foi possível concluir." }); }
    finally { setOcupado(""); }
  }
  const enviar = () => executar("enviar", async () => {
    await api.enviar(lojaId, { conversaId: c.conversa_id ?? null, numero: telefoneWhats(c.telefone), nome: nomeDoContato(c), texto: msg.trim() });
    setMsg("");
    return { ultima_direcao: "saida", ultima_msg_em: new Date().toISOString() };
  }, "Mensagem enviada.");
  const salvar = () => executar("salvar", async () => {
    const dados = {
      etapa_manual: f.etapa || null, tags: lerEtiquetas(f.etiquetas), observacao: f.observacao, nao_contatar: f.naoChamar, origem_aquisicao: f.origem || null,
      proximo_contato_em: f.proximo ? new Date(`${f.proximo}T09:00:00`).toISOString() : null,
    };
    await api.crmSalvar(lojaId, { telefone: c.telefone, ...dados });
    return { ...dados, observacao: f.observacao.trim() || null };
  }, "Cadastro salvo.");
  const compras = Number(c.pedidos_qtd) || 0;

  return (
    <aside ref={quadro} tabIndex={-1} className="dp-cartao rs-detalhe wz-ficha" aria-label="Contato" data-testid="ficha-contato" onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}>
      <div className="wz-cliente-topo">
        <div>
          <h2 className="pp-titulo-item">{nomeDoCliente(c)}</h2>
          <p className="dp-apoio">{formatarNumeroWhats(telefoneWhats(c.telefone))}</p>
          <p className="dp-detalhe">{situacaoDe(c)}{compras > 0 && `. ${inteiro(compras)} ${compras === 1 ? "compra" : "compras"}, ${reais(Number(c.pedidos_total) || 0)}`}</p>
        </div>
        <Botao variante="ghost" onClick={fechar}>Fechar</Botao>
      </div>
      <div>
        <h3>Mensagem</h3>
        {c.nao_contatar
          ? <p className="dp-detalhe dp-ruim">Este cliente pediu para não ser chamado.</p>
          : <>
            <p className="dp-detalhe">Sugerida pelo sistema. Revise antes de enviar.</p>
            <div className="wz-campos">
              <textarea rows={5} className="wz-campo pp-controle-livre" aria-label="Mensagem para o contato" value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 1000))} />
              <Botao disabled={!msg.trim() || !!ocupado} onClick={enviar}>{ocupado === "enviar" ? "Enviando" : "Enviar pelo WhatsApp"}</Botao>
            </div>
          </>}
        {c.conversa_id && <div className="wz-campos"><Botao variante="ghost" onClick={() => abrirConversa(c.conversa_id)}>Abrir conversa</Botao></div>}
        {aviso?.onde === "enviar" && <Aviso aviso={aviso} />}
      </div>
      <div>
        <h3>Cadastro</h3>
        <div className="wz-campos">
          <select className="wz-campo pp-controle-livre" aria-label="Situação" value={f.etapa} onChange={mudar("etapa")}>
            <option value="">Situação automática{c.etapaAuto ? `: ${ETAPA_POR_ID[c.etapa]?.rotulo.toLowerCase()}` : ""}</option>
            {ETAPAS.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
          </select>
          <select className="wz-campo pp-controle-livre" aria-label="Como chegou" value={f.origem} onChange={mudar("origem")}>
            <option value="">Como chegou: não informado</option>
            {ORIGENS.map((o) => <option key={o.id} value={o.id}>Chegou por: {o.rotulo.toLowerCase()}</option>)}
          </select>
          <label className="dp-detalhe">Chamar de novo em<input type="date" className="wz-campo pp-controle-livre" value={f.proximo} onChange={mudar("proximo")} /></label>
          <label className="dp-detalhe">Etiquetas, separadas por vírgula<input className="wz-campo pp-controle-livre" value={f.etiquetas} onChange={mudar("etiquetas")} placeholder="Empresa, aniversariante" /></label>
          <label className="dp-detalhe">Observação<textarea rows={2} className="wz-campo pp-controle-livre" value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value.slice(0, 1000) })} /></label>
          <button type="button" role="switch" aria-checked={f.naoChamar} className="wz-chave" onClick={() => setF({ ...f, naoChamar: !f.naoChamar })}><span>Não chamar mais</span><i aria-hidden="true" /></button>
          <Botao disabled={!!ocupado} onClick={salvar}>{ocupado === "salvar" ? "Salvando" : "Salvar cadastro"}</Botao>
          {criarOportunidade && <Botao variante="ghost" onClick={() => criarOportunidade({ titulo: nomeDoCliente(c), contato_nome: nomeDoContato(c), telefone: c.telefone, origem: c.origem_aquisicao || "" })}>Criar oportunidade</Botao>}
          {aviso?.onde === "salvar" && <Aviso aviso={aviso} />}
        </div>
      </div>
      <Historico lojaId={lojaId} telefone={c.telefone} api={funilApi} />
    </aside>
  );
}
