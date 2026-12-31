import { AlertCircle, CheckCircle2, Lock } from "lucide-react";

const TOM_SESSAO = { classe: "", Icone: Lock, titulo: "Sessão encerrada por segurança" };
const TOM_ERRO = { classe: "lg-ruim", Icone: AlertCircle };
const TOM_SUCESSO = { classe: "lg-bom", Icone: CheckCircle2 };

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
export default function LoginAlert({ id, message }) {
  const texto = message?.text || "";
  if (!texto) return <div id={id} role="alert" aria-live="polite" className="sr-only" />;

  const { classe, Icone, titulo } = escolherTom(texto, message?.type);
  return (
    <div id={id} role="alert" aria-live="polite" className={`pp-anim-up lg-aviso ${classe}`}>
      <Icone size={18} aria-hidden="true" />
      <p>{titulo && <b>{titulo}</b>}{texto}</p>
    </div>
  );
}
