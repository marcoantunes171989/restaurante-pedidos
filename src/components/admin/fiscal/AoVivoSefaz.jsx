import { useEffect, useState } from "react";

// ════════════════════════════════════════════════════════════
//  Relógio "ao vivo" do monitor: conta os segundos na tela, sem consultar
//  nada a cada segundo (a leitura das SEFAZ é de minuto em minuto). Fica
//  isolado para só ele redesenhar a cada segundo.
// ════════════════════════════════════════════════════════════

const horaMinuto = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—");

export default function AoVivoSefaz({ ultimaLeitura, recebidoEm, intervaloMs }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const ha = ultimaLeitura ? Math.max(0, Math.floor((agora - new Date(ultimaLeitura).getTime()) / 1000)) : null;
  const falta = recebidoEm ? Math.max(0, Math.ceil((recebidoEm + intervaloMs - agora) / 1000)) : null;
  const vivo = ha != null && ha < 180;
  const haTexto = ha == null ? "" : ha < 120 ? ` (há ${ha} s)` : ` (há ${Math.floor(ha / 60)} min)`;

  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--pp-text-muted)]" data-testid="monitor-atualizado">
      <span className={`inline-flex items-center gap-1 font-semibold ${vivo ? "text-[var(--pp-success)]" : "text-[#8A5300]"}`}>
        <span className={`h-2 w-2 rounded-full ${vivo ? "animate-pulse bg-[var(--pp-success)]" : "bg-[#E59A0B]"}`} aria-hidden="true" />
        {vivo ? "Ao vivo" : "Atrasado"}
      </span>
      <span>Último minuto lido: <strong className="font-semibold text-[#012E46]">{horaMinuto(ultimaLeitura)}</strong>{haTexto}</span>
      {falta != null && <span>· próxima em {falta} s</span>}
    </span>
  );
}
