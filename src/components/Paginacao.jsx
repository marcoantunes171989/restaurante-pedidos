// Paginação reutilizável (10 itens por página por padrão).
// tema="claro": variante clara (paleta do Dashboard/Relatórios) — opcional,
// não usada pelos chamadores antigos (permanecem no visual escuro de sempre).
// porPaginaOpcoes + onMudarPorPagina (opcionais): exibe um seletor de
// quantidade por página; quando presentes, o resumo "Mostrando X–Y de Z"
// nunca é ocultado, mesmo com 1 página só.
export default function Paginacao({ pagina, totalPaginas, total, porPagina = 10, onMudar, rotulo = "item(ns)", tema = "escuro", porPaginaOpcoes = null, onMudarPorPagina = null, mostrarExtremos = false }) {
  const temSeletor = !!porPaginaOpcoes && !!onMudarPorPagina;
  if (total <= porPagina && !temSeletor) return null; // cabe em 1 página e sem seletor → não exibe
  const inicio = total ? (pagina - 1) * porPagina + 1 : 0;
  const fim = Math.min(pagina * porPagina, total);
  // Janela de páginas: atual ±2, sempre com 1 e última
  const nums = [];
  const add = (n) => { if (n >= 1 && n <= totalPaginas && !nums.includes(n)) nums.push(n); };
  add(1);
  for (let i = pagina - 2; i <= pagina + 2; i++) add(i);
  add(totalPaginas);
  nums.sort((a, b) => a - b);
  const claro = tema === "claro";
  const txt = claro ? "text-[var(--pp-text-muted)]" : "text-slate-400";
  const forte = claro ? "text-[var(--pp-text)]" : "text-white";
  const borda = claro ? "border-[var(--pp-border)]" : "border-white/10";
  const btnCls = claro ? "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]" : "border border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/10";
  const selectCls = claro ? "border border-[var(--pp-border)] bg-white text-[var(--pp-text)] focus:border-[#012E46]" : "border border-white/10 bg-slate-950/70 text-white focus:border-gold-400/60";
  const ativoCls = claro ? "bg-[#012E46] text-white" : "bg-blue-500 text-white";
  const btn = "min-w-9 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-30 disabled:cursor-not-allowed";

  return (
    <div className={`mt-4 flex flex-col items-center justify-between gap-3 border-t ${borda} pt-4 sm:flex-row`}>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <p className={`text-xs ${txt}`}>
          {total > 0
            ? <>Mostrando <b className={forte}>{inicio}–{fim}</b> de <b className={forte}>{total}</b> {rotulo} · página {pagina}/{totalPaginas}</>
            : `Nenhum ${rotulo} encontrado.`}
        </p>
        {temSeletor && (
          <label className={`flex items-center gap-1.5 text-xs ${txt}`}>
            Por página:
            <select value={porPagina} onChange={(e) => onMudarPorPagina(Number(e.target.value))} className={`rounded-lg ${selectCls} px-2 py-1 text-xs outline-none`}>
              {porPaginaOpcoes.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      {totalPaginas > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1">
          {mostrarExtremos && (
            <button disabled={pagina <= 1} onClick={() => onMudar(1)}
              className={`${btn} ${btnCls}`}>« Primeira</button>
          )}
          <button disabled={pagina <= 1} onClick={() => onMudar(pagina - 1)}
            className={`${btn} ${btnCls}`}>‹ Anterior</button>
          {nums.map((n, i) => {
            const gap = i > 0 && n - nums[i - 1] > 1;
            return (
              <span key={n} className="flex items-center gap-1">
                {gap && <span className={`px-1 ${claro ? "text-slate-400" : "text-slate-600"}`}>…</span>}
                <button onClick={() => onMudar(n)}
                  className={`${btn} ${n === pagina ? ativoCls : btnCls}`}>{n}</button>
              </span>
            );
          })}
          <button disabled={pagina >= totalPaginas} onClick={() => onMudar(pagina + 1)}
            className={`${btn} ${btnCls}`}>Próxima ›</button>
          {mostrarExtremos && (
            <button disabled={pagina >= totalPaginas} onClick={() => onMudar(totalPaginas)}
              className={`${btn} ${btnCls}`}>Última »</button>
          )}
        </div>
      )}
    </div>
  );
}
