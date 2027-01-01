import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { esperaEmMinutos } from "../../lib/alertaEspera";
import { idsDoFunil } from "../../lib/funilVendas";
import { origemDoCliente } from "../../lib/origemClienteWhatsapp";
import { whatsappAutomaticoApi, atendenteAssumiu, formatarNumeroWhats, pedidosDaConversa } from "../../lib/whatsappAutomatico";
import { inteiro, reais } from "./dashboard/formatos.js";
import { plural } from "./resultados/formatos.js";
import Conversa from "./whatsapp/Conversa.jsx";
import DadosDoCliente from "./whatsapp/DadosDoCliente.jsx";
import ListaDeConversas from "./whatsapp/ListaDeConversas.jsx";
import Pagina, { Aviso, Botao } from "./whatsapp/Pagina.jsx";
import { concluida, movimentoDeHoje } from "./whatsapp/conversas.js";

// ════════════════════════════════════════════════════════════
//  WhatsApp › Atendimento (docs/dev/whatsapp-telas.md): conversas, conversa aberta e dados do cliente.
//  Toda escrita passa pela Edge Function whatsapp-evolution; a leitura usa a RLS da 239 (gestor da loja).
//  `api` é injetável (prévia e testes).
// ════════════════════════════════════════════════════════════

export default function AtendimentoWhatsAppAdmin({ lojaId, pedidos = [], equipe = [], api = whatsappAutomaticoApi, intervaloMs = 5000, onIrConfiguracao, nomeUsuario = "", separarFunil = false, conversaInicial = null, telas, irPara }) {
  const [cfg, setCfg] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [conversas, setConversas] = useState([]);
  const [listaCarregada, setListaCarregada] = useState(false);
  const [selId, setSelId] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const [nova, setNova] = useState(null); // { numero, nome }
  const [passo, setPasso] = useState("lista"); // em tela menor: lista | conversa | cliente
  const [erroCarga, setErroCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [exibirOrigem, setExibirOrigem] = useState(false); // liberado pelo super admin (migration 251)
  const [slaMin, setSlaMin] = useState(null); // meta de resposta da loja (migration 312); null = sem alerta
  const [agora, setAgora] = useState(() => new Date()); // relógio do alerta de espera
  const vivo = useRef(true);

  const funilRef = useRef({ em: 0, leads: [] });

  const sel = conversas.find((c) => c.id === selId) || null;

  const recarregarConversas = useCallback(async () => {
    // Quem está no funil de vendas é acompanhado lá (relido a cada 30 s; só o super admin tem funil).
    if (separarFunil && Date.now() - funilRef.current.em > 30_000) {
      const leads = await Promise.resolve(api.leadsDoFunil?.(lojaId)).catch(() => null);
      funilRef.current = { em: Date.now(), leads: leads || funilRef.current.leads };
    }
    const lista = await api.conversas(lojaId);
    if (!vivo.current) return;
    const proprio = String(cfg?.numero_conectado || "");
    const noFunil = idsDoFunil(funilRef.current.leads, lista);
    setConversas(lista.filter((c) => !noFunil.has(c.id) && (!proprio || c.telefone !== proprio)));
    setListaCarregada(true);
  }, [api, lojaId, cfg?.numero_conectado, separarFunil]);

  useEffect(() => {
    vivo.current = true;
    api.status(lojaId)
      .then((r) => { if (vivo.current) setCfg(r?.config || null); })
      .catch((e) => { if (vivo.current) setErroCarga(e?.message || "Não foi possível falar com o servidor do WhatsApp."); })
      .finally(() => { if (vivo.current) setCarregando(false); });
    // Sem a 251 ou sem a função na api (prévia/testes) = bloqueado.
    Promise.resolve(api.exibirOrigem?.(lojaId)).then((v) => { if (vivo.current) setExibirOrigem(v === true); }).catch(() => {});
    Promise.resolve(api.crmPassivoSla?.(lojaId)).then((r) => { if (vivo.current && r?.sla) setSlaMin(r.sla); }).catch(() => {});
    return () => { vivo.current = false; };
  }, [api, lojaId, tentativa]);

  // Lista e conversa aberta se atualizam sozinhas, só com a aba visível.
  // O status (`cfg`) vem da Evolution API, uma chamada de rede externa que pode
  // demorar. A lista de conversas é consulta local e rápida, então carrega em
  // paralelo: quando o status responder e a tela sair do "Carregando…", a lista
  // já estará pronta.
  useEffect(() => {
    let ativo = true;
    let primeira = true;
    const tick = async () => {
      // A primeira carga acontece sempre; depois, só atualiza com a aba visível.
      if (!primeira && document.visibilityState === "hidden") return;
      primeira = false;
      try {
        await recarregarConversas();
        if (selId && ativo) { const m = await api.mensagensDaConversa(selId); if (ativo && vivo.current) setMensagens(m); }
      } catch { /* próxima volta tenta de novo */ }
    };
    tick();
    const t = setInterval(tick, intervaloMs);
    return () => { ativo = false; clearInterval(t); };
  }, [cfg, selId, recarregarConversas, api, intervaloMs]);

  // Alerta ao vivo: o tempo de espera avança sozinho (a cada 30 s, só com a aba visível).
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState !== "hidden") setAgora(new Date()); }, 30000);
    return () => clearInterval(t);
  }, []);

  async function abrir(c) {
    setSelId(c.id); setNova(null); setMensagens([]); setTexto(""); setAviso(null); setPasso("conversa");
    try {
      const m = await api.mensagensDaConversa(c.id);
      if (vivo.current) setMensagens(m);
      if (c.nao_lidas > 0) {
        await api.marcarLida(lojaId, c.id);
        if (vivo.current) setConversas((cs) => cs.map((x) => (x.id === c.id ? { ...x, nao_lidas: 0 } : x)));
      }
    } catch (e) { setAviso({ tipo: "erro", texto: e.message }); }
  }

  async function executar(nome, fn, ok) {
    setOcupado(nome); setAviso(null);
    try { await fn(); if (ok) setAviso({ tipo: "ok", texto: ok }); await recarregarConversas(); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível concluir." }); }
    finally { if (vivo.current) setOcupado(""); }
  }

  async function enviarTexto() {
    const t = texto.trim();
    if (!t) return;
    await executar("enviar", async () => {
      const r = await api.enviar(lojaId, nova ? { numero: nova.numero, nome: nova.nome, texto: t } : { conversaId: sel.id, texto: t });
      setTexto("");
      if (nova && r?.conversa_id) { setNova(null); setSelId(r.conversa_id); }
      const id = nova ? r?.conversa_id : sel.id;
      if (id) setMensagens(await api.mensagensDaConversa(id));
    });
  }

  // Veio de Clientes ou de Desempenho: abre a conversa pedida, uma vez só.
  const pedida = useRef(conversaInicial);
  useEffect(() => {
    const c = pedida.current != null && conversas.find((x) => x.id === pedida.current);
    if (!c) return;
    pedida.current = null;
    abrir(c);
  }, [conversas]); // eslint-disable-line react-hooks/exhaustive-deps

  const hoje = useMemo(() => movimentoDeHoje(conversas, pedidos, agora), [conversas, pedidos, agora]);
  const pedidosCliente = useMemo(() => pedidosDaConversa(sel, pedidos, Infinity), [sel, pedidos]);
  const origem = useMemo(() => origemDoCliente({ config: { exibir_origem_cliente: exibirOrigem }, conversa: sel, mensagens }), [exibirOrigem, sel, mensagens]);
  const voltar = () => { setSelId(null); setNova(null); setPasso("lista"); };
  const controlar = (campos, ok) => executar("controle", () => api.passivoSalvar(lojaId, { conversa_id: sel.id, ...campos }), ok);
  const temControle = Boolean(sel && "responsavel_nome" in sel); // migration 312

  const acoes = {
    assumir: () => executar("assumir", () => api.assumir(lojaId, sel.id), "Você assumiu a conversa. O robô fica em silêncio."),
    devolver: () => executar("devolver", () => api.devolver(lojaId, sel.id), "O robô voltou a responder esta conversa."),
    concluir: () => (temControle ? controlar({ status_atendimento: "resolvida" }, "Conversa concluída.") : executar("concluir", () => api.resolverEquipe(lojaId, sel.id), "Pedido de ajuda resolvido.")),
    reabrir: () => controlar({ status_atendimento: "aberta" }, "Conversa reaberta."),
  };
  const enviarStatus = (p) => executar(`status-${p.id}`, async () => { await api.enviarStatus(lojaId, p.id); if (sel) setMensagens(await api.mensagensDaConversa(sel.id)); }, "Andamento do pedido enviado ao cliente.");

  if (!lojaId) return null;
  const pagina = { titulo: "Atendimento", tela: "whatsapp", telas, irPara, testid: "atendimento-whatsapp" };
  // A lista é consulta local e chega antes do status da conexão, que fala com a rede: a tela abre sem esperar por ele.
  if (!listaCarregada && !erroCarga) return <Pagina {...pagina} apoio="Abrindo as conversas"><Carregando rotulo="Carregando as conversas…" /></Pagina>;
  if (!carregando && erroCarga) {
    return <Pagina {...pagina} apoio="Sem conexão com o servidor"><AvisoErro mensagem={erroCarga} onTentar={() => { setErroCarga(""); setCarregando(true); setTentativa((n) => n + 1); }} /></Pagina>;
  }
  if (!carregando && cfg?.status !== "conectado") {
    return (
      <Pagina {...pagina} apoio="Nenhum número conectado">
        <section className="dp-cartao">
          <p className="wz-vazio"><b>Conecte o WhatsApp da loja</b>As conversas aparecem aqui depois de ler o QR Code com o celular da empresa.</p>
          {onIrConfiguracao && <div className="wz-botoes" style={{ justifyContent: "center" }}><Botao onClick={onIrConfiguracao}>Conectar WhatsApp</Botao></div>}
        </section>
      </Pagina>
    );
  }

  const esperando = conversas.filter((c) => esperaEmMinutos(c, agora) != null).length;
  const numeros = [
    ["Esperando resposta", inteiro(esperando)], ["Precisam da equipe", inteiro(conversas.filter((c) => c.precisa_equipe && !concluida(c)).length)],
    ["Conversas hoje", inteiro(hoje.conversas)], [`${plural(hoje.pedidos, ["pedido", "pedidos"])} hoje`, reais(hoje.valor)],
  ];
  const quemResponde = !cfg ? "Verificando a conexão" : `Conectado em ${formatarNumeroWhats(cfg.numero_conectado)}. ${cfg.ia_ativa ? "A IA responde primeiro" : cfg.robo_ativo ? "O robô responde primeiro" : "Robô desligado"}.`;
  const aberta = passo !== "lista" && Boolean(sel || nova);
  return (
    <Pagina {...pagina} cheia className={aberta ? "wz-aberta" : ""} apoio={quemResponde}
      acoes={<Botao onClick={() => { setNova({ numero: "", nome: "" }); setSelId(null); setMensagens([]); setTexto(""); setAviso(null); setPasso("conversa"); }}>Nova conversa</Botao>}>
      <dl className="wz-agora">{numeros.map(([nome, valor]) => <div key={nome}><dt className="dp-apoio">{nome}</dt><dd className="dp-valor">{valor}</dd></div>)}</dl>
      {!aberta && aviso && <div className="wz-aviso-geral"><Aviso aviso={aviso} /></div>}
      <div className={`wz-grade${sel ? "" : " wz-sem-cliente"}`} data-passo={aberta ? passo : "lista"}>
        <ListaDeConversas conversas={conversas} selId={selId} abrir={abrir} busca={busca} mudarBusca={setBusca} filtro={filtro} mudarFiltro={setFiltro} meta={slaMin} agora={agora} eu={nomeUsuario} />
        <Conversa c={sel} nova={nova} mudarNova={setNova} mensagens={mensagens} prontas={Array.isArray(cfg?.respostas_rapidas) ? cfg.respostas_rapidas : []} texto={texto} escrever={setTexto} enviar={enviarTexto} ocupado={ocupado} aviso={aviso}
          voltar={voltar} verCliente={() => setPasso(passo === "cliente" ? "conversa" : "cliente")} assumiu={atendenteAssumiu(sel)} origem={origem} acoes={acoes} podeConcluir={temControle || Boolean(sel?.precisa_equipe)} />
        {sel && <DadosDoCliente c={sel} pedidos={pedidosCliente} origem={origem} equipe={equipe} lojaId={lojaId} api={api} nomeUsuario={nomeUsuario} ocupado={ocupado} enviarStatus={enviarStatus} controlar={controlar} fechar={() => setPasso("conversa")} />}
      </div>
    </Pagina>
  );
}
