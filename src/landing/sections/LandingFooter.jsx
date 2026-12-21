import { Mail, MessageCircle, Share2 } from "lucide-react";
import { LINK_EM_NOVA_ABA } from "../atributosDeLink.js";
import { Wordmark } from "../ui.jsx";
import { goTo } from "../utils.js";
import { FOOTER, NOME_SISTEMA } from "../content.js";
import { linkWhatsappConsultor } from "../../config/contato.js";

const ROTULO_DE_ENTRADA = "Entrar no sistema";
const CLASSES_DO_LINK = "text-sm text-white/55 transition hover:text-white";
const CLASSES_DA_FAIXA_DE_REDES = "flex items-center gap-3 text-white/50";
const CLASSES_DO_LINK_DO_WHATSAPP = "rounded-full p-2 transition hover:bg-white/10 hover:text-[#F38525]";
const TAMANHO_DO_ICONE = "h-4 w-4";
const CLASSES_DO_BLOCO_DA_MARCA = "lg:col-span-1";
const CLASSES_DA_BASE_DO_RODAPE =
  "mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row";
const CLASSES_DO_BLOCO_DE_DIREITOS = "flex flex-col items-center gap-2 text-center sm:items-end sm:text-right";
const CLASSES_DOS_DIREITOS = "text-xs text-white/40";
const CLASSES_DA_GRADE_DE_COLUNAS = "grid gap-10 md:grid-cols-2 lg:grid-cols-5";
const CLASSES_DA_FAIXA_ESCURA = "bg-[#0F0C0A] text-white";

// Ícones apagados de canais que ainda não existem.
const CANAIS_FUTUROS = [
  { titulo: "Redes sociais em breve", Icone: Share2 },
  { titulo: "E-mail em breve", Icone: Mail },
];

// Um item pode ser o suporte pelo WhatsApp, um endereço fixo ou uma seção da página.
function ItemDoRodape({ label, id, href, whatsapp }) {
  if (whatsapp) {
    const linkDoSuporte = linkWhatsappConsultor(`Olá! Preciso de suporte do ${NOME_SISTEMA}.`);
    return <a href={linkDoSuporte} {...LINK_EM_NOVA_ABA} className={CLASSES_DO_LINK}>{label}</a>;
  }
  if (href) return <a href={href} className={CLASSES_DO_LINK}>{label}</a>;

  const rolarAteASecao = () => goTo(id);
  const botaoDeSecao = (
    <button type="button" onClick={rolarAteASecao} className="text-left text-sm text-white/55 transition hover:text-white">
      {label}
    </button>
  );
  return botaoDeSecao;
}

function ColunaDoRodape({ titulo, links }) {
  const itens = links.map((link) => (
    <li key={link.label}>
      <ItemDoRodape {...link} />
    </li>
  ));
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F38525]">{titulo}</p>
      <ul className="mt-4 grid gap-2.5">{itens}</ul>
    </div>
  );
}

function RedesSociais() {
  const iconesApagados = CANAIS_FUTUROS.map(({ titulo, Icone }) => (
    <span key={titulo} className="rounded-full p-2 opacity-40" aria-hidden="true" title={titulo}>
      <Icone className={TAMANHO_DO_ICONE} />
    </span>
  ));
  const linkDoWhatsapp = linkWhatsappConsultor(`Olá! Tenho interesse no ${NOME_SISTEMA}.`);
  return (
    <div className={CLASSES_DA_FAIXA_DE_REDES}>
      <a href={linkDoWhatsapp} {...LINK_EM_NOVA_ABA} aria-label="WhatsApp" className={CLASSES_DO_LINK_DO_WHATSAPP}>
        <MessageCircle className={TAMANHO_DO_ICONE} />
      </a>
      {iconesApagados}
    </div>
  );
}

function ApresentacaoDoRodape() {
  return (
    <div className={CLASSES_DO_BLOCO_DA_MARCA}>
      <Wordmark escuro={true} />
      <p className="mt-4 max-w-xs text-sm leading-6 text-white/55">{FOOTER.tagline}</p>
    </div>
  );
}

function FimDoRodape({ onEntrar }) {
  const anoAtual = new Date().getFullYear();
  const botaoEntrar = onEntrar ? (
    <button type="button" onClick={onEntrar} className="text-sm font-semibold text-white/70 transition hover:text-[#F38525]">
      {ROTULO_DE_ENTRADA}
    </button>
  ) : null;
  return (
    <div className={CLASSES_DA_BASE_DO_RODAPE}>
      <RedesSociais />

      <div className={CLASSES_DO_BLOCO_DE_DIREITOS}>
        {botaoEntrar}
        <p className={CLASSES_DOS_DIREITOS}>
          © {anoAtual} {NOME_SISTEMA}. Todos os direitos reservados.
        </p>
      </div>
    </div>
  );
}

// Grade com a marca e, ao lado, uma coluna de links para cada grupo.
function ColunasDoRodape() {
  const colunas = FOOTER.colunas.map((coluna) => <ColunaDoRodape key={coluna.titulo} {...coluna} />);
  return (
    <div className={CLASSES_DA_GRADE_DE_COLUNAS}>
      <ApresentacaoDoRodape />
      {colunas}
    </div>
  );
}

function MoldeDoRodape({ children }) {
  const rodape = (
    <footer className={CLASSES_DA_FAIXA_ESCURA}>
      <div className="mx-auto max-w-7xl px-5 py-14 lg:px-8">{children}</div>
    </footer>
  );
  return rodape;
}

const LandingFooter = ({ onEntrar }) => (
  <MoldeDoRodape>
    <ColunasDoRodape />
    <FimDoRodape onEntrar={onEntrar} />
  </MoldeDoRodape>
);

export default LandingFooter;
