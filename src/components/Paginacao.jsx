// Paginação reutilizável (10 itens por página por padrão).
//  - porPaginaOpcoes + onMudarPorPagina (opcionais): exibem um seletor de
//    quantidade por página; com eles o resumo "Mostrando X–Y de Z" nunca some,
//    nem com uma página só.
const CLASSE_BOTAO_BASE = "min-w-9 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed";
const CLASSE_BOTAO = `${CLASSE_BOTAO_BASE} border border-[var(--pp-border)] bg-white text-[#012E46] hover:bg-[rgba(1,46,70,0.04)]`;
const CLASSE_ATUAL = `${CLASSE_BOTAO_BASE} bg-[#012E46] text-white`;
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
  pagina, totalPaginas, total, porPagina = 10, onMudar, rotulo = "item(ns)",
  porPaginaOpcoes = null, onMudarPorPagina = null, mostrarExtremos = false,
}) {
  const temSeletor = !!porPaginaOpcoes && !!onMudarPorPagina;
  if (total <= porPagina && !temSeletor) return null; // cabe em 1 página e sem seletor: não exibe

  const inicio = total ? (pagina - 1) * porPagina + 1 : 0;
  const fim = Math.min(pagina * porPagina, total);
  const numeros = paginasVisiveis(pagina, totalPaginas);

  return (
    <nav aria-label="Paginação" className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-4 sm:flex-row">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <p className="text-xs text-[var(--pp-text-muted)]">
          {total > 0
            ? <>Mostrando <b className="text-[var(--pp-text)]">{inicio}–{fim}</b> de <b className="text-[var(--pp-text)]">{total}</b> {rotulo} · página {pagina}/{totalPaginas}</>
            : `Nenhum ${rotulo} encontrado.`}
        </p>
        {temSeletor && (
          <label className="flex items-center gap-1.5 text-xs text-[var(--pp-text-muted)]">
            Por página:
            <select value={porPagina} onChange={(e) => onMudarPorPagina(Number(e.target.value))} className="rounded-lg border border-[var(--pp-border)] bg-white px-2 py-1 text-xs text-[var(--pp-text)] focus:border-[#012E46]">
              {porPaginaOpcoes.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      {totalPaginas > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1">
          {mostrarExtremos && <button disabled={pagina <= 1} onClick={() => onMudar(1)} type="button" className={CLASSE_BOTAO}>« Primeira</button>}
          <button disabled={pagina <= 1} onClick={() => onMudar(pagina - 1)} type="button" className={CLASSE_BOTAO}>‹ Anterior</button>
          {numeros.map((n, i) => {
            const haSalto = i > 0 && n - numeros[i - 1] > 1;
            return (
              <span key={n} className="flex items-center gap-1">
                {haSalto && <span className="px-1 text-[var(--pp-text-muted)]">…</span>}
                <button type="button" onClick={() => onMudar(n)} aria-current={n === pagina ? "page" : undefined} className={n === pagina ? CLASSE_ATUAL : CLASSE_BOTAO}>{n}</button>
              </span>
            );
          })}
          <button disabled={pagina >= totalPaginas} onClick={() => onMudar(pagina + 1)} type="button" className={CLASSE_BOTAO}>Próxima ›</button>
          {mostrarExtremos && <button disabled={pagina >= totalPaginas} onClick={() => onMudar(totalPaginas)} type="button" className={CLASSE_BOTAO}>Última »</button>}
        </div>
      )}
    </nav>
  );
}
