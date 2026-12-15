import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Settings, ShoppingBag } from "lucide-react";
import { PageHeader, PrimeModal } from "../../components/Prime.jsx";
import PainelNota from "../../components/admin/fiscal/PainelNota.jsx";
import useEmissaoDaVenda from "../../components/admin/fiscal/useEmissaoDaVenda.js";
import { listarDocumentosFiscais } from "../../lib/fiscal/notasFiscais";
import { buscarConfigFiscalVenda, buscarEmitenteFiscal, configVendaParaSelo } from "../../lib/fiscal/fiscalApi";
import { abrirJanelaDeImpressao } from "../../lib/fiscal/imprimirNota";
import { registrarVendaCaixa } from "../../lib/fiscal/vendaCaixa";
import { pedidosComNota } from "../../lib/fiscal/vendasSemNota.js";
import { normalizarEntregaNfce } from "../../lib/fiscal/entregaNfce";
import { tocarSomAlerta } from "../../lib/notificacoes";
import {
  agruparPorColuna, brl, chamarIfood, dadosDaNotaDoIfood, hora, mensagemDaBaixa, pedidoDoApp, prazoDeAceite, rotuloEntrega, rotuloPagamento,
} from "../../lib/ifood";

const ATUALIZAR_MS = 15000;
const botao = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";
const botaoLeve = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:border-[#012E46] disabled:opacity-45";
const campo = "mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-[13px] text-[var(--pp-text)]";
const chip = "rounded-md border border-[var(--pp-border)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--pp-text-body)]";

function Vinculo({ item, produtos, onVincular, ocupado }) {
  return (
    <label className="mt-1 block text-[11px] font-semibold text-[#8A5200]">
      Sem produto na loja (nota e estoque não funcionam)
      <select className={campo} disabled={ocupado} value="" onChange={(e) => e.target.value && onVincular(Number(e.target.value))} aria-label={`Vincular ${item.name}`}>
        <option value="">Vincular a um produto…</option>
        {produtos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );
}

export function CartaoIfood({ pedido: p, coluna, agora, produtos, ocupado, temNota, podeReceber, emissaoLigada, onAceitar, onRecusar, onPronto, onDespachar, onVincular, onNota, onEstornoResolvido }) {
  const prazo = coluna === "novos" ? prazoDeAceite(p.confirmar_ate, agora) : null;
  const cancelado = p.status === "cancelado";
  const nomeDoBotao = p.tipo === "DELIVERY" ? (p.entregue_por === "MERCHANT" ? "Saiu para entrega" : "Entregue ao motoboy") : "Entregue ao cliente";
  return (
    <article className={`rounded-2xl border bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.05)] ${p.estorno_pendente ? "border-[#C81E4A]" : "border-[var(--pp-border)]"}`} data-testid="cartao-ifood">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[#012E46]">#{p.numero_ifood || p.id}{p.teste && <span className={`${chip} ml-1.5`}>teste</span>}</p>
          <p className="break-words text-[13px] text-[var(--pp-text)]">{p.cliente}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[14px] font-semibold tabular-nums text-[var(--pp-text)]">{brl(p.total)}</p>
          {prazo
            ? <p className={`text-[12px] font-semibold tabular-nums ${prazo.urgente ? "text-[#C81E4A]" : "text-[var(--pp-text-muted)]"}`}>aceitar em {prazo.texto}</p>
            : <p className="text-[12px] text-[var(--pp-text-muted)]">{hora(p.criado_em)}</p>}
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <span className={chip}>{rotuloEntrega(p)}</span>
        {p.codigo_retirada && <span className={chip}>código {p.codigo_retirada}</span>}
        {p.agendado_para && <span className={chip}>agendado {hora(p.agendado_para)}</span>}
        {cancelado && <span className={`${chip} !border-[#C81E4A] !text-[#C81E4A]`}>cancelado</span>}
      </div>
      <ul className="mt-2 space-y-1 border-t border-[var(--pp-border)] pt-2">
        {(p.itens || []).map((it, i) => (
          <li key={i} className="text-[13px] text-[var(--pp-text)]">
            <span className="font-semibold">{it.quantity}×</span> {it.name}
            {it.selectedOptions?.length > 0 && <span className="block pl-5 text-[12px] text-[var(--pp-text-body)]">{it.selectedOptions.map((o) => o.nome).join(", ")}</span>}
            {it.observation && <span className="block pl-5 text-[12px] font-semibold text-[#8A5200]">{it.observation}</span>}
            {it.semVinculo && !cancelado && <Vinculo item={it} produtos={produtos} ocupado={ocupado} onVincular={(id) => onVincular(p, i, id)} />}
          </li>
        ))}
      </ul>
      {p.observacao && <p className="mt-2 text-[12px] font-semibold text-[#8A5200]">{p.observacao}</p>}
      <p className={`mt-2 text-[12px] font-semibold ${p.pagamento_tipo === "online" ? "text-[#1F7A3D]" : "text-[#8A5200]"}`}>{rotuloPagamento(p)}</p>
      {p.aviso && <p role="status" className="mt-1 text-[12px] font-semibold text-[#C81E4A]">{p.aviso}</p>}
      {p.estorno_pendente && (
        <div className="mt-1.5">
          <p className="text-[12px] font-semibold text-[#C81E4A]">A venda já estava fechada: faça o estorno em Vendas e cancele a nota, se houver.</p>
          <button type="button" className={`${botaoLeve} mt-1`} disabled={ocupado || !podeReceber} onClick={() => onEstornoResolvido(p)}>Já estornei</button>
        </div>
      )}

      {coluna === "novos" && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${botao} flex-1`} disabled={ocupado} onClick={() => onAceitar(p)}>Aceitar</button>
          <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => onRecusar(p)}>Recusar</button>
        </div>
      )}
      {coluna === "preparo" && (
        <div className="mt-3 flex gap-2">
          {p.pedido_id
            ? <button type="button" className={`${botao} flex-1`} disabled={ocupado} onClick={() => onPronto(p)}>Marcar pronto</button>
            : <p className="flex-1 self-center text-[12px] text-[var(--pp-text-muted)]">Entra na cozinha {p.preparar_em ? `às ${hora(p.preparar_em)}` : "em instantes"}.</p>}
          <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => onRecusar(p)}>Cancelar</button>
        </div>
      )}
      {coluna === "prontos" && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${botao} flex-1`} disabled={ocupado || !podeReceber} onClick={() => onDespachar(p)}>{nomeDoBotao}</button>
          <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => onRecusar(p)}>Cancelar</button>
        </div>
      )}
      {coluna === "finalizados" && !cancelado && p.pago_em && (
        temNota
          ? <p className="mt-2 text-[12px] font-semibold text-[#1F7A3D]">Nota fiscal registrada</p>
          : emissaoLigada && <button type="button" className={`${botaoLeve} mt-3 w-full`} disabled={ocupado} onClick={() => onNota(p)}>Emitir NFC-e / NF-e</button>
      )}
    </article>
  );
}

function ModalConfig({ config, formas, credenciais, permiteTeste, ocupado, erro, onFechar, onSalvar, onTestar, onSimular }) {
  const [c, setC] = useState(() => {
    const porTipo = (re) => formas.find((f) => re.test(`${f.tipo} ${f.nome}`))?.id ?? "";
    return {
      ...config,
      formaOnlineId: config.formaOnlineId ?? porTipo(/ifood/i),
      formaDinheiroId: config.formaDinheiroId ?? porTipo(/dinheiro/i),
      formaCartaoId: config.formaCartaoId ?? porTipo(/cartao|cartão/i),
    };
  });
  const muda = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const chave = (k, rotulo) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[13px] text-[var(--pp-text)]">
      <input type="checkbox" className="h-5 w-5 accent-[#012E46]" checked={!!c[k]} onChange={(e) => muda(k, e.target.checked)} />{rotulo}
    </label>
  );
  const forma = (k, rotulo) => (
    <label className="block text-[12px] font-semibold text-[var(--pp-text-body)]">{rotulo}
      <select className={campo} value={c[k] ?? ""} onChange={(e) => muda(k, e.target.value)}>
        <option value="">Escolha…</option>
        {formas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
      </select>
    </label>
  );
  return (
    <PrimeModal titulo="Configurar iFood" onFechar={onFechar} footer={<>
      <button type="button" className={botaoLeve} onClick={onFechar}>Fechar</button>
      <button type="button" className={botao} disabled={ocupado} onClick={() => onSalvar(c)}>Salvar</button>
    </>}>
      <label className="block text-[12px] font-semibold text-[var(--pp-text-body)]">ID da loja no iFood (merchantId)
        <input className={campo} value={c.merchantId} onChange={(e) => muda("merchantId", e.target.value)} placeholder="Está no Portal do Parceiro do iFood" />
      </label>
      <div className="mt-3">
        {chave("ativo", "Receber pedidos do iFood")}
        {chave("aceitarAutomatico", "Aceitar pedidos automaticamente")}
        {chave("nfceAutomatica", "Emitir a NFC-e ao despachar")}
      </div>
      <p className="mt-3 text-[12px] text-[var(--pp-text-muted)]">Como cada venda do iFood entra no caixa (cadastre em Formas de Pagamento):</p>
      <div className="mt-1.5 space-y-2">
        {forma("formaOnlineId", "Pago no iFood")}
        {forma("formaDinheiroId", "Dinheiro na entrega")}
        {forma("formaCartaoId", "Cartão na entrega")}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={botaoLeve} disabled={ocupado || !credenciais} onClick={onTestar}>Testar conexão</button>
        {permiteTeste && <button type="button" className={botaoLeve} disabled={ocupado} onClick={onSimular}>Criar pedido de teste</button>}
      </div>
      {!credenciais && <p className="mt-2 text-[12px] font-semibold text-[#8A5200]">As chaves do aplicativo iFood ainda não estão no servidor. O suporte precisa cadastrar IFOOD_CLIENT_ID e IFOOD_CLIENT_SECRET.</p>}
      {erro && <p role="alert" className="mt-2 text-[12px] font-semibold text-[#C81E4A]">{erro}</p>}
    </PrimeModal>
  );
}

export default function IfoodAdmin({
  supabase, lojaInfo, orders = [], produtos = [], formasPagamento = [], ctxFiscal = {}, impressoras = [], onMarcarPronto,
}) {
  const lojaId = lojaInfo?.id ?? null;
  const [dados, setDados] = useState({ carregando: true, pedidos: [], config: null, erro: "" });
  const [fiscal, setFiscal] = useState({ emitente: null, config: null });
  const [comNota, setComNota] = useState(() => new Set());
  const [agora, setAgora] = useState(() => Date.now());
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState("");
  const [configAberta, setConfigAberta] = useState(false);
  const [erroConfig, setErroConfig] = useState("");
  const [recusa, setRecusa] = useState(null); // { pedido, motivos, codigo }
  const [nota, setNota] = useState(null);     // venda aberta para emitir a nota
  const novosAntes = useRef(0);

  const recarregarNotas = useCallback(() => {
    listarDocumentosFiscais(supabase, lojaId, { limite: 200 })
      .then((docs) => setComNota(new Set([...pedidosComNota(docs)].map(String))))
      .catch(() => {});
  }, [supabase, lojaId]);

  const carregar = useCallback(async (forcar = false) => {
    const r = await chamarIfood(supabase, "painel", lojaId, forcar ? { forcar: true } : {});
    if (!r.ok) { setDados((d) => ({ ...d, carregando: false, erro: r.erro })); return; }
    const novos = r.pedidos.filter((p) => p.status === "novo").length;
    if (novos > novosAntes.current) tocarSomAlerta();
    novosAntes.current = novos;
    setDados({ carregando: false, erro: "", ...r });
  }, [supabase, lojaId]);

  useEffect(() => {
    if (lojaId == null) return undefined;
    const primeira = setTimeout(() => carregar(), 0);
    const id = setInterval(() => { if (!document.hidden) carregar(); }, ATUALIZAR_MS);
    return () => { clearTimeout(primeira); clearInterval(id); };
  }, [carregar, lojaId]);
  useEffect(() => { const id = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (lojaId == null) return undefined;
    let vivo = true;
    recarregarNotas();
    Promise.all([buscarEmitenteFiscal(supabase, lojaId), buscarConfigFiscalVenda(supabase, lojaId)])
      .then(([emitente, c]) => { if (vivo) setFiscal({ emitente, config: configVendaParaSelo(c) }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [supabase, lojaId, recarregarNotas]);

  const emissao = useEmissaoDaVenda({
    supabase, fiscal, produtos, formasPagamento, ctxFiscal, impressoras,
    onEmitida: useCallback(() => { setNota(null); recarregarNotas(); }, [recarregarNotas]),
  });
  const entregaConfig = fiscal.config?.entregaNfce;
  const entrega = useMemo(() => normalizarEntregaNfce(entregaConfig), [entregaConfig]);

  const colunas = useMemo(() => agruparPorColuna(dados.pedidos), [dados.pedidos]);
  const formas = useMemo(() => formasPagamento.filter((f) => f.ativo !== false && f.active !== false), [formasPagamento]);

  const executar = async (acao, extra = {}) => {
    setOcupado(true); setMsg("");
    const r = await chamarIfood(supabase, acao, lojaId, extra);
    if (!r.ok) setMsg(r.erro);
    await carregar();
    setOcupado(false);
    return r;
  };

  const vendaDoPedido = (p, baixa, existente) => ({
    pedidosIds: [p.pedido_id], pedidos: [pedidoDoApp(p, lojaId)], composicao: baixa.composicao,
    pagamento: { total: baixa.total, troco: 0, detalhes: [{ forma: baixa.forma, valor: baixa.total }] },
    total: baixa.total, mesa: pedidoDoApp(p, lojaId).table, comandas: [`IFOOD-${p.numero_ifood || p.id}`], tipo: "nfce", tentativa: 0,
    notaCaixa: existente ?? dadosDaNotaDoIfood(p, { entregaAtiva: entrega.ativo, marketplaces: entrega.marketplaces }),
  });

  // Fecha a venda (se ainda não foi), guarda para a nota e avisa o iFood.
  const despachar = async (p) => {
    const automatica = dados.config?.nfceAutomatica && emissao.nfceDisponivel;
    // Janela de impressão tem que abrir no clique, antes de qualquer espera (senão o navegador bloqueia).
    const janelas = automatica ? emissao.impressorasNfce.map(() => abrirJanelaDeImpressao()) : [];
    setOcupado(true); setMsg(""); emissao.setResultado(null);
    const { data: baixa, error } = await supabase.rpc("app_ifood_baixar", { p_ifood_pedido_id: p.id });
    if (error || !baixa?.ok) {
      janelas.forEach((j) => j?.close?.());
      setMsg(mensagemDaBaixa(error)); setOcupado(false); return;
    }
    const venda = vendaDoPedido(p, baixa);
    const registro = await registrarVendaCaixa(supabase, {
      lojaId, codigo: `IFOOD-${p.id}`, tipo: "nfce", mesa: venda.mesa, pedidos: venda.pedidos,
      composicao: venda.composicao, pagamento: venda.pagamento, notaCaixa: venda.notaCaixa,
    });
    const r = await chamarIfood(supabase, "despachar", lojaId, { id: p.id });
    if (!r.ok) setMsg(`Venda fechada, mas o iFood não foi avisado: ${r.erro}`);
    else if (!registro.ok) setMsg(registro.erro);
    if (automatica) {
      // Entrega com endereço na nota precisa de conferência (IBGE do município): abre o formulário preenchido.
      if (entrega.ativo && p.tipo === "DELIVERY") { janelas.forEach((j) => j?.close?.()); setNota({ pedido: p, venda }); }
      else {
        const documento = String(p.documento || "");
        await emissao.emitir(venda, { modelo: 65, cpf: documento.length === 11 ? documento : "", destinatario: null }, janelas, emissao.impressorasNfce.map((i) => i.destino));
      }
    }
    await carregar();
    setOcupado(false);
  };

  const abrirNota = async (p) => {
    emissao.setResultado(null);
    setOcupado(true);
    // A baixa é repetível: numa venda já fechada só devolve os valores.
    const { data: baixa, error } = await supabase.rpc("app_ifood_baixar", { p_ifood_pedido_id: p.id });
    setOcupado(false);
    if (error || !baixa?.ok) { setMsg(mensagemDaBaixa(error)); return; }
    setNota({ pedido: p, venda: vendaDoPedido(p, baixa) });
  };

  const pronto = async (p) => {
    const atual = orders.find((o) => o.id === p.pedido_id);
    setOcupado(true);
    if (!atual || !["ready", "delivered"].includes(atual.status)) await onMarcarPronto?.(p.pedido_id);
    await carregar(true);
    setOcupado(false);
  };

  const abrirRecusa = async (p) => {
    setOcupado(true); setMsg("");
    const r = await chamarIfood(supabase, "motivos", lojaId, { id: p.id });
    setOcupado(false);
    if (!r.ok) { setMsg(r.erro); return; }
    setRecusa({ pedido: p, motivos: r.motivos || [], codigo: "" });
  };

  const salvarConfig = async (config) => {
    setOcupado(true); setErroConfig("");
    const r = await chamarIfood(supabase, "config_salvar", lojaId, { config });
    setOcupado(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setConfigAberta(false);
    carregar(true);
  };

  const acaoConfig = async (acao, ok) => {
    setOcupado(true); setErroConfig("");
    const r = await chamarIfood(supabase, acao, lojaId);
    setOcupado(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setMsg(ok); setConfigAberta(false);
    carregar();
  };

  const config = dados.config;
  const situacao = !config?.merchantId || !config?.ativo
    ? { valor: "Desligado", tom: "alerta" }
    : config.ultimoErro || !dados.credenciaisNoServidor
      ? { valor: "Com problema", tom: "erro" }
      : { valor: "Conectado", tom: "ok" };

  return (
    <section className="pdv-toque space-y-3" data-testid="ifood-tela">
      <PageHeader
        icone={<ShoppingBag />} titulo="iFood" descricao="Aceite, acompanhe a cozinha e despache."
        indicadores={config ? [{ valor: situacao.valor, rotulo: config.ultimaSincronizacao ? `· atualizado ${hora(config.ultimaSincronizacao)}` : "", tom: situacao.tom }] : []}
        acao={
          <div className="flex gap-2">
            <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => carregar(true)}><RefreshCw size={15} aria-hidden="true" />Atualizar</button>
            {dados.podeConfigurar && <button type="button" className={botao} onClick={() => { setErroConfig(""); setConfigAberta(true); }}><Settings size={15} aria-hidden="true" />Configurar</button>}
          </div>
        }
      />

      {dados.erro && <p role="alert" className="text-[13px] font-semibold text-[#C81E4A]">{dados.erro}</p>}
      {config?.ultimoErro && <p className="text-[12px] font-semibold text-[#C81E4A]">Última busca no iFood: {config.ultimoErro}</p>}
      {msg && <p role="status" className="text-[13px] font-semibold text-[#8A5200]">{msg}</p>}
      {emissao.resultado && (
        <div role="status" className={`flex flex-wrap items-center gap-2 text-[13px] font-semibold ${emissao.resultado.ok ? "text-[#1F7A3D]" : "text-[#C81E4A]"}`}>
          <span>{emissao.resultado.texto}</span>
          {emissao.resultado.documentoId && <button type="button" className={botaoLeve} onClick={emissao.imprimir}>Imprimir nota fiscal</button>}
        </div>
      )}
      {!dados.carregando && config && !config.merchantId && (
        <div className="rounded-2xl border border-dashed border-[var(--pp-border)] p-5 text-center">
          <p className="text-[14px] font-semibold text-[#012E46]">Ligue sua loja ao iFood</p>
          <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">Autorize o Pedido Prime no Portal do Parceiro do iFood, copie o ID da loja e toque em Configurar.</p>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {colunas.map((col) => (
          <div key={col.id} className="min-w-0 rounded-2xl border border-[var(--pp-border)] bg-white p-2" data-testid={`coluna-${col.id}`}>
            <h2 className="flex items-center justify-between px-1 py-1 text-[13px] font-semibold text-[#012E46]">
              {col.titulo}
              <span className={`rounded-full px-2 py-0.5 text-[12px] ${col.id === "novos" && col.pedidos.length ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] text-[var(--pp-text-muted)]"}`}>{col.pedidos.length}</span>
            </h2>
            <div className="mt-1 space-y-2">
              {col.pedidos.length === 0 && <p className="px-1 py-4 text-center text-[12px] text-[var(--pp-text-muted)]">{dados.carregando ? "Carregando…" : col.vazio}</p>}
              {col.pedidos.map((p) => (
                <CartaoIfood
                  key={p.id} pedido={p} coluna={col.id} agora={agora} produtos={produtos} ocupado={ocupado || emissao.ocupado}
                  temNota={comNota.has(String(p.pedido_id))} podeReceber={dados.podeReceber} emissaoLigada={emissao.emissaoLigada}
                  onAceitar={(x) => executar("aceitar", { id: x.id })} onRecusar={abrirRecusa} onPronto={pronto} onDespachar={despachar}
                  onVincular={(x, indice, produtoId) => executar("vincular", { id: x.id, indice, produtoId })}
                  onNota={abrirNota} onEstornoResolvido={(x) => executar("estorno_resolvido", { id: x.id })}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {configAberta && config && (
        <ModalConfig
          config={config} formas={formas} credenciais={dados.credenciaisNoServidor} permiteTeste={dados.permiteTeste} ocupado={ocupado} erro={erroConfig}
          onFechar={() => setConfigAberta(false)} onSalvar={salvarConfig}
          onTestar={() => acaoConfig("testar_conexao", "Conexão com o iFood funcionando.")}
          onSimular={() => acaoConfig("simular", "Pedido de teste criado.")}
        />
      )}
      {recusa && (
        <PrimeModal titulo={`Cancelar pedido #${recusa.pedido.numero_ifood || recusa.pedido.id}`} onFechar={() => setRecusa(null)} footer={<>
          <button type="button" className={botaoLeve} onClick={() => setRecusa(null)}>Voltar</button>
          <button type="button" className={botao} disabled={!recusa.codigo || ocupado} onClick={async () => {
            const m = recusa.motivos.find((x) => x.codigo === recusa.codigo);
            const r = await executar("cancelar", { id: recusa.pedido.id, codigo: recusa.codigo, descricao: m?.descricao });
            if (r.ok) setRecusa(null);
          }}>Cancelar no iFood</button>
        </>}>
          <p className="text-[13px] text-[var(--pp-text-body)]">Escolha o motivo aceito pelo iFood. Cancelamentos afetam a avaliação da loja.</p>
          <select className={campo} value={recusa.codigo} onChange={(e) => setRecusa({ ...recusa, codigo: e.target.value })} aria-label="Motivo do cancelamento">
            <option value="">Escolha o motivo…</option>
            {recusa.motivos.map((m) => <option key={m.codigo} value={m.codigo}>{m.descricao}</option>)}
          </select>
        </PrimeModal>
      )}
      {nota && (
        <PrimeModal titulo={`Nota fiscal · #${nota.pedido.numero_ifood || nota.pedido.id}`} maxWidth="max-w-2xl" onFechar={() => setNota(null)}>
          <PainelNota
            venda={nota.venda} supabase={supabase} nfceDisponivel={emissao.nfceDisponivel} nfeDisponivel={emissao.nfeDisponivel} entregaConfig={entregaConfig}
            ufEmitente={fiscal.emitente?.uf} ocupado={emissao.ocupado} onEmitir={emissao.emitir}
            impressorasNfce={emissao.impressorasNfce} impressorasNfe={emissao.impressorasNfe}
          />
          {emissao.resultado && !emissao.resultado.ok && <p role="alert" className="mt-2 text-[12px] font-semibold text-[#C81E4A]">{emissao.resultado.texto}</p>}
        </PrimeModal>
      )}
    </section>
  );
}
