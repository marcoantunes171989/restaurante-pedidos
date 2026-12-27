/** Contas parceladas e recorrentes (migration 399). O banco cria as contas; aqui ficam a prévia da tela e os textos. */
import { dataLocal, emDias, hojeISO } from "./periodos.js";

export const PARCELAS_MAXIMO = 60;
export const INTERVALOS = Object.freeze([["mensal", "Mês"], ["semanal", "Semana"], ["anual", "Ano"]]);

/** Vencimento `distancia` intervalos depois do primeiro. Dia 31 vira o último dia do mês, como no banco. */
export function vencimentoDaSerie(primeiro, intervalo, distancia) {
  const d = dataLocal(primeiro);
  if (intervalo === "semanal") return hojeISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * distancia));
  const meses = distancia * (intervalo === "anual" ? 12 : 1);
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + meses + 1, 0).getDate();
  return hojeISO(new Date(d.getFullYear(), d.getMonth() + meses, Math.min(d.getDate(), ultimoDia)));
}

/** Parcelas em centavos exatos, com a sobra nas primeiras: a mesma divisão do banco. `null` quando os dados não servem. */
export function previaDasParcelas({ valor, valorDe = "total", parcelas, vencimento, intervalo = "mensal" }) {
  const n = Number(parcelas);
  const centavos = Math.round((Number(valor) || 0) * 100) * (valorDe === "parcela" ? n : 1);
  if (!Number.isInteger(n) || n < 2 || n > PARCELAS_MAXIMO || centavos < n || !vencimento) return null;
  const menor = Math.floor(centavos / n);
  const maiores = centavos % n;
  return { parcelas: n, total: centavos / 100, valor: menor / 100, maiores, valorMaior: (menor + 1) / 100, ultima: vencimentoDaSerie(vencimento, intervalo, n - 1) };
}

/** Quantas contas a recorrente cria ao salvar (até 60 dias à frente) e quantas delas já estão vencidas. */
export function previaDaRecorrente(vencimento, intervalo = "mensal", agora = new Date()) {
  const hoje = hojeISO(agora);
  const limite = emDias(hoje, 60);
  let contas = 0, vencidas = 0;
  for (let dia = vencimento; contas < 120; dia = vencimentoDaSerie(vencimento, intervalo, contas)) {
    if (contas > 0 && dia > limite && vencimentoDaSerie(vencimento, intervalo, contas - 1) > hoje) break;
    contas += 1;
    if (dia < hoje) vencidas += 1;
  }
  return { contas, vencidas };
}

/** Os mesmos limites do banco: um ano para trás, cinco para a frente. */
export function vencimentoDeSerieValido(dia, agora = new Date()) {
  if (!dia) return false;
  const limite = (dias) => hojeISO(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dias));
  return dia >= limite(-366) && dia <= limite(1830);
}

/** "Parcela 2 de 10" ou "Repete"; vazio para o lançamento comum. */
export const textoDaSerie = (l) => (!l.serieId ? "" : l.parcelas ? `Parcela ${l.parcela} de ${l.parcelas}` : "Repete");
