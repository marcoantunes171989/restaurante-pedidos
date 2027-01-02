// Pedidos do iFood da loja: busca, ações (aceitar, recusar, pronto, despachar) e nota.
// Usado pela tela iFood, pelo Caixa e pela Central de Pedidos — uma só regra para os três.
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { PrimeModal } from "../Prime.jsx";
import PainelNota from "../admin/fiscal/PainelNota.jsx";
import useEmissaoDaVenda from "../admin/fiscal/useEmissaoDaVenda.js";
import { listarDocumentosFiscais } from "../../lib/fiscal/notasFiscais";
import { buscarConfigFiscalVenda, buscarEmitenteFiscal, configVendaParaSelo } from "../../lib/fiscal/fiscalApi";
import { abrirJanelaDeImpressao } from "../../lib/fiscal/imprimirNota";
import { registrarVendaCaixa } from "../../lib/fiscal/vendaCaixa";
import { pedidosComNota } from "../../lib/fiscal/vendasSemNota.js";
import { normalizarEntregaNfce } from "../../lib/fiscal/entregaNfce";
import { tocarSomAlerta } from "../../lib/notificacoes";
import { ContextoCaixaDoComputador } from "../../lib/caixaDoComputador.js";
import { agruparPorColuna, baixarPedidoDoIfood, chamarIfood, dadosDaNotaDoIfood, mensagemDaBaixa, pedidoDoApp } from "../../lib/ifood";
import { botao, botaoLeve, campo } from "./estilosIfood";

const ATUALIZAR_MS = 15000;
// Fora da tela iFood, loja sem a integração ligada só é consultada de vez em quando.
const DESLIGADO_MS = 5 * 60000;

export default function useIfoodPedidos({
  supabase, lojaId, orders = [], produtos = [], formasPagamento = [], ctxFiscal = {}, impressoras = [], onMarcarPronto,
  economico = false,
}) {
  const { caixaId } = useContext(ContextoCaixaDoComputador);
  const [dados, setDados] = useState({ carregando: true, pedidos: [], config: null, erro: "" });
  const [fiscal, setFiscal] = useState({ emitente: null, config: null });
  const [comNota, setComNota] = useState(() => new Set());
  const [agora, setAgora] = useState(() => Date.now());
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState("");
  const [recusa, setRecusa] = useState(null); // { pedido, motivos, codigo }
  const [nota, setNota] = useState(null);     // venda aberta para emitir a nota
  const novosAntes = useRef(0);
  const ligado = dados.config?.ativo === true;
  const temNovo = dados.pedidos.some((p) => p.status === "novo");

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
    // Diferença entre o relógio do servidor e o do aparelho, para contar o prazo de aceite certo.
    const desvio = r.agora ? Date.parse(r.agora) - Date.now() : 0;
    setAgora(Date.now());
    setDados({ carregando: false, erro: "", ...r, desvio });
  }, [supabase, lojaId]);

  const intervalo = economico && !ligado ? DESLIGADO_MS : ATUALIZAR_MS;
  useEffect(() => {
    if (lojaId == null) return undefined;
    const primeira = setTimeout(() => carregar(), 0);
    return () => clearTimeout(primeira);
  }, [carregar, lojaId]);
  useEffect(() => {
    if (lojaId == null) return undefined;
    const id = setInterval(() => { if (!document.hidden) carregar(); }, intervalo);
    return () => clearInterval(id);
  }, [carregar, lojaId, intervalo]);
  useEffect(() => {
    if (!temNovo) return undefined;
    const id = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [temNovo]);
  const precisaFiscal = lojaId != null && (!economico || ligado);
  useEffect(() => {
    if (!precisaFiscal) return undefined;
    let vivo = true;
    recarregarNotas();
    Promise.all([buscarEmitenteFiscal(supabase, lojaId), buscarConfigFiscalVenda(supabase, lojaId)])
      .then(([emitente, c]) => { if (vivo) setFiscal({ emitente, config: configVendaParaSelo(c) }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [supabase, lojaId, precisaFiscal, recarregarNotas]);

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
    const { data: baixa, error } = await baixarPedidoDoIfood(supabase, p.id, caixaId);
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
    const { data: baixa, error } = await baixarPedidoDoIfood(supabase, p.id, caixaId);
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

  const propsDoCartao = (p) => ({
    pedido: p, agora: agora + (dados.desvio || 0), produtos, ocupado: ocupado || emissao.ocupado,
    temNota: comNota.has(String(p.pedido_id)), podeReceber: dados.podeReceber, emissaoLigada: emissao.emissaoLigada,
    onAceitar: (x) => executar("aceitar", { id: x.id }), onRecusar: abrirRecusa, onPronto: onMarcarPronto ? pronto : undefined, onDespachar: despachar,
    onVincular: (x, indice, produtoId) => executar("vincular", { id: x.id, indice, produtoId }),
    onNota: abrirNota, onEstornoResolvido: (x) => executar("estorno_resolvido", { id: x.id }),
  });

  const avisoNota = emissao.resultado && (
        <div role="status" className={`flex flex-wrap items-center gap-2 text-[13px] font-semibold ${emissao.resultado.ok ? "text-[var(--pp-success)]" : "text-[var(--pp-danger)]"}`}>
          <span>{emissao.resultado.texto}</span>
          {emissao.resultado.documentoId && <button type="button" className={botaoLeve} onClick={emissao.imprimir}>Imprimir nota fiscal</button>}
        </div>
  );

  const modais = (
    <>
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
          {emissao.resultado && !emissao.resultado.ok && <p role="alert" className="mt-2 text-[12px] font-semibold text-[var(--pp-danger)]">{emissao.resultado.texto}</p>}
        </PrimeModal>
      )}
    </>
  );

  return { dados, colunas, formas, marketplaces: entrega.marketplaces, carregar, ocupado, msg, setMsg, avisoNota, modais, propsDoCartao };
}
