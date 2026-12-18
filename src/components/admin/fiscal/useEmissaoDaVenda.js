import { useCallback, useState } from "react";
import { emitirNotaDaVenda, ambienteNfceDaLoja, ambienteNfeDaLoja, postarApiFiscal } from "../../../lib/fiscal/emissaoPdv";
import { imprimirNotaFiscal, fecharJanelasDeImpressao } from "../../../lib/fiscal/imprimirNota";

// Emite (e imprime) a nota de uma venda já paga — mesma regra para Venda Balcão e iFood.
export default function useEmissaoDaVenda({ supabase, fiscal, produtos, formasPagamento, ctxFiscal, impressoras = [], onEmitida }) {
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState(null);
  const nfceDisponivel = !!ambienteNfceDaLoja(fiscal.emitente);
  const nfeDisponivel = !!ambienteNfeDaLoja(fiscal.emitente);
  const emissaoLigada = nfceDisponivel || nfeDisponivel;
  // Mesma trava do caixa (CashierPdv.jsx/CentralDoCaixa.jsx): só sai sozinha quando há impressora(s)
  // ATIVA(s) marcada(s) "imprime sozinho" em Setor Impressoras p/ aquele tipo de documento — uma
  // cópia por impressora marcada.
  const impressorasNfce = impressoras.filter((i) => i.ativo !== false && i.imprimeNfce && i.impressaoAuto !== false);
  const impressorasNfe = impressoras.filter((i) => i.ativo !== false && i.imprimeNfe && i.impressaoAuto !== false);

  const emitir = useCallback(async (venda, nota, janelas = [], impressorasQz = []) => {
    setOcupado(true); setResultado(null);
    let resposta = null;
    try {
      const n = await emitirNotaDaVenda({
        supabase, emitente: fiscal.emitente, pedidos: venda.pedidos, produtos, composicao: venda.composicao, pagamento: venda.pagamento,
        formas: formasPagamento, config: fiscal.config || {}, ctxFiscal, modelo: nota.modelo, cpf: nota.cpf, destinatario: nota.destinatario,
        entrega: nota.entrega, entregaOpcoes: nota.entregaOpcoes, tentativa: venda.tentativa || 0,
      });
      resposta = n;
      const ok = ["autorizada", "contingencia"].includes(n.estado);
      const existe = !!n.documentoId || ok;
      if (n.estado === "fora") setResultado({ ok: false, texto: "A emissão de notas está desligada neste ambiente." });
      else setResultado({ ok, documentoId: ok ? n.documentoId : null, texto: [n.titulo, n.detalhe].filter(Boolean).join(": ") + (existe && n.estado !== "autorizada" ? " A nota está em Notas emitidas." : "") });
      if (existe) onEmitida?.(n);
      // Autorizada/contingência: imprime sozinha na(s) janela(s) já aberta(s) no clique; qualquer
      // outro resultado (rejeitada, erro) fecha a(s) janela(s) em branco — o operador ainda pode
      // imprimir depois pelo botão "Imprimir nota fiscal" se a nota existir.
      if (janelas.some(Boolean) || impressorasQz.some(Boolean)) {
        if (ok && n.documentoId) {
          imprimirNotaFiscal({ documentoId: n.documentoId, buscar: (corpo) => postarApiFiscal(supabase, corpo), janelas, impressorasQz, segundaViaNaoFiscal: {} })
            .then((r) => { if (!r.ok) setResultado((x) => (x ? { ...x, texto: r.erro } : x)); });
        } else fecharJanelasDeImpressao(janelas);
      }
    } catch {
      setResultado({ ok: false, texto: "Não foi possível emitir agora. Tente de novo." });
      fecharJanelasDeImpressao(janelas);
    } finally { setOcupado(false); }
    return resposta;
  }, [supabase, fiscal, produtos, formasPagamento, ctxFiscal, onEmitida]);

  // Reimpressão da nota emitida, com a 2ª via "cupom não fiscal" com assinatura (mesma regra do caixa,
  // CashierPdv). A venda do balcão não guarda nome/telefone do cliente aqui: a 2ª via sai sem esses dados.
  const imprimir = async () => {
    const retorno = await imprimirNotaFiscal({
      documentoId: resultado.documentoId,
      buscar: (corpo) => postarApiFiscal(supabase, corpo),
      segundaViaNaoFiscal: {},
    });
    if (!retorno.ok) setResultado((atual) => ({ ...atual, texto: retorno.erro }));
  };

  return { nfceDisponivel, nfeDisponivel, emissaoLigada, impressorasNfce, impressorasNfe, emitir, imprimir, ocupado, resultado, setResultado };
}
