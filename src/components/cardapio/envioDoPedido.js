import { cardapioViaRpc } from "../../lib/authMode";
import { rpcUpsertClientePublico, upsertCliente } from "../../lib/supabase";
import { lerSetLS, salvarSetLS, SURVEY_PEND_KEY } from "../../lib/cardapioPublicoRegras";

// Passos do envio do pedido do cardápio público que não dependem do estado da
// tela. Cada um preserva a tolerância a falhas do fluxo original.

// Cadastra (ou atualiza) o cliente pelo caminho do ambiente. Falha aqui nunca
// impede o pedido, por isso o erro é engolido.
export async function cadastrarClienteSemBloquear({ lojaId, nome, telefone }) {
  try {
    await (cardapioViaRpc()
      ? rpcUpsertClientePublico({ lojaId, nome, telefone })
      : upsertCliente({ nome, telefone, lojaId }));
  } catch {
    /* cadastro tolerante: não bloqueia o envio do pedido */
  }
}

// A pesquisa de satisfação só aparece quando o pedido concluir; aqui ele entra
// na lista de pendentes. O pedido já existe, então falha só adia o convite.
export function marcarPesquisaPendente(pedidoId) {
  try {
    const pendentes = lerSetLS(SURVEY_PEND_KEY);
    pendentes.add(pedidoId);
    salvarSetLS(SURVEY_PEND_KEY, pendentes);
  } catch {
    /* o pedido já foi criado */
  }
}

// Leva ao WhatsApp na aba reservada no clique; sem ela (bloqueada ou fechada),
// navega a própria página.
export function irParaWhatsapp(janelaReservada, url) {
  if (!url) return;
  if (janelaReservada && !janelaReservada.closed) janelaReservada.location.href = url;
  else window.location.href = url;
}

export function fecharJanelaReservada(janelaReservada) {
  if (janelaReservada && !janelaReservada.closed) janelaReservada.close();
}
