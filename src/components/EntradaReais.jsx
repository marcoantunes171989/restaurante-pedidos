import { useLayoutEffect, useRef, useState } from "react";
import { moedaDoCampo, numeroDeTexto, reaisDosDigitos, textoDeReais, textoDoNumero } from "../lib/valorEmReais.js";

const emCentavos = (v) => Math.round((Number(v) || 0) * 100);

/**
 * O campo de dinheiro do sistema, preenchido dos centavos para os reais, como na maquininha de cartão:
 * 1 → 0,01; 15 → 0,15; 157 → 1,57; 15700 → 157,00. A vírgula e o ponto de milhar entram sozinhos.
 * Só o <input>: a caixa e o rótulo são da tela. `valor`: número em reais (null = vazio). `aoMudar(numero|null)`.
 * Colar um valor pronto ("157", "1.500", "R$ 1.234,56") vale em reais, como está escrito.
 * Ao entrar no campo o texto fica selecionado, para digitar por cima.
 * `prefixo` mostra "R$ ". `negativo` aceita o sinal de menos. `percentual` não é dinheiro: "10" é 10% e "12,5" é 12,5%.
 */
export default function EntradaReais({ percentual = false, ...props }) {
  return percentual ? <EntradaPercentual {...props} /> : <EntradaDinheiro {...props} />;
}

/** Seleciona o texto ao entrar no campo; na volta de outra janela, continua de onde parou. */
function useSelecaoAoEntrar({ onFocus, onBlur, onClick }, aoSair) {
  const acabouDeEntrar = useRef(false);
  const janelaSaiu = useRef(false); // a pessoa trocou de janela no meio da digitação
  return {
    digitou: () => { acabouDeEntrar.current = false; },
    eventos: {
      onFocus: (e) => { if (!janelaSaiu.current) { acabouDeEntrar.current = true; e.target.select(); } janelaSaiu.current = false; onFocus?.(e); },
      // O clique que dá o foco desmarca o texto: marca de novo, a menos que a pessoa tenha selecionado um trecho.
      onClick: (e) => { if (acabouDeEntrar.current && e.target.selectionStart === e.target.selectionEnd) e.target.select(); acabouDeEntrar.current = false; onClick?.(e); },
      onBlur: (e) => { janelaSaiu.current = document.activeElement === e.target; acabouDeEntrar.current = false; if (!janelaSaiu.current) aoSair?.(); onBlur?.(e); },
    },
  };
}

function EntradaDinheiro({ valor, aoMudar, prefixo = false, negativo = false, maximo = 9999999.99, ref, onFocus, onBlur, onClick, onPaste, ...rest }) {
  const [soSinal, setSoSinal] = useState(false); // digitou "-" e ainda não o número
  const { digitou, eventos } = useSelecaoAoEntrar({ onFocus, onBlur, onClick }, () => setSoSinal(false));
  const texto = moedaDoCampo(valor) || (soSinal ? "-" : "");
  // Corrigir um dígito no meio: o cursor fica no lugar, contado a partir da direita, e não pula para o fim.
  const cursor = useRef(null);
  useLayoutEffect(() => {
    const c = cursor.current;
    cursor.current = null;
    if (!c || document.activeElement !== c.campo) return;
    const posicao = Math.max(0, c.campo.value.length - c.aDireita);
    c.campo.setSelectionRange(posicao, posicao);
  });

  function mudar(numero, menos) {
    digitou();
    if (numero > maximo) return;
    setSoSinal(menos && !numero);
    aoMudar(menos && numero ? -numero : numero);
  }
  function digitar(evento) {
    const bruto = evento.target.value;
    const numero = reaisDosDigitos(bruto);
    cursor.current = { campo: evento.target, aDireita: bruto.length - (evento.target.selectionEnd ?? bruto.length) };
    // Apagar até zerar esvazia o campo; zero digitado continua valendo zero.
    const apagou = /^delete/.test(evento.nativeEvent?.inputType || "");
    const menos = negativo && bruto.includes("-");
    mudar(numero === 0 && (apagou || menos) ? null : numero, menos);
  }
  function colar(evento) {
    onPaste?.(evento);
    if (evento.defaultPrevented || evento.target.readOnly || evento.target.disabled) return;
    evento.preventDefault();
    const colado = evento.clipboardData?.getData("text") ?? "";
    const numero = numeroDeTexto(colado);
    if (numero !== null) mudar(numero, negativo && /^\s*(R\$\s*)?-/.test(colado));
  }

  return (
    <input
      inputMode={negativo ? "text" : "numeric"}
      autoComplete="off"
      placeholder={prefixo ? "R$ 0,00" : "0,00"}
      {...rest}
      {...eventos}
      ref={ref}
      value={prefixo && texto ? `R$ ${texto}` : texto}
      onChange={digitar}
      onPaste={colar}
    />
  );
}

function EntradaPercentual({ valor, aoMudar, prefixo: _prefixo, negativo: _negativo, maximo = 9999999.99, ref, onFocus, onBlur, onClick, ...rest }) {
  const daTela = textoDoNumero(valor).replace(/,00$/, "");
  const [texto, setTexto] = useState(daTela);
  const { digitou, eventos } = useSelecaoAoEntrar({ onFocus, onBlur, onClick });
  // Compara com o valor já escrito, não com o cru: 1.115 vindo do banco nunca seria igual ao texto e a tela não pararia de renderizar.
  const digitado = numeroDeTexto(texto);
  if (emCentavos(digitado) !== emCentavos(numeroDeTexto(daTela)) || (digitado === 0 && daTela === "")) setTexto(daTela);

  function digitar(evento) {
    digitou();
    const novo = textoDeReais(evento.target.value);
    const numero = numeroDeTexto(novo);
    if (numero > maximo) return;
    setTexto(novo);
    aoMudar(numero);
  }
  return <input inputMode="decimal" autoComplete="off" placeholder="0" {...rest} {...eventos} ref={ref} value={texto} onChange={digitar} />;
}
