import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

// Seletores de "Empresa em foco" do administrador geral. O primeiro fica no topo do
// painel; o segundo aparece na tela de aviso, no lugar do <select> nativo.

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

function OpcaoDeEmpresa({ marcada, aoEscolher, icone, nome, apoio }) {
  return (
    <button type="button" onClick={aoEscolher} role="option" aria-selected={marcada}
      className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14px] transition-colors ${marcada ? "bg-[#EDF2F4] font-semibold" : "hover:bg-[#F4F7F8]"}`}>
      <span className="shrink-0" aria-hidden="true">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block pp-cabe">{nome}</span>
        {apoio && <span className="block pp-cabe text-[12px] font-normal text-[var(--pp-text-muted)]">{apoio}</span>}
      </span>
      {marcada && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
    </button>
  );
}

// `marca`: o logo no lugar do ícone (topo do celular).
export function CompanySelector({ lojas = [], valor, onChange, marca = null }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const raizRef = useRef(null);
  const botaoRef = useRef(null);
  useEffect(() => {
    if (!aberto) return undefined;
    const aoClicarFora = (e) => { if (!raizRef.current?.contains(e.target)) setAberto(false); };
    const aoTeclar = (e) => { if (e.key === "Escape") { setAberto(false); botaoRef.current?.focus(); } };
    document.addEventListener("pointerdown", aoClicarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => { document.removeEventListener("pointerdown", aoClicarFora); document.removeEventListener("keydown", aoTeclar); };
  }, [aberto]);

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

  return (
    <div ref={raizRef} className="relative min-w-0">
      <button ref={botaoRef} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="listbox" aria-expanded={aberto} data-testid="empresa-em-foco"
        aria-label={`Empresa em foco: ${empresaAtual ? empresaAtual.nome : "todas as empresas"}. Trocar`}
        className="pp-topo-empresa flex min-h-11 max-w-full items-center gap-2.5 rounded-xl px-2 text-left text-[14px] font-semibold sm:max-w-[280px]">
        {marca || <span className="shrink-0" aria-hidden="true">{empresaAtual ? <IconEmpresa /> : <Globo />}</span>}
        <span className="min-w-0 pp-cabe leading-tight">{empresaAtual ? empresaAtual.nome : "Todas as empresas"}</span>
        <SetaParaBaixo className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} />
      </button>

      {aberto && (
        <div className="absolute left-0 top-full z-[90] mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white text-[#012E46] shadow-lg sm:left-auto sm:right-0">
          {lojas.length > 6 && (
            <label className="flex items-center gap-2 border-b border-[#EEF2F4] px-4 py-2">
              <span className="shrink-0" aria-hidden="true"><IconBusca /></span>
              <input aria-label="Buscar empresa" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa..."
                className="min-h-10 w-full bg-transparent text-[14px] text-[var(--pp-text)] outline-none" />
            </label>
          )}
          <div role="listbox" aria-label="Empresa em foco" className="max-h-[min(24rem,60dvh)] space-y-0.5 overflow-y-auto overscroll-contain p-1.5">
            <OpcaoDeEmpresa marcada={valor == null} aoEscolher={() => escolher(null)} icone={<Globo />} nome="Todas as empresas" />
            {visiveis.map((l) => (
              <OpcaoDeEmpresa key={l.id} marcada={valor === l.id} aoEscolher={() => escolher(l.id)} icone={<IconEmpresa />}
                nome={l.nome} apoio={`Comandas: ${l.prefixo}${l.active === false ? " • inativa" : ""}`} />
            ))}
            {visiveis.length === 0 && <p className="px-3 py-3 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma empresa.</p>}
          </div>
        </div>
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
