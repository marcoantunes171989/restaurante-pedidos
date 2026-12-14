import { useEffect, useState } from "react";
import { codigoDoCaminho, formularioPublicoApi } from "../lib/crmFormularioPublico";

// Página pública /contato/<código> (migration 333): o visitante deixa nome e WhatsApp e vira uma oportunidade
// no funil da loja. Sem login; só grava. Cores de cliente (laranja), não as do painel.

const campo = "mt-1 min-h-[48px] w-full rounded-xl border border-[#D0D5DD] bg-white px-3 text-base text-[#012E46] outline-none focus:border-[#F38525]";
const rotulo = "block text-[13px] font-semibold text-[#344054]";

export default function CrmFormularioPublico({ codigo = codigoDoCaminho(window.location.pathname), api = formularioPublicoApi }) {
  const [form, setForm] = useState(undefined); // undefined = carregando; null = indisponível
  const [f, setF] = useState({ nome: "", telefone: "", mensagem: "", aceite: false, site: "" });
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState("");
  const muda = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  useEffect(() => {
    let vivo = true;
    (codigo ? api.ler(codigo) : Promise.resolve(null))
      .then((r) => { if (vivo) setForm(r || null); })
      .catch(() => { if (vivo) setForm(null); });
    return () => { vivo = false; };
  }, [api, codigo]);

  const completo = f.nome.trim().length >= 2 && f.telefone.replace(/\D/g, "").length >= 10 && f.aceite;
  async function enviar(e) {
    e.preventDefault();
    if (!completo || enviando) return;
    setEnviando(true); setErro("");
    try { await api.enviar(codigo, f); setEnviado(true); }
    catch (x) { setErro(x?.message || "Não foi possível enviar. Tente de novo."); }
    finally { setEnviando(false); }
  }

  return (
    <main className="flex min-h-[100dvh] items-start justify-center bg-[#F7F8FA] px-4 py-6 sm:items-center">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
        {form === undefined && <p role="status" className="text-sm text-[#667085]">Carregando…</p>}
        {form === null && <p className="text-sm font-semibold text-[#012E46]">Este formulário não está disponível.</p>}
        {form && enviado && (
          <div role="status">
            <h1 className="text-xl font-semibold text-[#012E46]">Recebemos, obrigado!</h1>
            <p className="mt-2 text-sm text-[#475467]">A equipe de {form.loja} vai falar com você pelo WhatsApp.</p>
          </div>
        )}
        {form && !enviado && (
          <form onSubmit={enviar} className="space-y-3" noValidate>
            <header>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#667085]">{form.loja}</p>
              <h1 className="mt-1 text-xl font-semibold text-[#012E46]">{form.titulo}</h1>
              {form.texto && <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-[#475467]">{form.texto}</p>}
            </header>
            <label className={rotulo}>Seu nome<input value={f.nome} onChange={muda("nome")} maxLength={80} autoComplete="name" className={campo} /></label>
            <label className={rotulo}>WhatsApp com DDD<input value={f.telefone} onChange={muda("telefone")} inputMode="tel" autoComplete="tel" maxLength={20} className={campo} /></label>
            <label className={rotulo}>Como podemos ajudar? (opcional)<textarea value={f.mensagem} onChange={muda("mensagem")} maxLength={500} rows={3} className={`${campo} py-2.5`} /></label>
            {/* Campo-isca contra robôs: fora da tela e fora da navegação por teclado. */}
            <input value={f.site} onChange={muda("site")} name="site" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0" />
            <label className="flex items-start gap-2 text-[13px] leading-5 text-[#475467]">
              <input type="checkbox" checked={f.aceite} onChange={muda("aceite")} className="mt-0.5 h-5 w-5 shrink-0" />
              Aceito que {form.loja} use estes dados para entrar em contato comigo.
            </label>
            {erro && <p role="alert" className="rounded-xl bg-[rgba(200,30,74,0.08)] px-3 py-2 text-[13px] font-semibold text-[#C81E4A]">{erro}</p>}
            <button type="submit" disabled={!completo || enviando} className="min-h-[48px] w-full rounded-xl bg-[#F38525] px-4 text-sm font-semibold text-[#012E46] disabled:opacity-40">{enviando ? "Enviando…" : "Enviar"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
