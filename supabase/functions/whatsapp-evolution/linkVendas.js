// Link e QR Code de vendas do Pedido Prime — regras PURAS (a tela usa as mesmas).
// A pessoa toca no link e manda a frase pronta: como foi ela quem escreveu, entra no funil autorizada
// e o robô responde na hora, sem cair no atendimento de pedidos da loja.
import { nomeAmigavel, proximaPergunta, rotuloHorario } from "./agenteVendas.js";

export const CANAIS_LINK = ["Instagram", "Panfleto", "Cartão de visita", "Anúncio", "Site", "Indicação"];
export const FRASE_LINK = "Oi! Quero conhecer o Pedido Prime.";
export const textoDoLink = (canal) => (CANAIS_LINK.includes(canal) ? `${FRASE_LINK} (${canal})` : FRASE_LINK);
/** `numero` com ou sem 55. "" se não houver número conectado. */
export function linkDeVendas(numero, canal) {
  const d = String(numero || "").replace(/\D/g, "");
  if (d.length < 10) return "";
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(textoDoLink(canal)).replace(/[!()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`; // sem isso, alguns aplicativos cortam o ")" final
}

const sem = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const PEDIDO = /\b(quero|queria|gostaria de)\s+(muito\s+)?(conhecer|saber (mais )?(sobre|do))\s+(o\s+)?pedido\s*prime\b/;
/** null se não veio pelo link; senão { canal, so }: `so` = a mensagem é só a frase do link. */
export function lerPedidoDoLink(texto) {
  const t = sem(texto).replace(/\s+/g, " ").trim();
  if (!PEDIDO.test(t)) return null;
  const canal = CANAIS_LINK.find((c) => t.includes(`(${sem(c)})`)) || null;
  // Todas as ocorrências: quem toca duas vezes no link manda a frase repetida, e as mensagens chegam juntas.
  const resto = t.replace(new RegExp(PEDIDO, "g"), " ").replace(/\([^)]*\)/g, " ").replace(/\b(oi+|ola|opa|bom dia|boa tarde|boa noite|tudo bem)\b/g, " ").replace(/[^a-z0-9]/g, "");
  return { canal, so: !resto };
}

/** 1ª resposta a quem veio pelo link: curta e direta. Devolve { texto, estado }. */
export function boasVindasDoLink(lead) {
  const pessoa = String(lead.nome || "").trim().split(/\s+/)[0];
  const oi = `Oi${pessoa ? `, ${pessoa}` : ""}! Sou o assistente virtual do Marco Antônio. 😊`;
  const casa = nomeAmigavel(lead.estabelecimento);
  if (proximaPergunta(lead) === "nome") return { texto: `${oi} Qual é o nome do seu estabelecimento?`, estado: "nome" };
  return { texto: `${oi} ${casa ? `Que bom falar com a equipe de ${casa}! ` : ""}Quer ver o sistema funcionando, online?`, estado: "apresentado" };
}

/** Quem já tem apresentação marcada e tocou no link de novo: lembra o horário em vez de ficar sem resposta. */
export function lembreteDoLink(lead, inicio) {
  const pessoa = String(lead.nome || "").trim().split(/\s+/)[0];
  const link = lead.perfil?.reuniao?.link;
  return `Oi${pessoa ? `, ${pessoa}` : ""}! Sua apresentação do Pedido Prime continua marcada: *${rotuloHorario(inicio)}*.${link ? `\n📍 ${link}` : ""}\n\nSe precisar mudar, escreva *remarcar* ou *cancelar*.`;
}

// O formulário é público e o número não é confirmado: link, domínio ou telefone digitado no nome não vai para a mensagem.
const nomeSeguro = (s) => {
  const t = String(s || "").trim();
  return t.length <= 60 && /^[\p{L}\p{M}\d '’&.-]+$/u.test(t) && !/\p{L}\.\p{L}{2,}|\d{5,}|\bwww\b/iu.test(t) ? t : "";
};

/** 1ª mensagem a quem pediu contato no formulário do site. "" se não veio do site. */
export function mensagemDoSite(lead) {
  if (lead?.origem !== "site") return "";
  const pessoa = nomeSeguro(lead.nome).split(/\s+/)[0];
  const casa = nomeSeguro(nomeAmigavel(lead.estabelecimento));
  return `Oi${pessoa ? `, ${pessoa}` : ""}! Sou o assistente virtual do Marco Antônio, do Pedido Prime. 😊 Você pediu nosso contato pelo site.\n\nQuer ver o sistema funcionando${casa ? `, já pensando na rotina de ${casa}` : ""}? A apresentação é online.\n\nSe não quiser receber mensagens, é só avisar.`;
}
