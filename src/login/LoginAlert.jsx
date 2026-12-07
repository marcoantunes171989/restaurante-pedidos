import { AlertCircle, CheckCircle2, Lock } from "lucide-react";

// ════════════════════════════════════════════════════════════
//  Alerta do formulário de login (Layout A · Premium Clara), no topo dos
//  campos. Três tons: erro (credenciais, bloqueio), sessão encerrada
//  (neutro, com cadeado) e sucesso. Sem mensagem, fica só como região
//  aria-live oculta — não ocupa espaço na tela.
// ════════════════════════════════════════════════════════════
export default function LoginAlert({ id, message }) {
  const texto = message?.text || "";
  const ativo = !!texto;
  const erro = message?.type === "error";
  const sessao = /sess[aã]o/i.test(texto);

  if (!ativo) return <div id={id} role="alert" aria-live="polite" className="sr-only" />;

  const tom = sessao
    ? { caixa: "border-[#D9DEE5] bg-[#F2F5F8]", texto: "text-[#012E46]", Icone: Lock, titulo: "Sessão encerrada por segurança" }
    : erro
      ? { caixa: "border-[var(--login-error)]/20 bg-[#FFF7F3]", texto: "text-[var(--login-error)]", Icone: AlertCircle, titulo: "" }
      : { caixa: "border-[#2F9E52]/25 bg-[rgba(47,158,82,0.08)]", texto: "text-[#1F7A3D]", Icone: CheckCircle2, titulo: "" };
  const { Icone } = tom;

  return (
    <div id={id} role="alert" aria-live="polite" className={`pp-anim-up mb-5 flex items-start gap-3 rounded-[14px] border p-3.5 ${tom.caixa}`}>
      <Icone className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${tom.texto}`} aria-hidden="true" />
      <div className="min-w-0 text-[13.5px] leading-5">
        {tom.titulo && <p className={`font-semibold ${tom.texto}`}>{tom.titulo}</p>}
        <p className={tom.titulo ? "text-[#5B6B7C]" : `font-medium ${tom.texto}`}>{texto}</p>
      </div>
    </div>
  );
}
