// Efeitos de histórico/rota do App (URL ↔ tela interna, sem React Router).
//
// Ordem dos efeitos (importa): rota inicial → espelho tela→URL → refs atuais
// → popstate → navegação interna (NotificationBell). O hook cria as refs que
// o resto do App também lê (currentUserRef, primeiraSyncRef, rotaInicialRef...)
// e as devolve.
import { useEffect, useRef } from "react";
import {
  aplicarEscritaHistorico,
  decidirCorrecaoUrlAposRota,
  decidirEscritaHistorico,
  EVENTO_NAVEGAR_INTERNA,
  executarPopstate,
  parseRota,
  pathRotaSegura,
  processarNavegacaoInterna,
  resolverResultadoAplicarRota,
  rotaDoEstado,
  validarRotaNavegacaoInterna,
} from "../lib/historicoNavegacao";

// A flag popstateRef avisa o efeito "tela → URL" que a mudança veio da rota
// (não deve empilhar de novo); solta no próximo ciclo do navegador.
function soltarPopstateDepois(popstateRef) {
  setTimeout(() => { popstateRef.current = false; }, 0);
}

export function useRotasDoApp({
  currentUser,
  lojaContextoHydrated,
  activeTab,
  adminSection,
  cozinhaSetorInicial,
  opmobileTab,
  relatorioSub,
  aplicarRota,
  irParaFallbackSeguro,
  abaInicialDoUsuario,
  limparRedirectPosLogin,
  forcarUrlLogin,
}) {
  const popstateRef = useRef(false); // true = mudança veio do "voltar"/rota (não re-empilha)
  const primeiraSyncRef = useRef(true); // 1ª sincronização substitui /login (replace)
  const rotaInicialRef = useRef(false);
  const aplicarRotaRef = useRef(() => {});
  const irParaFallbackSeguroRef = useRef(() => {});
  const currentUserRef = useRef(null);
  const activeTabRef = useRef("tablet");
  const adminSectionRef = useRef("dashboard");
  const cozinhaSetorInicialRef = useRef(null);
  const opmobileTabRef = useRef("central");
  const relatorioSubRef = useRef("geral");

  // Path da tela atual segundo as refs (os handlers de evento não veem o state).
  const pathDaTelaAtual = () => rotaDoEstado(
    activeTabRef.current,
    adminSectionRef.current,
    cozinhaSetorInicialRef.current,
    opmobileTabRef.current,
    relatorioSubRef.current,
  );

  // Deep-link / F5: aplica a rota da URL UMA vez após autenticar, já com o
  // contexto da empresa hidratado (senão /admin/cozinha pisca com a empresa
  // errada). Em "/login" (pós-credenciais) mantém o pouso do login.
  useEffect(() => {
    if (!currentUser || !lojaContextoHydrated || rotaInicialRef.current) return;
    rotaInicialRef.current = true;
    limparRedirectPosLogin();
    const { pathname, search } = window.location;
    if (pathname === "/login") return;
    // "/" com sessão: rota segura do perfil por replace (sem empilhar/logout).
    if (pathname === "/") {
      const path = pathRotaSegura(abaInicialDoUsuario(currentUser));
      popstateRef.current = true;
      aplicarEscritaHistorico(window.history, decidirCorrecaoUrlAposRota({ pathSolicitado: "/", pathEfetivo: path }));
      const parsed = parseRota(path);
      aplicarRota(parsed.pathname, parsed.search, currentUser);
      soltarPopstateDepois(popstateRef);
      return;
    }
    if (/^\/(admin|app|operacional)(\/|$)/.test(pathname)) {
      popstateRef.current = true;
      const resultado = aplicarRota(pathname, search, currentUser) || {};
      const resolvido = resolverResultadoAplicarRota({
        resultado,
        pathSolicitado: pathname + search,
        pathAtualEfetivo: null,
        rotaSegura: pathRotaSegura(abaInicialDoUsuario(currentUser)),
      });
      if (resolvido.aplicarRotaSegura) irParaFallbackSeguro(currentUser);
      aplicarEscritaHistorico(window.history, decidirCorrecaoUrlAposRota({
        pathSolicitado: pathname + search,
        pathEfetivo: resolvido.path,
      }));
      soltarPopstateDepois(popstateRef);
    }
    // Roda uma vez por login: as funções vêm do render em que o usuário/contexto mudou.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, lojaContextoHydrated]);

  // Espelha a tela atual na URL. Login/F5: replace (não deixa /login atrás).
  // Navegação autenticada: push. Popstate: não escreve (o browser já moveu).
  useEffect(() => {
    if (!currentUser) return;
    const veioDePopstate = popstateRef.current;
    if (veioDePopstate) popstateRef.current = false;
    const primeiraSync = primeiraSyncRef.current;
    if (primeiraSync) primeiraSyncRef.current = false;
    const pathNovo = rotaDoEstado(activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub);
    const pathAtual = window.location.pathname + window.location.search;
    aplicarEscritaHistorico(window.history, decidirEscritaHistorico({ pathAtual, pathNovo, primeiraSync, veioDePopstate }));
  }, [activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub, currentUser]);

  // Refs com os valores atuais para os handlers de popstate/logout.
  useEffect(() => {
    aplicarRotaRef.current = aplicarRota;
    irParaFallbackSeguroRef.current = irParaFallbackSeguro;
    currentUserRef.current = currentUser;
    activeTabRef.current = activeTab;
    adminSectionRef.current = adminSection;
    cozinhaSetorInicialRef.current = cozinhaSetorInicial;
    opmobileTabRef.current = opmobileTab;
    relatorioSubRef.current = relatorioSub;
  });

  // Voltar/avançar: aplica a rota autenticada. /login ou "/" com sessão NÃO
  // encerram a sessão (replace pela rota segura). Nunca pushState.
  useEffect(() => {
    const onPop = async () => {
      const user = currentUserRef.current;
      const { pathname, search } = window.location;
      const autenticado = !!user && user.active !== false;
      const rotaSegura = pathRotaSegura(abaInicialDoUsuario(user));
      if (!autenticado) {
        forcarUrlLogin();
        return;
      }
      popstateRef.current = true;
      try {
        executarPopstate({
          historyApi: window.history,
          pathname,
          search,
          autenticado: true,
          rotaSegura,
          pathAtualEfetivo: pathDaTelaAtual(),
          aplicarRota: (p, s) => aplicarRotaRef.current(p, s, user),
          aplicarRotaSegura: () => irParaFallbackSeguroRef.current(user),
        });
      } finally {
        soltarPopstateDepois(popstateRef);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // Registra uma vez; os handlers leem sempre as refs atuais.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // NotificationBell: navegação interna validada, sem push da rota crua nem
  // popstate sintético. Payload inválido não mexe em estado nem histórico.
  useEffect(() => {
    const onNav = (e) => {
      const user = currentUserRef.current;
      if (!user || user.active === false) return;
      const rota = validarRotaNavegacaoInterna(e?.detail?.rota);
      if (!rota) return;
      popstateRef.current = true;
      try {
        processarNavegacaoInterna({
          rotaBruta: rota,
          historyApi: window.history,
          pathAtual: window.location.pathname + window.location.search,
          pathAtualEfetivo: pathDaTelaAtual(),
          rotaSegura: pathRotaSegura(abaInicialDoUsuario(user)),
          aplicarRota: (p, s) => aplicarRotaRef.current(p, s, user),
          aplicarRotaSegura: () => irParaFallbackSeguroRef.current(user),
        });
      } finally {
        soltarPopstateDepois(popstateRef);
      }
    };
    window.addEventListener(EVENTO_NAVEGAR_INTERNA, onNav);
    return () => window.removeEventListener(EVENTO_NAVEGAR_INTERNA, onNav);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { currentUserRef, primeiraSyncRef, rotaInicialRef };
}
