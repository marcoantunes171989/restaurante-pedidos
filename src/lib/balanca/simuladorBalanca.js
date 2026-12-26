// ════════════════════════════════════════════════════════════════════════
//  Simulador da bancada: o que o testador faz com o prato e a comida.
//
//  Ele não informa peso a ninguém: só muda o que está EM CIMA da balança
//  emulada (emuladorPrix.js). O sistema continua perguntando o peso pelo
//  protocolo Toledo, como na balança de verdade, e cada mexida faz o prato
//  oscilar antes de assentar.
//
//  O estado vale enquanto a aba estiver aberta: o prato continua na balança
//  entre uma pesagem e outra, como na bancada real.
// ════════════════════════════════════════════════════════════════════════
import { definirPesoSimulado, mexerNaBalancaSimulada } from "./conexaoBalanca.js";

export const OSCILA_MS = 900;
export const COMIDA_MAXIMA_G = 20000;

/** Pratos da bancada de teste (usados quando a loja ainda não cadastrou os dela). */
export const PRATOS_DE_TESTE = [
  { id: "raso", nome: "Prato raso", gramas: 350 },
  { id: "fundo", nome: "Prato fundo", gramas: 420 },
  { id: "marmita", nome: "Marmita", gramas: 40 },
];

export const EXEMPLOS_DE_COMIDA = [
  { nome: "Prato leve", gramas: 250 },
  { nome: "Prato médio", gramas: 480 },
  { nome: "Caprichado", gramas: 850 },
];

const INICIAL = Object.freeze({ prato: PRATOS_DE_TESTE[0], naBalanca: false, comidaG: 0, falha: null });
let estado = INICIAL;
const ouvintes = new Set();

export function estadoDoSimulador() { return estado; }
export function assinarSimulador(avisar) {
  ouvintes.add(avisar);
  return () => ouvintes.delete(avisar);
}

/** Aplica a mudança; devolve true quando o que a balança sente mudou. */
function mudar(mudancas) {
  const antes = estado;
  estado = { ...estado, falha: null, ...mudancas };
  const mexeu = antes.naBalanca || estado.naBalanca || !!antes.falha || !!estado.falha;
  if (estado.falha) definirPesoSimulado(estado.falha);
  else if (mexeu) mexerNaBalancaSimulada(estado.naBalanca ? (estado.prato.gramas + estado.comidaG) / 1000 : 0, OSCILA_MS);
  ouvintes.forEach((avisar) => avisar());
  return mexeu;
}

const limitar = (g) => Math.min(COMIDA_MAXIMA_G, Math.max(0, Math.round(Number(g) || 0)));

export const escolherPrato = (prato) => mudar({ prato });
export const colocarPrato = () => mudar({ naBalanca: true });
export const tirarPrato = () => mudar({ naBalanca: false });
export const adicionarComida = (gramas) => mudar({ comidaG: limitar(estado.comidaG + Math.abs(Number(gramas) || 0)) });
export const retirarComida = (gramas) => mudar({ comidaG: limitar(estado.comidaG - Math.abs(Number(gramas) || 0)) });
export const esvaziarPrato = () => mudar({ comidaG: 0 });
/** Prato de exemplo (ou sorteado): serve a comida e já põe na balança. */
export const servirPrato = (gramas) => mudar({ comidaG: limitar(gramas), naBalanca: true });
/** Peso de comida sorteado entre 150 g e 900 g. */
export const sortearComida = (sorteio = Math.random) => 150 + Math.floor(sorteio() * 751);
/** "INSTAVEL", "SOBRECARGA", "NEGATIVO" ou null (volta ao normal). */
export const simularFalha = (falha) => mudar({ falha });

/** Volta à bancada vazia (testes). */
export function reiniciarSimulador() {
  estado = INICIAL;
  definirPesoSimulado(0);
  ouvintes.forEach((avisar) => avisar());
}
