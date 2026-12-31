import { MessageCircle, Bot, Check, Coffee, CreditCard, Lightbulb, Link2, Megaphone, MessageSquare, Plus, ShieldCheck, Smartphone, TriangleAlert, Zap, ChevronDown } from "lucide-react";
import { confirmar } from "../../lib/confirmar.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageHeader, CAMPO_INPUT_CLS, CAMPO_LABEL_CLS, CAMPO_SELECT_CLS, PrimeButton } from "../../components/Prime";
import { whatsappAutomaticoApi, formatarNumeroWhats } from "../../lib/whatsappAutomatico";
import { numeroWhatsAppValido } from "../../lib/whatsappPedido";
import { MODELOS_AVISO, MARCADORES_AVISO, textoAvisoStatus, textoLembretePagamento } from "../../../supabase/functions/whatsapp-evolution/robo.js";
import { TIPOS_CHAVE_PIX, normalizarChavePix, gerarPixCopiaECola, textoPix } from "../../../supabase/functions/whatsapp-evolution/pix.js";
import { EmptyState } from "../../components/Estados.jsx";
import { CLASSE_LISTA, Situacao } from "../../components/Lista.jsx";

const ROTULO_TIPO_PIX = { cpf: "CPF", cnpj: "CNPJ", telefone: "Telefone", email: "E-mail", aleatoria: "Chave aleatória" };
const ROTULO_COBRANCA = { pendente: "Aguardando", pago: "Pago", expirado: "Expirado", cancelado: "Cancelado", divergente: "Valor diferente" };

// ════════════════════════════════════════════════════════════
//  Configurações do WhatsApp (menu lateral → WhatsApp → Configurações)
//  Página própria, organizada em abas: Conexão · Robô e IA · Mensagens
//  automáticas · Respostas rápidas · Pedido pelo link (resumo wa.me que antes
//  ficava no Cardápio Externo). `api` é injetável (prévia/testes).
// ════════════════════════════════════════════════════════════

const inp = CAMPO_INPUT_CLS;
const cartao = "rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const rotulo = CAMPO_LABEL_CLS;

// Seções da tela: [id, rótulo, ícone, descrição].
const DADOS_DAS_ABAS = [
  ["conexao", "Conexão", Smartphone, "Número da loja e QR Code"],
  ["robo", "Robô e IA", Bot, "Como o atendimento responde"],
  ["mensagens", "Mensagens automáticas", Megaphone, "Avisos de status do pedido"],
  ["respostas", "Respostas rápidas", Zap, "Atalhos do atendimento"],
  ["pix", "Pix", CreditCard, "Cobrança pela conversa"],
  ["link", "Pedido pelo link", Link2, "Resumo do cardápio no WhatsApp"],
  ["privacidade", "Privacidade", ShieldCheck, "Aparelho e região do cliente"],
];
const ABAS = DADOS_DAS_ABAS.map(([id, rotulo, Icone, descricao]) => ({ id, rotulo, Icone, descricao }));

// Lembrete de inatividade (migration 252): minutos sem resposta do cliente.
const LEMBRETE_TELA = [
  { min: 0, rotulo: "Desligado" }, { min: 3, rotulo: "3 min" }, { min: 5, rotulo: "5 min (padrão)" }, { min: 10, rotulo: "10 min" }, { min: 15, rotulo: "15 min" },
];

// Ritmo das respostas (migration 250): [id, ícone, rótulo, descrição, tempo da IA, tempo do robô].
// Os tempos vêm das medições em homologação: a IA leva ~6 s para pensar e soma
// a espera para juntar mensagens seguidas e o "digitando…".
const DADOS_DOS_RITMOS = [
  ["rapido", Zap, "Rápido", "Responde logo, com “digitando…” curto.", "9 s", "~2 s"],
  ["natural", MessageSquare, "Natural", "Equilíbrio entre agilidade e jeito de gente.", "12 s", "~4 s"],
  ["calmo", Coffee, "Calmo", "Mais pausado, parece alguém digitando com calma.", "16 s", "~7 s"],
];
const RITMOS_TELA = DADOS_DOS_RITMOS.map(([id, Icone, rotulo, descricao, ia, robo]) => ({ id, Icone, rotulo, descricao, ia, robo }));
const RITMO_PADRAO = "natural";

const CLASSE_DICA = "mt-1.5 text-[13px] leading-5 text-[var(--pp-text-muted)]";
const CLASSE_PAGINA = "mx-auto w-full max-w-6xl space-y-4 pb-24";
const CLASSE_CONTEUDO = "min-w-0 space-y-4";
const CLASSE_BARRA_SALVAR = "mx-auto flex max-w-6xl items-center justify-between gap-3";

const CLASSE_GRADE_DA_TELA = "grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start";
const CLASSE_NAV_ABAS = "hidden lg:sticky lg:top-2 lg:block";
const CLASSE_LISTA_ABAS = "flex flex-col gap-1 rounded-xl border border-[var(--pp-border)] bg-white p-2";
const CLASSE_ABA_BASE = "flex min-h-[52px] items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-[13px] font-semibold transition";
const CLASSE_ABA_ATIVA = "bg-[#012E46] text-white";
const CLASSE_ABA_INATIVA = "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.05)]";

/** Lista de seleção no celular e no tablet; menu lateral fixo no computador. */
function NavegacaoDasAbas({ abaAtual, aoEscolher, situacoes }) {
  return (
    <>
    <select value={abaAtual} onChange={(e) => aoEscolher(e.target.value)} aria-label="Seção das configurações" className={`${CAMPO_SELECT_CLS} lg:hidden`}>
      {ABAS.map((item) => <option key={item.id} value={item.id}>{situacoes[item.id] ? `${item.rotulo} (${situacoes[item.id]})` : item.rotulo}</option>)}
    </select>
    <nav className={CLASSE_NAV_ABAS} aria-label="Seções das configurações do WhatsApp">
      <div role="tablist" aria-orientation="vertical" className={CLASSE_LISTA_ABAS}>
        {ABAS.map((item) => {
          const ativa = abaAtual === item.id;
          return (
            <button key={item.id} type="button" role="tab" aria-selected={ativa}
              onClick={() => aoEscolher(item.id)}
              className={`${CLASSE_ABA_BASE} ${ativa ? CLASSE_ABA_ATIVA : CLASSE_ABA_INATIVA}`}>
              <item.Icone className="h-4 w-4 shrink-0 lg:h-[18px] lg:w-[18px]" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block">{item.rotulo}</span>
                <span className={`block text-xs font-normal ${ativa ? "text-white/75" : "text-[var(--pp-text-muted)]"}`}>{situacoes[item.id] || item.descricao}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
    </>
  );
}

const CLASSE_OPCAO_RITMO = "rounded-xl border px-3.5 py-3 text-left transition";
const CLASSE_RITMO_ATIVO = "border-[#012E46] bg-[rgba(1,46,70,0.05)] ring-1 ring-[#012E46]";
const CLASSE_RITMO_INATIVO = "border-[var(--pp-border)] bg-white hover:bg-[rgba(1,46,70,0.03)]";

/** Escolha do ritmo das respostas (migration 250): três opções exclusivas. */
function EscolhaDoRitmo({ ritmoAtual, aoEscolher }) {
  return (
    <fieldset>
      <legend className={rotulo}>
        Tempo de resposta
      </legend>
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Tempo de resposta">
        {RITMOS_TELA.map((ritmo) => {
          const ativo = ritmoAtual === ritmo.id;
          return (
            <button key={ritmo.id} type="button" role="radio" aria-checked={ativo} onClick={() => aoEscolher(ritmo.id)} data-testid={`ritmo-${ritmo.id}`}
              className={`${CLASSE_OPCAO_RITMO} ${ativo ? CLASSE_RITMO_ATIVO : CLASSE_RITMO_INATIVO}`}>
              <span
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-sm font-semibold text-[var(--pp-text)]"><ritmo.Icone className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{ritmo.rotulo}</span>
                {ritmo.id === RITMO_PADRAO && <span className="rounded-full bg-[rgba(1,46,70,0.08)] px-1.5 py-0.5 text-xs font-semibold text-[#012E46]">padrão</span>}
              </span>
              <span className="mt-1 block text-[13px] leading-5 text-[var(--pp-text-muted)]">{ritmo.descricao}</span>
              <span className="mt-1.5 block text-xs font-semibold text-[var(--pp-text-body)]">IA: cerca de {ritmo.ia} · robô: {ritmo.robo}</span>
            </button>
          );
        })}
      </div>
      <p className={CLASSE_DICA}>
        O tempo que a IA leva para pensar (4 a 10 s) não muda.
      </p>
    </fieldset>
  );
}

/** Situação de cada parte, mostrada no próprio menu da tela. */
function situacaoDasAbas({ cfg, conectado, asaasAtivo }) {
  if (!cfg) return {};
  return {
    conexao: conectado ? formatarNumeroWhats(cfg.numero_conectado) : cfg.status === "aguardando_qr" ? "Aguardando o QR" : "Desconectado",
    robo: !cfg.robo_ativo ? "Desligado" : cfg.ia_ativa ? "IA atendendo" : "Respostas prontas",
    mensagens: cfg.avisos_ativos ? "Ligadas" : "Desligadas",
    pix: asaasAtivo ? "Integrado (Asaas)" : cfg.pix_chave ? "Copia e cola" : "Não configurado",
  };
}

// Pedido de exemplo para a pré-visualização das mensagens.
const PEDIDO_EXEMPLO = {
  id: "PED-1048", cliente: "Maria Souza", mesa: "Externo · Entrega", status_pagamento: "pendente", pagamento_forma: "Pix",
  itens: [{ name: "X-Bacon", quantity: 2, price: 28.9 }, { name: "Coca Cola Lata", quantity: 1, price: 7 }],
  motivo_cancelamento: "Item indisponível no momento",
  entregador_nome: "Carlos", codigo_entrega: "4821",
};
const STATUS_DO_MODELO = { pendente: "recebido", preparando: "preparando", saiu_entrega: "saiu_entrega", pronto_entrega: "finalizado", pronto_retirada: "finalizado", pronto_local: "finalizado", entregue: "entregue", cancelado: "cancelado" };
const MESA_DO_MODELO = { pronto_retirada: "Externo · Retirada", pronto_local: "Externo · Consumo no local" };

function previaModelo(chave, modelos, loja) {
  if (chave === "pagamento_pendente") return textoLembretePagamento({ pedido: PEDIDO_EXEMPLO, loja, modelos });
  const pedido = { ...PEDIDO_EXEMPLO, mesa: MESA_DO_MODELO[chave] || PEDIDO_EXEMPLO.mesa, status_pagamento: "pago" };
  const link = chave === "saiu_entrega" ? "https://pedidoprime.com.br/cardapio/acompanhar?p=PED-1048&k=…" : "";
  return textoAvisoStatus({ status: STATUS_DO_MODELO[chave], pedido, loja, modelos, link }) || "";
}

function Chave({ on, onClick, label, hint, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} onClick={onClick} disabled={disabled}
      className="flex min-h-11 w-full items-center justify-between gap-4 rounded-lg py-3 text-left disabled:cursor-not-allowed disabled:opacity-50">
      <span className="min-w-0"><span className="block text-sm font-semibold text-[var(--pp-text)]">{label}</span>{hint && <span className="mt-0.5 block text-[13px] leading-5 text-[var(--pp-text-muted)]">{hint}</span>}</span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#012E46]" : "bg-[var(--pp-border)]"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
    </button>
  );
}

function SeloStatus({ status }) {
  const [tom, texto] = { conectado: ["ok", "Conectado"], aguardando_qr: ["destaque", "Aguardando leitura do QR"] }[status] || ["neutro", "Desconectado"];
  return <Situacao tom={tom}>{texto}</Situacao>;
}

function Bolha({ texto }) {
  return (
    <div className="rounded-xl rounded-tl-sm border border-[var(--pp-border)] bg-[#F4F7F9] px-3 py-2 text-[13px] leading-5 text-[var(--pp-text)] whitespace-pre-line break-words">
      {texto || <span className="text-[var(--pp-text-muted)]">(sem mensagem)</span>}
    </div>
  );
}

const LINK_PADRAO = { pedidoViaWhatsapp: false, whatsappNumero: "", whatsappMensagem: "Olá! Fiz um pedido pelo cardápio digital." };

export default function WhatsAppConfigAdmin({ lojaInfo, api = whatsappAutomaticoApi, salvarConfigExterno = async () => false, onAbrirAtendimento, intervaloMs = 4000, abaInicial = "conexao", superAdmin = false }) {
  const lojaId = lojaInfo?.id ?? null;
  const [aba, setAba] = useState(abaInicial);
  const [carregando, setCarregando] = useState(true);
  const [cfg, setCfg] = useState(null);
  const [rascunho, setRascunho] = useState(null);
  const [qr, setQr] = useState(null);
  const [iaDisponivel, setIaDisponivel] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const [erroServidor, setErroServidor] = useState("");
  const [numeroTeste, setNumeroTeste] = useState("");
  const [abertoModelo, setAbertoModelo] = useState(null);
  const extInicial = useMemo(() => ({ ...LINK_PADRAO, ...(lojaInfo?.configExterno || {}) }), [lojaInfo?.configExterno]);
  const [link, setLink] = useState(() => ({ pedidoViaWhatsapp: !!extInicial.pedidoViaWhatsapp, whatsappNumero: extInicial.whatsappNumero || "", whatsappMensagem: extInicial.whatsappMensagem || "" }));
  const [asaas, setAsaas] = useState({ ambiente: "", apiKey: "" });
  const [cobrancas, setCobrancas] = useState([]);
  // Aparelho/região do cliente no atendimento (migration 251): só o super admin libera.
  const [origemLiberada, setOrigemLiberada] = useState(false);
  const vivo = useRef(true);
  const asaasAtivo = cfg?.pix_provedor === "asaas" && Boolean(cfg?.asaas_chave_pix);
  const ambienteAsaas = asaas.ambiente || cfg?.asaas_ambiente || "sandbox";
  // Aba Pix: últimas cobranças (pago/pendente, com comprovante).
  useEffect(() => {
    if (aba !== "pix" || !lojaId || !api.cobrancas) return;
    api.cobrancas(lojaId).then((r) => { if (vivo.current) setCobrancas(Array.isArray(r?.cobrancas) ? r.cobrancas : []); }).catch(() => {});
  }, [aba, api, lojaId]);
  const aplicar = useCallback((r) => {
    if (!vivo.current || !r) return;
    if ("config" in r) {
      setCfg(r.config);
      setRascunho((atual) => (atual && r.config ? atual : r.config ? { ...r.config } : null));
      if (r.config?.ia_disponivel != null) setIaDisponivel(r.config.ia_disponivel);
    }
    if (r.ia_disponivel != null) setIaDisponivel(r.ia_disponivel);
    if ("qr" in r) setQr(r.qr || null);
    setErroServidor(r.erro_servidor || "");
  }, []);

  useEffect(() => {
    vivo.current = true;
    if (!lojaId) return undefined;
    Promise.resolve(api.exibirOrigem?.(lojaId)).then((v) => { if (vivo.current) setOrigemLiberada(v === true); }).catch(() => {});
    api.status(lojaId)
      .then(aplicar)
      .catch((e) => { if (vivo.current) setErroServidor(e.message); })
      .finally(() => { if (vivo.current) setCarregando(false); });
    return () => { vivo.current = false; };
  }, [api, lojaId, aplicar]);

  // Enquanto espera o QR ser lido, consulta o status sozinho (só lê; não recria a sessão).
  useEffect(() => {
    if (cfg?.status !== "aguardando_qr" || !lojaId) return undefined;
    const t = setInterval(() => { api.status(lojaId).then(aplicar).catch(() => {}); }, intervaloMs);
    return () => clearInterval(t);
  }, [cfg?.status, api, lojaId, aplicar, intervaloMs]);

  async function executar(nome, fn, sucesso) {
    setOcupado(nome); setAviso(null);
    try { const r = await fn(); if (r && typeof r === "object") aplicar(r); if (sucesso) setAviso({ tipo: "ok", texto: sucesso }); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível concluir." }); }
    finally { if (vivo.current) setOcupado(""); }
  }

  const set = (k, v) => setRascunho((r) => ({ ...r, [k]: v }));
  const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const pixValido = Boolean(normalizarChavePix(rascunho?.pix_chave, rascunho?.pix_tipo));
  const alterado = Boolean(rascunho && cfg && (["robo_ativo", "ia_ativa", "pedido_pelo_chat", "avisos_ativos", "mensagem_boas_vindas", "ritmo", "lembrete_inatividade_min", "pix_tipo", "pix_chave", "pix_nome", "pix_cidade"].some((k) => (rascunho[k] ?? "") !== (cfg[k] ?? ""))
    || !igual(rascunho.modelos || {}, cfg.modelos || {}) || !igual(rascunho.respostas_rapidas || [], cfg.respostas_rapidas || [])));
  const setModelo = (chave, v) => setRascunho((r) => ({ ...r, modelos: { ...(r.modelos || {}), [chave]: v } }));
  const respostas = Array.isArray(rascunho?.respostas_rapidas) ? rascunho.respostas_rapidas : [];
  const setResposta = (i, campo, v) => set("respostas_rapidas", respostas.map((r, j) => (j === i ? { ...r, [campo]: v } : r)));
  const loja = { nome: lojaInfo?.nome || "sua loja" };

  const linkAlterado = link.pedidoViaWhatsapp !== !!extInicial.pedidoViaWhatsapp || link.whatsappNumero !== (extInicial.whatsappNumero || "") || link.whatsappMensagem !== (extInicial.whatsappMensagem || "");
  const linkInvalido = link.pedidoViaWhatsapp && !numeroWhatsAppValido(link.whatsappNumero);

  function salvarAutomatico() {
    if (String(rascunho.pix_chave || "").trim() && !pixValido) {
      setAba("pix"); setAviso({ tipo: "erro", texto: "Confira a chave Pix: ela não confere com o tipo escolhido." });
      return undefined;
    }
    const corpo = {
      robo_ativo: rascunho.robo_ativo,
      ia_ativa: rascunho.ia_ativa,
      pedido_pelo_chat: rascunho.pedido_pelo_chat,
      avisos_ativos: rascunho.avisos_ativos,
      mensagem_boas_vindas: rascunho.mensagem_boas_vindas || "",
      ritmo: rascunho.ritmo || RITMO_PADRAO,
      lembrete_inatividade_min: rascunho.lembrete_inatividade_min ?? 5,
      modelos: rascunho.modelos || {},
      respostas_rapidas: respostas,
      pix_tipo: rascunho.pix_tipo || "",
      pix_chave: String(rascunho.pix_chave || "").trim(),
      pix_nome: rascunho.pix_nome || "",
      pix_cidade: rascunho.pix_cidade || "",
    };
    return executar("salvar", () => api.salvar(lojaId, corpo).then((r) => { if (r?.config) setRascunho({ ...r.config }); return r; }), "Configurações do WhatsApp salvas.");
  }
  async function salvarLink() {
    if (linkInvalido) { setAviso({ tipo: "erro", texto: "Informe um WhatsApp comercial válido com DDI, DDD e número." }); return; }
    setOcupado("link"); setAviso(null);
    try {
      // Só estes 3 campos mudam; o resto da configuração do cardápio externo é preservado.
      const ok = await salvarConfigExterno(lojaId, { ...(lojaInfo?.configExterno || {}), ...link });
      if (ok !== false) setAviso({ tipo: "ok", texto: "Pedido pelo link salvo." });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível salvar." }); }
    finally { if (vivo.current) setOcupado(""); }
  }

  if (!lojaId) return <main className={`${cartao} text-sm text-[var(--pp-text-muted)]`}>Selecione uma empresa em foco para configurar o WhatsApp.</main>;
  const conectado = cfg?.status === "conectado";

  return (
    <main className={CLASSE_PAGINA} data-testid="whatsapp-config">
      {/* Cabeçalho */}
      <PageHeader icone={<MessageCircle />} titulo="Configurações do WhatsApp"
        descricao="Conecte o número da loja, ajuste o robô e a IA e personalize as mensagens que o cliente recebe."
        acao={(
        <div className="flex flex-wrap items-center gap-2">
          {cfg ? <SeloStatus status={cfg.status} /> : carregando && (
            <Situacao>Verificando conexão…</Situacao>
          )}
          {onAbrirAtendimento && conectado && <PrimeButton onClick={onAbrirAtendimento}><MessageSquare className="h-4 w-4" aria-hidden="true" /> Abrir atendimento</PrimeButton>}
        </div>
        )} />

      {erroServidor && (
        <p role="alert" className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-3 py-2.5 text-xs font-semibold text-[#C81E4A]"><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Servidor do WhatsApp indisponível no momento: {erroServidor}</p>
      )}

      <div className={CLASSE_GRADE_DA_TELA}>
        {/* Seções: no celular/tablet viram uma faixa rolável; no computador, uma lista fixa ao lado */}
        <NavegacaoDasAbas abaAtual={aba} situacoes={situacaoDasAbas({ cfg, conectado, asaasAtivo })} aoEscolher={(id) => { setAba(id); setAviso(null); }} />

      <div className={CLASSE_CONTEUDO}>
      {carregando ? (
        // Todo o conteúdo depende do status da Evolution API (rede externa,
        // alguns segundos) — ao contrário do Atendimento, não há aqui uma
        // lista local rápida pra mostrar antes; o esqueleto só evita o
        // "pulo" de layout quando o conteúdo real chegar.
        <div className={`${cartao} space-y-3`} aria-busy="true">
          <span className="sr-only">Carregando configurações…</span>
          <div className="h-5 w-40 animate-pulse rounded-lg bg-[#EEF1F4]" />
          <div className="h-24 animate-pulse rounded-xl bg-[#EEF1F4]" />
          <div className="h-10 w-48 animate-pulse rounded-xl bg-[#EEF1F4]" />
        </div>
      ) : (
        <>
          {/* ── Conexão ── */}
          {aba === "conexao" && (
            <section className={`${cartao} space-y-4`} aria-label="Conexão">
              {!cfg || cfg.status === "desconectado" ? (
                <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
                  <div>
                    <h3 className="text-base font-semibold text-[#012E46]">Conecte o WhatsApp da loja</h3>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-[var(--pp-text-body)]">
                      <li>Use o celular com o <b>WhatsApp comercial</b> da loja.</li>
                      <li>Clique em <b>Conectar WhatsApp</b> para gerar o QR Code.</li>
                      <li>No celular, abra o <b>WhatsApp → Dispositivos conectados → Conectar dispositivo</b> e aponte para o QR (use a câmera do próprio WhatsApp).</li>
                    </ol>
                  </div>
                  <PrimeButton disabled={!!ocupado} onClick={() => executar("conectar", () => api.conectar(lojaId))}>
                    {ocupado === "conectar" ? "Gerando QR Code…" : <><Smartphone className="h-4 w-4" aria-hidden="true" /> Conectar WhatsApp</>}
                  </PrimeButton>
                </div>
              ) : cfg.status === "aguardando_qr" ? (
                <div className="grid gap-5 sm:grid-cols-[minmax(0,240px)_1fr] sm:items-center">
                  <div className="mx-auto flex aspect-square w-full max-w-[240px] items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white p-2">
                    {qr ? <img src={qr} alt="QR Code para conectar o WhatsApp" className="h-full w-full object-contain" /> : <span className="text-xs text-[var(--pp-text-muted)]">Gerando QR…</span>}
                  </div>
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold text-[#012E46]">Leia o QR Code com o WhatsApp da loja</h3>
                    <p className="text-sm leading-6 text-[var(--pp-text-body)]">No celular: <b>WhatsApp → Dispositivos conectados → Conectar dispositivo</b>. Use a câmera <b>de dentro do WhatsApp</b> (a câmera comum só mostra um texto). O QR se renova sozinho.</p>
                    <div className="flex flex-wrap gap-2">
                      <PrimeButton variante="ghost" disabled={!!ocupado} onClick={() => executar("qr", () => api.conectar(lojaId))}>↻ Novo QR</PrimeButton>
                      <PrimeButton variante="ghost" disabled={!!ocupado} onClick={() => executar("reiniciar", async () => { const r = await api.reiniciar(lojaId); return r?.config ? r : api.status(lojaId); }, "Conexão reiniciada. Se aparecer um QR novo, leia de novo.")}>Já li, mas não conectou</PrimeButton>
                      <PrimeButton variante="danger" disabled={!!ocupado} onClick={() => executar("desconectar", () => api.desconectar(lojaId))}>Cancelar</PrimeButton>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.08)] px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-[#3F6420]"><Check className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />WhatsApp conectado</p>
                      <p className="text-xs text-[var(--pp-text-body)]">{formatarNumeroWhats(cfg.numero_conectado) || "Número da loja"}{cfg.conectado_em ? ` · desde ${new Date(cfg.conectado_em).toLocaleDateString("pt-BR")}` : ""}</p>
                    </div>
                    <PrimeButton variante="danger" disabled={!!ocupado} onClick={async () => { if ((await confirmar({ titulo: "Desconectar WhatsApp", mensagem: "Desconectar o WhatsApp da loja? O robô e os avisos param até conectar de novo.", confirmar: "Desconectar" })) !== null) executar("desconectar", () => api.desconectar(lojaId), "WhatsApp desconectado."); }}>Desconectar</PrimeButton>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                    <div>
                      <label className={rotulo} htmlFor="wa-teste">Enviar mensagem de teste para</label>
                      <input id="wa-teste" type="tel" inputMode="numeric" value={numeroTeste} onChange={(e) => setNumeroTeste(e.target.value.replace(/\D/g, "").slice(0, 13))} placeholder="DDD + número" className={inp} />
                    </div>
                    <PrimeButton variante="ghost" disabled={numeroTeste.length < 10 || !!ocupado} onClick={() => executar("teste", () => api.teste(lojaId, numeroTeste), "Mensagem de teste enviada.")}>
                      {ocupado === "teste" ? "Enviando…" : "Enviar teste"}
                    </PrimeButton>
                  </div>
                  <p className="text-[13px] leading-5 text-[var(--pp-text-muted)]">Não remova o aparelho "Pedido Prime" em Dispositivos conectados no celular — isso desconecta o atendimento.</p>
                </div>
              )}
            </section>
          )}

          {/* ── Robô e IA ── */}
          {aba === "robo" && rascunho && (
            <section className={`${cartao} space-y-5`} aria-label="Robô e IA">
              <div className="[&>*+*]:border-t [&>*+*]:border-[var(--pp-border)]">
              <Chave on={rascunho.robo_ativo} onClick={() => set("robo_ativo", !rascunho.robo_ativo)} label="Responder clientes automaticamente"
                hint="Quem mandar mensagem é atendido na hora, com gentileza, pelo nome, e recebe o cardápio quando fizer sentido." />
              <Chave on={rascunho.ia_ativa} disabled={!iaDisponivel || !rascunho.robo_ativo} onClick={() => set("ia_ativa", !rascunho.ia_ativa)} label="Atendente com IA"
                hint={iaDisponivel ? "Conversa de forma natural, acompanha o jeito do cliente, tira dúvidas do cardápio e chama a equipe quando não souber." : "IA não configurada neste ambiente (falta a chave da IA)."} />
              {rascunho.ia_ativa && (
                <Chave on={rascunho.pedido_pelo_chat} onClick={() => set("pedido_pelo_chat", !rascunho.pedido_pelo_chat)} label="IA pode registrar o pedido"
                  hint="Depois do resumo e do “sim” do cliente, o pedido entra direto na cozinha — preço e horário validados pelo sistema." />
              )}
              <Chave on={rascunho.avisos_ativos} onClick={() => set("avisos_ativos", !rascunho.avisos_ativos)} label="Avisar o status do pedido"
                hint="Recebido, em preparo, pronto/saiu para entrega, entregue, cancelado e lembrete de pagamento pendente." />
              </div>
              <div>
                <label className={rotulo} htmlFor="wa-boas-vindas">Mensagem de boas-vindas (opcional)</label>
                <textarea id="wa-boas-vindas" rows={3} maxLength={500} value={rascunho.mensagem_boas_vindas || ""} onChange={(e) => set("mensagem_boas_vindas", e.target.value)}
                  placeholder="Ex.: Aqui é da Burger Station, o melhor smash da cidade! 🍔" className={`${inp} resize-y`} />
                <p className="mt-1 text-right text-xs text-[var(--pp-text-muted)]">{(rascunho.mensagem_boas_vindas || "").length}/500</p>
              </div>
              <EscolhaDoRitmo ritmoAtual={rascunho.ritmo || RITMO_PADRAO} aoEscolher={(id) => set("ritmo", id)} />
              <fieldset data-testid="lembrete-inatividade">
                <legend className={rotulo}>Lembrete quando o cliente para de responder</legend>
                <div role="radiogroup" aria-label="Lembrete quando o cliente para de responder" className="flex flex-wrap gap-2">
                  {LEMBRETE_TELA.map((o) => {
                    const atual = rascunho.lembrete_inatividade_min ?? 5;
                    const ativo = atual === o.min;
                    return (
                      <button key={o.min} type="button" role="radio" aria-checked={ativo} disabled={cfg?.lembrete_disponivel === false}
                        onClick={() => set("lembrete_inatividade_min", o.min)} data-testid={`lembrete-${o.min}`}
                        className={`inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[40px] ${ativo ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>
                        {o.rotulo}
                      </button>
                    );
                  })}
                </div>
                <p className={CLASSE_DICA}>
                  {cfg?.lembrete_disponivel === false
                    ? "Ainda não disponível neste ambiente."
                    : "O robô manda uma única mensagem retomando de onde parou. Não manda para quem se despediu, já fez o pedido ou está com a equipe."}
                </p>
              </fieldset>
            </section>
          )}

          {/* ── Mensagens automáticas ── */}
          {aba === "mensagens" && rascunho && (
            <section className="space-y-3" aria-label="Mensagens automáticas">
              <p className="text-[13px] leading-5 text-[var(--pp-text-muted)]">
                Deixe em branco para usar o texto padrão. Marcadores: <span className="font-mono">{MARCADORES_AVISO.join(" ")}</span>. Use *texto* para negrito no WhatsApp.
              </p>
              <div className={CLASSE_LISTA}>
              {MODELOS_AVISO.map((m) => {
                const aberto = abertoModelo === m.chave;
                const personalizado = String(rascunho.modelos?.[m.chave] || "").trim();
                return (
                  <div key={m.chave} className="px-4 py-3">
                    <button type="button" onClick={() => setAbertoModelo(aberto ? null : m.chave)} aria-expanded={aberto}
                      className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
                      <span>
                        <span className="block text-sm font-semibold text-[var(--pp-text)]">{m.rotulo}</span>
                        <span className="text-xs text-[var(--pp-text-muted)]">{personalizado ? "Texto personalizado" : "Texto padrão"}</span>
                      </span>
                      <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--pp-text-muted)] transition ${aberto ? "rotate-180" : ""}`} aria-hidden="true" />
                    </button>
                    {aberto && (
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <div>
                          <label className={rotulo} htmlFor={`wa-modelo-${m.chave}`}>Texto</label>
                          <textarea id={`wa-modelo-${m.chave}`} rows={6} maxLength={1000} value={rascunho.modelos?.[m.chave] || ""} placeholder={m.padrao}
                            onChange={(e) => setModelo(m.chave, e.target.value)} className={`${inp} resize-y text-[13px]`} />
                          {personalizado && <button type="button" className="mt-1 text-xs font-semibold text-[#012E46] underline" onClick={() => setModelo(m.chave, "")}>Voltar ao texto padrão</button>}
                        </div>
                        <div>
                          <p className={rotulo}>Como o cliente vê</p>
                          <Bolha texto={previaModelo(m.chave, rascunho.modelos, loja)} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              </div>
            </section>
          )}

          {/* ── Respostas rápidas ── */}
          {aba === "respostas" && rascunho && (
            <section className={`${cartao} space-y-3`} aria-label="Respostas rápidas">
              <p className="text-[13px] leading-5 text-[var(--pp-text-muted)]">Atalhos que aparecem na tela de Atendimento para responder com um toque (ex.: chave Pix, tempo de entrega, endereço da loja).</p>
              {respostas.length === 0 && <EmptyState compacto titulo="Nenhuma resposta rápida ainda." dica="" />}
              {respostas.map((r, i) => (
                <div key={i} className="grid gap-2 border-t border-[var(--pp-border)] pt-3 sm:grid-cols-[180px_1fr_auto] sm:items-start">
                  <input value={r.titulo} maxLength={40} onChange={(e) => setResposta(i, "titulo", e.target.value)} placeholder="Título (ex.: Pix)" aria-label={`Título da resposta ${i + 1}`} className={`${inp} py-2.5 text-[13px]`} />
                  <textarea value={r.texto} maxLength={1000} rows={2} onChange={(e) => setResposta(i, "texto", e.target.value)} placeholder="Texto que será inserido na resposta" aria-label={`Texto da resposta ${i + 1}`} className={`${inp} resize-y py-2.5 text-[13px]`} />
                  <PrimeButton variante="danger" onClick={() => set("respostas_rapidas", respostas.filter((_, j) => j !== i))} aria-label={`Remover resposta ${i + 1}`}>Remover</PrimeButton>
                </div>
              ))}
              {respostas.length < 30 && <PrimeButton variante="ghost" onClick={() => set("respostas_rapidas", [...respostas, { titulo: "", texto: "" }])}><Plus className="h-4 w-4" aria-hidden="true" /> Adicionar resposta rápida</PrimeButton>}
            </section>
          )}

          {/* ── Pix pelo WhatsApp ── */}
          {aba === "pix" && rascunho && (
            <div className="space-y-4">
            <section className={`${cartao} space-y-4`} aria-label="Pix integrado com confirmação automática">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#012E46]">Pix integrado — confirmação automática</h3>
                  <p className="mt-0.5 text-[13px] leading-5 text-[var(--pp-text-muted)]">
                    Cada pedido em Pix ganha um QR Code próprio na <b>sua conta Asaas</b> (o dinheiro cai direto na conta da loja). Quando o cliente paga, ele recebe na conversa a <b>confirmação com o comprovante</b> e a equipe é avisada no Atendimento para dar baixa no caixa.
                  </p>
                </div>
                {asaasAtivo ? <Situacao tom="ok">Ativo · {cfg.asaas_ambiente === "producao" ? "Produção" : "Teste (sandbox)"}</Situacao> : <Situacao>Desligado</Situacao>}
              </div>
              {asaasAtivo && <p className="rounded-xl bg-[#F4F7F9] px-4 py-3 text-[13px] text-[var(--pp-text-body)]">Chave Pix que recebe: <b className="break-all">{cfg.asaas_chave_pix}</b></p>}
              <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                <div>
                  <label className={rotulo} htmlFor="wa-asaas-ambiente">Ambiente</label>
                  <select id="wa-asaas-ambiente" value={ambienteAsaas} onChange={(e) => setAsaas((a) => ({ ...a, ambiente: e.target.value }))} className={CAMPO_SELECT_CLS}>
                    <option value="sandbox">Teste (sandbox)</option>
                    <option value="producao">Produção</option>
                  </select>
                </div>
                <div>
                  <label className={rotulo} htmlFor="wa-asaas-chave">Chave de API do Asaas {asaasAtivo && "(deixe em branco para manter)"}</label>
                  <input id="wa-asaas-chave" type="password" autoComplete="off" value={asaas.apiKey} onChange={(e) => setAsaas((a) => ({ ...a, apiKey: e.target.value }))}
                    placeholder="Asaas → Integrações → Chave de API" className={inp} />
                </div>
              </div>
              <p className="text-[13px] leading-5 text-[var(--pp-text-muted)]">A chave fica guardada no cofre do servidor e nunca volta para a tela. A conta Asaas precisa estar aprovada e com uma chave Pix cadastrada; no Asaas você também pode ligar a transferência automática para o banco da loja.</p>
              <div className="flex flex-wrap gap-2">
                <PrimeButton disabled={!!ocupado || (!asaasAtivo && !asaas.apiKey.trim())}
                  onClick={() => executar("asaas", () => api.pixAsaasAtivar(lojaId, { ambiente: ambienteAsaas, apiKey: asaas.apiKey.trim() }).then((r) => { setAsaas((a) => ({ ...a, apiKey: "" })); if (r?.config) setRascunho((x) => ({ ...x, ...r.config })); return r; }), "Pix integrado ativado.")}>
                  {ocupado === "asaas" ? "Validando…" : asaasAtivo ? "Atualizar" : "Ativar Pix integrado"}
                </PrimeButton>
                {asaasAtivo && <PrimeButton variante="danger" disabled={!!ocupado} onClick={() => executar("asaas-off", () => api.pixAsaasDesativar(lojaId), "Pix integrado desligado.")}>Desligar</PrimeButton>}
              </div>
              {cobrancas.length > 0 && (
                <div>
                  <p className={rotulo}>Últimas cobranças Pix</p>
                  <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
                    {cobrancas.slice(0, 8).map((c) => (
                      <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto_7.5rem] items-center gap-x-3 gap-y-1 px-3 py-2 text-xs sm:grid-cols-[minmax(0,1fr)_6rem_7.5rem_6rem]">
                        <span className="pp-cabe font-semibold text-[var(--pp-text)]">{c.pedido_id}</span>
                        <span className="text-right tabular-nums text-[var(--pp-text-body)]">{Number(c.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                        <span className="justify-self-end"><Situacao tom={c.status === "pago" ? "ok" : c.status === "divergente" ? "erro" : c.status === "pendente" ? "destaque" : "neutro"}>{ROTULO_COBRANCA[c.status] || c.status}</Situacao></span>
                        <span className="col-span-3 text-right sm:col-span-1">{c.comprovante_url && <a href={c.comprovante_url} target="_blank" rel="noreferrer" className="font-semibold text-[#012E46] underline">Comprovante</a>}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
            <section className={`${cartao} space-y-4`} aria-label="Pix pelo WhatsApp">
              <div>
                <h3 className="text-base font-semibold text-[#012E46]">Pix com a chave da loja {asaasAtivo && <span className="font-normal text-[var(--pp-text-muted)]">(reserva, se o Asaas falhar)</span>}</h3>
                <p className="mt-0.5 text-[13px] leading-5 text-[var(--pp-text-muted)]">
                  Sem intermediador: enviamos o <b>Pix copia e cola</b> com o valor certo (itens + taxa de entrega, já com os descontos). O cliente manda o comprovante pela conversa e a equipe confere.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                <div>
                  <label className={rotulo} htmlFor="wa-pix-tipo">Tipo da chave</label>
                  <select id="wa-pix-tipo" value={rascunho.pix_tipo || ""} onChange={(e) => set("pix_tipo", e.target.value)} className={CAMPO_SELECT_CLS}>
                    <option value="">Selecione</option>
                    {TIPOS_CHAVE_PIX.map((t) => <option key={t} value={t}>{ROTULO_TIPO_PIX[t]}</option>)}
                  </select>
                </div>
                <div>
                  <label className={rotulo} htmlFor="wa-pix-chave">Chave Pix da loja</label>
                  <input id="wa-pix-chave" value={rascunho.pix_chave || ""} maxLength={77} onChange={(e) => set("pix_chave", e.target.value)} placeholder="Deixe em branco para não enviar Pix" className={inp} />
                </div>
                <div>
                  <label className={rotulo} htmlFor="wa-pix-cidade">Cidade</label>
                  <input id="wa-pix-cidade" value={rascunho.pix_cidade || ""} maxLength={40} onChange={(e) => set("pix_cidade", e.target.value)} placeholder="Ex.: Presidente Prudente" className={inp} />
                </div>
                <div>
                  <label className={rotulo} htmlFor="wa-pix-nome">Nome do recebedor (como no banco)</label>
                  <input id="wa-pix-nome" value={rascunho.pix_nome || ""} maxLength={60} onChange={(e) => set("pix_nome", e.target.value)} placeholder={lojaInfo?.nome || "Nome da loja"} className={inp} />
                </div>
              </div>
              {String(rascunho.pix_chave || "").trim() && (pixValido ? (
                <div>
                  <p className={rotulo}>Como o cliente recebe (pedido de exemplo de R$ 64,80)</p>
                  <Bolha texto={textoPix({ nome: "Maria", valor: 64.8, pedido: "PED-1048" })} />
                  <p className="mt-2 break-all rounded-xl border border-[var(--pp-border)] bg-[#F4F7F9] px-3 py-2 font-mono text-xs text-[var(--pp-text-body)]">{gerarPixCopiaECola({ chave: rascunho.pix_chave, tipo: rascunho.pix_tipo, nome: rascunho.pix_nome || lojaInfo?.nome, cidade: rascunho.pix_cidade, valor: 64.8, txid: "PPPED1048" })}</p>
                </div>
              ) : <p role="alert" className="rounded-xl border border-[rgba(200,30,74,0.24)] bg-[rgba(200,30,74,0.06)] px-4 py-3 text-xs text-[#8F1736]">A chave não confere com o tipo escolhido.</p>)}
            </section>
            </div>
          )}

          {/* ── Pedido pelo link (resumo wa.me, antes no Cardápio Externo) ── */}
          {aba === "privacidade" && (
            <section className={`${cartao} space-y-4`} aria-label="Privacidade" data-testid="aba-privacidade">
              <div>
                <h3 className="text-base font-semibold text-[#012E46]">De onde o cliente está falando</h3>
                <p className="mt-1 text-sm leading-6 text-[var(--pp-text-muted)]">Mostra no Atendimento o <b>tipo de aparelho</b> do cliente (iPhone, Android, WhatsApp Web ou computador), a <b>região pelo DDD</b> e a <b>localização</b> quando o próprio cliente compartilha no chat.</p>
              </div>
              <Chave on={origemLiberada} disabled={!superAdmin || !!ocupado || !cfg}
                label={origemLiberada ? "Liberado para esta loja" : "Bloqueado para esta loja"}
                hint={superAdmin ? (cfg ? "Só o administrador geral muda esta opção. Padrão: bloqueado." : "Conecte o WhatsApp desta loja antes de liberar.") : "Só o administrador geral do Pedido Prime pode liberar ou bloquear."}
                onClick={() => executar("origem", async () => { const v = await api.definirExibirOrigem(lojaId, !origemLiberada); if (vivo.current) setOrigemLiberada(v); },
                  !origemLiberada ? "Exibição liberada para esta loja." : "Exibição bloqueada. As localizações guardadas desta loja foram apagadas.")} />
              <ul className="space-y-1.5 border-t border-[var(--pp-border)] pt-4 text-[13px] leading-5 text-[var(--pp-text-body)]">
                <li><Check className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /><b>Tipo de aparelho</b>: o WhatsApp informa só o tipo. <b>Marca e modelo não são enviados</b> e não aparecem.</li>
                <li><Check className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /><b>Região</b>: vem do DDD (onde a linha foi registrada), não de onde a pessoa está agora.</li>
                <li><Check className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /><b>Localização exata</b>: só quando o cliente envia a localização na conversa. Fica guardada apenas com a opção liberada.</li>
                <li><ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /><b>LGPD</b>: uso exclusivo da equipe desta loja, para atendimento e entrega. Ao bloquear, as localizações guardadas são apagadas.</li>
              </ul>
            </section>
          )}

          {aba === "link" && (
            <section className={`${cartao} space-y-4`} aria-label="Pedido pelo link">
              <div>
                <h3 className="text-base font-semibold text-[#012E46]">Resumo do pedido no WhatsApp do cliente</h3>
                <p className="mt-1 text-[13px] leading-5 text-[var(--pp-text-muted)]">Depois de pedir pelo cardápio digital, o WhatsApp do cliente abre com o resumo do pedido para ele enviar à loja.</p>
              </div>
              {conectado && cfg?.avisos_ativos && (
                <p className="rounded-xl border border-[rgba(1,46,70,0.15)] bg-[rgba(1,46,70,0.04)] px-3 py-2.5 text-xs leading-5 text-[var(--pp-text-body)]">
                  <Lightbulb className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Com o WhatsApp automático conectado e os avisos ligados, o cliente já recebe a confirmação e cada etapa do pedido sozinho — este resumo pode ficar desligado.
                </p>
              )}
              <Chave on={link.pedidoViaWhatsapp} onClick={() => setLink((l) => ({ ...l, pedidoViaWhatsapp: !l.pedidoViaWhatsapp }))} label="Abrir o WhatsApp do cliente com o resumo do pedido" hint="Após confirmar o pedido no cardápio, o cliente envia o resumo para a loja." />
              <div>
                <label className={rotulo} htmlFor="wa-link-numero">WhatsApp comercial que recebe o resumo</label>
                <input id="wa-link-numero" type="tel" inputMode="numeric" value={link.whatsappNumero} onChange={(e) => setLink((l) => ({ ...l, whatsappNumero: e.target.value.replace(/\D/g, "").slice(0, 13) }))} placeholder="Ex.: 5511987654321" className={inp} />
                <p className="mt-1.5 text-xs text-[var(--pp-text-muted)]">DDI + DDD + número.{cfg?.numero_conectado ? <> Número conectado: <button type="button" className="font-semibold text-[#012E46] underline" onClick={() => setLink((l) => ({ ...l, whatsappNumero: cfg.numero_conectado }))}>usar {formatarNumeroWhats(cfg.numero_conectado)}</button></> : null}</p>
              </div>
              <div>
                <label className={rotulo} htmlFor="wa-link-msg">Mensagem inicial</label>
                <textarea id="wa-link-msg" rows={3} maxLength={180} value={link.whatsappMensagem} onChange={(e) => setLink((l) => ({ ...l, whatsappMensagem: e.target.value.slice(0, 180) }))} placeholder="Olá! Fiz um pedido pelo cardápio digital." className={`${inp} resize-y`} />
                <p className="mt-1 text-right text-xs text-[var(--pp-text-muted)]">{link.whatsappMensagem.length}/180</p>
              </div>
              {linkInvalido && <p className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2 text-xs font-semibold text-[#012E46]">Informe um número comercial válido antes de ativar.</p>}
              <PrimeButton disabled={!linkAlterado || !!ocupado} onClick={salvarLink}>{ocupado === "link" ? "Salvando…" : "Salvar pedido pelo link"}</PrimeButton>
            </section>
          )}
        </>
      )}

      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} aria-live="polite"
          className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${aviso.tipo === "erro" ? "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>
          {aviso.tipo === "erro" ? <TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> : <Check className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{aviso.texto}
        </p>
      )}

      {aba === "conexao" && <p className="text-[13px] leading-5 text-[var(--pp-text-muted)]">
        Use o número comercial da loja e só para atender quem chamou ou fez pedido. Nada de mensagens em massa: o WhatsApp pode bloquear o número.
      </p>}
      </div>
      </div>

      {/* Barra de salvar fixa: aparece só quando há mudança no robô/mensagens/respostas */}
      {alterado && aba !== "link" && aba !== "conexao" && aba !== "privacidade" && (
        <div className="fixed inset-x-0 bottom-[var(--pp-barra-inferior,0px)] z-40 border-t border-[var(--pp-border)] bg-white/95 px-4 py-3 backdrop-blur" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
          <div className={CLASSE_BARRA_SALVAR}>
            <p className="text-xs font-semibold text-[var(--pp-text-body)]">Você tem alterações não salvas.</p>
            <div className="flex gap-2">
              <PrimeButton variante="ghost" disabled={!!ocupado} onClick={() => setRascunho({ ...cfg })}>Descartar</PrimeButton>
              <PrimeButton disabled={!!ocupado} onClick={salvarAutomatico}>{ocupado === "salvar" ? "Salvando…" : "Salvar alterações"}</PrimeButton>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
