import { useCallback, useEffect, useState } from "react";
import { Copy, Download } from "lucide-react";
import { FilterChip, PrimeButton } from "../Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_TEXTAREA } from "./CrmUi";
import EntradaReais from "../EntradaReais.jsx";
import { PERIODOS, dataBr, intervaloDoPeriodo, rotuloOrigem } from "../../lib/crmFunil";

// Gestão do funil (migration 333): relatório de conversão, meta do mês e formulário público de captação.

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (parte, todo) => (todo > 0 ? `${Math.round((parte / todo) * 100)}%` : "0%");
const caixa = "dp-cartao space-y-3";
const rotulo = "block text-xs font-semibold text-[var(--pp-text-body)]";

function Tabela({ titulo, colunas, linhas, vazio }) {
  return (
    <section className={caixa} aria-label={titulo}>
      <h2 className="pp-titulo-item">{titulo}</h2>
      {linhas.length === 0 ? <p className="text-xs text-[var(--pp-text-muted)]">{vazio}</p> : (
        <div className="overflow-x-auto">
          <table className="pp-tabela">
            <thead><tr>{colunas.map((c, i) => <th key={c} className={`${i ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
            <tbody>
              {linhas.map((l) => <tr key={l[0]}>{l.map((v, i) => <td key={i} className={`text-[var(--pp-text)] ${i ? "whitespace-nowrap text-right tabular-nums" : ""}`}>{v}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Barra({ rotulo: nome, feito, meta, formatar }) {
  const parte = meta > 0 ? Math.min(100, Math.round((feito / meta) * 100)) : 0;
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
        <span className="font-semibold text-[var(--pp-text)]">{nome}: {formatar(feito)}</span>
        <span className="text-xs text-[var(--pp-text-muted)]">{meta > 0 ? `${pct(feito, meta)} de ${formatar(meta)}` : "sem meta"}</span>
      </p>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[rgba(1,46,70,0.08)]" role="progressbar" aria-label={nome} aria-valuemin={0} aria-valuemax={100} aria-valuenow={parte}>
        <div className={`h-full rounded-full ${parte >= 100 ? "bg-[var(--pp-success)]" : "bg-[#012E46]"}`} style={{ width: `${parte}%` }} />
      </div>
    </div>
  );
}

function Meta({ meta, lojaId, funilId, api, onMudou }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(Number(meta.valor) || null);
  const [quantidade, setQuantidade] = useState(meta.quantidade || "");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const mes = dataBr(meta.mes).slice(3);
  async function salvar() {
    setOcupado(true); setErro("");
    try { await api.salvarMeta(lojaId, funilId, { mes: meta.mes, valor: valor || 0, quantidade: Number(quantidade) || 0 }); await onMudou(); setEditando(false); }
    catch (e) { setErro(e.message); }
    finally { setOcupado(false); }
  }
  return (
    <section className={caixa} aria-label="Meta do mês">
      <div className="flex items-center justify-between gap-2">
        <h2 className="pp-titulo-item">Meta de {mes}</h2>
        <PrimeButton variante="ghost" onClick={() => setEditando((v) => !v)} aria-expanded={editando}>{editando ? "Cancelar" : "Definir meta"}</PrimeButton>
      </div>
      <Barra rotulo="Vendido" feito={Number(meta.feito_valor)} meta={Number(meta.valor)} formatar={brl} />
      <Barra rotulo="Negócios fechados" feito={Number(meta.feito_quantidade)} meta={Number(meta.quantidade)} formatar={(n) => String(n)} />
      {editando && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={rotulo}>Valor (R$)<EntradaReais valor={valor} aoMudar={setValor} maximo={999999999.99} className={`${campo} mt-1 sm:w-40`} /></label>
          <label className={rotulo}>Quantidade<input type="number" min="0" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} className={`${campo} mt-1 sm:w-28`} /></label>
          <PrimeButton disabled={ocupado} onClick={salvar}>Salvar meta</PrimeButton>
        </div>
      )}
      {erro && <AvisoCrm aviso={{ tipo: "erro", texto: erro }} />}
    </section>
  );
}

export function RelatorioFunil({ lojaId, funilId, api, agora }) {
  const [periodo, setPeriodo] = useState("mes");
  const [datas, setDatas] = useState(() => intervaloDoPeriodo("mes", agora));
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(() => (
    api.relatorio(lojaId, funilId, datas)
      .then((r) => { setDados(r); setErro(""); })
      .catch((e) => { setDados(null); setErro(e.message); })
  ), [api, lojaId, funilId, datas]);
  useEffect(() => { carregar(); }, [carregar]);

  const escolher = (id) => { setPeriodo(id); if (id !== "livre") setDatas(intervaloDoPeriodo(id, agora)); };
  const d = dados;
  return (
    <div className="wz-relatorio" data-testid="crm-relatorio">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Período">
        {PERIODOS.map((p) => <FilterChip key={p.id} size="sm" selected={periodo === p.id} label={p.rotulo} onClick={() => escolher(p.id)} />)}
        {periodo === "livre" && (
          <>
            <input type="date" value={datas.de} onChange={(e) => e.target.value && setDatas((v) => ({ ...v, de: e.target.value }))} aria-label="De" className={`${campo} sm:w-40`} />
            <input type="date" value={datas.ate} onChange={(e) => e.target.value && setDatas((v) => ({ ...v, ate: e.target.value }))} aria-label="Até" className={`${campo} sm:w-40`} />
          </>
        )}
        <span className="text-xs text-[var(--pp-text-muted)]">{dataBr(datas.de)} a {dataBr(datas.ate)}</span>
      </div>
      {erro && <AvisoCrm aviso={{ tipo: "erro", texto: erro }} />}
      {!d && !erro && <div className="h-40 animate-pulse rounded-xl bg-[#EEF1F4]" aria-busy="true" />}
      {d && (
        <>
          <dl className="dp-cartao wz-numeros">
            {[["Criadas", d.criadas, brl(d.valor_criado)], ["Fechadas", d.ganhas, brl(d.valor_ganho)], ["Perdidas", d.perdidas, brl(d.valor_perdido)], ["Aproveitamento", pct(d.ganhas, d.ganhas + d.perdidas), "das que terminaram"],
              ["Tempo para fechar", d.dias_para_ganhar == null ? "—" : `${String(d.dias_para_ganhar).replace(".", ",")} dias`, "em média"]].map(([nome, valor, detalhe]) => <div key={nome}><dt className="dp-apoio">{nome}</dt><dd className="dp-valor">{valor}</dd><dd className="dp-detalhe">{detalhe}</dd></div>)}
          </dl>
          {d.meta && <Meta key={`${funilId}-${d.meta.mes}`} meta={d.meta} lojaId={lojaId} funilId={funilId} api={api} onMudou={carregar} />}
          <div className="wz-tres">
            <Tabela titulo="Por que perdemos" colunas={["Motivo", "Qtd.", "Valor"]} vazio="Nenhuma perda no período."
              linhas={d.por_motivo.map((m) => [m.nome, m.qtd, brl(m.valor)])} />
            <Tabela titulo="De onde vêm" colunas={["Origem", "Criadas", "Fechadas", "Vendido"]} vazio="Sem oportunidades no período."
              linhas={d.por_origem.map((o) => [rotuloOrigem(o.origem), o.criadas, o.ganhas, brl(o.valor_ganho)])} />
            <Tabela titulo="Por responsável" colunas={["Responsável", "Fechadas", "Perdidas", "Vendido"]} vazio="Nenhum negócio fechado no período."
              linhas={d.por_responsavel.map((r) => [r.responsavel || "Sem responsável", r.ganhas, r.perdidas, brl(r.valor_ganho)])} />
          </div>
        </>
      )}
    </div>
  );
}

export function FormularioCaptacao({ lojaId, funis, api, origem = typeof window !== "undefined" ? window.location.origin : "" }) {
  const [salvo, setSalvo] = useState(undefined); // undefined = carregando
  const [f, setF] = useState({ ativo: false, funil_id: funis[0]?.id || "", titulo: "Fale com a gente", texto: "" });
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [qr, setQr] = useState("");
  const aplicar = useCallback((r) => {
    setSalvo(r || null);
    if (r) setF({ ativo: r.ativo, funil_id: r.funil_id || funis[0]?.id || "", titulo: r.titulo, texto: r.texto || "" });
  }, [funis]);
  useEffect(() => {
    let vivo = true;
    api.formularioLer(lojaId).then((r) => { if (vivo) aplicar(r); }).catch((e) => { if (vivo) { setSalvo(null); setAviso({ tipo: "erro", texto: e.message }); } });
    return () => { vivo = false; };
  }, [api, lojaId]); // eslint-disable-line react-hooks/exhaustive-deps -- só recarrega ao trocar de loja

  const link = salvo?.codigo && salvo.ativo ? `${origem}/contato/${salvo.codigo}` : "";
  useEffect(() => {
    let vivo = true;
    if (!link) return undefined;
    import("qrcode").then((m) => (m.default || m).toDataURL(link, { margin: 1, width: 240 })).then((u) => { if (vivo) setQr(u); }).catch(() => {});
    return () => { vivo = false; };
  }, [link]);

  async function salvar(dados, texto) {
    setOcupado(true); setAviso(null);
    try { aplicar(await api.formularioSalvar(lojaId, dados)); setAviso({ tipo: "ok", texto }); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message }); }
    finally { setOcupado(false); }
  }
  const dados = { ...f, funil_id: Number(f.funil_id) || null };
  return (
    <div className="wz-formulario" data-testid="crm-formulario">
      <section className={caixa} aria-label="Formulário de captação">
        <div><h2 className="pp-titulo-item">Formulário de captação</h2><p className="dp-detalhe">{salvo?.ativo ? "Ligado" : "Desligado"}</p></div>
        <p className="text-xs leading-5 text-[var(--pp-text-muted)]">Uma página sua para pedir orçamento. Quem preencher vira um cartão na primeira etapa do quadro. Divulgue o link ou o QR Code.</p>
        <label className={rotulo}>Título da página<input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={80} className={`${campo} mt-1`} /></label>
        <label className={rotulo}>Texto de apresentação<textarea value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} maxLength={400} rows={3} placeholder="Ex.: Conte como é o seu evento e a gente responde pelo WhatsApp." className={`${CRM_TEXTAREA} mt-1`} /></label>
        <label className={rotulo}>Quadro que recebe
          <select value={f.funil_id} onChange={(e) => setF({ ...f, funil_id: e.target.value })} className={`${campo} mt-1`}>
            {funis.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <PrimeButton disabled={ocupado || salvo === undefined} onClick={() => salvar(dados, "Salvo.")}>Salvar</PrimeButton>
          <PrimeButton variante="ghost" disabled={ocupado || salvo === undefined} onClick={() => salvar({ ...dados, ativo: !salvo?.ativo }, salvo?.ativo ? "Formulário desligado." : "Formulário ligado.")}>{salvo?.ativo ? "Desligar" : "Ligar formulário"}</PrimeButton>
        </div>
        {link && (
          <div className="flex flex-wrap gap-2">
            <input readOnly value={link} aria-label="Link do formulário" onFocus={(e) => e.target.select()} className={`${campo} min-w-0 flex-1`} />
            <PrimeButton variante="ghost" onClick={() => { navigator.clipboard?.writeText(link); setAviso({ tipo: "ok", texto: "Link copiado." }); }}><Copy className="h-4 w-4" aria-hidden="true" />Copiar link</PrimeButton>
          </div>
        )}
        <AvisoCrm aviso={aviso} />
      </section>
      {link && qr && (
        <div className="flex flex-col items-center gap-2">
          <img src={qr} alt="QR Code do formulário" className="h-48 w-48 rounded-xl border border-[var(--pp-border)]" />
          <a href={qr} download="qr-formulario.png" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[var(--pp-text-body)]"><Download className="h-4 w-4" aria-hidden="true" />Baixar QR Code</a>
        </div>
      )}
    </div>
  );
}
