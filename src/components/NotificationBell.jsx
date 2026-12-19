import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  escutarNotificacoes,
  fetchNotificacoes,
  marcarNotificacaoLida,
  marcarTodasNotificacoesLidas,
} from "../lib/supabase";
import {
  avaliarNovas,
  avisarOutrasAbas,
  carregarPreferencias,
  EVENTO_PREFS_NOTIF,
  ouvirOutrasAbas,
  prefsLocais,
  tocarSomAlerta,
} from "../lib/notificacoes";
import { solicitarNavegacaoInterna } from "../lib/historicoNavegacao";
import { useAnchoredPosition } from "../lib/useAnchoredPosition";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import { useOutsideClick } from "../lib/useOutsideClick";
import { ERRO_AO_CARREGAR, TEMPO_DO_AVISO_MS } from "./notificacoes/apresentacaoSino";
import { AvisoFlutuante, BotaoSino, PainelNotificacoes } from "./notificacoes/PecasSino";

// Lista, assinaturas (realtime, outras abas, preferências) e avisos do sino.
function useNotificacoesDoSino() {
  const [itens, setItens] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [prefs, setPrefs] = useState(() => prefsLocais());
  const [aviso, setAviso] = useState(null); // notificação nova exibida como aviso na tela
  const vistosRef = useRef(null); // ids já conhecidos (null = 1ª lista ainda não chegou)
  const prefsRef = useRef(prefs);
  useEffect(() => { prefsRef.current = prefs; }, [prefs]);

  const naoLidas = useMemo(() => itens.filter((n) => !n.lida).length, [itens]);

  // Carga inicial + assinaturas.
  useEffect(() => {
    let encerrado = false;

    // Lista nova do servidor: o que for não lido e desconhecido (depois da
    // 1ª carga) vira aviso novo, com som e aviso visual conforme a preferência.
    const receberLista = (lista) => {
      const { vistos, novas } = avaliarNovas(vistosRef.current, lista);
      vistosRef.current = vistos;
      setItens(lista);
      setErro(null);
      if (!novas.length) return;
      const { som, alertasVisuais } = prefsRef.current;
      if (som && document.visibilityState === "visible") tocarSomAlerta();
      if (alertasVisuais) setAviso(novas[0]);
    };

    fetchNotificacoes()
      .then((lista) => { if (!encerrado) receberLista(lista); })
      .catch((e) => { if (!encerrado) setErro(e?.message || ERRO_AO_CARREGAR); })
      .finally(() => { if (!encerrado) setCarregando(false); });

    const cancelarRealtime = escutarNotificacoes((lista) => { if (!encerrado) receberLista(lista); });

    const cancelarOutrasAbas = ouvirOutrasAbas((mensagem) => {
      if (mensagem?.tipo !== "atualizado") return;
      fetchNotificacoes()
        .then((lista) => {
          vistosRef.current = avaliarNovas(vistosRef.current, lista).vistos;
          setItens(lista);
        })
        .catch(() => {});
    });

    carregarPreferencias().then((p) => { if (!encerrado) setPrefs(p); }).catch(() => {});
    const aoMudarPrefs = (evento) => { if (evento.detail) setPrefs(evento.detail); };
    window.addEventListener(EVENTO_PREFS_NOTIF, aoMudarPrefs);

    return () => {
      encerrado = true;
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
    if (!prefs.alertasVisuais || naoLidas === 0) return;
    const original = document.title;
    document.title = `(${naoLidas}) ${original}`;
    return () => { document.title = original; };
  }, [naoLidas, prefs.alertasVisuais]);

  return { itens, setItens, carregando, erro, prefs, aviso, setAviso, naoLidas };
}

export default function NotificationBell({ escuro = false }) {
  const [aberto, setAberto] = useState(false);
  const botaoRef = useRef(null);
  const painelRef = useRef(null);
  const { itens, setItens, carregando, erro, prefs, aviso, setAviso, naoLidas } = useNotificacoesDoSino();
  const { pos, ehDesktop } = useAnchoredPosition(botaoRef, aberto);

  const fechar = () => setAberto(false);
  useOutsideClick([botaoRef, painelRef], aberto, fechar);
  useBodyScrollLock(aberto && !ehDesktop);

  // Escape fecha e devolve o foco ao botão; ao abrir, o foco vai para o
  // primeiro elemento focável do painel.
  useEffect(() => {
    if (!aberto) return;
    const fecharComEscape = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("keydown", fecharComEscape);
    const relogio = setTimeout(() => painelRef.current?.querySelector("button, [href], input, [tabindex]")?.focus(), 0);
    const gatilho = botaoRef.current;
    return () => {
      document.removeEventListener("keydown", fecharComEscape);
      clearTimeout(relogio);
      gatilho?.focus();
    };
  }, [aberto]);

  async function abrirNotificacao(notificacao) {
    if (!notificacao.lida) {
      setItens((atuais) => atuais.map((x) => (x.id === notificacao.id ? { ...x, lida: true } : x)));
      try {
        await marcarNotificacaoLida(notificacao.id);
        avisarOutrasAbas("atualizado");
      } catch { /* já refletido localmente */ }
    }
    setAberto(false);
    // Navegação validada pelo App (aplicarRota + History API): sem push da rota
    // crua nem popstate sintético, então destino negado não fica na barra.
    if (notificacao?.rota) solicitarNavegacaoInterna(notificacao.rota);
  }

  async function marcarTodas() {
    setItens((atuais) => atuais.map((x) => ({ ...x, lida: true })));
    try {
      await marcarTodasNotificacoesLidas();
      avisarOutrasAbas("atualizado");
    } catch { /* já refletido localmente */ }
  }

  const verAviso = () => {
    const alvo = aviso;
    setAviso(null);
    abrirNotificacao(alvo);
  };

  return (
    <div className="relative">
      <BotaoSino
        botaoRef={botaoRef}
        escuro={escuro}
        aberto={aberto}
        naoLidas={naoLidas}
        pulsar={prefs.alertasVisuais}
        aoAlternar={() => setAberto((v) => !v)}
      />

      {aberto && createPortal(
        <PainelNotificacoes
          painelRef={painelRef}
          ehDesktop={ehDesktop}
          pos={pos}
          naoLidas={naoLidas}
          carregando={carregando}
          erro={erro}
          itens={itens}
          aoAbrir={abrirNotificacao}
          aoMarcarTodas={marcarTodas}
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
