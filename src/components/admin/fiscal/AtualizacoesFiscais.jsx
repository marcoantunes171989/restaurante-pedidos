import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS } from "../../Prime";
import {
  MODELOS, REGIMES, afetaLoja, buscarPublicacoes, fontesSemLeitura, lerUfs, marcarCiente, nomeFonte, pendenciasRevisao, revisarPublicacao, verificarFontes,
} from "../../../lib/fiscal/publicacoes";

const CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white p-4";
const BOTAO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";
const BOTAO_CLARO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-sm font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-45";
const dia = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "sem data");
const diaHora = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const SELO = {
  afeta: ["Afeta você", "bg-[#FFF3E6] text-[#7A3B00]"], nao_afeta: ["Não afeta você", "bg-[#EEF2F5] text-[#374151]"],
  sem_cadastro: ["Informe o regime da loja", "bg-[#FFF3E6] text-[#7A3B00]"],
};
const FILTROS_LOJA = [["afeta", "Afeta você"], ["todas", "Todas"]];
const FILTROS_ADMIN = [["revisar", "A revisar"], ...FILTROS_LOJA, ["arquivo", "Ignoradas e antigas"]];
const VAZIO = {
  afeta: "Nenhuma mudança conferida afeta esta loja agora.", todas: "Nenhuma mudança conferida ainda.", revisar: "Nenhuma publicação para revisar.", arquivo: "Nada por aqui.",
};
const POR_PAGINA = 20;

function Marcadores({ titulo, opcoes, valor, onChange }) {
  return (
    <fieldset>
      <legend className={CAMPO_LABEL_CLS}>{titulo}</legend>
      <div className="flex flex-wrap gap-x-4">
        {opcoes.map(([id, rotulo]) => (
          <label key={id} className="inline-flex min-h-11 items-center gap-2 text-sm text-[var(--pp-text)]">
            <input type="checkbox" checked={valor.includes(id)} onChange={(e) => onChange(e.target.checked ? [...valor, id] : valor.filter((x) => x !== id))} className="h-5 w-5 accent-[#012E46]" />
            {rotulo}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Revisao({ pub, onSalvar, ocupado }) {
  const [r, setR] = useState({ resumo: pub.resumo || "", vigencia: pub.vigencia || "", regimes: pub.regimes, modelos: pub.modelos });
  const [ufs, setUfs] = useState((pub.ufs || []).join(", "));
  const [aviso, setAviso] = useState("");
  const muda = (k, v) => setR((a) => ({ ...a, [k]: v }));
  function salvar(status) {
    const lista = lerUfs(ufs);
    if (!lista) { setAviso("Escreva os estados com duas letras, por exemplo: SP, RS."); return; }
    const falta = status === "aprovada" ? pendenciasRevisao(r) : [];
    if (falta.length) { setAviso(`Para aprovar, falta: ${falta.join(", ")}.`); return; }
    setAviso("");
    onSalvar({ ...r, ufs: lista, status });
  }
  return (
    <div className="mt-3 space-y-3 border-t border-[var(--pp-border)] pt-3">
      <p className="text-[13px] text-[#4B5563]">Leia o texto oficial antes de aprovar. As lojas veem só o que você escrever aqui, com o link oficial.</p>
      <div>
        <label htmlFor={`resumo-${pub.id}`} className={CAMPO_LABEL_CLS}>O que muda, em linguagem simples</label>
        <textarea id={`resumo-${pub.id}`} rows={3} maxLength={2000} value={r.resumo} onChange={(e) => muda("resumo", e.target.value)} className={CAMPO_INPUT_CLS} />
      </div>
      <Marcadores titulo="Regimes afetados" opcoes={REGIMES} valor={r.regimes} onChange={(v) => muda("regimes", v)} />
      <Marcadores titulo="Documentos afetados" opcoes={MODELOS} valor={r.modelos} onChange={(v) => muda("modelos", v)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`vigencia-${pub.id}`} className={CAMPO_LABEL_CLS}>Passa a valer em (se o texto informar)</label>
          <input id={`vigencia-${pub.id}`} type="date" value={r.vigencia} onChange={(e) => muda("vigencia", e.target.value)} className={CAMPO_INPUT_CLS} />
        </div>
        <div>
          <label htmlFor={`ufs-${pub.id}`} className={CAMPO_LABEL_CLS}>Só estes estados (vazio = todos)</label>
          <input id={`ufs-${pub.id}`} value={ufs} onChange={(e) => setUfs(e.target.value)} placeholder="SP, RS" className={CAMPO_INPUT_CLS} />
        </div>
      </div>
      {aviso && <p role="alert" className="text-sm font-semibold text-[#9A4A00]">{aviso}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={ocupado} onClick={() => salvar("aprovada")} className={BOTAO}>Aprovar e mostrar às lojas</button>
        <button type="button" disabled={ocupado} onClick={() => salvar("ignorada")} className={BOTAO_CLARO}>Ignorar</button>
        {pub.status !== "a_revisar" && <button type="button" disabled={ocupado} onClick={() => salvar("a_revisar")} className={BOTAO_CLARO}>Voltar para revisão</button>}
      </div>
    </div>
  );
}

/** Central de atualizações fiscais. O administrador geral revisa; a loja vê só o aprovado. Nada aqui altera regra ou imposto. */
export default function AtualizacoesFiscais({ supabase, lojaId = null }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [recado, setRecado] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useState(null);
  const [aberta, setAberta] = useState(null);
  const [limite, setLimite] = useState(POR_PAGINA);

  const carregar = useCallback(async () => {
    try { setDados(await buscarPublicacoes(supabase, lojaId)); setErro(""); } catch (e) { setErro(e.message); }
  }, [supabase, lojaId]);
  useEffect(() => { Promise.resolve().then(carregar); }, [carregar]);

  async function fazer(acao, depois) {
    setOcupado(true); setErro(""); setRecado("");
    try { const r = await acao(); await carregar(); setRecado(depois(r)); } catch (e) { setErro(e.message); } finally { setOcupado(false); }
  }

  const admin = dados?.admin === true;
  const atual = filtro || (admin ? "revisar" : "afeta");
  const lista = useMemo(() => (dados?.publicacoes || []).map((p) => ({ ...p, efeito: afetaLoja(p, dados.loja) })).filter((p) => {
    if (atual === "revisar") return p.status === "a_revisar";
    if (atual === "arquivo") return p.status === "ignorada" || p.status === "arquivada";
    return p.status === "aprovada" && (atual === "todas" || p.efeito !== "nao_afeta");
  }), [dados, atual]);

  if (!dados) return <p className={`${CARTAO} text-sm`} role={erro ? "alert" : "status"}>{erro || "Carregando…"}</p>;
  const falhas = fontesSemLeitura(dados.leituras);
  const ultima = dados.leituras.map((l) => l.sucessoEm).filter(Boolean).sort().at(-1);
  return (
    <div className="space-y-3">
      <section className={`${CARTAO} flex flex-wrap items-center justify-between gap-3`}>
        <div className="text-sm text-[var(--pp-text)]">
          <p>{ultima ? `Fontes oficiais lidas em ${diaHora(ultima)}.` : "As fontes oficiais ainda não foram lidas."}</p>
          {falhas.length > 0 && <p className="font-semibold text-[#9A4A00]" data-testid="fontes-nao-lidas">{admin ? `Fonte não lida: ${falhas.join("; ")}.` : "Alguma fonte oficial não respondeu."} Pode haver novidade que ainda não aparece aqui.</p>}
        </div>
        {admin && (
          <button type="button" disabled={ocupado} onClick={() => fazer(() => verificarFontes(supabase), (r) => (r.novas ? `${r.novas} publicação(ões) nova(s).` : "Nenhuma publicação nova nas fontes lidas."))} className={BOTAO}>
            <RefreshCw size={16} aria-hidden="true" />{ocupado ? "Aguarde…" : "Verificar agora"}
          </button>
        )}
      </section>
      {erro && <p role="alert" className="text-sm font-semibold text-[#C81E4A]">{erro}</p>}
      {recado && <p role="status" className="text-sm font-semibold text-[#1F7A3D]">{recado}</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtro">
        {(admin ? FILTROS_ADMIN : FILTROS_LOJA).map(([id, rotulo]) => (
          <button key={id} type="button" aria-pressed={atual === id} onClick={() => { setFiltro(id); setLimite(POR_PAGINA); setAberta(null); }} className={atual === id ? BOTAO : BOTAO_CLARO}>{rotulo}</button>
        ))}
      </div>
      {lista.length === 0 && <p className={`${CARTAO} text-sm text-[#4B5563]`}>{VAZIO[atual]}</p>}
      <ul className="space-y-3">
        {lista.slice(0, limite).map((p) => (
          <li key={p.id} className={CARTAO} data-testid="publicacao">
            {p.status === "aprovada" && lojaId != null && <span className={`inline-block rounded-lg px-2.5 py-1 text-[13px] font-semibold ${SELO[p.efeito][1]}`}>{SELO[p.efeito][0]}</span>}
            {p.resumo ? (
              <>
                <h3 className="mt-1 whitespace-pre-line text-base font-semibold text-[#012E46]">{p.resumo}</h3>
                {p.vigencia && <p className="mt-1 text-sm font-semibold text-[var(--pp-text)]">Vale a partir de {dia(p.vigencia)}.</p>}
                <p className="mt-1 text-[13px] text-[#4B5563]">{p.titulo}. {nomeFonte(p.fonte)}, publicado em {dia(p.publicadoEm)}.</p>
              </>
            ) : (
              <>
                <h3 className="mt-1 text-base font-semibold text-[#012E46]">{p.titulo}</h3>
                <p className="mt-1 text-sm text-[var(--pp-text)]">{p.ementa}</p>
                <p className="mt-1 text-[13px] text-[#4B5563]">{nomeFonte(p.fonte)}, publicado em {dia(p.publicadoEm)}.</p>
              </>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={p.link} target="_blank" rel="noopener noreferrer" className={BOTAO_CLARO}><ExternalLink size={16} aria-hidden="true" />Ver texto oficial</a>
              {admin && <button type="button" aria-expanded={aberta === p.id} onClick={() => setAberta(aberta === p.id ? null : p.id)} className={BOTAO_CLARO}>{p.status === "a_revisar" ? "Revisar" : "Mudar revisão"}</button>}
              {p.status === "aprovada" && lojaId != null && (p.ciente
                ? <span className="inline-flex min-h-11 items-center text-sm font-semibold text-[#1F7A3D]">Já li</span>
                : <button type="button" disabled={ocupado} onClick={() => fazer(() => marcarCiente(supabase, lojaId, p.id), () => "Marcado como lido.")} className={BOTAO_CLARO}>Marcar como lido</button>)}
            </div>
            {aberta === p.id && <Revisao pub={p} ocupado={ocupado} onSalvar={(d) => fazer(async () => { await revisarPublicacao(supabase, p.id, d); setAberta(null); }, () => "Revisão salva.")} />}
          </li>
        ))}
      </ul>
      {lista.length > limite && <button type="button" onClick={() => setLimite(limite + POR_PAGINA)} className={BOTAO_CLARO}>Mostrar mais ({lista.length - limite})</button>}
    </div>
  );
}
