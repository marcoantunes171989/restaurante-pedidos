// Cupom fiscal de cada venda do convênio: qual nota documenta a venda e como ela aparece na lista.
import { useEffect, useState } from "react";
import { lerNotasDesde, situacaoDaNota } from "./fiscal/notasFiscais";

/** Teto de notas lidas para a lista; venda mais antiga que isso mostra o número só ao abrir a venda. */
const MAXIMO_DE_NOTAS = 1000;
const SEM_NOTAS = [];

export const nomeDaNota = (nota) => `${Number(nota.modelo) === 55 ? "NF-e" : "NFC-e"} ${nota.numero}`;

/** A nota documenta a venda (autorizada ou em contingência)? Rejeitada e cancelada só aparecem para consulta. */
export const notaVale = (nota) => ["autorizado", "contingencia"].includes(nota?.status);

/**
 * Nota da venda: a ligada ao título ou, sem ela, a que cobre os mesmos pedidos (venda antiga, nota rejeitada ou
 * cancelada), de preferência uma que vale. A NF-e do lote cobre os pedidos de todas as vendas dele: não é da venda.
 */
export function notaDaVenda(titulo, notas = [], pedidosIds = [], notaDoLoteId = null) {
  if (titulo.notaIndividualId) return notas.find((n) => n.id === titulo.notaIndividualId) || null;
  const ids = new Set(pedidosIds.map(String));
  const daVenda = notas.filter((n) => n.id !== notaDoLoteId && n.pedidosIds?.some((id) => ids.has(id)));
  return daVenda.find(notaVale) || daVenda[0] || null;
}

/** Texto do cupom na linha da venda. */
export function textoDoCupom(titulo, notas = [], lote = null) {
  if (!titulo.notaIndividualId) return lote?.documentoFiscalId ? "na NF-e do lote" : "sem cupom fiscal";
  const nota = notaDaVenda(titulo, notas);
  if (!nota) return titulo.numeroCupomFiscal ? `NFC-e ${titulo.numeroCupomFiscal}` : "com cupom fiscal";
  const situacao = nota.status === "autorizado" ? "" : ` (${situacaoDaNota(nota).rotulo.toLowerCase()})`;
  return `${nomeDaNota(nota)}${situacao}`;
}

/** Momento da venda para a 2ª via. Só a data, lida como UTC, sairia no dia anterior às 21h. */
export const momentoDaVenda = (titulo) => new Date(titulo.criadoEmISO || (titulo.data ? `${titulo.data}T12:00:00` : Date.now()));

/** Notas da loja desde `desde` (AAAA-MM-DD). Só lê quando alguma lista de vendas está aberta (`desde` preenchido). */
export function useNotasDoConvenio(supabase, lojaId, desde) {
  const [lido, setLido] = useState(null);
  useEffect(() => {
    if (!desde || lojaId == null) return undefined;
    let vivo = true;
    lerNotasDesde(supabase, lojaId, new Date(`${desde}T00:00:00`), MAXIMO_DE_NOTAS)
      .then((r) => { if (vivo) setLido({ lojaId, notas: r.notas }); })
      .catch(() => {}); // sem a lista, a linha diz só se há cupom; os dados completos abrem na venda
    return () => { vivo = false; };
  }, [supabase, lojaId, desde]);
  return lido && lido.lojaId === lojaId ? lido.notas : SEM_NOTAS;
}
