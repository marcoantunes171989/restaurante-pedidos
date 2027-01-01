// Pedido pelo cardápio (resumo enviado pelo WhatsApp do cliente) e privacidade (migration 251).
import { formatarNumeroWhats } from "../../../../lib/whatsappAutomatico";
import { Campo, Chave, Titulo } from "./Pecas.jsx";
import { linkDoCardapioInvalido } from "./validacao.js";

const MENSAGEM_MAXIMA = 180;

export function PedidoPeloCardapio({ link, mudar, cfg }) {
  const proprio = cfg?.numero_conectado;
  return (
    <>
      <Titulo apoio="Depois de pedir pelo cardápio digital, o cliente manda o resumo para a loja.">Pedido pelo cardápio</Titulo>
      {cfg?.status === "conectado" && cfg.avisos_ativos && <p className="dp-detalhe">Com os avisos do pedido ligados, o cliente já recebe a confirmação e cada etapa. O resumo pode ficar desligado.</p>}
      <div className="wz-linhas">
        <div><Chave ligada={link.pedidoViaWhatsapp} alternar={() => mudar({ ...link, pedidoViaWhatsapp: !link.pedidoViaWhatsapp })} nome="Abrir o WhatsApp do cliente com o resumo">Assim que ele confirma o pedido no cardápio.</Chave></div>
        <div>
          <Campo id="wa-link-numero" nome="Número que recebe o resumo" type="tel" inputMode="numeric" value={link.whatsappNumero} mudar={(v) => mudar({ ...link, whatsappNumero: v.replace(/\D/g, "").slice(0, 13) })} placeholder="Ex.: 5511987654321" apoio="Com 55 e DDD." erro={linkDoCardapioInvalido(link) ? "Informe um número comercial válido, com 55 e DDD." : ""} />
          {proprio && proprio !== link.whatsappNumero && <button type="button" className="rs-limpar" onClick={() => mudar({ ...link, whatsappNumero: proprio })}>Usar {formatarNumeroWhats(proprio)}</button>}
        </div>
        <div><Campo id="wa-link-msg" nome="Mensagem inicial" linhas={3} maxLength={MENSAGEM_MAXIMA} value={link.whatsappMensagem} mudar={(v) => mudar({ ...link, whatsappMensagem: v })} placeholder="Olá! Fiz um pedido pelo cardápio digital." /></div>
      </div>
    </>
  );
}

export function Privacidade({ liberada, alternar, superAdmin, disponivel, ocupado }) {
  return (
    <div data-testid="aba-privacidade">
      <Titulo apoio="Mostrar no Atendimento o tipo de aparelho, a região do DDD e a localização que o próprio cliente enviar.">Privacidade</Titulo>
      <div className="wz-linhas wz-abaixo">
        <div><Chave ligada={liberada} alternar={alternar} disabled={!superAdmin || ocupado || !disponivel} nome="Mostrar de onde o cliente fala">{!superAdmin ? "Só o administrador geral do Pedido Prime pode liberar ou bloquear." : disponivel ? "Só o administrador geral muda esta opção." : "Conecte o WhatsApp desta loja antes de liberar."}</Chave></div>
        <div><b>Aparelho</b><p className="dp-detalhe">O WhatsApp informa só o tipo. Marca e modelo não são enviados.</p></div>
        <div><b>Região</b><p className="dp-detalhe">É a do DDD, onde a linha foi registrada, e não onde a pessoa está agora.</p></div>
        <div><b>Localização</b><p className="dp-detalhe">Só quando o cliente envia na conversa. Ao bloquear, as que estavam guardadas são apagadas (LGPD).</p></div>
      </div>
    </div>
  );
}
