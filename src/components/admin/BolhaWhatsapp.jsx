import { ROTULO_ORIGEM } from "../../lib/whatsappAutomatico";

// Balão de mensagem usado no Atendimento e nas conversas do funil de vendas.
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

export default function BolhaWhatsapp({ m }) {
  const entrada = m.direcao === "entrada";
  if (m.origem === "sistema") {
    return <p className="mx-auto my-1 max-w-[90%] rounded-full bg-[rgba(1,46,70,0.06)] px-3 py-1 text-center text-[11px] text-[var(--pp-text-muted)]">{m.texto}</p>;
  }
  const atendente = !entrada && m.origem === "atendente";
  const cor = entrada ? "bg-white border border-[var(--pp-border)] text-[var(--pp-text)] rounded-tl-sm"
    : atendente ? "pp-fill-petroleo rounded-tr-sm"
    : "bg-[#E3EEF3] text-[var(--pp-text)] rounded-tr-sm";
  return (
    <div className={`flex ${entrada ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 shadow-[0_1px_1px_rgba(1,46,70,0.05)] sm:max-w-[75%] ${cor}`}>
        {!entrada && <p className={`mb-0.5 text-[11px] font-semibold ${atendente ? "text-white/70" : "text-[var(--pp-text-muted)]"}`}>{ROTULO_ORIGEM[m.origem] || m.origem}{m.pedido_id ? ` · pedido ${m.pedido_id}` : ""}</p>}
        <p className="whitespace-pre-line break-words text-sm leading-[1.45]">{m.texto}</p>
        <p className={`mt-0.5 text-right text-[11px] ${atendente ? "text-white/60" : "text-[var(--pp-text-muted)]"}`}>{hora(m.criado_em)}</p>
      </div>
    </div>
  );
}
