import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { atualizarIbpt, conectarIbpt, definirIntegracaoIbpt, desconectarIbpt, resumoIbptApi } from "../../../lib/fiscal/fiscalApi";
import CampoSimNao from "../CampoSimNao";
import { CampoTexto, PrimeButton } from "../../Prime";
import { Situacao } from "../../Lista.jsx";

// Parâmetro "Integração com a tabela IBPT" da loja (migration 406). Em Sim, a tabela do estado vem sozinha (413), sem token.
// O token próprio do IBPT (405) é opcional e tem prioridade.
const SITE = "https://deolhonoimposto.ibpt.org.br";
const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const ncms = (n) => `${n} ${n === 1 ? "NCM" : "NCMs"}`;
const ERROS = {
  TOKEN_RECUSADO: "O IBPT recusou o token: ele é inválido, venceu ou é de outro CNPJ. Troque o token.",
  INDISPONIVEL: "O IBPT não respondeu na última tentativa. O sistema tenta de novo sozinho.",
  SEM_ESTADO: "Preencha o estado da loja no cadastro fiscal para o sistema buscar a tabela.",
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
      (r) => { if (vivo) { setApi(r); avisar.current?.(!!r?.ligado || (!!r?.automatica?.versao && !r.automatica.vencida), r?.ligado ? null : r?.automatica || null); } },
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
  const feito = (r) => (r.automatica
    ? r.vencida ? `Tabela ${r.versao} conferida, mas ela venceu em ${r.vigenciaFim}. ${r.toleradaAte ? `Ela continua em uso até ${r.toleradaAte}. ` : ""}O sistema troca sozinho quando a nova sair.` :`Pronto: tabela ${r.versao} de ${r.uf}, válida até ${r.vigenciaFim}.`
    : r.atualizados ? `Pronto: ${ncms(r.atualizados)} com as alíquotas em dia.` : "Conectado. As alíquotas entram quando os produtos tiverem NCM.");
  const conectar = (ev) => { ev.preventDefault(); executar("conectar", () => conectarIbpt(supabase, lojaId, token.trim()), feito); };

  const comEstado = api != null && !api.falha && "automatica" in api; // migration 413 no banco

  const mudar = (sim) => {
    if (sim === integrar) return;
    executar("parametro", async () => {
      const p = await definirIntegracaoIbpt(supabase, lojaId, sim);
      return sim && (p.temToken || comEstado) ? atualizarIbpt(supabase, lojaId) : null; // liga e atualiza na hora
    }, (r) => (!sim ? "Integração desligada. As notas usam a tabela importada do estado." : r ? feito(r) : "Integração em Sim. Agora informe o token da loja."));
  };

  if (api === undefined || api === null) return null;
  const cobertos = api.ligado ? api.emUso - (api.faltando?.length || 0) : 0;
  const auto = integrar && !api.ligado ? api.automatica : null;
  const formulario = integrar && (trocando || (!api.ligado && !auto));

  return (
    <section aria-labelledby="ibpt-auto" data-testid="ibpt-automatico">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ibpt-auto" className="text-lg font-semibold text-[#012E46]">Integração com a tabela IBPT</h2>
        {api.ligado && <Situacao tom={api.erro === "TOKEN_RECUSADO" ? "erro" : "ok"}>{api.erro === "TOKEN_RECUSADO" ? "Token recusado" : "Ligada"}</Situacao>}
        {auto?.versao && <Situacao tom={auto.vencida ? "destaque" : "ok"}>{!auto.vencida ? "Ligada" : auto.toleradaAte ? `Em uso até ${auto.toleradaAte}` : "Tabela vencida"}</Situacao>}
      </div>
      {api.falha
        ? <p role="alert" className="mt-2 text-sm font-semibold text-[var(--pp-danger)]">{api.falha}</p>
        : <CampoSimNao className="mt-3" testid="ibpt-integrar" rotulo="Integrar esta loja com a tabela IBPT?" valor={integrar} disabled={!!ocupado} onChange={mudar}
            ajuda="Sim: o sistema busca a tabela do seu estado sozinho, todo dia. Não: a nota usa a tabela importada do estado." />}

      {api.ligado && (
        <div className="mt-3 space-y-1 text-sm text-[var(--pp-text)]">
          {api.vigenciaFim && <p>Tabela {api.versao}, válida até {api.vigenciaFim}.</p>}
          <p>{api.emUso ? `${cobertos} de ${ncms(api.emUso)} dos seus produtos com alíquota.` : "Nenhum produto ativo tem NCM cadastrado."}</p>
          {api.sucessoEm && <p className="text-xs text-[var(--pp-text-muted)]">Última atualização: {quando(api.sucessoEm)}. O sistema confere todo dia.</p>}
          {api.erro && <p role="alert" className="font-semibold text-[var(--pp-danger)]">{ERROS[api.erro] || "A última atualização não terminou. O sistema tenta de novo sozinho."}</p>}
          {api.semAliquota?.length > 0 && <p className="font-semibold text-[#8A5200]">O IBPT não tem alíquota para o NCM {api.semAliquota.join(", ")}: confira o código no cadastro do produto.</p>}
        </div>
      )}

      {auto && (
        <div className="mt-3 space-y-1 text-sm text-[var(--pp-text)]">
          {!auto.uf ? <p role="alert" className="font-semibold text-[#8A5200]">{ERROS.SEM_ESTADO}</p>
            : auto.versao ? <p>Tabela {auto.versao} de {auto.uf}, {auto.vencida ? `vencida em ${auto.vigenciaFim}. O sistema troca sozinho quando a nova sair; ${auto.toleradaAte ? `enquanto isso, a nota continua usando esta tabela até ${auto.toleradaAte}.` : "até lá a nota sai sem os tributos aproximados."}` :`válida até ${auto.vigenciaFim}.`}</p>
              : <p>A tabela de {auto.uf} será buscada na próxima conferência. Para trazer agora, use Atualizar agora.</p>}
          {auto.versao && <p>{auto.emUso ? `${auto.emUso - (auto.faltando?.length || 0)} de ${ncms(auto.emUso)} dos seus produtos com alíquota.` : "Nenhum produto ativo tem NCM cadastrado."}</p>}
          {auto.consultadoEm && <p className="text-xs text-[var(--pp-text-muted)]">Última conferência: {quando(auto.consultadoEm)}. O sistema confere todo dia.</p>}
          {auto.erro && <p role="alert" className="font-semibold text-[#8A5200]">{auto.erro === "INDISPONIVEL" ? "O serviço não respondeu na última conferência. O sistema tenta de novo sozinho." : "A última tabela recebida não passou na conferência e não foi usada."}</p>}
          {auto.faltando?.length > 0 && <p className="font-semibold text-[#8A5200]">Sem alíquota para o NCM {auto.faltando.join(", ")}: confira o código no cadastro do produto.</p>}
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

      {(api.ligado || auto) && !trocando && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PrimeButton onClick={() => executar("atualizar", () => atualizarIbpt(supabase, lojaId), feito)} disabled={!!ocupado || (!!auto && !auto.uf)} carregando={ocupado === "atualizar"}>{ocupado === "atualizar" ? "Atualizando…" : "Atualizar agora"}</PrimeButton>
          <PrimeButton variante="ghost" onClick={() => { setTrocando(true); setMsg(null); }} disabled={!!ocupado}>{api.ligado ? "Trocar token" : "Usar token próprio (opcional)"}</PrimeButton>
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
      {msg && <p role="status" className={`mt-3 text-sm font-semibold ${msg.ok ? "text-[var(--pp-success)]" : "text-[var(--pp-danger)]"}`}>{msg.texto}</p>}
    </section>
  );
}
