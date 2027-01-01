// Navegação por âncora da landing.

// Contêiner que rola de verdade na SPA: o #root (ver comentário em
// src/index.css) e, se não existir, o próprio documento.
function conteinerDeRolagem() {
  return document.getElementById("root") || document.scrollingElement || document.documentElement;
}

// Rola com suavidade até a seção do id informado. O id "topo" (clique na logo) vai
// ao começo absoluto do contêiner: scrollIntoView no Hero alinharia o topo dele
// ao topo do contêiner, na altura do cabeçalho fixo (73px), e o cabeçalho
// esconderia as primeiras linhas do Hero.
export function goTo(id) {
  if (id === "topo") {
    conteinerDeRolagem().scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}
