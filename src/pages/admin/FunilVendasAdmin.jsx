import { useCallback, useEffect, useMemo, useState } from "react";
import { Filter, MessageCircle, Plus } from "lucide-react";
import { EmptyState, FilterChip, PageHeader, PrimeButton, PrimeModal } from "../../components/Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_ROTULO, CRM_TEXTAREA } from "../../components/admin/CrmUi";
import { funilVendasApi } from "../../lib/funilVendasApi";
import {
  COLUNAS, DESTINOS, SEGMENTOS, colunaDoEstado, ehFixo, formatarTelefone, lerLista, limparTelefone, linkWhatsApp, primeiraMensagem,
} from "../../lib/funilVendas";
import { horaLocal, nomeAmigavel, rotuloHorario, sanearConfig } from "../../../supabase/functions/whatsapp-evolution/agenteVendas.js";

// Funil de vendas do Pedido Prime (menu WhatsApp → Funil de vendas, só super admin).
// O 1º contato é sempre manual: a tela prepara o texto e abre o WhatsApp; quem envia é a pessoa.

const cartao = "rounded-2xl border border-[var(--pp-border)] bg-white p-4";
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const HORAS = Array.from({ length: 13 }, (_, i) => `${String(i + 8).padStart(2, "0")}:00`);
const nomeDe = (l) => nomeAmigavel(l.estabelecimento) || l.nome || formatarTelefone(l.telefone);
const demoAte = (l) => (l.perfil?.demo_ate && new Date(l.perfil.demo_ate) > new Date() ? horaLocal(new Date(l.perfil.demo_ate)) : null);
const ATUALIZAR_MS = 20_000; // os cartões andam sozinhos quando o robô conversa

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
                  {demoAte(l) && <span className="mt-1 block text-xs font-semibold text-[#3F6420]">Demonstração até {demoAte(l)}</span>}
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

function Botao({ titulo, ligado, dica, ocupado, onMudar }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-[var(--pp-text)]">{titulo}: <span className={ligado ? "text-[#3F6420]" : "text-[var(--pp-text-muted)]"}>{ligado ? "ligado" : "desligado"}</span></p>
        <p className="text-xs text-[var(--pp-text-muted)]">{dica}</p>
      </div>
      <PrimeButton variante={ligado ? "ghost" : "blue"} disabled={ocupado} aria-label={`${ligado ? "Desligar" : "Ligar"} ${titulo.toLowerCase()}`} onClick={onMudar}>{ligado ? "Desligar" : "Ligar"}</PrimeButton>
    </div>
  );
}

function Ficha({ lead, ocupado, onFechar, onMover, onSalvarMensagem, onDemonstracao }) {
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
        {!primeiro && (
          <div className="rounded-2xl border border-[var(--pp-border)] p-3">
            <p className="text-[13px] font-semibold text-[var(--pp-text)]">{demoAte(lead) ? `Demonstração liberada até ${demoAte(lead)}` : "Demonstração de pedidos"}</p>
            <p className="mb-2 mt-0.5 text-xs text-[var(--pp-text-muted)]">{demoAte(lead) ? "Este cliente está falando com o robô de pedidos da loja. Depois volta sozinho para o funil." : "O cliente faz um pedido de teste pelo WhatsApp e quem responde é o robô de pedidos da loja, mesmo com o atendimento desligado."}</p>
            <PrimeButton variante="ghost" disabled={ocupado} onClick={() => onDemonstracao(demoAte(lead) ? 0 : 60)}>{demoAte(lead) ? "Encerrar demonstração" : "Liberar demonstração por 1 hora"}</PrimeButton>
          </div>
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

function Ajustes({ inicial, ocupado, onSalvar }) {
  const [c, setC] = useState(inicial);
  const alternar = (k, v) => setC((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const horas = [...new Set([...HORAS, ...inicial.horarios])].sort();
  return (
    <form aria-label="Configuração do funil" className={`${cartao} flex flex-col gap-4`} onSubmit={(e) => { e.preventDefault(); onSalvar(sanearConfig(c)); }}>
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

export default function FunilVendasAdmin({ lojaId, api = funilVendasApi }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [aba, setAba] = useState("funil");
  const [ocupado, setOcupado] = useState(false);
  const [aberto, setAberto] = useState(null);
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((n) => n + 1), []);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") recarregar(); }, ATUALIZAR_MS);
    return () => clearInterval(t);
  }, [recarregar]);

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
  const zap = dados.whatsapp;
  // O funil sempre divide o número com o atendimento da própria empresa: só fala com quem foi iniciado aqui.
  const salvarConfig = (c, ok) => executar(() => api.configSalvar(lojaId, { ...c, numero_loja_id: lojaId }), ok);
  const roboFunil = config.ativo && config.numero_loja_id === lojaId;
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
      <section className={`${cartao} divide-y divide-[var(--pp-border)] !py-2`} aria-label="Robôs deste número">
        {zap?.status !== "conectado" && <p role="status" className="py-2 text-xs font-semibold text-[#8A4B12]">O WhatsApp desta empresa não está conectado. Conecte em WhatsApp → Configurações.</p>}
        <Botao titulo="Atendimento da loja" ligado={zap?.robo_ativo === true} ocupado={ocupado} dica="Responde pedidos de quem não está no funil. Ligue para demonstrar."
          onMudar={() => executar(() => api.atendimentoLoja(lojaId, !zap?.robo_ativo), zap?.robo_ativo ? "Atendimento da loja desligado." : "Atendimento da loja ligado.")} />
        <Botao titulo="Robô do funil" ligado={roboFunil} ocupado={ocupado} dica="Responde só a quem você já enviou a primeira mensagem."
          onMudar={() => salvarConfig({ ...config, ativo: !roboFunil }, roboFunil ? "Robô do funil desligado." : "Robô do funil ligado.")} />
      </section>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Seções do funil">
        {[["funil", "Funil"], ["captar", "Captar clientes"], ["config", "Configuração"]].map(([id, rotulo]) => <FilterChip key={id} role="tab" selected={aba === id} label={rotulo} onClick={() => setAba(id)} />)}
      </div>
      <AvisoCrm aviso={aviso} />
      {aba === "funil" && <Quadro leads={leads.filter((l) => l.estado !== "encerrado")} agenda={dados.agenda || []} onAbrir={setAberto} onCaptar={() => setAba("captar")} />}
      {aba === "captar" && <Captar ocupado={ocupado} onAdicionar={adicionar} />}
      {aba === "config" && <Ajustes key={JSON.stringify(config)} inicial={config} ocupado={ocupado} onSalvar={(c) => salvarConfig(c, "Configuração salva.")} />}
      {lead && <Ficha key={lead.id} lead={lead} ocupado={ocupado} onFechar={() => setAberto(null)} onMover={mover} onDemonstracao={(min) => executar(() => api.demonstracao(lojaId, lead.id, min), min ? "Demonstração liberada por 1 hora." : "Demonstração encerrada.")} onSalvarMensagem={(m) => api.editar(lojaId, lead.id, { mensagem: m }).catch(() => setAviso({ tipo: "erro", texto: "A mensagem abriu no WhatsApp, mas o texto não foi salvo no cartão." }))} />}
    </main>
  );
}
