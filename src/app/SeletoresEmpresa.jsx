import { Check } from "lucide-react";
import { useState } from "react";
import { IconEmpresa, IconBusca } from "../components/PrimeIcons";
import {
  OPCAO_PETROLEO_LIVRE,
  OPCAO_PETROLEO_MARCADA,
  SELETOR_EMPRESA_ABERTO,
  SELETOR_EMPRESA_BASE,
  SELETOR_EMPRESA_FECHADO,
  SELETOR_EMPRESA_ICONE,
  SELETOR_EMPRESA_LISTA,
  SELETOR_EMPRESA_OPCAO_BASE,
  SETA_SELETOR_BASE,
} from "../lib/estilosAdmin.js";

// Seletores de "Empresa em foco" do super admin. O primeiro vive sobre o menu
// lateral petróleo (tons de branco translúcido); o segundo aparece na tela
// clara de aviso e usa a paleta petróleo no lugar do <select> nativo.

export const CAMPO_MENU = "flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-2 py-1.5 text-left transition duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";
export const CAMPO_MENU_ICONE = "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white/80 transition-colors group-hover:text-white";

export function Globo({ className = "h-4 w-4" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.8 5.7 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.7-3.8-9S9.5 5.5 12 3Z" />
    </svg>
  );
}

function SetaParaBaixo({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

const estiloItemMenu = (marcado) =>
  "group flex w-full items-center gap-2 rounded-lg border-l-2 px-2 py-1.5 text-left text-[12.5px] font-normal tracking-[0.01em] transition duration-150 "
  + (marcado
    ? "border-l-white/80 bg-white/[0.11] text-white"
    : "border-l-transparent text-white/75 hover:bg-white/[0.06] hover:text-white");

const estiloAvatarMenu = (marcado) =>
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 "
  + (marcado
    ? "border-white/20 bg-white/[0.08] text-white"
    : "border-white/10 bg-white/[0.04] text-white/65 group-hover:text-white");

function BuscaEmpresaMenu({ texto, aoDigitar }) {
  return (
    <div className="border-b border-white/[0.08] p-1.5">
      <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.04] px-2 py-1 transition focus-within:border-white/30">
        <span className="shrink-0 text-white/60"><IconBusca /></span>
        <input aria-label="Buscar empresa"
          autoFocus
          value={texto}
          onChange={(e) => aoDigitar(e.target.value)}
          placeholder="Buscar empresa..."
          className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/40"
        />
      </div>
    </div>
  );
}

function OpcaoMenuEmpresa({ marcada, aoEscolher, icone, children }) {
  return (
    <button onClick={aoEscolher} className={estiloItemMenu(marcada)} role="option" aria-selected={marcada}>
      <span className={estiloAvatarMenu(marcada)}>{icone}</span>
      {children}
      {marcada && <Check className="h-3.5 w-3.5 shrink-0 text-white" aria-hidden="true" />}
    </button>
  );
}

export function CompanySelector({ lojas = [], valor, onChange }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");

  const empresaAtual = lojas.find((l) => l.id === valor) || null;
  const termo = busca.trim().toLowerCase();
  const visiveis = termo
    ? lojas.filter((l) => `${l.nome} ${l.prefixo}`.toLowerCase().includes(termo))
    : lojas;

  function escolher(id) {
    onChange(id);
    setAberto(false);
    setBusca("");
  }

  const estadoBotao = aberto
    ? "border-white/20 bg-white/[0.11]"
    : "border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08]";

  return (
    <div className="relative" style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif" }}>
      <button
        onClick={() => setAberto((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        className={`group ${CAMPO_MENU} ${estadoBotao}`}
      >
        <span className={CAMPO_MENU_ICONE}>{empresaAtual ? <IconEmpresa /> : <Globo />}</span>
        <div className="min-w-0 flex-1">
          <p className="pp-cabe text-sm font-medium leading-tight text-white">{empresaAtual ? empresaAtual.nome : "Visão geral"}</p>
          <p className="pp-cabe text-xs font-normal leading-tight text-white/55">{empresaAtual ? `Comandas: ${empresaAtual.prefixo}` : "Todas as empresas"}</p>
        </div>
        <SetaParaBaixo className={`h-3 w-3 shrink-0 text-white/75 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} />
      </button>

      {aberto && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAberto(false)} />
          <div role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-white/[0.10] bg-[#012E46]">
            {lojas.length > 6 && <BuscaEmpresaMenu texto={busca} aoDigitar={setBusca} />}
            <div className="scrollbar-none max-h-56 space-y-0.5 overflow-y-auto p-1">
              <OpcaoMenuEmpresa marcada={valor == null} aoEscolher={() => escolher(null)} icone={<Globo />}>
                <span className="flex-1 pp-cabe">Visão geral (todas)</span>
              </OpcaoMenuEmpresa>
              {visiveis.map((l) => (
                <OpcaoMenuEmpresa key={l.id} marcada={valor === l.id} aoEscolher={() => escolher(l.id)} icone={<IconEmpresa />}>
                  <span className="min-w-0 flex-1">
                    <span className="block pp-cabe">{l.nome}</span>
                    <span className="block pp-cabe text-xs text-white/55">
                      {l.prefixo}
                      {l.active === false ? " • inativa" : ""}
                    </span>
                  </span>
                </OpcaoMenuEmpresa>
              ))}
              {visiveis.length === 0 && <p className="px-2 py-3 text-center text-xs text-white/60">Nenhuma empresa.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function SelectEmpresaFoco({ lojas = [], valor, onChange }) {
  const [aberta, setAberta] = useState(false);
  const escolhida = lojas.find((l) => String(l.id) === String(valor)) || null;

  function selecionar(id) {
    onChange(id);
    setAberta(false);
  }

  const classeTexto = escolhida
    ? "font-semibold text-[var(--pp-text)]"
    : "text-[var(--pp-text-muted)]";

  return (
    <div className="relative mt-4">
      <button
        type="button"
        onClick={() => setAberta((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={aberta}
        className={`${SELETOR_EMPRESA_BASE} ${aberta ? SELETOR_EMPRESA_ABERTO : SELETOR_EMPRESA_FECHADO}`}
      >
        <span className={SELETOR_EMPRESA_ICONE}><IconEmpresa /></span>
        <span className={`min-w-0 flex-1 pp-cabe text-sm ${classeTexto}`}>
          {escolhida ? `${escolhida.nome} (${escolhida.prefixo})` : "Selecione a empresa…"}
        </span>
        <SetaParaBaixo className={`${SETA_SELETOR_BASE} ${aberta ? "rotate-180" : ""}`} />
      </button>
      {aberta && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAberta(false)} />
          <div role="listbox" className={SELETOR_EMPRESA_LISTA}>
            {lojas.map((l) => {
              const marcada = String(l.id) === String(valor);
              return (
                <button
                  key={l.id}
                  type="button"
                  role="option"
                  aria-selected={marcada}
                  onClick={() => selecionar(l.id)}
                  className={`${SELETOR_EMPRESA_OPCAO_BASE} ${marcada ? OPCAO_PETROLEO_MARCADA : OPCAO_PETROLEO_LIVRE}`}
                >
                  <span className="min-w-0 flex-1 pp-cabe">
                    {l.nome} <span className={marcada ? "text-white/70" : "text-[var(--pp-text-muted)]"}>({l.prefixo})</span>
                  </span>
                  {marcada && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
            {lojas.length === 0 && <p className="px-3 py-3 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma empresa.</p>}
          </div>
        </>
      )}
    </div>
  );
}
