// ════════════════════════════════════════════════════════════
//  Leitor de cartão/código de barras USB (modo "teclado" — HID keyboard
//  wedge): o leitor "digita" o código em alta velocidade e termina com
//  Enter. Distinguimos isso de digitação humana pelo INTERVALO entre
//  teclas: se alguém parar de teclar por mais que `maxIntervaloMs`, o
//  buffer reinicia (não confunde uma pausa humana com o fim da leitura).
//  Puro — sem DOM, sem React. O hook/listener de teclado fica na tela.
// ════════════════════════════════════════════════════════════

/**
 * @param {{maxIntervaloMs?: number, minimoCaracteres?: number}} opcoes
 * @returns {{ processarTecla: (key: string, agora?: number) => string|null, limpar: () => void }}
 */
export function criarBufferLeitorCartao({ maxIntervaloMs = 100, minimoCaracteres = 4 } = {}) {
  let buffer = "";
  let ultimo = 0;

  function processarTecla(key, agora = Date.now()) {
    if (key === "Enter") {
      const codigo = buffer;
      buffer = "";
      return codigo.length >= minimoCaracteres ? codigo : null;
    }
    if (typeof key !== "string" || key.length !== 1) return null; // ignora Shift/Tab/Backspace/etc.
    if (agora - ultimo > maxIntervaloMs) buffer = ""; // pausa longa → reinicia (não era o leitor)
    ultimo = agora;
    buffer += key;
    return null;
  }

  function limpar() {
    buffer = "";
    ultimo = 0;
  }

  return { processarTecla, limpar };
}
