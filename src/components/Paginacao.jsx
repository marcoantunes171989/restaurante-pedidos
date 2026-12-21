// Paginação reutilizável (10 itens por página por padrão).
//  - tema="claro": variante clara (paleta do Dashboard/Relatórios); os
//    chamadores antigos continuam no visual escuro.
//  - porPaginaOpcoes + onMudarPorPagina (opcionais): exibem um seletor de
//    quantidade por página; com eles o resumo "Mostrando X–Y de Z" nunca some,
//    nem com uma página só.
const TEMAS = {
  escuro: {
    texto: "text-slate-400",
    forte: "text-white",
    borda: "border-white/10",
    botao: "border border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/10",
    seletor: "border border-white/10 bg-slate-950/70 text-white focus:border-gold-400/60",
    ativo: "bg-blue-500 text-white",
    reticencias: "text-slate-600",
  },
  claro: {
    texto: "text-[var(--pp-text-muted)]",
    forte: "text-[var(--pp-text)]",
    borda: "border-[var(--pp-border)]",
    botao: "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]",
    seletor: "border border-[var(--pp-border)] bg-white text-[var(--pp-text)] focus:border-[#012E46]",
    ativo: "bg-[#012E46] text-white",
    reticencias: "text-slate-400",
  },
};

const CLASSE_BOTAO_BASE = "min-w-9 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-30 disabled:cursor-not-allowed";
const PAGINAS_AO_REDOR = 2;

// Números a exibir: a atual ± 2, sempre com a primeira e a última, em ordem.
function paginasVisiveis(pagina, totalPaginas) {
  const numeros = new Set();
  const incluir = (n) => { if (n >= 1 && n <= totalPaginas) numeros.add(n); };
  incluir(1);
  for (let n = pagina - PAGINAS_AO_REDOR; n <= pagina + PAGINAS_AO_REDOR; n++) incluir(n);
  incluir(totalPaginas);
  return [...numeros].sort((a, b) => a - b);
}

export default function Paginacao({
  pagina, totalPaginas, total, porPagina = 10, onMudar, rotulo = "item(ns)", tema = "escuro",
  porPaginaOpcoes = null, onMudarPorPagina = null, mostrarExtremos = false,
}) {
  const temSeletor = !!porPaginaOpcoes && !!onMudarPorPagina;
  if (total <= porPagina && !temSeletor) return null; // cabe em 1 página e sem seletor: não exibe

  const inicio = total ? (pagina - 1) * porPagina + 1 : 0;
  const fim = Math.min(pagina * porPagina, total);
  const numeros = paginasVisiveis(pagina, totalPaginas);
  const cores = TEMAS[tema === "claro" ? "claro" : "escuro"];
  const botao = `${CLASSE_BOTAO_BASE} ${cores.botao}`;
  const classeDoContainer = `mt-4 flex flex-col items-center justify-between gap-3 border-t ${cores.borda} pt-4 sm:flex-row`;

  return (
    <div className={classeDoContainer}>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <p className={`text-xs ${cores.texto}`}>
          {total > 0
            ? <>Mostrando <b className={cores.forte}>{inicio}–{fim}</b> de <b className={cores.forte}>{total}</b> {rotulo} · página {pagina}/{totalPaginas}</>
            : `Nenhum ${rotulo} encontrado.`}
        </p>
        {temSeletor && (
          <label className={`flex items-center gap-1.5 text-xs ${cores.texto}`}>
            Por página:
            <select value={porPagina} onChange={(e) => onMudarPorPagina(Number(e.target.value))} className={`rounded-lg ${cores.seletor} px-2 py-1 text-xs outline-none`}>
              {porPaginaOpcoes.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      {totalPaginas > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1">
          {mostrarExtremos && <button disabled={pagina <= 1} onClick={() => onMudar(1)} className={botao}>« Primeira</button>}
          <button disabled={pagina <= 1} onClick={() => onMudar(pagina - 1)} className={botao}>‹ Anterior</button>
          {numeros.map((n, i) => {
            const haSalto = i > 0 && n - numeros[i - 1] > 1;
            return (
              <span key={n} className="flex items-center gap-1">
                {haSalto && <span className={`px-1 ${cores.reticencias}`}>…</span>}
                <button onClick={() => onMudar(n)} className={`${CLASSE_BOTAO_BASE} ${n === pagina ? cores.ativo : cores.botao}`}>{n}</button>
              </span>
            );
          })}
          <button disabled={pagina >= totalPaginas} onClick={() => onMudar(pagina + 1)} className={botao}>Próxima ›</button>
          {mostrarExtremos && <button disabled={pagina >= totalPaginas} onClick={() => onMudar(totalPaginas)} className={botao}>Última »</button>}
        </div>
      )}
    </div>
  );
}
