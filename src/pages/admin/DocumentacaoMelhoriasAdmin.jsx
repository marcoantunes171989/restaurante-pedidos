import { useMemo, useState } from "react";
import { BookOpen, FileText } from "lucide-react";
import { EmptyState, FilterChip, PageHeader } from "../../components/Prime";
import { CARTAO_ADMIN } from "../../lib/estilosAdmin.js";
import {
  MODULOS_DOCUMENTACAO, MODULO_RECENTES, STATUS_MELHORIA, contagemPorModulo, dataBR, dataHoraBR, melhoriasDoModulo, melhoriasRecentes,
} from "../../dados/documentacaoMelhorias";

// ════════════════════════════════════════════════════════════
//  Documentação de melhorias (/admin/documentacao-melhorias) — só administrador.
//  Consulta do que foi pedido e do que foi implementado, com a data em que cada melhoria
//  entrou em produção. Abre em "Recentes"; os demais filtros são os módulos do sistema.
//  O conteúdo vive em src/dados/documentacaoMelhorias (um arquivo por módulo, sem banco).
// ════════════════════════════════════════════════════════════

const TOM_STATUS = {
  ok: "bg-[#5E8C31]/10 text-[#3F6420]",
  hml: "border border-[#F38525]/40 bg-[#F38525]/12 text-[#012E46]",
  andamento: "bg-[#012E46]/[0.07] text-[#012E46]",
  neutro: "border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]",
};
const NOME_DO_MODULO = Object.fromEntries(MODULOS_DOCUMENTACAO.map((m) => [m.id, m.nome]));

function SeloStatus({ status }) {
  const s = STATUS_MELHORIA[status] || STATUS_MELHORIA.pendente;
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TOM_STATUS[s.tom]}`} data-testid="melhoria-status">{s.rotulo}</span>;
}

// Linha de acompanhamento: quando entrou em produção (ou que ainda não entrou) e em qual versão.
function Liberacao({ melhoria }) {
  const liberada = !!melhoria.liberadoEm;
  return (
    <p className="mt-1 text-xs text-[var(--pp-text-muted)]" data-testid="melhoria-liberacao">
      {liberada ? (
        <>Liberado em produção em <strong className="font-semibold text-[var(--pp-text)]">{dataHoraBR(melhoria.liberadoEm)}</strong>{melhoria.versao ? <> · versão <code>{melhoria.versao}</code></> : null}</>
      ) : (
        <>Ainda não liberado em produção</>
      )}
      <span aria-hidden="true"> · </span>feito em {dataBR(melhoria.data)}
    </p>
  );
}

function CartaoMelhoria({ melhoria, mostrarModulo = false }) {
  const prints = melhoria.prints || [];
  return (
    <article className={CARTAO_ADMIN} data-testid="melhoria">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0">
          {mostrarModulo && <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-[#012E46]" data-testid="melhoria-modulo">{NOME_DO_MODULO[melhoria.moduloId] || melhoria.moduloId}</p>}
          <h3 className="text-[15px] font-semibold leading-snug text-[#012E46]">{melhoria.titulo}</h3>
          <Liberacao melhoria={melhoria} />
        </div>
        <SeloStatus status={melhoria.status} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">O que foi pedido</h4>
          <p className="mt-1.5 text-[13px] leading-5 text-[var(--pp-text)]">{melhoria.pedido}</p>
        </section>
        <section>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">O que foi implementado</h4>
          <ul className="mt-1.5 space-y-1.5">
            {(melhoria.implementado || []).map((item, i) => (
              <li key={i} className="flex gap-2 text-[13px] leading-5 text-[var(--pp-text)]">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#012E46]" aria-hidden="true" />
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {prints.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="melhoria-prints">
          {prints.map((p) => (
            <figure key={p.src} className="overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
              <a href={p.src} target="_blank" rel="noopener noreferrer" title="Abrir a imagem inteira" className="block">
                <img src={p.src} alt={p.legenda || melhoria.titulo} loading="lazy" className="h-auto w-full" />
              </a>
              {p.legenda && <figcaption className="px-3 py-2 text-xs text-[var(--pp-text-muted)]">{p.legenda}</figcaption>}
            </figure>
          ))}
        </div>
      )}

      {melhoria.fonte && (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-[var(--pp-text-muted)]">
          <FileText size={12} aria-hidden="true" />Detalhe técnico: <code className="break-all">{melhoria.fonte}</code>
        </p>
      )}
    </article>
  );
}

export default function DocumentacaoMelhoriasAdmin({ moduloInicial = MODULO_RECENTES.id }) {
  const [moduloId, setModuloId] = useState(moduloInicial);
  const contagem = useMemo(() => contagemPorModulo(), []);
  const recentes = useMemo(() => melhoriasRecentes(), []);
  const emRecentes = moduloId === MODULO_RECENTES.id;
  const modulo = emRecentes ? MODULO_RECENTES : MODULOS_DOCUMENTACAO.find((m) => m.id === moduloId) || MODULOS_DOCUMENTACAO[0];
  const melhorias = useMemo(() => (emRecentes ? recentes : melhoriasDoModulo(modulo.id)), [emRecentes, recentes, modulo.id]);
  const total = Object.values(contagem).reduce((s, n) => s + n, 0);

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<BookOpen />}
        titulo="Documentação de melhorias"
        descricao="O que foi pedido, o que foi implementado e quando entrou em produção, por módulo."
        indicadores={[
          { valor: total, rotulo: total === 1 ? "melhoria registrada" : "melhorias registradas" },
          { valor: recentes.length, rotulo: recentes.length === 1 ? "recente" : "recentes" },
        ]}
      />

      <nav aria-label="Módulos" className="flex flex-wrap gap-2" data-testid="modulos-documentacao">
        <FilterChip size="sm" label={MODULO_RECENTES.nome} badge={recentes.length} selected={emRecentes} onClick={() => setModuloId(MODULO_RECENTES.id)} data-testid="modulo-recentes" />
        {MODULOS_DOCUMENTACAO.map((m) => (
          <FilterChip key={m.id} size="sm" label={m.nome} badge={contagem[m.id]} selected={m.id === moduloId} onClick={() => setModuloId(m.id)} data-testid={`modulo-${m.id}`} />
        ))}
      </nav>

      <section aria-label={modulo.nome} className="space-y-3">
        <p className="text-[13px] text-[var(--pp-text-muted)]">{modulo.descricao}</p>
        {melhorias.length === 0 ? (
          <EmptyState icone={<BookOpen />} titulo="Nenhuma melhoria registrada neste módulo ainda." dica="Quando uma melhoria for concluída, ela aparece aqui com o pedido e o que foi feito." />
        ) : (
          melhorias.map((m) => <CartaoMelhoria key={m.id} melhoria={m} mostrarModulo={emRecentes} />)
        )}
      </section>
    </main>
  );
}
