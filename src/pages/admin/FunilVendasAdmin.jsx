import { useCallback, useEffect, useMemo, useState } from "react";
import { Filter, MessageCircle, Plus } from "lucide-react";
import { EmptyState, FilterChip, PageHeader, PrimeButton, PrimeModal } from "../../components/Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO, CRM_TEXTAREA } from "../../components/admin/CrmUi";
import { funilVendasApi } from "../../lib/funilVendasApi";
import {
  COLUNAS, DESTINOS, SEGMENTOS, colunaDoEstado, ehFixo, formatarTelefone, lerLista, limparTelefone, linkWhatsApp, primeiraMensagem,
} from "../../lib/funilVendas";
import { rotuloHorario, sanearConfig } from "../../../supabase/functions/whatsapp-evolution/agenteVendas.js";

// Funil de vendas do Pedido Prime (menu WhatsApp → Funil de vendas, só super admin).
// O 1º contato é sempre manual: a tela prepara o texto e abre o WhatsApp; quem envia é a pessoa.

const cartao = "rounded-2xl border border-[var(--pp-border)] bg-white p-4";
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HORAS = Array.from({ length: 13 }, (_, i) => `${String(i + 8).padStart(2, "0")}:00`);
const nomeDe = (l) => l.estabelecimento || l.nome || formatarTelefone(l.telefone);

function Quadro({ leads, agenda, onAbrir, onCaptar }) {
  if (!leads.length) {
    return <EmptyState icone={<Filter />} titulo="Seu funil está vazio" dica="Comece incluindo os estabelecimentos que você quer visitar ou chamar."
      acao={<PrimeButton onClick={onCaptar}>Captar clientes</PrimeButton>} />;
  }
  return (
    <div className="flex snap-x gap-3 overflow-x-auto pb-3" aria-label="Quadro do funil">
      {COLUNAS.map((c) => {
        const itens = leads.filter((l) => colunaDoEstado(l.estado) === c.id);
        return (
          <section key={c.id} aria-label={c.titulo} className="flex w-[15.5rem] shrink-0 snap-start flex-col gap-2 rounded-2xl bg-[rgba(1,46,70,0.04)] p-2.5">
            <header className="px-1">
              <h2 className="flex items-center justify-between gap-2 text-[13px] font-semibold text-[var(--pp-text)]">{c.titulo}<span className="tabular-nums text-[var(--pp-text-muted)]">{itens.length}</span></h2>
              <p className="text-xs text-[var(--pp-text-muted)]"><span className={`font-semibold ${c.quem === "voce" ? "text-[#8A4B12]" : "text-[#3F6420]"}`}>{c.quem === "voce" ? "Você" : "Robô"}</span> · {c.dica}</p>
            </header>
            {itens.map((l) => {
              const reuniao = agenda.find((a) => a.lead_id === l.id && ["marcado", "confirmado"].includes(a.status));
              return (
                <button key={l.id} type="button" onClick={() => onAbrir(l.id)} className="min-h-[44px] rounded-xl border border-[var(--pp-border)] bg-white p-3 text-left transition hover:border-[#012E46]">
                  <span className="block text-[13px] font-semibold text-[var(--pp-text)]">{nomeDe(l)}</span>
                  <span className="block text-xs text-[var(--pp-text-muted)]">{[l.segmento, l.cidade].filter(Boolean).join(" · ") || formatarTelefone(l.telefone)}</span>
                  {reuniao && <span className="mt-1 block text-xs font-semibold text-[#3F6420]">{rotuloHorario(reuniao.inicio)}</span>}
                  {l.motivo_equipe && <span className="mt-1 block text-xs font-semibold text-[#8A4B12]">{l.motivo_equipe}</span>}
                </button>
              );
            })}
            {!itens.length && <p className="rounded-xl border border-dashed border-[var(--pp-border)] p-3 text-center text-xs text-[var(--pp-text-muted)]">Nenhum cliente</p>}
          </section>
        );
      })}
    </div>
  );
}

function Ficha({ lead, ocupado, onFechar, onMover, onSalvarMensagem }) {
  const [texto, setTexto] = useState(lead.mensagem_inicial || primeiraMensagem({ ...lead, destaque: lead.perfil?.destaque }));
  const [abriu, setAbriu] = useState(false);
  const coluna = colunaDoEstado(lead.estado);
  const primeiro = coluna === "para_contatar";
  return (
    <PrimeModal titulo={nomeDe(lead)} subtitulo={[lead.segmento, lead.cidade, formatarTelefone(lead.telefone)].filter(Boolean).join(" · ")} onFechar={onFechar}>
      <div className="flex flex-col gap-4">
        {primeiro ? (
          <>
            <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Primeira mensagem</span>
              <textarea className={CRM_TEXTAREA} rows={8} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1500} /></label>
            {ehFixo(lead.telefone) && <p className="text-xs font-semibold text-[#8A4B12]">Telefone fixo: pode não ter WhatsApp. Prefira ligar.</p>}
            <p className="text-xs text-[var(--pp-text-muted)]">Prefira ligar ou visitar antes e pedir autorização: mensagem para quem não espera pode bloquear seu número.</p>
            <div className="flex flex-wrap gap-2">
              <a href={linkWhatsApp(lead.telefone, texto)} target="_blank" rel="noreferrer" onClick={() => { setAbriu(true); if (texto !== lead.mensagem_inicial) onSalvarMensagem(texto); }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#F38525] px-4 text-[13px] font-semibold text-[#012E46]"><MessageCircle className="h-4 w-4" aria-hidden="true" />Abrir no WhatsApp</a>
              <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onMover("contatado")}>Já enviei</PrimeButton>
            </div>
            {abriu && <p role="status" className="text-xs font-semibold text-[#3F6420]">Enviou a mensagem? Toque em "Já enviei" para o cartão andar.</p>}
          </>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
            {[["Contato", lead.nome], ["Mesas", lead.mesas], ["Pedidos por link", lead.canais], ["Controla hoje", lead.sistema_atual], ["Mensagem enviada", lead.mensagem_inicial]]
              .filter(([, v]) => v != null && v !== "").map(([k, v]) => [<dt key={k} className="text-[var(--pp-text-muted)]">{k}</dt>, <dd key={`${k}v`} className="whitespace-pre-wrap text-[var(--pp-text)]">{v}</dd>])}
          </dl>
        )}
        <div>
          <span className={CRM_ROTULO}>Mover para</span>
          <div className="mt-1 flex flex-wrap gap-2">
            {DESTINOS.filter((c) => c.id !== coluna).map((c) => <FilterChip key={c.id} size="sm" label={c.titulo} selected={false} onClick={() => onMover(c.id)} />)}
            <FilterChip size="sm" label="Sem interesse" selected={false} onClick={() => onMover("encerrado")} />
          </div>
        </div>
      </div>
    </PrimeModal>
  );
}

function Captar({ ocupado, onAdicionar }) {
  const vazio = { estabelecimento: "", telefone: "", cidade: "", segmento: "", destaque: "" };
  const [modo, setModo] = useState("um");
  const [f, setF] = useState(vazio);
  const [lista, setLista] = useState("");
  const { itens, erros } = useMemo(() => lerLista(lista), [lista]);
  const muda = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const comMensagem = (i) => ({ ...i, mensagem: primeiraMensagem(i) });
  const pronto = f.estabelecimento.trim() && limparTelefone(f.telefone);
  const incluir = async (e) => { e.preventDefault(); if (await onAdicionar([comMensagem(f)])) setF(vazio); };
  const importar = async () => { if (await onAdicionar(itens.map(comMensagem))) setLista(""); };
  const lerArquivo = async (e) => { const a = e.target.files?.[0]; if (a) setLista(await a.text()); e.target.value = ""; };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2" role="group" aria-label="Como incluir">
        <FilterChip selected={modo === "um"} label="Um cliente" onClick={() => setModo("um")} />
        <FilterChip selected={modo === "lista"} label="Lista" onClick={() => setModo("lista")} />
      </div>
      {modo === "um" ? (
        <form onSubmit={incluir} className={`${cartao} flex flex-col gap-3`} aria-label="Incluir um cliente">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Estabelecimento</span><input className={campo} aria-label="Estabelecimento" value={f.estabelecimento} onChange={muda("estabelecimento")} maxLength={120} /></label>
            <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>WhatsApp com DDD</span><input className={campo} aria-label="WhatsApp com DDD" inputMode="tel" value={f.telefone} onChange={muda("telefone")} maxLength={20} /></label>
            <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Cidade</span><input className={campo} aria-label="Cidade" value={f.cidade} onChange={muda("cidade")} maxLength={80} /></label>
            <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Segmento</span>
              <select className={campo} aria-label="Segmento" value={f.segmento} onChange={muda("segmento")}><option value="">Escolha</option>{SEGMENTOS.map((s) => <option key={s}>{s}</option>)}</select></label>
          </div>
          <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Algo que você viu no negócio (opcional)</span><input className={campo} aria-label="Destaque" placeholder="Ex.: vocês têm mais de 45 sabores e fazem entrega" value={f.destaque} onChange={muda("destaque")} maxLength={200} /></label>
          {pronto && <div><span className={CRM_ROTULO}>Mensagem que será preparada</span><p data-testid="previa-mensagem" className="mt-1 rounded-2xl bg-[rgba(1,46,70,0.06)] px-3 py-2 text-[13px] leading-5 text-[var(--pp-text-body)]">{primeiraMensagem(f)}</p></div>}
          <div className="flex justify-end"><PrimeButton type="submit" disabled={!pronto || ocupado}><Plus className="h-4 w-4" aria-hidden="true" />Colocar no funil</PrimeButton></div>
        </form>
      ) : (
        <section className={`${cartao} flex flex-col gap-3`} aria-label="Incluir lista">
          <p className="text-[13px] text-[var(--pp-text-body)]">Uma linha por cliente, nesta ordem: <strong>estabelecimento; telefone; cidade; segmento; o que você viu</strong>. Os dois últimos são opcionais.</p>
          <textarea className={CRM_TEXTAREA} rows={7} aria-label="Lista de clientes" placeholder="Pizzaria Exemplo; 18 99999-0000; Araçatuba; Pizzaria; vocês têm rodízio às quintas" value={lista} onChange={(e) => setLista(e.target.value)} />
          <label className="text-[13px] font-semibold text-[var(--pp-text-body)]">Ou escolha um arquivo CSV <input type="file" accept=".csv,.txt" className="mt-1 block text-[13px] font-normal" onChange={lerArquivo} /></label>
          {erros.length > 0 && <ul role="alert" className="rounded-xl bg-[rgba(243,133,37,0.1)] px-3 py-2 text-xs text-[#8A4B12]">{erros.slice(0, 5).map((e) => <li key={e}>{e}</li>)}{erros.length > 5 && <li>e mais {erros.length - 5}</li>}</ul>}
          <div className="flex justify-end"><PrimeButton disabled={!itens.length || itens.length > 100 || ocupado} onClick={importar}>{itens.length > 100 ? "Máximo de 100 por vez" : `Colocar ${itens.length || ""} no funil`}</PrimeButton></div>
        </section>
      )}
    </div>
  );
}

function Ajustes({ inicial, ocupado, onSalvar, empresas }) {
  const [c, setC] = useState(inicial);
  const alternar = (k, v) => setC((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const horas = [...new Set([...HORAS, ...inicial.horarios])].sort();
  return (
    <form aria-label="Configuração do funil" className={`${cartao} flex flex-col gap-4`} onSubmit={(e) => { e.preventDefault(); onSalvar(sanearConfig(c)); }}>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>WhatsApp usado pelo funil</span>
        <select className={campo} aria-label="WhatsApp usado pelo funil" value={c.numero_loja_id || ""} onChange={(e) => setC((v) => ({ ...v, numero_loja_id: Number(e.target.value) || null }))}>
          <option value="">Número desta empresa</option>
          {empresas.map((l) => <option key={l.id} value={l.id}>Número de {l.nome}</option>)}
        </select></label>
      {c.numero_loja_id && <p className="text-xs text-[var(--pp-text-muted)]">No mesmo número, o robô de vendas responde só a quem você já iniciou no funil. Os demais seguem com o atendimento da loja.</p>}
      <div><span className={CRM_ROTULO}>Dias de apresentação</span><div className="mt-1 flex flex-wrap gap-2">{DIAS.map((r, d) => <FilterChip key={r} size="sm" selected={c.dias.includes(d)} label={r} onClick={() => alternar("dias", d)} />)}</div></div>
      <div><span className={CRM_ROTULO}>Horários de início</span><div className="mt-1 flex flex-wrap gap-2">{horas.map((h) => <FilterChip key={h} size="sm" selected={c.horarios.includes(h)} label={h} onClick={() => alternar("horarios", h)} />)}</div></div>
      <label className="flex max-w-[12rem] flex-col gap-1"><span className={CRM_ROTULO}>Duração (minutos)</span><input type="number" min={10} max={240} className={campo} value={c.duracao_min} onChange={(e) => setC((v) => ({ ...v, duracao_min: e.target.value }))} /></label>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>Link ou local da apresentação</span><input className={campo} value={c.local} onChange={(e) => setC((v) => ({ ...v, local: e.target.value }))} maxLength={300} /></label>
      <label className="flex flex-col gap-1"><span className={CRM_ROTULO}>O que o robô sabe do Pedido Prime</span><textarea className={CRM_TEXTAREA} rows={9} value={c.sobre_produto} onChange={(e) => setC((v) => ({ ...v, sobre_produto: e.target.value }))} maxLength={6000} /></label>
      <p className="text-xs text-[var(--pp-text-muted)]">Pergunta que não estiver neste texto, como preço, vai para "Precisa de você".</p>
      <div className="flex justify-end"><PrimeButton type="submit" disabled={ocupado}>Salvar configuração</PrimeButton></div>
    </form>
  );
}

export default function FunilVendasAdmin({ lojaId, empresas = [], api = funilVendasApi }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [aba, setAba] = useState("funil");
  const [ocupado, setOcupado] = useState(false);
  const [aberto, setAberto] = useState(null);
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((n) => n + 1), []);

  useEffect(() => {
    let vivo = true;
    api.painel(lojaId)
      .then((d) => { if (vivo) { setDados(d); setErro(""); } })
      .catch((e) => { if (vivo) setErro(e?.message || "Não foi possível abrir o funil."); });
    return () => { vivo = false; };
  }, [api, lojaId, versao]);

  const executar = async (fn, ok) => {
    setOcupado(true); setAviso(null);
    try { const r = await fn(); setAviso({ tipo: "ok", texto: typeof ok === "function" ? ok(r) : ok }); recarregar(); return true; }
    catch (e) { setAviso({ tipo: "erro", texto: e?.message || "Não foi possível concluir." }); return false; }
    finally { setOcupado(false); }
  };

  if (!dados) {
    return (
      <main data-testid="funil-vendas" aria-busy={!erro}>
        {erro
          ? <EmptyState icone={<Filter />} titulo="Não foi possível abrir o funil de vendas" dica={<span role="alert">{erro}</span>} acao={<PrimeButton onClick={recarregar}>Tentar de novo</PrimeButton>} />
          : <div className="h-40 animate-pulse rounded-2xl bg-slate-100"><span className="sr-only">Carregando…</span></div>}
      </main>
    );
  }

  const config = sanearConfig(dados.config);
  const leads = dados.leads || [];
  const outras = empresas.filter((l) => l.id !== lojaId);
  const donaDoNumero = outras.find((l) => l.id === config.numero_loja_id);
  const lead = leads.find((l) => l.id === aberto);
  const mover = async (estado) => { if (await executar(() => api.mover(lojaId, lead.id, estado), "Cartão movido.")) setAberto(null); };
  const adicionar = async (itens) => {
    const ok = await executar(() => api.adicionar(lojaId, itens), (r) => [
      `${r.incluidos} no funil`, r.repetidos && `${r.repetidos} já estavam`, r.bloqueados && `${r.bloqueados} pediram para não receber contato`, r.invalidos && `${r.invalidos} com dados inválidos`,
    ].filter(Boolean).join(" · "));
    if (ok) setAba("funil");
    return ok;
  };

  return (
    <main className="flex flex-col gap-3" data-testid="funil-vendas">
      <PageHeader icone={<Filter />} titulo="Funil de vendas" descricao="Capte os clientes, envie a primeira mensagem e acompanhe até a proposta." />
      <section className={`${cartao} flex flex-wrap items-center justify-between gap-3`} aria-label="Robô de vendas">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">Robô de vendas {config.ativo ? "ligado" : "desligado"}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{!config.ativo ? "Ninguém do funil recebe resposta automática." : donaDoNumero ? `Usa o número de ${donaDoNumero.nome} e responde só a quem você já iniciou.` : "Usa o número desta empresa."}</p>
        </div>
        <PrimeButton variante={config.ativo ? "ghost" : "blue"} disabled={ocupado} onClick={() => executar(() => api.configSalvar(lojaId, { ...config, ativo: !config.ativo }), config.ativo ? "Robô de vendas desligado." : "Robô de vendas ligado.")}>{config.ativo ? "Desligar robô" : "Ligar robô"}</PrimeButton>
      </section>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Seções do funil">
        {[["funil", "Funil"], ["captar", "Captar clientes"], ["config", "Configuração"]].map(([id, rotulo]) => <FilterChip key={id} role="tab" selected={aba === id} label={rotulo} onClick={() => setAba(id)} />)}
      </div>
      <AvisoCrm aviso={aviso} />
      {aba === "funil" && <Quadro leads={leads.filter((l) => l.estado !== "encerrado")} agenda={dados.agenda || []} onAbrir={setAberto} onCaptar={() => setAba("captar")} />}
      {aba === "captar" && <Captar ocupado={ocupado} onAdicionar={adicionar} />}
      {aba === "config" && <Ajustes key={JSON.stringify(config)} empresas={outras} inicial={config} ocupado={ocupado} onSalvar={(c) => executar(() => api.configSalvar(lojaId, c), "Configuração salva.")} />}
      {lead && <Ficha key={lead.id} lead={lead} ocupado={ocupado} onFechar={() => setAberto(null)} onMover={mover} onSalvarMensagem={(m) => api.editar(lojaId, lead.id, { mensagem: m }).catch(() => setAviso({ tipo: "erro", texto: "A mensagem abriu no WhatsApp, mas o texto não foi salvo no cartão." }))} />}
    </main>
  );
}
