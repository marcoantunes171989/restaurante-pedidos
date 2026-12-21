import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAnchoredPosition } from "../lib/useAnchoredPosition.js";
import { useBodyScrollLock } from "../lib/useBodyScrollLock.js";
import { solicitarNavegacaoInterna } from "../lib/historicoNavegacao";
import { useOutsideClick } from "../lib/useOutsideClick";
import {
  escutarNotificacoes,
  fetchNotificacoes,
  marcarNotificacaoLida,
  marcarTodasNotificacoesLidas,
} from "../lib/supabase";
import { avaliarNovas, avisarOutrasAbas, carregarPreferencias, EVENTO_PREFS_NOTIF, ouvirOutrasAbas, prefsLocais, tocarSomAlerta } from "../lib/notificacoes";
import { ERRO_AO_CARREGAR, TEMPO_DO_AVISO_MS } from "./notificacoes/apresentacaoSino";
import { AvisoFlutuante, BotaoSino, PainelNotificacoes } from "./notificacoes/PecasSino";
import { useEscapeEFoco } from "./notificacoes/useEscapeEFoco";

// Lista, assinaturas (realtime, outras abas, preferências) e avisos do sino.
function useNotificacoesDoSino() {
  const [itensDoSino, definirItensDoSino] = useState([]);
  const [carregandoLista, definirCarregandoLista] = useState(true);
  const [falhaNaLista, definirFalhaNaLista] = useState(null);
  const [prefs, setPrefs] = useState(() => prefsLocais());
  const [aviso, setAviso] = useState(null); // notificação nova exibida como aviso na tela
  const vistosRef = useRef(null); // ids já conhecidos (null = 1ª lista ainda não chegou)
  const prefsRef = useRef(prefs);
  useEffect(() => { prefsRef.current = prefs; }, [prefs]);

  const qtdNaoLidas = useMemo(() => itensDoSino.filter((n) => !n.lida).length, [itensDoSino]);

  // Primeira carga e assinaturas (realtime, outras abas, preferências).
  useEffect(() => {
    let desmontado = false;

    // Lista nova do servidor: o que for não lido e desconhecido (depois da
    // 1ª carga) vira aviso novo, com som e aviso visual conforme a preferência.
    const receberLista = (lista) => {
      const { vistos, novas } = avaliarNovas(vistosRef.current, lista);
      vistosRef.current = vistos;
      definirItensDoSino(lista);
      definirFalhaNaLista(null);
      if (!novas.length) return;
      const { som, alertasVisuais } = prefsRef.current;
      if (som && document.visibilityState === "visible") tocarSomAlerta();
      if (alertasVisuais) setAviso(novas[0]);
    };

    fetchNotificacoes()
      .then((lista) => { if (!desmontado) receberLista(lista); })
      .catch((e) => { if (!desmontado) definirFalhaNaLista(e?.message || ERRO_AO_CARREGAR); })
      .finally(() => { if (!desmontado) definirCarregandoLista(false); });

    const cancelarRealtime = escutarNotificacoes((lista) => { if (!desmontado) receberLista(lista); });

    const cancelarOutrasAbas = ouvirOutrasAbas((mensagem) => {
      if (mensagem?.tipo !== "atualizado") return;
      fetchNotificacoes()
        .then((lista) => {
          vistosRef.current = avaliarNovas(vistosRef.current, lista).vistos;
          definirItensDoSino(lista);
        })
        .catch(() => {});
    });

    carregarPreferencias().then((p) => { if (!desmontado) setPrefs(p); }).catch(() => {});
    const aoMudarPrefs = (evento) => { if (evento.detail) setPrefs(evento.detail); };
    window.addEventListener(EVENTO_PREFS_NOTIF, aoMudarPrefs);

    return () => {
      desmontado = true;
      cancelarRealtime();
      cancelarOutrasAbas();
      window.removeEventListener(EVENTO_PREFS_NOTIF, aoMudarPrefs);
    };
  }, []);

  // O aviso some sozinho.
  useEffect(() => {
    if (!aviso) return;
    const relogio = setTimeout(() => setAviso(null), TEMPO_DO_AVISO_MS);
    return () => clearTimeout(relogio);
  }, [aviso]);

  // Contador no título da aba ("(2) Pedido Prime") ajuda quem está em outra
  // aba/janela a perceber que chegou pedido.
  useEffect(() => {
    if (!prefs.alertasVisuais || qtdNaoLidas === 0) return;
    const original = document.title;
    document.title = `(${qtdNaoLidas}) ${original}`;
    return () => { document.title = original; };
  }, [qtdNaoLidas, prefs.alertasVisuais]);

  return { itens: itensDoSino, setItens: definirItensDoSino, carregando: carregandoLista, erro: falhaNaLista, prefs, aviso, setAviso, naoLidas: qtdNaoLidas };
}

// Grava a leitura no servidor e avisa as outras abas; se falhar, a marcação local continua valendo.
async function gravarLeitura(gravar) {
  try {
    await gravar();
    avisarOutrasAbas("atualizado");
  } catch { /* já refletido localmente */ }
}

export default function NotificationBell({ escuro = false }) {
  const botaoRef = useRef(null);
  const painelRef = useRef(null);
  const [aberto, setAberto] = useState(() => false);
  const sino = useNotificacoesDoSino();
  const { itens: itensDoSino, setItens: definirItensDoSino, carregando: carregandoLista, erro: falhaNaLista, prefs, aviso, setAviso, naoLidas: qtdNaoLidas } = sino;
  const posicaoAncorada = useAnchoredPosition(botaoRef, aberto);
  const { pos, ehDesktop } = posicaoAncorada;

  const fechar = () => setAberto(false);
  useOutsideClick([botaoRef, painelRef], aberto, fechar);
  useBodyScrollLock(!ehDesktop && aberto);

  // Escape fecha e devolve o foco ao botão; ao abrir, o foco vai para o
  // primeiro elemento focável do painel.
  useEscapeEFoco({
    ativo: aberto,
    aoFechar: fechar,
    gatilhoRef: botaoRef,
    painelRef,
    seletor: "button, [href], input, [tabindex]",
    adiarFoco: true,
  });

  async function abrirNotificacao(notificacao) {
    if (!notificacao.lida) {
      definirItensDoSino((atuais) => atuais.map((x) => (x.id === notificacao.id ? { ...x, lida: true } : x)));
      await gravarLeitura(() => marcarNotificacaoLida(notificacao.id));
    }
    fechar();
    // Navegação validada pelo App (aplicarRota + History API): sem push da rota
    // crua nem popstate sintético, então destino negado não fica na barra.
    if (notificacao?.rota) solicitarNavegacaoInterna(notificacao.rota);
  }

  async function marcarTodasComoLidas() {
    definirItensDoSino((atuais) => atuais.map((x) => ({ ...x, lida: true })));
    await gravarLeitura(marcarTodasNotificacoesLidas);
  }

  const verAviso = () => {
    const alvo = aviso;
    setAviso(null);
    abrirNotificacao(alvo);
  };

  return (
    <div
      className="relative"
    >
      <BotaoSino
        botaoRef={botaoRef}
        escuro={escuro}
        aberto={aberto}
        naoLidas={qtdNaoLidas}
        pulsar={prefs.alertasVisuais}
        aoAlternar={() => setAberto((v) => !v)}
      />

      {aberto && createPortal(
        <PainelNotificacoes
          painelRef={painelRef}
          ehDesktop={ehDesktop}
          pos={pos}
          naoLidas={qtdNaoLidas}
          carregando={carregandoLista}
          erro={falhaNaLista}
          itens={itensDoSino}
          aoAbrir={abrirNotificacao}
          aoMarcarTodas={marcarTodasComoLidas}
          aoFechar={fechar}
        />,
        document.body
      )}

      {aviso && !aberto && createPortal(
        <AvisoFlutuante aviso={aviso} aoVer={verAviso} aoDispensar={() => setAviso(null)} />,
        document.body
      )}
    </div>
  );
}
