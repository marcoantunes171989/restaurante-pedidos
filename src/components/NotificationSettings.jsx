import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Settings, X, Loader2, Check, Download, Volume2 } from "lucide-react";
import {
  capacidadesPush,
  permissaoAtual,
  swEstaAtivo,
  obterAssinaturaAtual,
  ativarNotificacoes,
  desativarNotificacoes,
  removerEsteDispositivo,
  carregarPreferencias,
  atualizarPreferencias,
  avaliarAtivacao,
  instrucoesInstalacao,
  tocarSomAlerta,
  sincronizarLojaDoAparelho,
} from "../lib/notificacoes";
import { temPromptInstalacao, ouvirPromptInstalacao, dispararPromptInstalacao } from "../lib/pwaInstallBridge";
import { fetchPushSubscriptionAtual, enviarNotificacaoTeste } from "../lib/supabase";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import { useFocusTrap } from "../lib/useFocusTrap";

// ── Textos e estilos ──────────────────────────────────────────
const TOM_AVISO = {
  ok: "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]",
  info: "bg-[var(--pp-info-soft)] text-[var(--pp-info)]",
  warn: "bg-[var(--pp-warning-soft)] text-[var(--pp-warning-text)]",
  erro: "bg-[var(--pp-danger-soft)] text-[var(--pp-danger)]",
};

const TEXTO_PERMISSAO = {
  granted: { txt: "Concedida", cor: "var(--pp-success-text)" },
  denied: { txt: "Bloqueada", cor: "var(--pp-danger)" },
  default: { txt: "Ainda não solicitada", cor: "var(--pp-warning-text)" },
  unsupported: { txt: "Não suportada neste navegador", cor: "var(--pp-danger)" },
};

// Mensagem exibida quando ativarNotificacoes() devolve cada motivo de falha.
const MOTIVOS_FALHA_ATIVACAO = {
  nao_instalado: "No iPhone/iPad, instale o Pedido Prime na Tela de Início e abra pelo ícone para ativar as notificações.",
  sem_suporte: "Este navegador/dispositivo não suporta notificações push.",
  vapid_ausente: "Notificações ainda não foram configuradas pelo administrador do sistema.",
  negada: "Permissão bloqueada. Reative nas configurações de notificação do navegador ou do sistema para este site e tente de novo.",
  cancelada: "Permissão não concedida.",
  erro_assinatura: "Não foi possível concluir a assinatura agora. Tente novamente.",
};

const MSG = {
  appInstalado: "App instalado! Abra o Pedido Prime pelo ícone novo e ative as notificações por lá.",
  desativadas: "Notificações desativadas neste aparelho.",
  falhaDesativar: "Não foi possível desativar agora.",
  ativadas: "Notificações ativadas neste aparelho.",
  falhaAtivar: "Não foi possível ativar agora.",
  falhaSalvarPref: "Não foi possível salvar a preferência.",
  testeSemEntrega: "O servidor não conseguiu entregar a este aparelho. Desative e ative as notificações de novo, ou use “Remover este dispositivo” e refaça o passo a passo.",
  testeEnviado: "Teste enviado! Em instantes deve aparecer um aviso neste aparelho (veja também se o som tocou).",
  falhaTeste: "Não foi possível enviar o teste agora.",
  removido: "Este aparelho foi removido das notificações.",
};

const TAMANHO_MAX_DETALHE_ERRO = 160;

const CLASSE_BOTAO_GATILHO =
  "grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] transition-colors duration-150 hover:bg-[var(--pp-bg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)]";
const CLASSE_BOTAO_ACAO =
  "flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl btn-laranja bg-[var(--pp-primary-hover)] text-sm font-semibold text-[#012E46] transition hover:bg-[var(--pp-primary)] disabled:opacity-40";
const CLASSE_LINHA_STATUS = "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs";

// ── Peças visuais ─────────────────────────────────────────────
function Interruptor({ ligado, onToggle, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={label}
      onClick={onToggle}
      disabled={disabled}
      className={`pp-notif-toggle ${ligado ? "is-on" : ""}`}
    >
      <span className="pp-notif-knob" />
    </button>
  );
}

function LinhaDeOpcao({ titulo, desc, children }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</p>
        {desc && <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">{desc}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function MensagemDeResultado({ mensagem }) {
  const erro = mensagem.tipo === "erro";
  const cores = mensagem.tipo === "ok"
    ? "border-[var(--pp-border)] bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]"
    : "border-[var(--pp-border)] bg-[var(--pp-danger-soft)] text-[var(--pp-danger)]";
  return (
    <div
      role={erro ? "alert" : "status"}
      aria-live={erro ? "assertive" : "polite"}
      className={`mb-3 rounded-xl border p-3 text-xs font-medium ${cores}`}
    >
      {mensagem.texto}
    </div>
  );
}

function CaixaDeInstalacao({ cap, temPrompt, processando, aoInstalar }) {
  return (
    <div className="mb-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-3">
      <p className="text-xs leading-relaxed text-[var(--pp-text-body)]">{instrucoesInstalacao(cap?.so, cap?.navegador)}</p>
      {temPrompt && (
        <button
          type="button"
          onClick={aoInstalar}
          disabled={processando}
          className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl btn-laranja bg-[var(--pp-primary-hover)] text-sm font-semibold text-[#012E46] transition hover:bg-[var(--pp-primary)] disabled:opacity-40"
        >
          <Download aria-hidden="true" size={15} /> Instalar o Pedido Prime
        </button>
      )}
    </div>
  );
}

function classeDoMarcadorDePasso(estado) {
  if (estado === "ok") return "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]";
  if (estado === "bloqueado") return "bg-[var(--pp-danger-soft)] text-[var(--pp-danger)]";
  return "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]";
}

function PassoAPasso({ passos }) {
  return (
    <ol aria-label="Passo a passo" className="mb-3 grid gap-1.5">
      {passos.map((passo, indice) => (
        <li key={passo.id} className="flex items-center gap-2.5 text-xs">
          <span
            aria-hidden="true"
            className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${classeDoMarcadorDePasso(passo.estado)}`}
          >
            {passo.estado === "ok" ? <Check size={12} /> : indice + 1}
          </span>
          <span className="font-semibold text-[var(--pp-text)]">{passo.titulo}</span>
          <span className="ml-auto text-[var(--pp-text-muted)]">{passo.detalhe}</span>
        </li>
      ))}
    </ol>
  );
}

// Bloco "só leitura" com o estado atual do aparelho.
function QuadroDeStatus({ cap, permissao, swAtivo }) {
  const permInfo = TEXTO_PERMISSAO[permissao] || TEXTO_PERMISSAO.default;
  const corInstalado = cap?.instalado ? "text-[var(--pp-success-text)]" : "text-[var(--pp-text-body)]";
  const corCompativel = cap?.suportado ? "text-[var(--pp-success-text)]" : "text-[var(--pp-danger)]";
  const corSw = swAtivo ? "text-[var(--pp-success-text)]" : "text-[var(--pp-warning-text)]";
  const rotulo = "text-[var(--pp-text-muted)]";
  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3.5">
      <div className={CLASSE_LINHA_STATUS}>
        <span className={rotulo}>Status do app</span>
        <span className={`font-semibold ${corInstalado}`}>{cap?.instalado ? "Instalado" : "Não instalado"}</span>
      </div>
      <div className={`mt-2 ${CLASSE_LINHA_STATUS}`}>
        <span className={rotulo}>Compatibilidade do dispositivo</span>
        <span className={`font-semibold ${corCompativel}`}>{cap?.suportado ? "Compatível" : "Não compatível"}</span>
      </div>
      <div className={`mt-2 ${CLASSE_LINHA_STATUS}`}>
        <span className={rotulo}>Permissão atual</span>
        <span className="font-semibold" style={{ color: permInfo.cor }}>{permInfo.txt}</span>
      </div>
      <div className={`mt-2 ${CLASSE_LINHA_STATUS}`}>
        <span className={rotulo}>Service Worker</span>
        <span className={`font-semibold ${corSw}`}>{swAtivo ? "Ativo" : "Inativo"}</span>
      </div>
    </div>
  );
}

function ListaDeOpcoes({ inscrito, podeAtivar, processando, prefs, aoAlternarPush, aoSalvarPref }) {
  const alternar = (campo) => () => aoSalvarPref(campo, !prefs?.[campo]);
  return (
    <div className="divide-y divide-[var(--pp-border)]">
      <LinhaDeOpcao titulo="Notificações do dispositivo" desc={inscrito ? "Ativas neste aparelho" : "Desativadas neste aparelho"}>
        <Interruptor
          ligado={inscrito}
          onToggle={aoAlternarPush}
          disabled={processando || (!inscrito && !podeAtivar)}
          label="Notificações do dispositivo"
        />
      </LinhaDeOpcao>
      <LinhaDeOpcao titulo="Alertas de novos pedidos" desc="Avisar quando um novo pedido chegar">
        <Interruptor ligado={!!prefs?.alertaNovoPedido} onToggle={alternar("alertaNovoPedido")} disabled={processando} label="Alertas de novos pedidos" />
      </LinhaDeOpcao>
      <LinhaDeOpcao titulo="Alertas do Caixa" desc="Avisar quando um pedido aguardar pagamento">
        <Interruptor ligado={!!prefs?.alertaCaixa} onToggle={alternar("alertaCaixa")} disabled={processando} label="Alertas do Caixa" />
      </LinhaDeOpcao>
      <LinhaDeOpcao titulo="Som das notificações" desc="Som no aviso do aparelho e um toque dentro do sistema quando chega pedido">
        <div className="flex items-center gap-2">
          {prefs?.som && (
            <button
              type="button"
              onClick={() => tocarSomAlerta()}
              aria-label="Ouvir o som do alerta"
              title="Ouvir o som"
              className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
            >
              <Volume2 aria-hidden="true" size={15} />
            </button>
          )}
          <Interruptor ligado={!!prefs?.som} onToggle={alternar("som")} disabled={processando} label="Som das notificações" />
        </div>
      </LinhaDeOpcao>
      <LinhaDeOpcao titulo="Alertas visuais dentro do sistema" desc="Aviso na tela, contador no sino e na aba enquanto o app está aberto">
        <Interruptor ligado={!!prefs?.alertasVisuais} onToggle={alternar("alertasVisuais")} disabled={processando} label="Alertas visuais dentro do sistema" />
      </LinhaDeOpcao>
    </div>
  );
}

function BotoesDeAcao({ confirmandoRemocao, processando, inscrito, acaoEmAndamento, aoTestar, aoPedirRemocao, aoCancelarRemocao, aoRemover }) {
  if (confirmandoRemocao) {
    const removendo = acaoEmAndamento === "remover";
    return (
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <button
          onClick={aoCancelarRemocao}
          type="button"
          disabled={processando}
          className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[var(--pp-bg)] disabled:opacity-40"
        >
          Cancelar
        </button>
        <button
          onClick={aoRemover}
          type="button"
          disabled={processando}
          aria-busy={removendo}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--pp-danger)] text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
        >
          {removendo && <Loader2 aria-hidden="true" size={15} className="animate-spin" />}
          {removendo ? "Removendo…" : "Confirmar remoção"}
        </button>
      </div>
    );
  }
  const testando = acaoEmAndamento === "teste";
  return (
    <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
      <button onClick={aoTestar} type="button" disabled={processando || !inscrito} aria-busy={testando} className={CLASSE_BOTAO_ACAO}>
        {testando && <Loader2 aria-hidden="true" size={15} className="animate-spin" />}
        {testando ? "Enviando teste…" : "Enviar notificação de teste"}
      </button>
      <button
        onClick={aoPedirRemocao}
        type="button"
        disabled={processando || !inscrito}
        className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[#C81E4A]/30 bg-[var(--pp-surface)] text-sm font-semibold text-[var(--pp-danger)] transition hover:bg-[var(--pp-danger-soft)] disabled:opacity-40"
      >
        Remover este dispositivo
      </button>
    </div>
  );
}

// ── Componente principal ──────────────────────────────────────
// O botão-gatilho é sempre claro (mesma nota de NotificationBell.jsx). O
// modal é renderizado por createPortal, como o painel do sino, para ficar
// imune a qualquer stacking context criado no header no futuro.
export default function NotificationSettings({ lojaId = null }) {
  const [aberto, setAberto] = useState(false);
  const [cap, setCap] = useState(null);
  const [permissao, setPermissao] = useState("default");
  const [swAtivo, setSwAtivo] = useState(false);
  const [inscrito, setInscrito] = useState(false);
  const [prefs, setPrefs] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [processando, setProcessando] = useState(false);
  const [mensagem, setMensagem] = useState(null); // { tipo: 'ok'|'erro', texto }
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  // Teste, remoção e ativar/desativar compartilham a trava `processando`;
  // este estado só decide qual botão mostra "Enviando teste…" ou "Removendo…".
  const [acaoEmAndamento, setAcaoEmAndamento] = useState(null); // "teste" | "remover" | null
  const [temPrompt, setTemPrompt] = useState(() => temPromptInstalacao());
  const botaoRef = useRef(null);
  const painelRef = useRef(null);

  useFocusTrap(painelRef, aberto);
  useBodyScrollLock(aberto);
  useEffect(() => ouvirPromptInstalacao(setTemPrompt), []);

  // Mantém a loja em foco do aparelho em dia: o administrador geral troca de
  // empresa e os pedidos passam a chegar na empresa em que ele está logado.
  useEffect(() => { sincronizarLojaDoAparelho(lojaId); }, [lojaId]);

  const guia = avaliarAtivacao({ cap, permissao, inscrito });
  const fechar = () => setAberto(false);

  async function recarregarStatus(manterMensagem = false) {
    setCarregando(true);
    if (manterMensagem !== true) setMensagem(null);
    try {
      setCap(capacidadesPush());
      setPermissao(permissaoAtual());
      setSwAtivo(await swEstaAtivo());
      const assinatura = await obterAssinaturaAtual();
      if (assinatura) {
        const linha = await fetchPushSubscriptionAtual(assinatura.endpoint).catch(() => null);
        setInscrito(!!linha && linha.ativo !== false);
      } else {
        setInscrito(false);
      }
      setPrefs(await carregarPreferencias());
    } finally {
      setCarregando(false);
    }
  }

  // queueMicrotask: o primeiro setState de recarregarStatus não pode contar
  // como "síncrono dentro do efeito".
  useEffect(() => {
    if (aberto) queueMicrotask(() => { recarregarStatus(); });
  }, [aberto]);

  // Escape fecha; ao abrir o foco vai para o painel, ao fechar volta ao botão.
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("keydown", aoTeclar);
    painelRef.current?.querySelector("button, [tabindex]")?.focus();
    const botao = botaoRef.current;
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      botao?.focus();
    };
  }, [aberto]);

  async function instalarApp() {
    const resultado = await dispararPromptInstalacao();
    if (resultado === "accepted") setMensagem({ tipo: "ok", texto: MSG.appInstalado });
    await recarregarStatus(true);
  }

  async function alternarPush() {
    setProcessando(true);
    setMensagem(null);
    if (inscrito) {
      const r = await desativarNotificacoes();
      setMensagem(r.ok ? { tipo: "ok", texto: MSG.desativadas } : { tipo: "erro", texto: MSG.falhaDesativar });
    } else {
      const r = await ativarNotificacoes(lojaId);
      if (r.ok) {
        setMensagem({ tipo: "ok", texto: MSG.ativadas });
      } else {
        // O detalhe técnico (erro do navegador ou do banco) ajuda o suporte a achar a causa.
        const detalhe = r.erro ? ` (${String(r.erro).slice(0, TAMANHO_MAX_DETALHE_ERRO)})` : "";
        const texto = (MOTIVOS_FALHA_ATIVACAO[r.motivo] || MSG.falhaAtivar) + detalhe;
        setMensagem({ tipo: "erro", texto });
      }
    }
    await recarregarStatus(true);
    setProcessando(false);
  }

  async function salvarPref(campo, valor) {
    const novo = { ...prefs, [campo]: valor };
    setPrefs(novo);
    try {
      await atualizarPreferencias(novo);
    } catch {
      setMensagem({ tipo: "erro", texto: MSG.falhaSalvarPref });
    }
  }

  async function testar() {
    setProcessando(true);
    setAcaoEmAndamento("teste");
    setMensagem(null);
    try {
      const r = await enviarNotificacaoTeste();
      const semEntrega = r && r.enviados === 0;
      setMensagem(semEntrega
        ? { tipo: "erro", texto: MSG.testeSemEntrega }
        : { tipo: "ok", texto: MSG.testeEnviado });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e?.message || MSG.falhaTeste });
    }
    setProcessando(false);
    setAcaoEmAndamento(null);
  }

  async function remover() {
    setProcessando(true);
    setAcaoEmAndamento("remover");
    await removerEsteDispositivo();
    setConfirmarRemocao(false);
    setMensagem({ tipo: "ok", texto: MSG.removido });
    await recarregarStatus(true);
    setProcessando(false);
    setAcaoEmAndamento(null);
  }

  const conteudo = carregando ? (
    <div className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Carregando…</div>
  ) : (
    <>
      {mensagem && <MensagemDeResultado mensagem={mensagem} />}

      {guia.aviso && (
        <div data-testid="notif-aviso" className={`mb-3 rounded-xl border border-[var(--pp-border)] p-3 text-xs font-medium ${TOM_AVISO[guia.aviso.tipo]}`}>
          {guia.aviso.texto}
        </div>
      )}

      {guia.mostrarInstalar && (
        <CaixaDeInstalacao cap={cap} temPrompt={temPrompt} processando={processando} aoInstalar={instalarApp} />
      )}

      <PassoAPasso passos={guia.passos} />
      <QuadroDeStatus cap={cap} permissao={permissao} swAtivo={swAtivo} />
      <ListaDeOpcoes
        inscrito={inscrito}
        podeAtivar={guia.podeAtivar}
        processando={processando}
        prefs={prefs}
        aoAlternarPush={alternarPush}
        aoSalvarPref={salvarPref}
      />

      <BotoesDeAcao
        confirmandoRemocao={confirmarRemocao}
        processando={processando}
        inscrito={inscrito}
        acaoEmAndamento={acaoEmAndamento}
        aoTestar={testar}
        aoPedirRemocao={() => setConfirmarRemocao(true)}
        aoCancelarRemocao={() => setConfirmarRemocao(false)}
        aoRemover={remover}
      />
      {!inscrito && !processando && (
        <p className="mt-2 text-center text-[11px] text-[var(--pp-text-muted)]">Ative as notificações do dispositivo para testar ou remover.</p>
      )}
      {permissao === "denied" && !processando && (
        <button
          type="button"
          onClick={() => recarregarStatus()}
          className="mx-auto mt-2 block text-xs font-semibold text-[var(--pp-primary-text)] underline"
        >
          Verificar novamente
        </button>
      )}
    </>
  );

  return (
    <>
      <button
        ref={botaoRef}
        onClick={() => setAberto(true)}
        type="button"
        aria-label="Configurações de notificação"
        title="Configurações de notificação"
        className={CLASSE_BOTAO_GATILHO}
      >
        <Settings aria-hidden="true" size={18} />
      </button>

      {aberto && createPortal(
        <div className="pp-notif-modal-backdrop" onClick={fechar}>
          <div
            ref={painelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Configurações de notificação"
            className="pp-notif-modal"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] p-4">
              <h2 className="text-base font-semibold text-[var(--pp-text)]">Configurações de notificação</h2>
              <button
                onClick={fechar}
                type="button"
                aria-label="Fechar"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            <div className="p-4">{conteudo}</div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
