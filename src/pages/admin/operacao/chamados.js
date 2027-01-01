// Chamados de mesa (migration 044): espera, resposta e quem atendeu. Funções puras.
import { nomeDaMesa, tempo } from "./comandas.js";

export const TIPOS = { garcom: "Garçom", conta: "Conta", ajuda: "Ajuda", limpeza: "Limpeza" };
export const PEDIU = { garcom: "Chamou o garçom", conta: "Pediu a conta", ajuda: "Pediu ajuda", limpeza: "Pediu limpeza" };
/** Depois de ATENCAO minutos o chamado pede atenção; a partir de CRITICO, está atrasado. */
export const ATENCAO = 5, CRITICO = 10;

export const estaAberto = (c) => c.status !== "atendido" && c.status !== "cancelado";
const minutos = (de, ate) => Math.max(0, (new Date(ate) - new Date(de)) / 60000);
/** "há 11 min", "agora mesmo". */
export function esperaDoChamado(c, agora = new Date()) {
  const min = Math.floor(minutos(c.criadoEmISO || agora, agora));
  return min < 1 ? "agora mesmo" : `há ${tempo(min)}`;
}

export function prepararChamados(chamados, usuarios = [], agora = new Date()) {
  const nomes = new Map(usuarios.map((u) => [String(u.id), u.name || u.email || "Equipe"]));
  return chamados.filter((c) => c.status !== "cancelado").map((c) => ({
    ...c, aberto: estaAberto(c), espera: estaAberto(c) ? Math.floor(minutos(c.criadoEmISO || agora, agora)) : null,
    resposta: c.status === "atendido" && c.atendidoEmISO ? minutos(c.criadoEmISO, c.atendidoEmISO) : null,
    quem: c.atendidoPor == null ? "" : nomes.get(String(c.atendidoPor)) || "Equipe",
  }));
}

const media = (l) => (l.length ? l.reduce((t, c) => t + c.resposta, 0) / l.length : null);
/** Os atendidos do período, com a média e quanto ficou dentro do tempo. */
export function resumoDosAtendidos(lista, [de, ate]) {
  const atendidos = lista.filter((c) => c.resposta != null && new Date(c.atendidoEmISO) >= de && new Date(c.atendidoEmISO) <= ate).sort((a, b) => String(b.atendidoEmISO).localeCompare(String(a.atendidoEmISO)));
  return { atendidos, media: media(atendidos), noTempo: atendidos.length ? atendidos.filter((c) => c.resposta <= CRITICO).length / atendidos.length : null };
}

const contar = (l, de) => { const m = new Map(); l.forEach((c) => { const k = de(c); if (k) m.set(k, [...(m.get(k) || []), c]); }); return [...m].sort((a, b) => b[1].length - a[1].length); };
/** Os três quadros de baixo: por motivo, por mesa e por quem atendeu. */
export function quadrosDosChamados(lista, [de, ate], atendidos) {
  const criados = lista.filter((c) => c.criadoEmISO && new Date(c.criadoEmISO) >= de && new Date(c.criadoEmISO) <= ate);
  return [
    { titulo: "Motivos", itens: contar(criados, (c) => TIPOS[c.tipo] || TIPOS.garcom).map(([nome, l]) => ({ nome, valor: l.length })) },
    { titulo: "Mesas que mais chamam", itens: contar(criados, (c) => nomeDaMesa(c.mesa)).slice(0, 5).map(([nome, l]) => ({ nome, valor: l.length })) },
    { titulo: "Quem atendeu", itens: contar(atendidos, (c) => c.quem).slice(0, 5).map(([nome, l]) => ({ nome, valor: l.length, nota: `em ${emMinutos(media(l))}` })) },
  ];
}
/** Abaixo de um minuto não vira "0 min". */
export const emMinutos = (v) => (v < 1 ? "menos de 1 min" : tempo(Math.round(v)));
