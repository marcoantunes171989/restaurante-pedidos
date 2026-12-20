import { MessageCircle, Share2, Mail } from "lucide-react";
import { Wordmark } from "../ui.jsx";
import { goTo } from "../utils.js";
import { FOOTER, NOME_SISTEMA } from "../content.js";
import { linkWhatsappConsultor } from "../../config/contato.js";

const CLASSE_LINK = "text-sm text-white/55 transition hover:text-white";

const REDES_EM_BREVE = [
  { titulo: "Redes sociais em breve", Icone: Share2 },
  { titulo: "E-mail em breve", Icone: Mail },
];

// Três tipos de item: suporte pelo WhatsApp, endereço fixo ou seção da página.
function ItemDoRodape({ label, id, href, whatsapp }) {
  if (whatsapp) {
    const suporte = linkWhatsappConsultor(`Olá! Preciso de suporte do ${NOME_SISTEMA}.`);
    return (
      <a href={suporte} target="_blank" rel="noopener noreferrer" className={CLASSE_LINK}>
        {label}
      </a>
    );
  }
  if (href) {
    return (
      <a href={href} className={CLASSE_LINK}>
        {label}
      </a>
    );
  }
  return (
    <button type="button" onClick={() => goTo(id)} className="text-left text-sm text-white/55 transition hover:text-white">
      {label}
    </button>
  );
}

function ColunaDoRodape({ titulo, links }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F38525]">{titulo}</p>
      <ul className="mt-4 grid gap-2.5">
        {links.map((link) => (
          <li key={link.label}>
            <ItemDoRodape {...link} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function RedesSociais() {
  return (
    <div className="flex items-center gap-3 text-white/50">
      <a
        href={linkWhatsappConsultor(`Olá! Tenho interesse no ${NOME_SISTEMA}.`)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="WhatsApp"
        className="rounded-full p-2 transition hover:bg-white/10 hover:text-[#F38525]"
      >
        <MessageCircle className="h-4 w-4" />
      </a>
      {REDES_EM_BREVE.map(({ titulo, Icone }) => (
        <span key={titulo} className="rounded-full p-2 opacity-40" aria-hidden="true" title={titulo}>
          <Icone className="h-4 w-4" />
        </span>
      ))}
    </div>
  );
}

function ApresentacaoDoRodape() {
  return (
    <div className="lg:col-span-1">
      <Wordmark escuro />
      <p className="mt-4 max-w-xs text-sm leading-6 text-white/55">{FOOTER.tagline}</p>
    </div>
  );
}

function FimDoRodape({ onEntrar }) {
  const ano = new Date().getFullYear();
  return (
    <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row">
      <RedesSociais />

      <div className="flex flex-col items-center gap-2 text-center sm:items-end sm:text-right">
        {onEntrar && (
          <button type="button" onClick={onEntrar} className="text-sm font-semibold text-white/70 transition hover:text-[#F38525]">
            Entrar no sistema
          </button>
        )}
        <p className="text-xs text-white/40">
          © {ano} {NOME_SISTEMA}. Todos os direitos reservados.
        </p>
      </div>
    </div>
  );
}

// Grade com a apresentação da marca e uma coluna de links por grupo.
function ColunasDoRodape() {
  return (
    <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-5">
      <ApresentacaoDoRodape />
      {FOOTER.colunas.map((coluna) => (
        <ColunaDoRodape key={coluna.titulo} {...coluna} />
      ))}
    </div>
  );
}

function MoldeDoRodape({ children }) {
  return (
    <footer className="bg-[#0F0C0A] text-white">
      <div className="mx-auto max-w-7xl px-5 py-14 lg:px-8">{children}</div>
    </footer>
  );
}

export default function LandingFooter({ onEntrar }) {
  return (
    <MoldeDoRodape>
      <ColunasDoRodape />
      <FimDoRodape onEntrar={onEntrar} />
    </MoldeDoRodape>
  );
}
