// Pergunta na janela do próprio sistema, no lugar do window.confirm/window.prompt do navegador.
// confirmar({ titulo, mensagem, confirmar, perigo, campo }) devolve uma Promise:
//   null   → a pessoa desistiu;
//   texto  → confirmou (vazio quando não há campo).
// Quem desenha a janela é <ConfirmacaoGlobal/>, montado uma vez em main.jsx.
let exibir = null;

export function registrarExibidor(fn) {
  exibir = fn;
  return () => { if (exibir === fn) exibir = null; };
}

export function confirmar(opcoes) {
  if (exibir) return exibir(opcoes);
  // Sem a janela montada (tela isolada, teste): pergunta pelo navegador, nunca segue sem perguntar.
  if (opcoes.campo) return Promise.resolve(window.prompt(opcoes.mensagem, opcoes.campo.inicial || ""));
  return Promise.resolve(window.confirm(opcoes.mensagem) ? "" : null);
}
