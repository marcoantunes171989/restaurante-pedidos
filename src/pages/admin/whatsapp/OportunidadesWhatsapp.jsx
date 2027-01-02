import { useCallback, useEffect, useRef, useState } from "react";
import { AvisoErro, Carregando } from "../../../components/graficos/Graficos.jsx";
import { FormularioCaptacao, RelatorioFunil } from "../../../components/admin/CrmGestao";
import { ListaTarefas } from "../../../components/admin/CrmRotina";
import { crmFunilApi, diasNaEtapa, estaParada, filtrarOportunidades, hojeLocal, montarColunas, resumoQuadro, situacaoTarefa, tarefasPendentes } from "../../../lib/crmFunil";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Alternar } from "../../../components/painel/Pesquisa.jsx";
import { JanelaFunil, JanelaOportunidade } from "./JanelasDeOportunidade.jsx";
import Pagina, { Aviso, Botao } from "../../../components/painel/Pagina.jsx";

const QUANDO = { atrasada: "Atrasada: ", hoje: "Hoje: ", futura: "" };
const NOVO = "novo";

/** A última linha do cartão: a próxima tarefa ou há quanto tempo está parado. */
function situacaoDoCartao(o, etapa, tarefa, hoje) {
  const quando = tarefa && situacaoTarefa(tarefa, hoje);
  if (quando) return { texto: `${QUANDO[quando]}${tarefa.titulo}`, ruim: quando === "atrasada" };
  const dias = diasNaEtapa(o, hoje);
  return { texto: dias ? `Nesta etapa há ${plural(dias, ["dia", "dias"])}` : "Chegou hoje nesta etapa", ruim: estaParada(o, etapa, hoje) };
}

/** WhatsApp › Oportunidades: encomendas e eventos em andamento, por etapa. O cartão avança pelo botão ou arrastando. */
export default function OportunidadesWhatsapp({ lojaId, api = crmFunilApi, agora, rascunho = null, telas, irPara }) {
  const [quadro, setQuadro] = useState(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [ver, setVer] = useState("abertas"); // abertas | tarefas | ganha | perdida
  const [secao, setSecao] = useState("quadro"); // quadro | relatorio | formulario
  const [aberta, setAberta] = useState(rascunho); // oportunidade em edição; começa preenchida quando vem de Clientes
  const [editor, setEditor] = useState(null); // "novo" | "editar"
  const [arrastando, setArrastando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const [rotina, setRotina] = useState(null); // tarefas e automações (migration 332); null = ainda não veio
  const [rotinaErro, setRotinaErro] = useState("");
  const funilRef = useRef(null);

  // As tarefas são um complemento: se falharem, o quadro continua funcionando.
  const carregarRotina = useCallback(async () => {
    if (!api.rotina || !funilRef.current) return;
    try { setRotina(await api.rotina(lojaId, funilRef.current)); setRotinaErro(""); }
    catch (e) { setRotina(null); setRotinaErro(e.message); }
  }, [api, lojaId]);

  const carregar = useCallback(async (funilId) => {
    if (funilId !== undefined) funilRef.current = funilId;
    try {
      let q = await api.quadro(lojaId, funilRef.current);
      if (!q?.funis?.length) { await api.iniciar(lojaId); q = await api.quadro(lojaId, null); }
      funilRef.current = q.funil_id;
      setQuadro(q); setErro("");
      await carregarRotina();
    } catch (e) { setErro(e.message || "Não foi possível carregar as oportunidades."); }
  }, [api, lojaId, carregarRotina]);

  useEffect(() => { funilRef.current = null; carregar(); }, [carregar]);

  const pagina = { titulo: "Oportunidades", tela: "whatsapp-oportunidades", telas, irPara, testid: "oportunidades-whatsapp" };
  if (!quadro) return <Pagina {...pagina} apoio="Encomendas, eventos e outros negócios em andamento">{erro ? <AvisoErro mensagem={erro} onTentar={() => { setErro(""); carregar(); }} /> : <Carregando rotulo="Carregando as oportunidades…" />}</Pagina>;

  const hoje = agora || new Date();
  const funil = quadro.funis.find((f) => f.id === quadro.funil_id) || quadro.funis[0];
  const ops = filtrarOportunidades(quadro.oportunidades, busca);
  const resumo = resumoQuadro(funil.etapas, quadro.oportunidades, hoje);
  const colunas = montarColunas(funil.etapas, ops);
  const fechadas = ops.filter((o) => o.status === ver);
  const mes = hojeLocal(hoje).slice(0, 7);
  const doMes = quadro.oportunidades.filter((o) => o.status === "ganha" && o.fechado_em && hojeLocal(new Date(o.fechado_em)).startsWith(mes));
  const pendentes = tarefasPendentes(rotina?.atividades, ops);
  const atrasadas = tarefasPendentes(rotina?.atividades, quadro.oportunidades).filter((a) => situacaoTarefa(a, hoje) === "atrasada").length;
  const porOportunidade = new Map();
  for (const a of pendentes) if (!porOportunidade.has(a.oportunidade_id)) porOportunidade.set(a.oportunidade_id, a); // a mais próxima
  const numeros = [
    ["Em aberto", reais(resumo.valorAberto)], ["Fechadas no mês", reais(doMes.reduce((s, o) => s + (Number(o.valor) || 0), 0))],
    ["Oportunidades", inteiro(resumo.abertas)], ["Tarefas atrasadas", rotina ? inteiro(atrasadas) : "—"],
  ];

  async function mover(id, etapaId) {
    const antes = quadro.oportunidades.find((o) => o.id === id);
    if (!antes || antes.etapa_id === etapaId) return;
    const troca = (dado) => setQuadro((q) => ({ ...q, oportunidades: q.oportunidades.map((o) => (o.id === id ? { ...o, ...dado } : o)) }));
    troca({ etapa_id: etapaId, etapa_desde: hoje.toISOString() }); // o cartão muda na hora; se o banco recusar, volta
    try { await api.mover(lojaId, id, etapaId); setErro(""); await carregarRotina(); } // a etapa pode ter tarefa automática
    catch (e) { troca(antes); setErro(e.message); }
  }

  const visoes = [["quadro", "Quadro"], ...(api.relatorio ? [["relatorio", "Relatório e metas"]] : []), ...(api.formularioLer ? [["formulario", "Formulário"]] : [])];
  return (
    <Pagina {...pagina} apoio="Encomendas, eventos e outros negócios em andamento" acoes={<Botao onClick={() => setAberta({})}>Nova oportunidade</Botao>}>
      <dl className="wz-agora">{numeros.map(([nome, valor]) => <div key={nome}><dt className="dp-apoio">{nome}</dt><dd className="dp-valor">{valor}</dd></div>)}</dl>
      <div className="rs-barra wz-barra">
        <Alternar rotulo="O que ver" valor={secao} mudar={(id) => { setSecao(id); if (id === "quadro") carregar(); }} opcoes={visoes} />
        {secao === "quadro" && <>
          <input type="search" className="rs-busca pp-controle-livre" aria-label="Buscar oportunidade" placeholder="Título, contato ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select className="rs-filtro pp-controle-livre" aria-label="Mostrar" value={ver} onChange={(e) => setVer(e.target.value)}>
            <option value="abertas">Mostrar: em aberto</option>
            {rotina && <option value="tarefas">Tarefas ({pendentes.length})</option>}
            <option value="ganha">Fechadas ({resumo.ganhas})</option>
            <option value="perdida">Perdidas ({resumo.perdidas})</option>
          </select>
        </>}
        {secao !== "formulario" && <>
          <select className="rs-filtro pp-controle-livre" aria-label="Quadro" value={funil.id} onChange={(e) => (e.target.value === NOVO ? setEditor("novo") : carregar(Number(e.target.value)))}>
            {quadro.funis.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            <option value={NOVO}>Criar outro quadro</option>
          </select>
          <Botao variante="ghost" onClick={() => setEditor("editar")}>Editar etapas</Botao>
        </>}
      </div>
      <Aviso aviso={erro && { tipo: "erro", texto: erro }} />
      <Aviso aviso={rotinaErro && { tipo: "erro", texto: `Tarefas indisponíveis: ${rotinaErro}` }} />

      {secao === "relatorio" && <RelatorioFunil key={funil.id} lojaId={lojaId} funilId={funil.id} api={api} agora={hoje} />}
      {secao === "formulario" && <FormularioCaptacao lojaId={lojaId} funis={quadro.funis} api={api} />}
      {secao === "quadro" && ver === "tarefas" && <section className="dp-cartao"><h2 className="pp-titulo-item">Tarefas</h2><ListaTarefas tarefas={pendentes} ops={quadro.oportunidades} agora={hoje} lojaId={lojaId} api={api} onAbrir={setAberta} onMudou={carregarRotina} /></section>}
      {secao === "quadro" && ver === "abertas" && (
        <div className="wz-quadro-etapas" aria-label="Etapas">
          {colunas.map(({ etapa, cartoes, total }, i) => (
            <section key={etapa.id} aria-label={etapa.nome} className={`wz-etapa${sobre === etapa.id ? " wz-alvo" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setSobre(etapa.id); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSobre(null); }}
              onDrop={(e) => { e.preventDefault(); setSobre(null); if (arrastando) mover(arrastando, etapa.id); setArrastando(null); }}>
              <div className="wz-etapa-topo"><h2 className="pp-titulo-item">{etapa.nome}</h2><span className="dp-apoio">{reais(total)}</span></div>
              <ul>
                {cartoes.map((o) => {
                  const s = situacaoDoCartao(o, etapa, porOportunidade.get(o.id), hoje);
                  const proxima = funil.etapas[i + 1];
                  return (
                    <li key={o.id} className="wz-oportunidade" draggable onDragStart={(e) => { e.dataTransfer?.setData("text/plain", String(o.id)); setArrastando(o.id); }} onDragEnd={() => { setArrastando(null); setSobre(null); }}>
                      <button type="button" onClick={() => setAberta(o)}>
                        <b>{o.titulo}</b>
                        {o.contato_nome && o.contato_nome !== o.titulo && <span className="dp-apoio">{o.contato_nome}</span>}
                        <b className="wz-preco">{reais(o.valor || 0)}</b>
                        <span className={`dp-detalhe${s.ruim ? " dp-ruim" : ""}`}>{s.texto}</span>
                      </button>
                      {proxima && <Botao variante="ghost" aria-label={`Avançar ${o.titulo} para ${proxima.nome}`} onClick={() => mover(o.id, proxima.id)}>Avançar</Botao>}
                    </li>
                  );
                })}
                {!cartoes.length && <li className="dp-detalhe wz-sem">Nada nesta etapa</li>}
              </ul>
            </section>
          ))}
        </div>
      )}
      {secao === "quadro" && (ver === "ganha" || ver === "perdida") && (
        <section className="dp-cartao">
          <h2 className="pp-titulo-item">{ver === "ganha" ? "Fechadas" : "Perdidas"}</h2>
          <p className="dp-detalhe">Dos últimos 90 dias</p>
          {!fechadas.length && <p className="dp-vazio">Nenhuma ainda.</p>}
          <ul className="wz-linhas">{fechadas.map((o) => (
            <li key={o.id}><button type="button" className="wz-chave" onClick={() => setAberta(o)}>
              <span><b>{o.titulo}</b><span className="dp-detalhe">{[o.contato_nome, ver === "perdida" && (quadro.motivos.find((m) => m.id === o.motivo_perda_id)?.nome || "sem motivo")].filter(Boolean).join(", ")}</span></span><b>{reais(o.valor || 0)}</b>
            </button></li>
          ))}</ul>
        </section>
      )}

      {aberta && <JanelaOportunidade key={aberta.id || "nova"} op={aberta} etapas={funil.etapas} motivos={quadro.motivos} rotina={rotina} agora={hoje} lojaId={lojaId} api={api} onFechar={() => setAberta(null)} onMudou={() => carregar()} onRotinaMudou={carregarRotina} />}
      {editor && (
        <JanelaFunil funil={editor === "novo" ? null : funil} motivos={quadro.motivos} rotina={rotina} onRotinaMudou={carregarRotina} lojaId={lojaId} api={api} podeExcluir={quadro.funis.length > 1}
          onFechar={() => setEditor(null)} onMudou={(id) => carregar(typeof id === "number" && editor === "novo" ? id : id === null ? null : undefined)} />
      )}
    </Pagina>
  );
}
