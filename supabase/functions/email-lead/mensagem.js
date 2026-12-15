// E-mail de confirmação do formulário do site. O único dado digitado que entra no texto é o
// primeiro nome, só com letras: ninguém usa o formulário para mandar link ou propaganda.
const WHATSAPP = "https://wa.me/5518981465499";

export const primeiroNome = (nome) =>
  String(nome ?? "").trim().split(/\s+/)[0].replace(/[^\p{L}'-]/gu, "").slice(0, 30);

export function montarEmail(nome) {
  const n = primeiroNome(nome);
  const ola = n ? `Olá, ${n}!` : "Olá!";
  const linhas = [
    "Recebemos o seu contato sobre o Pedido Prime.",
    "Um consultor vai falar com você pelo WhatsApp que você informou, para entender a sua operação e indicar o plano ideal.",
  ];
  const fim = "Se você não preencheu o formulário no nosso site, pode ignorar este e-mail.";
  return {
    subject: "Recebemos seu contato | Pedido Prime",
    text: [ola, ...linhas, `Prefere falar agora? ${WHATSAPP}`, "Equipe Pedido Prime", fim].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#012E46;line-height:1.5">
<p style="font-size:20px;font-weight:bold;margin:0 0 16px">PEDIDO <span style="color:#F38525">PRIME</span></p>
<p>${ola.replace(/'/g, "&#39;")}</p>
${linhas.map((l) => `<p>${l}</p>`).join("\n")}
<p><a href="${WHATSAPP}" style="display:inline-block;background:#012E46;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none">Falar no WhatsApp</a></p>
<p>Equipe Pedido Prime</p>
<p style="font-size:12px;color:#64748b">${fim}</p>
</div>`,
  };
}
