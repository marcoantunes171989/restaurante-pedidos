// Pergunta na janela do próprio sistema, no lugar do window.confirm/window.prompt do navegador.
// confirmar({ titulo, mensagem, confirmar, perigo, campo }) devolve uma Promise:
//   null   → a pessoa desistiu;
//   texto  → confirmou (vazio quando não há campo).
// Com `escolha: { rotulo, opcoes: [[id, texto]] }`, a confirmação devolve { texto, escolha }; começa na primeira opção.
// Quem desenha a janela é <ConfirmacaoGlobal/>, montado uma vez em main.jsx.
let exibir = null;

export function registrarExibidor(fn) {
  exibir = fn;
  return () => { if (exibir === fn) exibir = null; };
}

export function confirmar(opcoes) {
  if (exibir) return exibir(opcoes);
  // Sem a janela montada (tela isolada, teste): pergunta pelo navegador, nunca segue sem perguntar.
  const texto = opcoes.campo ? window.prompt(opcoes.mensagem, opcoes.campo.inicial || "") : window.confirm(opcoes.mensagem) ? "" : null;
  return Promise.resolve(texto !== null && opcoes.escolha ? { texto, escolha: opcoes.escolha.opcoes[0][0] } : texto);
}
