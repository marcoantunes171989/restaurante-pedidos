import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { atualizarIbpt, conectarIbpt, definirIntegracaoIbpt, desconectarIbpt, resumoIbptApi } from "../../../lib/fiscal/fiscalApi";
import CampoSimNao from "../CampoSimNao";
import { CampoTexto, PrimeButton } from "../../Prime";

// Parâmetro "Integração com a tabela IBPT" da loja (migration 406). Em Sim, liga a loja à API oficial (405) com o token dela.
const SITE = "https://deolhonoimposto.ibpt.org.br";
const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const ncms = (n) => `${n} ${n === 1 ? "NCM" : "NCMs"}`;
const ERROS = {
  TOKEN_RECUSADO: "O IBPT recusou o token: ele é inválido, venceu ou é de outro CNPJ. Troque o token.",
  INDISPONIVEL: "O IBPT não respondeu na última tentativa. O sistema tenta de novo sozinho.",
  SEM_CADASTRO: "Preencha o CNPJ e o estado da loja no cadastro fiscal.",
};

/** `aoMudar(ligado)`: avisa a tela para recolher a importação manual quando a loja está conectada. */
export default function IbptAutomatico({ supabase, lojaId, aoMudar }) {
  const [api, setApi] = useState(undefined); // undefined = carregando; null = migration 405 ausente
  const [token, setToken] = useState("");
  const [trocando, setTrocando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [msg, setMsg] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const avisar = useRef(aoMudar);
  useEffect(() => { avisar.current = aoMudar; }, [aoMudar]);

  useEffect(() => {
    let vivo = true;
    resumoIbptApi(supabase, lojaId).then(
      (r) => { if (vivo) { setApi(r); avisar.current?.(!!r?.ligado); } },
      (e) => { if (vivo) setApi({ falha: e?.message || "Não foi possível carregar a conexão com o IBPT." }); },
    );
    return () => { vivo = false; };
  }, [supabase, lojaId, recarga]);

  async function executar(nome, acao, sucesso) {
    if (ocupado) return;
    setOcupado(nome); setMsg(null);
    try {
      const r = await acao();
      setMsg({ ok: true, texto: sucesso(r) }); setToken(""); setTrocando(false); setConfirmar(false);
    } catch (e) { setMsg({ ok: false, texto: e?.message || "Não foi possível concluir. Tente novamente." }); }
    finally { setOcupado(""); setRecarga((n) => n + 1); }
  }
  const integrar = !!(api?.integrar ?? api?.ligado);
  const feito = (r) => (r.atualizados ? `Pronto: ${ncms(r.atualizados)} com as alíquotas em dia.` : "Conectado. As alíquotas entram quando os produtos tiverem NCM.");
  const conectar = (ev) => { ev.preventDefault(); executar("conectar", () => conectarIbpt(supabase, lojaId, token.trim()), feito); };

  const mudar = (sim) => {
    if (sim === integrar) return;
    executar("parametro", async () => {
      const p = await definirIntegracaoIbpt(supabase, lojaId, sim);
      return sim && p.temToken ? atualizarIbpt(supabase, lojaId) : null; // já tem token: liga e atualiza na hora
    }, (r) => (!sim ? "Integração desligada. As notas usam a tabela importada do estado." : r ? feito(r) : "Integração em Sim. Agora informe o token da loja."));
  };

  if (api === undefined || api === null) return null;
  const cobertos = api.ligado ? api.emUso - (api.faltando?.length || 0) : 0;
  const formulario = integrar && (!api.ligado || trocando);

  return (
    <section className="rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5" aria-labelledby="ibpt-auto" data-testid="ibpt-automatico">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ibpt-auto" className="text-base font-semibold tracking-tight text-[#012E46]">Integração com a tabela IBPT</h3>
        {api.ligado && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${api.erro === "TOKEN_RECUSADO" ? "bg-[#FDE8EE] text-[#C81E4A]" : "bg-[#E8F5EC] text-[#1F7A3D]"}`}>{api.erro === "TOKEN_RECUSADO" ? "Token recusado" : "Ligada"}</span>}
      </div>
      {api.falha
        ? <p role="alert" className="mt-2 text-sm font-semibold text-[#C81E4A]">{api.falha}</p>
        : <CampoSimNao className="mt-3 sm:max-w-md" testid="ibpt-integrar" rotulo="Integrar esta loja com a tabela IBPT?" valor={integrar} disabled={!!ocupado} onChange={mudar}
            ajuda="Sim: as alíquotas dos produtos são atualizadas pela API do IBPT, todo dia. Não: a nota usa a tabela importada do estado." />}

      {api.ligado && (
        <div className="mt-3 space-y-1 text-sm text-[var(--pp-text)]">
          {api.vigenciaFim && <p>Tabela {api.versao}, válida até {api.vigenciaFim}.</p>}
          <p>{api.emUso ? `${cobertos} de ${ncms(api.emUso)} dos seus produtos com alíquota.` : "Nenhum produto ativo tem NCM cadastrado."}</p>
          {api.sucessoEm && <p className="text-xs text-[var(--pp-text-muted)]">Última atualização: {quando(api.sucessoEm)}. O sistema confere todo dia.</p>}
          {api.erro && <p role="alert" className="font-semibold text-[#C81E4A]">{ERROS[api.erro] || "A última atualização não terminou. O sistema tenta de novo sozinho."}</p>}
          {api.semAliquota?.length > 0 && <p className="font-semibold text-[#8A5200]">O IBPT não tem alíquota para o NCM {api.semAliquota.join(", ")}: confira o código no cadastro do produto.</p>}
        </div>
      )}

      {formulario && (
        <form onSubmit={conectar} className="mt-3 space-y-3">
          <p className="text-sm text-[var(--pp-text)]">
            Cada CNPJ tem o seu token. <a href={SITE} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-[#012E46] underline">Pegar o token no site do IBPT<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
          </p>
          <CampoTexto rotulo="Token do IBPT" type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} data-testid="ibpt-token" />
          <div className="flex flex-wrap gap-2">
            <PrimeButton type="submit" disabled={token.trim().length < 8 || !!ocupado} carregando={ocupado === "conectar"}>{ocupado === "conectar" ? "Testando…" : "Testar e conectar"}</PrimeButton>
            {trocando && <PrimeButton variante="ghost" onClick={() => { setTrocando(false); setToken(""); }} disabled={!!ocupado}>Cancelar</PrimeButton>}
          </div>
        </form>
      )}

      {api.ligado && !trocando && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PrimeButton onClick={() => executar("atualizar", () => atualizarIbpt(supabase, lojaId), feito)} disabled={!!ocupado} carregando={ocupado === "atualizar"}>{ocupado === "atualizar" ? "Atualizando…" : "Atualizar agora"}</PrimeButton>
          <PrimeButton variante="ghost" onClick={() => { setTrocando(true); setMsg(null); }} disabled={!!ocupado}>Trocar token</PrimeButton>
        </div>
      )}

      {!integrar && api.temToken && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="w-full text-sm text-[var(--pp-text)]">{confirmar ? "Apagar o token? Para ligar de novo será preciso informar outro." : "O token da loja continua guardado para quando você voltar a marcar Sim."}</p>
          <PrimeButton variante={confirmar ? "blue" : "ghost"} disabled={!!ocupado} carregando={ocupado === "sair"}
            onClick={() => (confirmar ? executar("sair", () => desconectarIbpt(supabase, lojaId), () => "Token apagado.") : setConfirmar(true))}>Apagar token</PrimeButton>
          {confirmar && <PrimeButton variante="ghost" onClick={() => setConfirmar(false)} disabled={!!ocupado}>Cancelar</PrimeButton>}
        </div>
      )}
      {msg && <p role="status" className={`mt-3 text-sm font-semibold ${msg.ok ? "text-[#1F7A3D]" : "text-[#C81E4A]"}`}>{msg.texto}</p>}
    </section>
  );
}
