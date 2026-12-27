import CampoSimNao from "../CampoSimNao";
import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Plus, X } from "lucide-react";
import { chaveCampanha } from "../../../../supabase/functions/whatsapp-evolution/campanha.js";
import { REGRAS, CONFIG_PADRAO } from "../../../../supabase/functions/whatsapp-evolution/sefazAviso.js";
import { DOCUMENTOS } from "../../../lib/fiscal/sefazMapa";
import { CarregandoTexto } from "../../Estados.jsx";

// ════════════════════════════════════════════════════════════
//  "Avisar no WhatsApp quando a SEFAZ cair" (migration 349).
//  As regras (limites, validação do número) vêm do mesmo arquivo que o
//  servidor usa, para a tela mostrar exatamente o que ele faz.
// ════════════════════════════════════════════════════════════

const CAMPO = "min-h-10 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)]";
const BOTAO = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold disabled:opacity-60";
const TIPO = { caiu: "Fora do ar", instavel: "Instável", voltou: "Voltou", teste: "Teste" };
const STATUS_ENVIO = { pendente: "aguardando envio", enviado: "enviado", falhou: "falhou", limitado: "não enviado (limite do dia)", silencioso: "registrado sem aviso" };

const formatar = (chave) => (/^\d{11}$/.test(chave) ? `(${chave.slice(0, 2)}) ${chave.slice(2, 7)}-${chave.slice(7)}` : chave);
const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const nomeDoc = (id) => DOCUMENTOS.find((d) => d.id === id)?.nome || id;

/** @param {{ lojaId:number, api:{situacao:Function, salvar:Function, testar:Function} }} p */
export default function AvisoSefazWhatsapp({ lojaId, api }) {
  const [estado, setEstado] = useState({ carregando: true, erro: "", dados: null });
  const [form, setForm] = useState({ ...CONFIG_PADRAO, telefones: [""], emails: "" });
  const [aviso, setAviso] = useState({ tom: "", texto: "" });
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const d = await api.situacao(lojaId);
      setEstado({ carregando: false, erro: "", dados: d });
      setForm({ ...CONFIG_PADRAO, ...d.config, telefones: d.config?.telefones?.length ? d.config.telefones.map(formatar) : [""], emails: (d.config?.emails || []).join(", ") });
    } catch (e) {
      setEstado({ carregando: false, erro: e?.message || "Não foi possível carregar.", dados: null });
    }
  }, [api, lojaId]);

  useEffect(() => { const t = setTimeout(carregar, 0); return () => clearTimeout(t); }, [carregar]);

  const mudar = (campo, valor) => { setForm((f) => ({ ...f, [campo]: valor })); setAviso({ tom: "", texto: "" }); };
  const trocarNumero = (i, v) => mudar("telefones", form.telefones.map((t, j) => (j === i ? v : t)));
  const alternarDoc = (id) => mudar("documentos", form.documentos.includes(id) ? form.documentos.filter((d) => d !== id) : [...form.documentos, id]);

  const numeros = form.telefones.map((t) => t.trim()).filter(Boolean);
  const invalido = numeros.find((t) => !chaveCampanha(t));

  const salvar = async (ativo = form.ativo) => {
    setOcupado(true);
    try {
      const { avisar_atualizacoes: fiscal, emails, ...base } = form;
      const r = await api.salvar(lojaId, { ...base, ativo, telefones: numeros, ...(estado.dados.aviso_fiscal ? { avisar_atualizacoes: fiscal, emails: String(emails).split(/[\s,;]+/).filter(Boolean) } : {}) });
      setAviso({ tom: "ok", texto: ativo ? "Aviso ligado e salvo." : "Configuração salva." });
      setForm((f) => ({ ...f, ativo, telefones: (r.config?.telefones?.length ? r.config.telefones : numeros).map(formatar) }));
      await carregar();
    } catch (e) {
      setAviso({ tom: "erro", texto: e?.message || "Não foi possível salvar." });
    }
    setOcupado(false);
  };

  const testar = async () => {
    setOcupado(true);
    try {
      const r = await api.testar(lojaId);
      setAviso({ tom: "ok", texto: `Mensagem de teste enviada para ${r.enviados} número${r.enviados > 1 ? "s" : ""}.` });
      await carregar();
    } catch (e) {
      setAviso({ tom: "erro", texto: e?.message || "Não foi possível enviar o teste." });
    }
    setOcupado(false);
  };

  if (estado.carregando) return <CarregandoTexto rotulo="Carregando o aviso por WhatsApp…" />;
  if (estado.erro) {
    return (
      <section className="rounded-xl border border-[var(--pp-border)] bg-white p-4" data-testid="aviso-sefaz-erro">
        <p className="flex items-center gap-2 text-[15px] font-semibold text-[#012E46]"><MessageCircle size={16} aria-hidden="true" />Avisar no WhatsApp quando a SEFAZ cair</p>
        <p className="mt-2 text-[12px] font-semibold text-[#8A5300]">{estado.erro}</p>
        <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Este recurso precisa que a função do WhatsApp esteja atualizada neste ambiente e que você seja gestor da empresa.</p>
      </section>
    );
  }

  const { whatsapp_conectado: conectado, avisos, uf } = estado.dados;
  const salvo = estado.dados.config.telefones?.length > 0;

  return (
    <section className="rounded-xl border border-[var(--pp-border)] bg-white p-4" aria-label="Aviso por WhatsApp" data-testid="aviso-sefaz">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[15px] font-semibold text-[#012E46]"><MessageCircle size={16} aria-hidden="true" />Avisar no WhatsApp quando a SEFAZ cair</p>
        <span className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${estado.dados.config.ativo ? "border-[#1F7A3D]/30 bg-[#EAF6EE] text-[#1F7A3D]" : "border-[var(--pp-border)] text-[var(--pp-text-muted)]"}`} data-testid="aviso-estado">
          {estado.dados.config.ativo ? "Ligado" : "Desligado"}
        </span>
      </div>
      <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">
        {`Quando a SEFAZ${uf ? ` de ${uf}` : ""} fica fora do ar por ${REGRAS.confirmarQuedaMin} minutos, e quando volta, o WhatsApp da loja manda uma mensagem para estes números. No máximo ${REGRAS.maxPorDia} avisos por dia.`}
      </p>
      {!conectado && (
        <p className="mt-2 rounded-xl border border-[#F2C36B] bg-[#FEF3E2] px-3 py-2 text-[12px] font-semibold text-[#8A5300]" data-testid="aviso-sem-whatsapp">
          O WhatsApp da loja não está conectado. Conecte em Cardápio Externo › WhatsApp: sem isso nenhum aviso é enviado.
        </p>
      )}

      <div className="mt-3 space-y-2">
        <p className="text-[12px] font-semibold text-[var(--pp-text)]">Quem recebe (celular com DDD)</p>
        {form.telefones.map((t, i) => (
          <div key={i} className="flex gap-2">
            <input className={CAMPO} inputMode="tel" placeholder="(11) 99999-9999" value={t} aria-label={`Número ${i + 1}`} data-testid="aviso-numero"
              onChange={(e) => trocarNumero(i, e.target.value)} />
            {form.telefones.length > 1 && (
              <button type="button" aria-label={`Remover número ${i + 1}`} onClick={() => mudar("telefones", form.telefones.filter((_, j) => j !== i))}
                className="grid min-h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] text-[#012E46]"><X size={15} aria-hidden="true" /></button>
            )}
          </div>
        ))}
        {form.telefones.length < REGRAS.maxTelefones && (
          <button type="button" onClick={() => mudar("telefones", [...form.telefones, ""])} className="inline-flex min-h-9 items-center gap-1 text-[12px] font-semibold text-[#012E46]">
            <Plus size={14} aria-hidden="true" />Adicionar número
          </button>
        )}
        {invalido && <p className="text-[12px] font-semibold text-[#C81E4A]" data-testid="aviso-numero-invalido">&quot;{invalido}&quot; não é um celular com DDD válido.</p>}
      </div>

      <fieldset className="mt-3">
        <legend className="text-[12px] font-semibold text-[var(--pp-text)]">Avisar sobre</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {DOCUMENTOS.map((d) => (
            <label key={d.id} className="inline-flex min-h-9 items-center gap-2 text-[13px] text-[var(--pp-text)]">
              <input type="checkbox" className="h-4 w-4 accent-[#012E46]" checked={form.documentos.includes(d.id)} onChange={() => alternarDoc(d.id)} />{d.nome}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-2 space-y-1">
        <CampoSimNao rotulo="Avisar também quando voltar ao normal?" valor={form.avisar_volta} onChange={(v) => mudar("avisar_volta", v)} testid="aviso-volta" />
        <CampoSimNao className="mt-3" rotulo="Avisar se ficar instável?" valor={form.avisar_instavel} onChange={(v) => mudar("avisar_instavel", v)} testid="aviso-instavel" />
        <label className="flex flex-wrap min-h-9 items-center gap-2 text-[13px] text-[var(--pp-text)]">
          Avisar se ficar instável por mais de
          <select className="min-h-9 rounded-xl border border-[var(--pp-border)] bg-white px-2 text-[13px]" value={form.minutos_instavel} disabled={!form.avisar_instavel}
            aria-label="Minutos de instabilidade" onChange={(e) => mudar("minutos_instavel", Number(e.target.value))}>
            {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
      </div>

      {estado.dados.aviso_fiscal && (
        <div className="mt-3 space-y-2 border-t border-[var(--pp-border)] pt-3" data-testid="aviso-fiscal">
          <CampoSimNao rotulo="Avisar também sobre mudanças fiscais que afetam a loja?" valor={form.avisar_atualizacoes} onChange={(v) => mudar("avisar_atualizacoes", v)} testid="aviso-atualizacoes" />
          <p className="text-[12px] text-[var(--pp-text-muted)]">Só mudanças já conferidas em Fiscal › Atualizações fiscais, para os mesmos números. Precisa do aviso ligado.</p>
          <label className="block text-[12px] font-semibold text-[var(--pp-text)]" htmlFor="aviso-emails">E-mails (opcional, separados por vírgula)</label>
          <input id="aviso-emails" className={CAMPO} type="text" inputMode="email" value={form.emails} onChange={(e) => mudar("emails", e.target.value)} />
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {form.ativo
          ? <button type="button" disabled={ocupado} onClick={() => salvar(false)} className={`${BOTAO} border border-[var(--pp-border)] bg-white text-[#012E46]`}>Desligar aviso</button>
          : <button type="button" disabled={ocupado || Boolean(invalido) || !numeros.length || !form.documentos.length} onClick={() => salvar(true)} className={`${BOTAO} bg-[#012E46] text-white`}>Ligar aviso</button>}
        <button type="button" disabled={ocupado || Boolean(invalido)} onClick={() => salvar(form.ativo)} className={`${BOTAO} border border-[var(--pp-border)] bg-white text-[#012E46]`}>Salvar</button>
        <button type="button" disabled={ocupado || !salvo || !conectado} onClick={testar} className={`${BOTAO} border border-[var(--pp-border)] bg-white text-[#012E46]`}>Enviar mensagem de teste</button>
      </div>
      {aviso.texto && <p role="status" data-testid="aviso-retorno" className={`mt-2 text-[12px] font-semibold ${aviso.tom === "erro" ? "text-[#C81E4A]" : "text-[#1F7A3D]"}`}>{aviso.texto}</p>}

      {avisos.length > 0 && (
        <div className="mt-3" data-testid="aviso-historico">
          <p className="text-[12px] font-semibold text-[var(--pp-text)]">Últimos avisos</p>
          <ul className="mt-1 divide-y divide-[var(--pp-border)]">
            {avisos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[12px] text-[var(--pp-text)]">
                <span>{quando(a.criado_em)} · {nomeDoc(a.documento)} · {TIPO[a.tipo] || a.tipo}</span>
                <span className="text-[var(--pp-text-muted)]">{STATUS_ENVIO[a.status] || a.status}{a.status === "enviado" ? ` (${a.enviados})` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
