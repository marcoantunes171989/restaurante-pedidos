import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bot, MessageCircle, User } from "lucide-react";
import BolhaWhatsapp from "../../components/admin/BolhaWhatsapp";
import { AvisoCrm, CRM_CAMPO as campo, CRM_TEXTAREA } from "../../components/admin/CrmUi";
import { EmptyState, FilterChip, PrimeButton, BotaoIcone, CampoMoeda } from "../../components/Prime";
import { DESTINOS, MOTIVOS_PERDA, MOTIVO_BLOQUEIO, apresentacaoAberta, FORMAS_DE_AUTORIZAR, naFila, colunaDoEstado, conversaDoCliente, ehFixo, emDemonstracao, estaNaLoja, formatarCnpj, formatarTelefone, linkAplicativo, linkWhatsApp, avisaAssistente, mensagemPronta, primeiraMensagem, dadosColhidos, retornoPronto } from "../../lib/funilVendas";
import { mensagemDoSite } from "../../../supabase/functions/whatsapp-evolution/linkVendas.js";
import { atendenteAssumiu, formatarNumeroWhats } from "../../lib/whatsappAutomatico";
import { horaLocal, nomeAmigavel, rotuloHorario } from "../../../supabase/functions/whatsapp-evolution/agenteVendas.js";

// Conversas do funil de vendas, separadas do Atendimento da loja. A 1ª mensagem vem pronta e só sai no clique.
const FILTROS = [
  ["conversando", "Conversas"], ["naoLidas", "Não lidas"], ["voce", "Sua vez"], ["para_contatar", "Novos contatos"], ["convertido", "Venda fechada"], ["encerrado", "Sem interesse"],
];
const nomeDe = (l) => nomeAmigavel(l.estabelecimento) || l.nome || formatarTelefone(l.telefone);
const hora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const FINAIS = ["convertido", "encerrado"];
const ehPrimeira = (l) => colunaDoEstado(l.estado) === "para_contatar";
const comVoce = (l, c) => ["humano", "convertido"].includes(l.estado) || atendenteAssumiu(c);

const LINK = "inline-flex min-h-[44px] items-center px-2 text-xs font-semibold text-[#012E46] underline";
const noCelular = () => Boolean(window.matchMedia?.("(pointer: coarse)").matches);

// Fechar a venda pede o valor; perder pede o motivo. Nada é gravado até confirmar.
function Desfecho({ tipo, ocupado, onCancelar, onConfirmar }) {
  const [valor, setValor] = useState(null);
  const [motivo, setMotivo] = useState("");
  const venda = tipo === "convertido";
  return (
    <form aria-label={venda ? "Registrar venda fechada" : "Registrar motivo da perda"} className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--pp-border)] p-3"
      onSubmit={(e) => { e.preventDefault(); onConfirmar(venda ? valor : motivo); }}>
      {venda
        ? <CampoMoeda modo="reais" rotulo="Valor da venda (opcional)" aria-label="Valor da venda" value={valor} onChange={setValor} className="min-w-0 flex-[1_1_12rem]" />
        : (
          <select aria-label="Motivo da perda" className={`${campo} !w-auto min-w-0 flex-[1_1_12rem]`} value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">Por que não fechou?</option>
            {[...MOTIVOS_PERDA, MOTIVO_BLOQUEIO].map((m) => <option key={m}>{m}</option>)}
          </select>
        )}
      <PrimeButton variante="ghost" disabled={ocupado} onClick={onCancelar}>Voltar</PrimeButton>
      <PrimeButton type="submit" disabled={ocupado || (!venda && !motivo)}>{venda ? "Confirmar venda" : "Confirmar"}</PrimeButton>
    </form>
  );
}

function Chat({ lead, reuniao, conversa, lojaId, api, conectado, numero, roboLigado, autoLigado, enviadasHoje, intervaloMs, onVoltar, onMudou }) {
  const primeira = ehPrimeira(lead);
  const pronta = () => mensagemPronta(lead);
  const [contato, setContato] = useState(lead.nome || "");
  const versao = useRef(0);
  const [como, setComo] = useState("");
  const fila = naFila(lead);
  // Na fila, o que sai é o texto guardado no cartão: toda mudança precisa ser salva.
  const guardar = (t, dados = {}) => {
    if (!fila && !Object.keys(dados).length) return;
    api.editar(lojaId, lead.id, { ...(fila && t.trim() ? { mensagem: t } : {}), ...dados }).then(onMudou).catch(() => setAviso({ tipo: "erro", texto: "A alteração não foi salva no cartão." }));
  };
  const gerar = (nome) => { const t = mensagemDoSite({ ...lead, nome }) || primeiraMensagem({ ...lead, nome, destaque: lead.perfil?.destaque }, versao.current); setTexto(t); return t; };
  const [texto, setTexto] = useState(() => (primeira ? pronta() : retornoPronto(lead)));
  const [mensagens, setMensagens] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [desfecho, setDesfecho] = useState(null);
  const enviando = useRef(false);
  const lista = useRef(null);
  const conversaId = conversa?.id ?? null;
  const voce = comVoce(lead, conversa);
  const retorno = retornoPronto(lead);
  const demo = emDemonstracao(lead);

  useEffect(() => {
    if (!conversaId) return undefined;
    let vivo = true;
    const ler = () => api.mensagens(conversaId).then((m) => { if (vivo) setMensagens(m); }).catch(() => {});
    ler();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") ler(); }, intervaloMs);
    return () => { vivo = false; clearInterval(t); };
  }, [api, conversaId, intervaloMs]);
  const naoLidas = conversa?.nao_lidas || 0;
  useEffect(() => {
    if (conversaId && naoLidas > 0) Promise.resolve(api.marcarLida(lojaId, conversaId)).then(onMudou).catch(() => {});
  }, [api, lojaId, conversaId, naoLidas, onMudou]);
  useEffect(() => { if (lista.current) lista.current.scrollTop = lista.current.scrollHeight; }, [mensagens.length]);

  const executar = async (fn, ok) => {
    if (enviando.current) return; // dois toques seguidos não enviam duas vezes
    enviando.current = true; setOcupado(true); setAviso(null);
    try { await fn(); if (ok) setAviso({ tipo: "ok", texto: ok }); }
    catch (e) { setAviso({ tipo: "erro", texto: e?.message || "Não foi possível concluir." }); }
    finally { enviando.current = false; setOcupado(false); onMudou(); }
  };
  const enviar = () => {
    const t = texto.trim();
    if (!t) return;
    if (primeira) {
      executar(async () => { await api.iniciar(lojaId, lead.id, t); setTexto(""); },
        roboLigado ? "Primeira mensagem enviada. Quando o cliente responder, o robô continua." : "Primeira mensagem enviada. O robô do funil está desligado: a resposta ficará esperando você.");
      return;
    }
    executar(async () => {
      const r = await api.enviar(lojaId, conversaId ? { conversaId, texto: t } : { numero: `55${lead.telefone}`, nome: nomeDe(lead), texto: t });
      setTexto("");
      const id = conversaId || r?.conversa_id;
      // Retorno feito por você: some o lembrete e o robô continua quando a pessoa responder.
      if (retorno) { await api.mover(lojaId, lead.id, "contatado"); if (id) await api.devolver(lojaId, id); }
      if (id) setMensagens(await api.mensagens(id));
    });
  };
  const abrirNoCelular = () => {
    // O texto também fica copiado: se o WhatsApp abrir sem ele, é só colar.
    Promise.resolve(navigator.clipboard?.writeText(texto)).catch(() => {});
    setAviso({ tipo: "ok", texto: `Envie pelo WhatsApp ${formatarNumeroWhats(numero) || "da loja"}: de outro número o robô não continua. O texto também foi copiado, se precisar colar.` });
  };
  const devolver = () => executar(async () => {
    if (conversaId) await api.devolver(lojaId, conversaId);
    if (lead.estado === "humano") await api.devolverLead(lojaId, lead.id);
  }, "O robô voltou a responder este cliente.");
  const assumir = () => executar(() => api.assumir(lojaId, conversaId), "Você assumiu: o robô não responde este cliente.");
  const encerrarCom = async (valor) => {
    await executar(async () => {
      if (desfecho === "convertido") await api.fechar(lojaId, lead.id, valor);
      else if (valor === MOTIVO_BLOQUEIO) await api.bloquear(lojaId, lead.telefone);
      else await api.perder(lojaId, lead.id, valor);
      setDesfecho(null);
    }, desfecho === "convertido" ? "Venda registrada. Parabéns!" : valor === MOTIVO_BLOQUEIO ? "Número bloqueado: ninguém mais escreve para ele." : "Motivo registrado.");
  };
  const resultado = (r, ok) => executar(() => api.apresentacao(lojaId, reuniao.id, r), ok);
  const mover = (estado) => (["convertido", "encerrado"].includes(estado) ? setDesfecho(estado) : executar(async () => {
    await api.mover(lojaId, lead.id, estado);
    if (estado === "para_contatar") setTexto(pronta()); else if (primeira) setTexto("");
  }, "Etapa alterada."));
  const coluna = colunaDoEstado(lead.estado);
  const dados = primeira ? [] : dadosColhidos(lead);

  return (
    <section aria-label={`Conversa com ${nomeDe(lead)}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-col gap-2 border-b border-[var(--pp-border)] p-3">
        <div className="flex items-center gap-2">
          <BotaoIcone   onClick={onVoltar} aria-label="Voltar para a lista"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></BotaoIcone>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-sm font-semibold text-[var(--pp-text)]">{nomeDe(lead)}</h2>
            <p className="text-xs text-[var(--pp-text-muted)]">{[lead.segmento, lead.cidade, formatarTelefone(lead.telefone)].filter(Boolean).join(" · ")}</p>
            {lead.perfil?.cnpj && <p className="text-xs text-[var(--pp-text-muted)]">CNPJ {formatarCnpj(lead.perfil.cnpj)}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!primeira && conversaId && lead.estado !== "convertido" && (
            <div className="flex gap-1" role="group" aria-label="Quem responde este cliente">
              <FilterChip size="sm" selected={!voce} icon={<Bot />} label="Robô" onClick={() => { if (voce) devolver(); }} />
              <FilterChip size="sm" selected={voce} icon={<User />} label="Eu respondo" onClick={() => { if (!voce) assumir(); }} />
            </div>
          )}
          <select aria-label="Etapa do funil" className={`${campo} !w-auto`} value={desfecho || coluna || ""} disabled={ocupado} onChange={(e) => { setDesfecho(null); mover(e.target.value); }}>
            {coluna === "agendado" && <option value="agendado" disabled>Apresentação marcada</option>}
            {DESTINOS.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
          </select>
          {!primeira && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => executar(() => api.demonstracao(lojaId, lead.id, demo ? 0 : 60), demo ? "Demonstração encerrada." : "Demonstração liberada por 1 hora.")}>{demo ? "Encerrar demonstração" : "Liberar demonstração por 1 hora"}</PrimeButton>}
        </div>
        {dados.length > 0 && (
          <details className="text-xs text-[var(--pp-text-body)]">
            <summary className="flex min-h-[32px] cursor-pointer items-center font-semibold text-[#012E46]">Informações colhidas ({dados.length})</summary>
            <dl className="grid max-h-40 grid-cols-[auto_1fr] gap-x-3 gap-y-1 overflow-y-auto">{dados.flatMap(([k, v]) => [<dt key={k} className="text-[var(--pp-text-muted)]">{k}</dt>, <dd key={`${k}-v`} className="break-words">{v}</dd>])}</dl>
          </details>
        )}
        {desfecho && <Desfecho key={desfecho} tipo={desfecho} ocupado={ocupado} onCancelar={() => setDesfecho(null)} onConfirmar={encerrarCom} />}
        {reuniao && lead.estado === "agendado" && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Resultado da apresentação">
            <p className="min-w-0 flex-[1_1_10rem] text-xs font-semibold text-[var(--pp-text-body)]">{rotuloHorario(reuniao.inicio)}{reuniao.passou ? ": como foi?" : ""}</p>
            {reuniao.passou && <PrimeButton disabled={ocupado} onClick={() => resultado("realizado", "Apresentação feita. O cartão foi para Em negociação.")}>Realizada</PrimeButton>}
            {reuniao.passou && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => resultado("faltou", "Falta registrada. O cartão foi para Sua vez.")}>Não compareceu</PrimeButton>}
            {!reuniao.passou && <PrimeButton variante="ghost" disabled={ocupado} onClick={() => resultado("cancelado", "Apresentação cancelada. O cliente não foi avisado: combine outro horário com ele.")}>Cancelar apresentação</PrimeButton>}
          </div>
        )}
        {lead.estado === "agendado" && (
          <div className="flex flex-wrap items-center gap-2">
            {lead.perfil?.reuniao?.link && <a href={lead.perfil.reuniao.link} target="_blank" rel="noreferrer" className={LINK}>Entrar na reunião</a>}
            <PrimeButton variante="ghost" disabled={ocupado || !conectado} onClick={() => executar(() => api.enviarLink(lojaId, lead.id), "Link da reunião enviado ao cliente.")}>{lead.perfil?.reuniao?.link ? "Enviar o link de novo" : "Criar reunião e enviar o link"}</PrimeButton>
          </div>
        )}
        {!demo && estaNaLoja(lead) && <p className="text-xs font-semibold text-[#3F6420]">Falando de pedido com a loja: quem responde é o atendimento da loja, até {horaLocal(new Date(lead.perfil.loja_ate))} ou até o cliente voltar a falar do Pedido Prime.</p>}
        {demo && <p className="text-xs font-semibold text-[#3F6420]">Demonstração até {horaLocal(new Date(lead.perfil.demo_ate))}: quem responde é o robô de pedidos da loja.</p>}
        {lead.motivo_equipe && <p className="text-xs font-semibold text-[#8A5200]">{lead.motivo_equipe}</p>}
      </header>

      <div ref={lista} aria-live="polite" className="min-h-[8rem] flex-1 space-y-2 overflow-y-auto overscroll-contain bg-[rgba(1,46,70,0.035)] p-3">
        {conversaId && mensagens.map((m) => <BolhaWhatsapp key={m.id} m={m} />)}
        {!conversaId && <p className="py-6 text-center text-xs text-[var(--pp-text-muted)]">{primeira ? "Nenhuma mensagem ainda. Revise o texto abaixo e envie." : "Nenhuma conversa encontrada neste número."}</p>}
      </div>

      <div className="flex flex-col gap-2 border-t border-[var(--pp-border)] p-3">
        <AvisoCrm aviso={aviso} />
        {primeira && (fila ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[rgba(94,140,49,0.1)] px-3 py-2">
            <p className="min-w-0 flex-1 text-xs font-semibold text-[#3F6420]">Na fila do envio automático · autorizou: {lead.consentimento_como}{autoLigado ? "" : ". O envio automático está desligado."}</p>
            <PrimeButton variante="ghost" disabled={ocupado} onClick={() => executar(() => api.autorizar(lojaId, lead.id, null, null), "Saiu da fila: não será enviada sozinha.")}>Tirar da fila</PrimeButton>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Como autorizou o contato" className={`${campo} !w-auto`} value={como} onChange={(e) => setComo(e.target.value)}>
              <option value="">Autorizou o contato?</option>
              {FORMAS_DE_AUTORIZAR.map((f) => <option key={f}>{f}</option>)}
            </select>
            {como && <PrimeButton variante="ghost" disabled={ocupado || !texto.trim()} onClick={() => executar(() => api.autorizar(lojaId, lead.id, como, texto), autoLigado ? "Na fila: o sistema envia sozinho em dia útil, das 9h às 17h." : "Na fila. Ligue o envio automático para começar.")}>Enviar automaticamente</PrimeButton>}
          </div>
        ))}
        {retorno && <p className="text-xs font-semibold text-[#8A5200]">Este cliente não autorizou o contato, então nada sai sozinho. Se quiser, revise o texto e envie um único retorno.</p>}
        {primeira && ehFixo(lead.telefone) && <p className="text-xs font-semibold text-[#8A5200]">Telefone fixo: pode não ter WhatsApp. Prefira ligar.</p>}
        {primeira && (
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${campo} !w-52`} aria-label="Nome do contato" placeholder="Nome do contato, se souber" maxLength={60} value={contato}
              onChange={(e) => { setContato(e.target.value); gerar(e.target.value); }}
              onBlur={() => { if (contato.trim() !== (lead.nome || "")) guardar(texto, { nome: contato }); }} />
            <PrimeButton variante="ghost" disabled={ocupado} onClick={() => { versao.current += 1; guardar(gerar(contato)); }}>Gerar outro texto</PrimeButton>
          </div>
        )}
        <textarea className={`${CRM_TEXTAREA} min-h-[44px] resize-none`} rows={primeira ? 9 : retorno ? 6 : 2} maxLength={primeira ? 1500 : 4000} aria-label={primeira ? "Primeira mensagem" : "Mensagem"}
          placeholder="Escreva a resposta…" value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => { if (primeira && texto !== lead.mensagem_inicial) guardar(texto); }}
          onKeyDown={(e) => { if (!primeira && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
        {primeira && texto.trim() && !avisaAssistente(texto) && <p className="text-xs text-[#8A5200]">Este texto não avisa que um assistente virtual responde. Por isso, o robô vai se apresentar na primeira resposta.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <PrimeButton disabled={ocupado || !conectado || !texto.trim()} onClick={enviar}>{ocupado ? "Aguarde…" : primeira ? "Enviar primeira mensagem" : "Enviar"}</PrimeButton>
          {primeira && (
            <>
              {noCelular()
                ? <a href={linkAplicativo(lead.telefone, texto)} onClick={abrirNoCelular} className={LINK}>Abrir no WhatsApp</a>
                : <a href={linkWhatsApp(lead.telefone, texto)} target="_blank" rel="noreferrer" onClick={abrirNoCelular} className={LINK}>Abrir no WhatsApp</a>}
              <PrimeButton variante="ghost" disabled={ocupado} onClick={() => mover("contatado")}>Já enviei</PrimeButton>
            </>
          )}
        </div>
        <p className="text-xs text-[var(--pp-text-muted)]">{!conectado ? "O WhatsApp está desconectado: não dá para enviar por aqui."
          : primeira ? `Prefira quem já autorizou o contato: mensagem para quem não espera pode bloquear seu número. Primeiras mensagens hoje: ${enviadasHoje}.`
            : retorno ? "Depois deste envio, o robô continua a conversa quando a pessoa responder."
              : "Ao responder por aqui, o robô para de responder este cliente. Para voltar, toque em Robô."}</p>
      </div>
    </section>
  );
}

export default function ConversasFunil({ lojaId, leads, agenda = [], api, conectado, numero, roboLigado, autoLigado, onLigarRobo, ocupado, selecionado, onSelecionar, onMudou, intervaloMs = 5000 }) {
  const [conversas, setConversas] = useState([]);
  const [filtro, setFiltro] = useState(() => (leads.some((l) => l.id === selecionado && ehPrimeira(l)) ? "para_contatar" : leads.find((l) => l.id === selecionado && FINAIS.includes(l.estado))?.estado || "conversando"));
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const marca = useRef(null);
  const painel = useRef(null);
  // Cliente aberto: traz o painel inteiro para a tela, com a caixa de envio à vista.
  useEffect(() => { if (selecionado) painel.current?.scrollIntoView?.({ block: "end" }); }, [selecionado]);

  const ler = useCallback(async () => {
    try {
      const lista = await api.conversas(lojaId);
      setConversas(lista); setErro("");
      // Chegou mensagem: o robô pode ter mudado a etapa, então relê os cartões.
      const nova = lista[0] ? `${lista[0].id}-${lista[0].ultima_msg_em}` : "";
      if (marca.current !== null && marca.current !== nova) onMudou();
      marca.current = nova;
    } catch (e) { setErro(e?.message || "Não foi possível ler as conversas."); }
  }, [api, lojaId, onMudou]);
  useEffect(() => {
    const primeira = setTimeout(ler, 0);
    const t = setInterval(() => { if (document.visibilityState !== "hidden") ler(); }, intervaloMs);
    return () => { clearTimeout(primeira); clearInterval(t); };
  }, [ler, intervaloMs]);
  const mudou = useCallback(() => { ler(); onMudou(); }, [ler, onMudou]);

  const itens = useMemo(() => leads.map((lead) => ({ lead, conversa: conversaDoCliente(lead, conversas) }))
    .sort((a, b) => String(b.conversa?.ultima_msg_em || "").localeCompare(String(a.conversa?.ultima_msg_em || ""))), [leads, conversas]);
  const andando = (l) => !ehPrimeira(l) && !FINAIS.includes(l.estado);
  const passa = {
    conversando: ({ lead }) => andando(lead), naoLidas: ({ lead, conversa }) => andando(lead) && conversa?.nao_lidas > 0,
    voce: ({ lead, conversa }) => andando(lead) && comVoce(lead, conversa), para_contatar: ({ lead }) => ehPrimeira(lead), convertido: ({ lead }) => lead.estado === "convertido", encerrado: ({ lead }) => lead.estado === "encerrado",
  };
  const termo = busca.trim().toLowerCase();
  const visiveis = itens.filter(passa[filtro]).filter(({ lead }) => !termo || `${nomeDe(lead)} ${lead.cidade || ""} ${lead.telefone}`.toLowerCase().includes(termo));
  const aberto = itens.find(({ lead }) => lead.id === selecionado);
  const hoje = new Date().toDateString();
  const enviadasHoje = leads.filter((l) => l.contatado_em && new Date(l.contatado_em).toDateString() === hoje).length;

  const deQuem = (lead, conversa) => (comVoce(lead, conversa) ? "Você" : roboLigado ? "Robô" : "Robô desligado");

  return (
    <div className="flex flex-col gap-3">
    {!roboLigado && (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(200,30,74,0.35)] bg-[rgba(200,30,74,0.06)] px-4 py-3">
        <p className="min-w-0 flex-[1_1_12rem] text-[13px] font-semibold text-[#C81E4A]">Robô do funil desligado: ninguém está respondendo os clientes.</p>
        <PrimeButton disabled={ocupado} onClick={onLigarRobo}>Ligar robô</PrimeButton>
      </div>
    )}
    <div ref={painel} data-testid="conversas-funil" className="flex h-[calc(100dvh-9rem)] min-h-[34rem] overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
      <section aria-label="Clientes do funil" className={`min-h-0 w-full flex-col border-r border-[var(--pp-border)] md:w-72 md:shrink-0 ${aberto ? "hidden md:flex" : "flex"}`}>
        <div className="flex flex-col gap-2 border-b border-[var(--pp-border)] p-3">
          <input type="search" className={campo} aria-label="Buscar cliente do funil" placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar clientes">
            {FILTROS.map(([id, rotulo]) => <FilterChip key={id} size="sm" selected={filtro === id} label={rotulo} badge={itens.filter(passa[id]).length || null} onClick={() => setFiltro(id)} />)}
          </div>
          {erro && <p role="alert" className="text-xs text-[#8A5200]">{erro}</p>}
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-[var(--pp-border)] overflow-y-auto">
          {!visiveis.length && <li className="p-4 text-center text-xs text-[var(--pp-text-muted)]">Nenhum cliente aqui</li>}
          {visiveis.map(({ lead, conversa }) => (
            <li key={lead.id}>
              <button type="button" aria-current={lead.id === selecionado ? "true" : undefined} onClick={() => onSelecionar(lead.id)}
                className={`flex min-h-[44px] w-full flex-col gap-0.5 p-3 text-left transition hover:bg-[rgba(1,46,70,0.03)] ${lead.id === selecionado ? "bg-[rgba(1,46,70,0.06)]" : ""}`}>
                <span className="flex w-full items-start justify-between gap-2"><span className="text-[13px] font-semibold text-[var(--pp-text)]">{nomeDe(lead)}</span>
                  {!ehPrimeira(lead) && conversa?.nao_lidas > 0 && <span className="shrink-0 rounded-full bg-[#3F6420] px-1.5 text-xs font-semibold text-white" aria-label={`${conversa.nao_lidas} não lidas`}>{conversa.nao_lidas}</span>}</span>
                {ehPrimeira(lead)
                  ? <span className="text-xs text-[var(--pp-text-muted)]">{naFila(lead) && <span className="font-semibold text-[#3F6420]">Na fila · </span>}{[lead.segmento, lead.cidade].filter(Boolean).join(" · ") || formatarTelefone(lead.telefone)}</span>
                  : <>
                    <span className="line-clamp-1 text-xs text-[var(--pp-text-muted)]">{conversa?.ultima_previa || "Sem mensagens"}</span>
                    <span className="text-xs"><span className={`font-semibold ${comVoce(lead, conversa) || !roboLigado ? "text-[#8A5200]" : "text-[#3F6420]"}`}>{deQuem(lead, conversa)}</span><span className="text-[var(--pp-text-muted)]"> · {hora(conversa?.ultima_msg_em)}</span></span>
                  </>}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {aberto
        ? <Chat key={aberto.lead.id} lead={aberto.lead} reuniao={apresentacaoAberta(aberto.lead, agenda)} conversa={aberto.conversa} lojaId={lojaId} api={api} conectado={conectado} numero={numero} roboLigado={roboLigado} autoLigado={autoLigado} enviadasHoje={enviadasHoje} intervaloMs={intervaloMs} onVoltar={() => onSelecionar(null)} onMudou={mudou} />
        : <div className="hidden flex-1 items-center justify-center p-6 md:flex"><EmptyState icone={<MessageCircle />} titulo="Escolha um cliente" dica="Acompanhe o robô, responda no lugar dele ou envie a primeira mensagem." /></div>}
    </div>
    </div>
  );
}
