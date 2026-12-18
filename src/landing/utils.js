// Funções de apoio da landing: navegação por âncora e detecção da página inicial.

// Contêiner que rola de verdade na SPA: o #root (ver comentário em
// src/index.css) e, se não existir, o próprio documento.
function conteinerDeRolagem() {
  return document.getElementById("root") || document.scrollingElement || document.documentElement;
}

/**
 * Rola suavemente até a seção com o id dado. O id "topo" (clique na logo) vai
 * ao começo absoluto do contêiner: usar scrollIntoView no Hero alinharia o
 * topo dele ao topo do contêiner, bem na altura do cabeçalho fixo (73px), e o
 * cabeçalho cobriria as primeiras linhas do Hero.
 */
export function goTo(id) {
  if (id === "topo") {
    conteinerDeRolagem().scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * A página inicial é só a raiz do site ("/" ou "/index.html"). O `pathname`
 * já vem sem query string e sem âncora, então só falta ignorar barras finais.
 */
export function ehPaginaInicial(pathname) {
  const semBarraFinal = String(pathname || "/").replace(/\/+$/, "") || "/";
  return semBarraFinal === "/" || semBarraFinal === "/index.html";
}
