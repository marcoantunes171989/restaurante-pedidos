import { useRef, useState } from "react";
import { completarReais, numeroDeTexto, textoDeReais, textoDoNumero } from "../lib/valorEmReais.js";

const emCentavos = (v) => Math.round((Number(v) || 0) * 100);

/**
 * O campo de dinheiro do sistema, digitado em reais ("157" = R$ 157,00; "157,5" = R$ 157,50). Só o <input>: a caixa e o rótulo são da tela.
 * `valor`: número em reais (null = vazio). `aoMudar(numero|null)`. Quem manda é o `valor`: se a tela o muda ou limita, o texto acompanha.
 * Ao entrar no campo o texto fica selecionado, para digitar por cima; ao sair, aparecem os centavos.
 * `prefixo` mostra "R$ ". `percentual` não completa as casas ("10" continua "10").
 */
export default function EntradaReais({ valor, aoMudar, prefixo = false, percentual = false, maximo = 9999999.99, ref, onFocus, onBlur, onClick, ...rest }) {
  const doNumero = (v) => (percentual ? textoDoNumero(v).replace(/,00$/, "") : textoDoNumero(v));
  const [texto, setTexto] = useState(() => doNumero(valor));
  const acabouDeEntrar = useRef(false);
  const janelaSaiu = useRef(false); // a pessoa trocou de janela no meio da digitação: na volta, o texto continua de onde parou
  // Compara com o valor já escrito, não com o cru: 1.115 ou -5 vindos do banco nunca seriam iguais ao texto e a tela não pararia de renderizar.
  const daTela = doNumero(valor), digitado = numeroDeTexto(texto);
  if (emCentavos(digitado) !== emCentavos(numeroDeTexto(daTela)) || (digitado === 0 && daTela === "")) setTexto(daTela);

  function digitar(evento) {
    acabouDeEntrar.current = false;
    const novo = textoDeReais(evento.target.value);
    const numero = numeroDeTexto(novo);
    if (numero > maximo) return;
    setTexto(novo);
    aoMudar(numero);
  }

  return (
    <input
      inputMode="decimal"
      autoComplete="off"
      placeholder={prefixo ? "R$ 0,00" : "0,00"}
      {...rest}
      ref={ref}
      value={prefixo && texto ? `R$ ${texto}` : texto}
      onChange={digitar}
      onFocus={(e) => { if (!janelaSaiu.current) { acabouDeEntrar.current = true; e.target.select(); } janelaSaiu.current = false; onFocus?.(e); }}
      // O clique que dá o foco desmarca o texto: marca de novo, a menos que a pessoa tenha selecionado um trecho.
      onClick={(e) => { if (acabouDeEntrar.current && e.target.selectionStart === e.target.selectionEnd) e.target.select(); acabouDeEntrar.current = false; onClick?.(e); }}
      onBlur={(e) => { janelaSaiu.current = document.activeElement === e.target; acabouDeEntrar.current = false; if (!percentual && !janelaSaiu.current) setTexto(completarReais); onBlur?.(e); }}
    />
  );
}
