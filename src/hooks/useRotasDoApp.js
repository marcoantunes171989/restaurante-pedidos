// Efeitos de rota e histórico do App: mantêm a URL e a tela interna
// sincronizadas, sem React Router.
//
// A ordem dos efeitos importa: rota inicial → espelho tela→URL → valores
// atuais → botão voltar (popstate) → navegação interna (sino de
// notificações). O hook cria as refs que o resto do App também lê
// (currentUserRef, primeiraSyncRef, rotaInicialRef) e as devolve.
import { useEffect, useRef } from "react";
import {
  rotaDoEstado, pathRotaSegura, parseRota, validarRotaNavegacaoInterna,
  EVENTO_NAVEGAR_INTERNA, resolverResultadoAplicarRota,
  decidirEscritaHistorico, decidirCorrecaoUrlAposRota,
  aplicarEscritaHistorico, executarPopstate, processarNavegacaoInterna,
} from "../lib/historicoNavegacao";

const ROTA_AUTENTICADA = /^\/(admin|app|operacional)(\/|$)/;

// A marca "veio da rota" avisa o efeito tela→URL de que a mudança partiu da
// própria rota (não deve empilhar de novo). É solta no próximo ciclo do
// navegador.
function soltarMarcaNoProximoCiclo(marca) {
  setTimeout(() => {
    marca.current = false;
  }, 0);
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
  const veioDaRotaRef = useRef(false); // true: a mudança partiu do "voltar" ou da rota, não deve empilhar
  const primeiraSyncRef = useRef(true); // a 1ª sincronização troca o /login (replace)
  const rotaInicialRef = useRef(false);
  const currentUserRef = useRef(null);

  // Funções e telas mais recentes, para os ouvintes de evento (que não enxergam
  // o state do render em que foram registrados).
  const funcoesRef = useRef({ aplicarRota: () => {}, irParaFallbackSeguro: () => {} });
  const telaRef = useRef({
    activeTab: "tablet",
    adminSection: "dashboard",
    cozinhaSetorInicial: null,
    opmobileTab: "central",
    relatorioSub: "geral",
  });

  // Caminho da tela atual, lido das refs.
  const caminhoDaTelaAtual = () => {
    const tela = telaRef.current;
    return rotaDoEstado(
      tela.activeTab,
      tela.adminSection,
      tela.cozinhaSetorInicial,
      tela.opmobileTab,
      tela.relatorioSub,
    );
  };

  const rotaSeguraDe = (usuario) => pathRotaSegura(abaInicialDoUsuario(usuario));

  // Funções do App repassadas ao histórico, sempre as do render mais recente.
  const ouvintesDeRota = (usuario) => ({
    aplicarRota: (p, s) => funcoesRef.current.aplicarRota(p, s, usuario),
    aplicarRotaSegura: () => funcoesRef.current.irParaFallbackSeguro(usuario),
  });

  // Link direto / F5: aplica a rota da URL UMA vez depois de autenticar, já com
  // a empresa hidratada (senão /admin/cozinha pisca com a empresa errada). Em
  // "/login" (logo após as credenciais) mantém o pouso do login.
  useEffect(() => {
    if (rotaInicialRef.current || !lojaContextoHydrated || !currentUser) return;
    rotaInicialRef.current = true;
    limparRedirectPosLogin(); // evita reaproveitar um redirect antigo do login

    const { pathname, search } = window.location;
    if (pathname === "/login") return;

    // "/" com sessão: vai para a rota segura do perfil por replace, sem
    // empilhar nem deslogar.
    if (pathname === "/") {
      const destino = rotaSeguraDe(currentUser);
      veioDaRotaRef.current = true;
      aplicarEscritaHistorico(
        window.history,
        decidirCorrecaoUrlAposRota({ pathSolicitado: "/", pathEfetivo: destino }),
      );
      const rota = parseRota(destino);
      aplicarRota(rota.pathname, rota.search, currentUser);
      soltarMarcaNoProximoCiclo(veioDaRotaRef);
      return;
    }

    if (ROTA_AUTENTICADA.test(pathname)) {
      veioDaRotaRef.current = true;
      const pedido = pathname + search;
      const retornoDaRota = aplicarRota(pathname, search, currentUser);
      const resultado = retornoDaRota || {};
      const decisao = resolverResultadoAplicarRota({
        resultado,
        pathSolicitado: pedido,
        pathAtualEfetivo: null,
        rotaSegura: rotaSeguraDe(currentUser),
      });
      if (decisao.aplicarRotaSegura) irParaFallbackSeguro(currentUser);
      aplicarEscritaHistorico(
        window.history,
        decidirCorrecaoUrlAposRota({ pathSolicitado: pedido, pathEfetivo: decisao.path }),
      );
      soltarMarcaNoProximoCiclo(veioDaRotaRef);
    }
    // Roda uma vez por login: as funções vêm do render em que o usuário ou a
    // empresa mudou.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, lojaContextoHydrated]);

  // Espelha a tela atual na URL. Login e F5 usam replace (para não deixar o
  // /login para trás); navegação autenticada usa push; popstate não escreve
  // (o navegador já andou).
  useEffect(() => {
    if (!currentUser) return;
    const veioDePopstate = veioDaRotaRef.current;
    if (veioDePopstate) veioDaRotaRef.current = false;
    const ehPrimeiraSync = primeiraSyncRef.current;
    if (ehPrimeiraSync) primeiraSyncRef.current = false;

    const pathNovo = rotaDoEstado(activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub);
    const pathAtual = window.location.pathname + window.location.search;
    aplicarEscritaHistorico(
      window.history,
      decidirEscritaHistorico({ pathAtual, pathNovo, primeiraSync: ehPrimeiraSync, veioDePopstate }),
    );
  }, [currentUser, activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub]);

  // Guarda os valores mais recentes para os ouvintes de popstate e de
  // navegação interna. Roda a cada render.
  useEffect(() => {
    funcoesRef.current = { aplicarRota, irParaFallbackSeguro };
    currentUserRef.current = currentUser;
    telaRef.current = { activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub };
  });

  // Voltar e avançar: aplicam a rota autenticada. "/login" ou "/" com sessão
  // NÃO encerram a sessão (replace pela rota segura). Nunca fazem pushState.
  useEffect(() => {
    const aoVoltar = async () => {
      const usuario = currentUserRef.current;
      const { pathname, search } = window.location;
      const autenticado = Boolean(usuario) && usuario.active !== false;
      const rotaSegura = pathRotaSegura(abaInicialDoUsuario(usuario));
      if (!autenticado) {
        forcarUrlLogin();
        return;
      }

      veioDaRotaRef.current = true;
      try {
        // Monta a entrada DENTRO do try: se algo lançar, a marca ainda é solta.
        const { aplicarRota, aplicarRotaSegura } = ouvintesDeRota(usuario);
        executarPopstate({
          pathname, search, rotaSegura, autenticado: true,
          historyApi: window.history,
          pathAtualEfetivo: caminhoDaTelaAtual(),
          aplicarRota,
          aplicarRotaSegura,
        });
      } finally {
        soltarMarcaNoProximoCiclo(veioDaRotaRef);
      }
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
    // Registra uma vez; os ouvintes leem sempre as refs mais recentes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sino de notificações: navegação interna validada, sem empilhar a rota crua
  // nem disparar popstate sintético. Um pedido inválido não mexe em estado
  // nem em histórico.
  useEffect(() => {
    const aoNavegar = (evento) => {
      const usuario = currentUserRef.current;
      if (!usuario || usuario.active === false) return;
      const rota = validarRotaNavegacaoInterna(evento?.detail?.rota);
      if (!rota) return;

      veioDaRotaRef.current = true;
      try {
        // Monta a entrada DENTRO do try: se algo lançar, a marca ainda é solta.
        const { aplicarRota, aplicarRotaSegura } = ouvintesDeRota(usuario);
        processarNavegacaoInterna({
          historyApi: window.history, rotaBruta: rota, pathAtual: window.location.pathname + window.location.search,
          rotaSegura: rotaSeguraDe(usuario),
          pathAtualEfetivo: caminhoDaTelaAtual(),
          aplicarRota,
          aplicarRotaSegura,
        });
      } finally {
        soltarMarcaNoProximoCiclo(veioDaRotaRef);
      }
    };
    window.addEventListener(EVENTO_NAVEGAR_INTERNA, aoNavegar);
    return () => window.removeEventListener(EVENTO_NAVEGAR_INTERNA, aoNavegar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { currentUserRef, primeiraSyncRef, rotaInicialRef };
}
