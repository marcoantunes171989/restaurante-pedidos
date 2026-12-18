import { AlertCircle, CheckCircle2, Lock } from "lucide-react";

// Aparência de cada tipo de alerta: caixa, cor do texto, ícone e título.
const TOM_SESSAO = {
  caixa: "border-[#D9DEE5] bg-[#F2F5F8]",
  texto: "text-[#012E46]",
  Icone: Lock,
  titulo: "Sessão encerrada por segurança",
};
const TOM_ERRO = {
  caixa: "border-[var(--login-error)]/20 bg-[#FFF7F3]",
  texto: "text-[var(--login-error)]",
  Icone: AlertCircle,
  titulo: "",
};
const TOM_SUCESSO = {
  caixa: "border-[#2F9E52]/25 bg-[rgba(47,158,82,0.08)]",
  texto: "text-[#1F7A3D]",
  Icone: CheckCircle2,
  titulo: "",
};

// A mensagem que fala de "sessão" ganha o tom neutro, mesmo sendo um erro.
const FALA_DE_SESSAO = /sess[aã]o/i;

function escolherTom(texto, tipo) {
  if (FALA_DE_SESSAO.test(texto)) return TOM_SESSAO;
  return tipo === "error" ? TOM_ERRO : TOM_SUCESSO;
}

// ────────────────────────────────────────────────────────────
//  Alerta no topo do formulário de login. Sem mensagem, vira só uma região
//  aria-live oculta (leitores de tela), sem ocupar espaço visual.
// ────────────────────────────────────────────────────────────
function LoginAlert({ id, message }) {
  const texto = message?.text || "";
  if (!texto) return <div id={id} role="alert" aria-live="polite" className="sr-only" />;

  const { caixa, texto: corTexto, Icone, titulo } = escolherTom(texto, message?.type);

  return (
    <div id={id} role="alert" aria-live="polite" className={`pp-anim-up mb-5 flex items-start gap-3 rounded-[14px] border p-3.5 ${caixa}`}>
      <Icone className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${corTexto}`} aria-hidden="true" />
      <div className="min-w-0 text-[13.5px] leading-5">
        {titulo && <p className={`font-semibold ${corTexto}`}>{titulo}</p>}
        <p className={titulo ? "text-[#5B6B7C]" : `font-medium ${corTexto}`}>{texto}</p>
      </div>
    </div>
  );
}

export default LoginAlert;
