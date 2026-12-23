import { ChevronRight, Fingerprint, Loader2, ScanFace } from "lucide-react";

/**
 * Opção de biometria da etapa 2 do login. Só apresentação: quem decide o
 * estado (ativa ou a ativar) e o que o toque faz é o LoginForm.
 */
export default function BiometriaOpcao({ ativa, confirmando, desabilitada, aviso, onClick }) {
  const titulo = ativa ? "Entrar com biometria" : "Ativar biometria";
  const apoio = confirmando
    ? "Confirme no aparelho…"
    : ativa ? "Toque e use a digital ou o rosto" : "Entre com a digital ou o rosto na próxima vez";

  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        disabled={desabilitada}
        data-testid="login-biometria"
        className={`flex min-h-[64px] w-full items-center gap-3.5 rounded-[16px] border-[1.5px] bg-white px-3.5 py-2.5 text-left transition hover:border-[#012E46]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46] disabled:cursor-not-allowed disabled:opacity-60 ${ativa ? "border-[#012E46]/35" : "border-[#D9DEE5]"}`}
      >
        <span
          aria-hidden="true"
          className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-[12px] px-2.5"
          style={ativa ? { backgroundColor: "#012E46", color: "#FFFFFF" } : { backgroundColor: "#F0F2F5", color: "#012E46" }}
        >
          {confirmando ? <Loader2 className="h-5 w-5 animate-spin" /> : (
            <>
              <Fingerprint className="h-5 w-5" />
              <ScanFace className="h-5 w-5" />
            </>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-[#012E46]">{titulo}</span>
          <span className="mt-0.5 block text-[12px] leading-4 text-[#6B7A8B]">{apoio}</span>
        </span>
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[#8A97A6]" />
      </button>
      {aviso && (
        <p role="status" className="mt-2 rounded-[12px] border border-[#E8EBF0] bg-[#F7F8FA] p-3 text-[12px] leading-5 text-[#3D4B5A]">
          {aviso}
        </p>
      )}
    </div>
  );
}
