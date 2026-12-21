import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Settings, X } from "lucide-react";
import {
  ativarNotificacoes,
  atualizarPreferencias,
  avaliarAtivacao,
  capacidadesPush,
  carregarPreferencias,
  desativarNotificacoes,
  obterAssinaturaAtual,
  permissaoAtual,
  removerEsteDispositivo,
  sincronizarLojaDoAparelho,
  swEstaAtivo,
} from "../lib/notificacoes.js";
import { dispararPromptInstalacao, ouvirPromptInstalacao, temPromptInstalacao } from "../lib/pwaInstallBridge";
import { enviarNotificacaoTeste, fetchPushSubscriptionAtual } from "../lib/supabase";
import { useBodyScrollLock } from "../lib/useBodyScrollLock.js";
import { useFocusTrap } from "../lib/useFocusTrap";
import { useEscapeEFoco } from "./notificacoes/useEscapeEFoco";
import {
  BotoesDeAcao,
  CaixaDeInstalacao,
  ListaDeOpcoes,
  MensagemDeResultado,
  PassoAPasso,
  QuadroDeStatus,
} from "./notificacoes/PecasConfiguracao";
import {
  CLASSE_AVISO_POR_TIPO,
  CLASSE_GATILHO,
  LIMITE_DETALHE_ERRO,
  TEXTO_FALHA_ATIVACAO,
  TEXTO_RESULTADO,
} from "./notificacoes/textosConfiguracao";

const resultado = (tipo, texto) => ({ tipo, texto });

// Este aparelho tem assinatura de push ativa? Sem assinatura local, nem consulta o banco;
// se a consulta falhar, conta como não inscrito.
async function aparelhoEstaInscrito() {
  const assinatura = await obterAssinaturaAtual();
  if (!assinatura) return false;
  const registro = await fetchPushSubscriptionAtual(assinatura.endpoint).catch(() => null);
  return !!registro && registro.ativo !== false;
}

// Estado e ações da janela. Teste, remoção e ativar/desativar compartilham a
// trava `processando`; `acaoEmAndamento` só decide qual botão mostra
// "Enviando teste…" ou "Removendo…".
function useConfiguracaoNotificacoes(lojaId, botaoRef, painelRef) {
  const [painelAberto, setPainelAberto] = useState(false);
  const [capacidades, setCapacidades] = useState(null);
  const [permissaoNavegador, setPermissaoNavegador] = useState("default");
  const [workerAtivo, setWorkerAtivo] = useState(false);
  const [inscricaoAtiva, setInscricaoAtiva] = useState(false);
  const [preferencias, setPreferencias] = useState(null);
  const [carregandoDados, setCarregandoDados] = useState(true);
  const [operacaoEmCurso, setOperacaoEmCurso] = useState(false);
  const [mensagem, setMensagem] = useState(null);
  const [aguardandoConfirmacaoRemocao, setAguardandoConfirmacaoRemocao] = useState(false);
  const [acaoEmAndamento, setAcaoEmAndamento] = useState(null);
  const [temPrompt, setTemPrompt] = useState(() => temPromptInstalacao());

  useFocusTrap(painelRef, painelAberto);
  useBodyScrollLock(painelAberto);
  useEffect(() => ouvirPromptInstalacao(setTemPrompt), []);

  // Sincroniza a loja ativa do aparelho: ao trocar de empresa, o administrador
  // geral passa a receber os pedidos da empresa em que está logado.
  useEffect(() => { sincronizarLojaDoAparelho(lojaId); }, [lojaId]);

  const guia = avaliarAtivacao({ cap: capacidades, permissao: permissaoNavegador, inscrito: inscricaoAtiva });

  async function recarregarStatus(manterMensagem = false) {
    setCarregandoDados(true);
    const limparMensagem = manterMensagem !== true;
    if (limparMensagem) setMensagem(null);
    try {
      setCapacidades(capacidadesPush());
      setPermissaoNavegador(permissaoAtual());
      setWorkerAtivo(await swEstaAtivo());
      setInscricaoAtiva(await aparelhoEstaInscrito());
      const prefs = await carregarPreferencias();
      setPreferencias(prefs);
    } finally {
      setCarregandoDados(false);
    }
  }

  // O queueMicrotask evita que o primeiro setState de recarregarStatus seja
  // tratado como chamada síncrona dentro do efeito.
  useEffect(() => {
    if (painelAberto) queueMicrotask(() => { recarregarStatus(); });
  }, [painelAberto]);

  // Escape fecha; ao abrir o foco vai para o painel, ao fechar volta ao botão.
  useEscapeEFoco({ ativo: painelAberto, aoFechar: () => setPainelAberto(false), gatilhoRef: botaoRef, painelRef });

  // Trava os botões enquanto a ação roda; `acao` só nomeia o botão que mostra "Enviando teste…" ou "Removendo…".
  // Remover o dispositivo mantém na tela a mensagem anterior até ter a sua (`limparMensagem = false`).
  async function comTrava(acao, executar, limparMensagem = true) {
    setOperacaoEmCurso(true);
    if (acao) setAcaoEmAndamento(acao);
    if (limparMensagem) setMensagem(null);
    await executar();
    setOperacaoEmCurso(false);
    if (acao) setAcaoEmAndamento(null);
  }

  async function instalarApp() {
    const desfecho = await dispararPromptInstalacao();
    if (desfecho === "accepted") setMensagem(resultado("ok", TEXTO_RESULTADO.appInstalado));
    await recarregarStatus(true);
  }

  async function tentarAtivar() {
    const r = await ativarNotificacoes(lojaId);
    if (r.ok) return resultado("ok", TEXTO_RESULTADO.ativadas);
    // O detalhe técnico (erro do navegador ou do banco) ajuda o suporte a achar a causa.
    const detalhe = r.erro ? ` (${String(r.erro).slice(0, LIMITE_DETALHE_ERRO)})` : "";
    return resultado("erro", (TEXTO_FALHA_ATIVACAO[r.motivo] || TEXTO_RESULTADO.falhaAtivar) + detalhe);
  }

  async function tentarDesativar() {
    const retorno = await desativarNotificacoes();
    if (!retorno.ok) return resultado("erro", TEXTO_RESULTADO.falhaDesativar);
    return resultado("ok", TEXTO_RESULTADO.desativadas);
  }

  const alternarPush = () => comTrava(null, async () => {
    setMensagem(inscricaoAtiva ? await tentarDesativar() : await tentarAtivar());
    await recarregarStatus(true);
  });

  async function gravarPreferencia(campo, valor) {
    const novasPrefs = { ...preferencias, [campo]: valor };
    setPreferencias(novasPrefs);
    try {
      await atualizarPreferencias(novasPrefs);
    } catch {
      setMensagem(resultado("erro", TEXTO_RESULTADO.falhaSalvarPref));
    }
  }

  const executarTeste = async () => {
    try {
      const retorno = await enviarNotificacaoTeste();
      const semEntrega = retorno && retorno.enviados === 0;
      setMensagem(semEntrega
        ? resultado("erro", TEXTO_RESULTADO.testeSemEntrega)
        : resultado("ok", TEXTO_RESULTADO.testeEnviado));
    } catch (erro) {
      setMensagem(resultado("erro", erro?.message || TEXTO_RESULTADO.falhaTeste));
    }
  };
  const testar = () => comTrava("teste", executarTeste);

  const executarRemocao = async () => {
    await removerEsteDispositivo();
    setAguardandoConfirmacaoRemocao(false);
    setMensagem(resultado("ok", TEXTO_RESULTADO.removido));
    await recarregarStatus(true);
  };
  const remover = () => comTrava("remover", executarRemocao, false);

  return {
    aberto: painelAberto, abrir: () => setPainelAberto(true), fechar: () => setPainelAberto(false),
    cap: capacidades, permissao: permissaoNavegador, swAtivo: workerAtivo, inscrito: inscricaoAtiva, prefs: preferencias, carregando: carregandoDados, processando: operacaoEmCurso, mensagem,
    confirmarRemocao: aguardandoConfirmacaoRemocao, setConfirmarRemocao: setAguardandoConfirmacaoRemocao, acaoEmAndamento, temPrompt, guia,
    recarregarStatus, instalarApp, alternarPush, salvarPref: gravarPreferencia, testar, remover,
  };
}

function ConteudoDaJanela({ s }) {
  if (s.carregando) {
    return <div className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Carregando…</div>;
  }
  const { guia } = s;
  return (
    <>
      {s.mensagem && <MensagemDeResultado mensagem={s.mensagem} />}

      {guia.aviso && (
        <div data-testid="notif-aviso" className={`mb-3 rounded-xl border border-[var(--pp-border)] p-3 text-xs font-medium ${CLASSE_AVISO_POR_TIPO[guia.aviso.tipo]}`}>
          {guia.aviso.texto}
        </div>
      )}

      {guia.mostrarInstalar && (
        <CaixaDeInstalacao cap={s.cap} temPrompt={s.temPrompt} processando={s.processando} aoInstalar={s.instalarApp} />
      )}

      <PassoAPasso passos={guia.passos} />
      <QuadroDeStatus cap={s.cap} permissao={s.permissao} swAtivo={s.swAtivo} />
      <ListaDeOpcoes
        inscrito={s.inscrito}
        podeAtivar={guia.podeAtivar}
        processando={s.processando}
        prefs={s.prefs}
        aoAlternarPush={s.alternarPush}
        aoSalvarPref={s.salvarPref}
      />

      <BotoesDeAcao
        confirmandoRemocao={s.confirmarRemocao}
        processando={s.processando}
        inscrito={s.inscrito}
        acaoEmAndamento={s.acaoEmAndamento}
        aoTestar={s.testar}
        aoPedirRemocao={() => s.setConfirmarRemocao(true)}
        aoCancelarRemocao={() => s.setConfirmarRemocao(false)}
        aoRemover={s.remover}
      />
      {!s.inscrito && !s.processando && (
        <p className="mt-2 text-center text-[11px] text-[var(--pp-text-muted)]">Ative as notificações do dispositivo para testar ou remover.</p>
      )}
      {!s.processando && s.permissao === "denied" && (
        <button
          type="button"
          onClick={() => s.recarregarStatus()}
          className="mx-auto mt-2 block text-xs font-semibold text-[var(--pp-primary-text)] underline"
        >
          Verificar novamente
        </button>
      )}
    </>
  );
}

const ROTULO_DA_CONFIGURACAO = "Configurações de notificação";
const ESTILO_DA_JANELA = { paddingBottom: "env(safe-area-inset-bottom)" };

function JanelaDeConfiguracao({ s, painelRef }) {
  return (
    <div className="pp-notif-modal-backdrop" onClick={s.fechar}>
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Configurações de notificação"
        className={"pp-notif-modal"}
        style={ESTILO_DA_JANELA}
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] p-4">
          <h2 className="text-base font-semibold text-[var(--pp-text)]">{ROTULO_DA_CONFIGURACAO}</h2>
          <button
            onClick={s.fechar}
            type="button"
            aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </div>
        <div className="p-4"><ConteudoDaJanela s={s} /></div>
      </div>
    </div>
  );
}

// O botão-gatilho é sempre claro (mesma nota de NotificationBell.jsx). A
// janela é renderizada por createPortal, como o painel do sino, para ficar
// imune a qualquer stacking context criado no header no futuro.
export default function NotificationSettings({ lojaId = null }) {
  const botaoRef = useRef(null);
  const painelRef = useRef(null);
  const estado = useConfiguracaoNotificacoes(lojaId, botaoRef, painelRef);
  return (
    <>
      <button
        type="button"
        ref={botaoRef}
        onClick={estado.abrir}
        aria-label={ROTULO_DA_CONFIGURACAO}
        title={ROTULO_DA_CONFIGURACAO}
        className={CLASSE_GATILHO}
      >
        <Settings
          aria-hidden="true"
          size={18}
        />
      </button>

      {estado.aberto && createPortal(<JanelaDeConfiguracao s={estado} painelRef={painelRef} />, document.body)}
    </>
  );
}
