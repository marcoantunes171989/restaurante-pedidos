import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { confirmar } from "../lib/confirmar.js";
import { useVersaoApp } from "../lib/useVersaoApp.js";
import { useHaAvisoProprio } from "../lib/atualizacaoAutomatica.js";
import { forcarAtualizacaoApp, atualizacaoConcluida, esquecerAtualizacao } from "../lib/versaoApp.js";

/**
 * Faixa do CAIXA: há versão nova. Mostra se vai atualizar sozinho (contagem) ou se espera a venda terminar.
 * `auto` vem de useAtualizacaoAutomatica.
 */
export function AvisoVersaoNovaCaixa({ rodando, publicada, auto, emAndamento }) {
  const contando = auto.estado === "contagem";
  const atualizar = async () => {
    if (emAndamento && (await confirmar({ titulo: "Venda em andamento", mensagem: "Há uma venda em andamento nesta tela. Atualizar agora pode perder o que ainda não foi finalizado. Atualizar mesmo assim?", confirmar: "Atualizar mesmo assim" })) === null) return;
    auto.atualizarAgora();
  };
  let texto;
  if (contando) texto = `Versão nova do sistema: o caixa vai se atualizar em ${auto.segundos} s. Toque na tela para adiar.`;
  else if (auto.suspensa) texto = "Há uma versão nova do sistema, mas a atualização automática não concluiu. Toque em Atualizar agora.";
  else if (emAndamento) texto = "Saiu uma versão nova do sistema. O caixa se atualiza sozinho assim que terminar a venda em andamento.";
  else texto = "Saiu uma versão nova do sistema. O caixa se atualiza sozinho em instantes, se ninguém estiver usando.";
  return (
    <div role="alert" aria-live="polite" data-testid="aviso-versao-desatualizada" data-estado={auto.estado}
      className={`flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-3 py-2 text-[13px] font-semibold ${contando ? "border-[#012E46] bg-[#012E46] text-white" : "border-[#F8D9A8] bg-[#FEF3E2] text-[#8A5200]"}`}>
      <span data-testid="aviso-versao-texto">{texto}</span>
      <button type="button" onClick={atualizar} data-testid="aviso-versao-atualizar"
        className={`min-h-9 rounded-lg px-3 py-1 text-[12px] font-semibold ${contando ? "bg-white text-[#012E46]" : "bg-[#012E46] text-white"}`}>
        Atualizar agora
      </button>
      <span className={`text-[11px] font-medium ${contando ? "text-white/80" : ""}`}>versão {rodando} → {publicada}</span>
    </div>
  );
}

const ADIAR_MS = 10 * 60 * 1000;

/**
 * Aviso GERAL (todas as telas do sistema, inclusive celular/PWA): há versão nova → cartão discreto
 * com "Atualizar". Nunca recarrega sozinho aqui (pode haver formulário preenchido); o caixa, que sabe
 * quando não há venda em andamento, usa o próprio aviso com atualização automática.
 */
export default function AvisoVersaoNova({ intervaloMs } = {}) {
  const { rodando, publicada, desatualizada } = useVersaoApp(intervaloMs ? { intervaloMs } : undefined);
  const haAvisoProprio = useHaAvisoProprio();
  const [adiadoAte, setAdiadoAte] = useState(0);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!adiadoAte) return undefined;
    const t = setTimeout(() => setAgora(Date.now()), Math.max(0, adiadoAte - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [adiadoAte]);
  if (!desatualizada || haAvisoProprio || agora < adiadoAte) return null;
  return (
    <div role="alert" aria-live="polite" data-testid="aviso-versao-geral" title={`Versão ${rodando} → ${publicada}`}
      className="fixed inset-x-0 z-[2147483000] mx-auto flex w-[calc(100%-24px)] max-w-md items-center gap-3 rounded-2xl border border-[var(--pp-border,#E5E7EB)] bg-white px-4 py-3 shadow-[0_8px_24px_rgba(1,46,70,0.18)]"
      style={{ bottom: "calc(12px + env(safe-area-inset-bottom))" }}>
      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#F38525]" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold text-[#012E46]">Versão nova do sistema</p>
        <p className="text-[14px] text-[#475569]">Atualize para receber as últimas correções.</p>
      </div>
      <button type="button" onClick={() => { const t = Date.now(); setAgora(t); setAdiadoAte(t + ADIAR_MS); }}
        className="min-h-11 shrink-0 rounded-xl px-3 text-[14px] font-semibold text-[#475569]">Depois</button>
      <button type="button" onClick={forcarAtualizacaoApp} data-testid="aviso-versao-geral-atualizar"
        className="min-h-11 shrink-0 rounded-xl bg-[#012E46] px-4 text-[14px] font-semibold text-white">Atualizar</button>
    </div>
  );
}

const MOSTRAR_ATUALIZADO_MS = 8000;

/**
 * "Sistema atualizado": aparece por alguns segundos logo depois que a tela recarregou numa versão nova
 * (sozinha ou pelo botão). Sem ele, quem não estava olhando não percebe que o caixa se atualizou.
 */
export function AvisoAtualizado() {
  const [info, setInfo] = useState(() => atualizacaoConcluida());
  useEffect(() => {
    if (!info) return undefined;
    esquecerAtualizacao();
    const t = setTimeout(() => setInfo(null), MOSTRAR_ATUALIZADO_MS);
    return () => clearTimeout(t);
  }, [info]);
  if (!info) return null;
  return (
    <div role="status" aria-live="polite" data-testid="aviso-sistema-atualizado"
      className="pointer-events-none fixed inset-x-0 z-[2147483000] mx-auto flex w-[calc(100%-24px)] max-w-md items-center gap-3 rounded-2xl bg-[#012E46] px-4 py-3 text-white shadow-[0_8px_24px_rgba(1,46,70,0.25)]"
      style={{ top: "calc(12px + env(safe-area-inset-top))" }}>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--pp-success)]" aria-hidden="true"><Check size={14} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">Sistema atualizado</p>
        <p className="text-[12px] text-white/80">Esta tela já está na versão nova ({info.para}).</p>
      </div>
    </div>
  );
}
