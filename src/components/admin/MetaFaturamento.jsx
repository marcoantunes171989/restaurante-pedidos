import { useEffect, useState } from "react";
import { PrimeButton, CAMPO_INPUT_CLS, CAMPO_LABEL_CLS } from "../Prime";
import { buscarMetas, formularioDoAno, metasAlteradas, salvarMetas } from "../../lib/metaFaturamento";
import { mensagemDeRecusaDoCaixa } from "../../lib/parametrosCaixa";
import { GrupoConfig, LinhaConfig } from "./LayoutConfig";
import { CarregandoTexto } from "../Estados.jsx";

// Parâmetros › Meta de faturamento: um valor por mês, por empresa (migration 367).
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const BOTAO_ANO = "min-h-11 min-w-11 rounded-xl border border-[var(--pp-border)] bg-white text-base font-semibold text-[#012E46] disabled:opacity-50";

export default function MetaFaturamento({ supabase, lojaId, podeEditar = false, anoInicial = new Date().getFullYear() }) {
  const [estado, setEstado] = useState({ fase: "carregando", metas: [] });
  const [ano, setAno] = useState(anoInicial);
  const [textos, setTextos] = useState(() => formularioDoAno([], anoInicial));
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    if (lojaId == null) return undefined;
    let ativo = true;
    buscarMetas(supabase, lojaId)
      .then((metas) => {
        if (!ativo) return;
        if (!metas) { setEstado({ fase: "sem-banco", metas: [] }); return; }
        setEstado({ fase: "pronto", metas });
        setTextos(formularioDoAno(metas, anoInicial));
      })
      .catch((e) => { if (ativo) setEstado({ fase: "erro", metas: [], texto: mensagemDeRecusaDoCaixa(e) || "Não foi possível carregar as metas." }); });
    return () => { ativo = false; };
  }, [supabase, lojaId, anoInicial]);

  // Sem empresa ou banco ainda sem a função: nada a configurar.
  if (lojaId == null || estado.fase === "sem-banco") return null;

  const alterado = JSON.stringify(textos) !== JSON.stringify(formularioDoAno(estado.metas, ano));
  const trocarAno = (novo) => { setAno(novo); setTextos(formularioDoAno(estado.metas, novo)); setAviso(null); };
  const mudar = (i, valor) => { setTextos((t) => t.map((x, j) => (j === i ? valor : x))); setAviso(null); };

  async function salvar(e) {
    e.preventDefault();
    const r = metasAlteradas(estado.metas, ano, textos);
    if (!r.ok) { setAviso({ tipo: "erro", texto: r.erro }); return; }
    setSalvando(true);
    try {
      const metas = await salvarMetas(supabase, lojaId, r.metas);
      setEstado({ fase: "pronto", metas });
      setTextos(formularioDoAno(metas, ano));
      setAviso({ tipo: "ok", texto: "Metas salvas. O Dashboard já usa os novos valores." });
    } catch (err) {
      setAviso({ tipo: "erro", texto: mensagemDeRecusaDoCaixa(err) || "Não foi possível salvar. Tente novamente." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} data-testid="meta-faturamento">
      <GrupoConfig titulo="Metas">
        <LinhaConfig titulo="Meta de faturamento" descricao="Valor esperado em cada mês. No Dashboard, o mês é dividido igualmente pelos dias e somado no período escolhido. Mês em branco fica sem meta.">
          {estado.fase === "carregando" && <CarregandoTexto rotulo="Carregando metas…" />}
          {estado.fase === "erro" && <p role="alert" className="rounded-xl border border-[#C81E4A]/30 bg-[#C81E4A]/10 p-3 text-sm text-[#A0173B]">{estado.texto}</p>}
          {estado.fase === "pronto" && (
            <>
              <div className="flex items-center gap-3">
                <button type="button" className={BOTAO_ANO} aria-label="Ano anterior" disabled={alterado || salvando || ano <= 2000} onClick={() => trocarAno(ano - 1)}>‹</button>
                <span className="text-sm font-semibold text-[var(--pp-text)]" data-testid="meta-ano">{ano}</span>
                <button type="button" className={BOTAO_ANO} aria-label="Próximo ano" disabled={alterado || salvando || ano >= 2099} onClick={() => trocarAno(ano + 1)}>›</button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {MESES.map((nome, i) => (
                  <label key={nome} className="block min-w-0">
                    <span className={CAMPO_LABEL_CLS}>{nome} (R$)</span>
                    <input className={CAMPO_INPUT_CLS} inputMode="decimal" value={textos[i]} placeholder="sem meta" readOnly={!podeEditar}
                      onChange={(e) => mudar(i, e.target.value)} data-testid={`meta-mes-${i + 1}`} />
                  </label>
                ))}
              </div>
              {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${aviso.tipo === "erro" ? "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]" : "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]"}`}>{aviso.texto}</p>}
              {podeEditar ? (
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {alterado && (
                    <>
                      <span className="mr-auto text-[13px] font-semibold text-[var(--pp-text-body)]">Alterações não salvas</span>
                      <button type="button" onClick={() => trocarAno(ano)} disabled={salvando} className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46]">Descartar</button>
                    </>
                  )}
                  <PrimeButton type="submit" disabled={salvando || !alterado}>{salvando ? "Salvando…" : "Salvar metas"}</PrimeButton>
                </div>
              ) : <p className="text-[13px] text-[var(--pp-text-muted)]">Só o administrador altera as metas.</p>}
            </>
          )}
        </LinhaConfig>
      </GrupoConfig>
    </form>
  );
}
