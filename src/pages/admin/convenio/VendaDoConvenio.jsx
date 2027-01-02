// "Ver venda" do Convênio: os dados do cupom fiscal da venda, lidos do XML guardado. Sem cupom próprio,
// mostra os itens do pedido e diz como a venda está (ou será) documentada.
import { useEffect, useState } from "react";
import ChaveAcessoNota from "../../../components/admin/fiscal/ChaveAcessoNota.jsx";
import { CarregandoTexto } from "../../../components/Estados.jsx";
import { Situacao } from "../../../components/Lista.jsx";
import { PrimeButton, PrimeModal } from "../../../components/Prime.jsx";
import { formatCurrency } from "../../../lib/formatCurrency";
import { nomeDaNota, notaDaVenda, notaVale } from "../../../lib/convenioCupom";
import { CSS_DANFE_NFCE, dataHoraLocal, htmlDanfeNfce, mascaraCnpj, mascaraCpf, qrCodeDataUrl } from "../../../lib/fiscal/danfeNfceHtml";
import { postarApiFiscal } from "../../../lib/fiscal/emissaoPdv";
import { imprimirNotaFiscal } from "../../../lib/fiscal/imprimirNota";
import { situacaoDaNota } from "../../../lib/fiscal/notasFiscais";
import { baixarXml, buscarXmlDaNota, nomeArquivoXml } from "../../../lib/fiscal/xmlNota";
import { rotuloMesa, rotuloNumeroPedidoDia } from "../../../lib/numeroPedido.js";
import { fetchPedidosDePagamentos } from "../../../lib/supabase";

const TOM = { ok: "ok", erro: "erro", alerta: "destaque", neutro: "neutro" };
const dataBr = (iso) => String(iso || "").split("-").reverse().join("/") || "—";

function Dado({ rotulo, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-[var(--pp-text-muted)]">{rotulo}</dt>
      <dd className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{children}</dd>
    </div>
  );
}

/** Papel de 80 mm em um quadro isolado: o estilo do cupom não mistura com o da tela. */
function PapelDoCupom({ danfe }) {
  const [qr, setQr] = useState(null);
  const [altura, setAltura] = useState(420);
  useEffect(() => {
    let vivo = true;
    qrCodeDataUrl(danfe.qrCode).catch(() => "").then((img) => { if (vivo) setQr(img); });
    return () => { vivo = false; };
  }, [danfe]);
  if (qr === null) return <CarregandoTexto />;
  const pagina = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><style>${CSS_DANFE_NFCE}</style></head><body>${htmlDanfeNfce(danfe, { qrDataUrl: qr })}</body></html>`;
  return (
    <div className="rounded-xl bg-[var(--pp-bg)] p-3">
      <iframe title="Cupom fiscal da venda" srcDoc={pagina} data-testid="cupom-da-venda"
        onLoad={(ev) => { const h = ev.currentTarget.contentDocument?.body?.scrollHeight; if (h) setAltura(h + 2); }}
        className="mx-auto block w-[calc(80mm+3px)] max-w-full border-0 bg-white" style={{ height: altura }} />
    </div>
  );
}

function ItensDoPedido({ pedidos }) {
  if (!pedidos.length) return <p className="text-sm text-[var(--pp-text-muted)]">Não encontrei os itens originais desta venda (pedido removido ou arquivado).</p>;
  return pedidos.map((p) => (
    <div key={p.id} className="rounded-xl border border-[var(--pp-border)] p-3">
      <p className="mb-1.5 text-[13px] font-semibold text-[var(--pp-text-muted)]">{rotuloMesa(p.table) || rotuloNumeroPedidoDia(p)}</p>
      <ul className="space-y-1">
        {(p.items || []).map((it, i) => (
          <li key={i} className="flex items-start justify-between gap-3 text-sm">
            <span className="min-w-0 pp-cabe text-[var(--pp-text)]">{it.quantity}× {it.name}</span>
            <span className="shrink-0 font-semibold tabular-nums text-[#012E46]">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
          </li>
        ))}
      </ul>
    </div>
  ));
}

function DadosDoCupom({ nota, danfe, titulo = "Cupom fiscal" }) {
  const ehNfe = Number(nota.modelo) === 55;
  const quem = danfe?.consumidor || danfe?.destinatario;
  const documento = quem?.cnpj ? `CNPJ ${mascaraCnpj(quem.cnpj)}` : quem?.cpf ? `CPF ${mascaraCpf(quem.cpf)}` : "Não identificado";
  const protocolo = danfe?.protocolo?.nProt || nota.protocolo;
  const emissao = danfe?.dhEmi || nota.dhAutorizacao || nota.criadoEm;
  const situacao = situacaoDaNota(nota);
  return (
    <section aria-label={titulo}>
      <h3 className="mb-2 text-base font-semibold text-[#012E46]">{titulo}</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Dado rotulo="Número">{nomeDaNota(nota)}, série {nota.serie}</Dado>
        <Dado rotulo="Situação"><Situacao tom={TOM[situacao.tom]}>{situacao.rotulo}</Situacao></Dado>
        <Dado rotulo="Emissão">{emissao ? dataHoraLocal(emissao) : "—"}</Dado>
        <Dado rotulo={ehNfe ? "Valor da nota" : "Valor do cupom"}>{formatCurrency(danfe?.totais?.vNF ?? nota.valorTotal)}</Dado>
        {danfe && <Dado rotulo={ehNfe ? "Destinatário" : "Consumidor"}>{documento}</Dado>}
        {protocolo && <Dado rotulo="Protocolo">{protocolo}</Dado>}
      </dl>
      <ChaveAcessoNota nota={nota} />
      {nota.status === "rejeitado" && nota.xMotivo && <p className="mt-2 text-[13px] text-[var(--pp-danger)]">{nota.xMotivo}</p>}
    </section>
  );
}

/** Por que não há cupom próprio e onde a venda entra. */
function textoSemCupom(lote) {
  if (lote?.documentoFiscalId) return "Esta venda não tem cupom próprio: ela está na NF-e do lote, mostrada abaixo.";
  if (lote) return "Esta venda não tem cupom próprio válido. Ela entra na NF-e do lote, que ainda não foi emitida.";
  return "Esta venda não tem cupom fiscal válido. Ela entra na NF-e quando o lote for fechado, ou emita a nota dela em Fiscal, Venda Balcão.";
}

/** A nota como a tela usa: o que veio da lista ou, fora dela, o que o XML informa. */
async function lerNota(postar, documentoId, daLista) {
  const r = await postar({ acao: "danfe", documentoId });
  const danfe = r?.ok ? r.danfe : null;
  if (!danfe) return { nota: daLista, danfe: null, erro: r?.erro || "Não foi possível abrir o cupom fiscal." };
  const nota = daLista || {
    id: documentoId, modelo: Number(r.modelo), serie: danfe.serie, numero: danfe.numero, chave: danfe.chave, tpEmis: danfe.tpEmis,
    status: danfe.protocolo ? "autorizado" : "contingencia", ambiente: danfe.homologacao ? "homologacao" : "producao",
  };
  return { nota, danfe, modelo: Number(r.modelo) };
}

export default function VendaDoConvenio({ titulo, lote = null, notas = [], cliente, empresa, supabase, onFechar, onSegundaVia }) {
  const [venda, setVenda] = useState({ carregando: true, pedidos: [], cupom: null });
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    let vivo = true;
    const postar = (corpo) => postarApiFiscal(supabase, corpo);
    (async () => {
      const [lidos, ligada] = await Promise.all([
        fetchPedidosDePagamentos([titulo.pagamentoId]).then((pedidos) => ({ pedidos }), () => ({ pedidos: [], erro: "Não foi possível ler os itens desta venda. Feche e tente de novo." })),
        titulo.notaIndividualId ? lerNota(postar, titulo.notaIndividualId, notaDaVenda(titulo, notas)) : null,
      ]);
      let cupom = ligada;
      if (!cupom) {
        const solta = notaDaVenda(titulo, notas, lidos.pedidos.map((p) => p.id), lote?.documentoFiscalId);
        if (solta) cupom = notaVale(solta) ? await lerNota(postar, solta.id, solta) : { nota: solta, danfe: null }; // rejeitada ou cancelada: só os dados, sem papel
      }
      const doLote = !notaVale(cupom?.nota) && !ligada && lote?.documentoFiscalId ? await lerNota(postar, lote.documentoFiscalId, notas.find((n) => n.id === lote.documentoFiscalId)) : null;
      if (vivo) setVenda({ carregando: false, pedidos: lidos.pedidos, erro: lidos.erro, cupom, doLote });
    })().catch(() => { if (vivo) setVenda({ carregando: false, pedidos: [], cupom: null, erro: "Não foi possível abrir esta venda. Feche e tente de novo." }); });
    return () => { vivo = false; };
    // Lê ao abrir; a lista de notas que chega depois não refaz a consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titulo.id]);

  const { carregando, pedidos, cupom, doLote, erro } = venda;
  const imprimivel = cupom?.danfe ? cupom : doLote?.danfe ? doLote : null;
  const ehPapel = cupom?.danfe && cupom.modelo !== 55;
  const totalDoCupom = cupom?.danfe?.totais?.vNF;
  const dividida = totalDoCupom != null && Math.round(totalDoCupom * 100) !== Math.round(titulo.valor * 100);
  const postar = (corpo) => postarApiFiscal(supabase, corpo);

  async function imprimir() {
    setAviso("");
    const r = await imprimirNotaFiscal({ documentoId: imprimivel.nota.id, buscar: postar });
    if (!r.ok) setAviso(r.erro);
  }
  async function baixar() {
    setAviso("");
    const r = await buscarXmlDaNota({ documentoId: imprimivel.nota.id, buscar: postar });
    if (r.ok) baixarXml(r.xml, nomeArquivoXml(r)); else setAviso(r.erro);
  }

  return (
    <PrimeModal titulo={`Venda #${titulo.pagamentoId ?? "—"}`} subtitulo={`${dataBr(titulo.data)}, ${cliente}, ${empresa}`} onFechar={onFechar} maxWidth="max-w-xl"
      footer={!carregando && (
        <>
          <PrimeButton variante="ghost" onClick={() => onSegundaVia(titulo, { pedidos, nota: cupom?.danfe ? cupom.nota : null })}>2ª via do convênio</PrimeButton>
          {imprimivel && <PrimeButton variante="ghost" onClick={baixar}>Baixar XML</PrimeButton>}
          {imprimivel && <PrimeButton onClick={imprimir}>{cupom?.danfe ? "Imprimir cupom fiscal" : "Imprimir NF-e do lote"}</PrimeButton>}
        </>
      )}>
      {carregando ? <CarregandoTexto /> : (
        <div className="space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-[var(--pp-text)]">Valor no convênio</span>
            <span className="text-xl font-semibold tabular-nums text-[#012E46]">{formatCurrency(titulo.valor)}</span>
          </div>
          {dividida && <p className="text-[13px] text-[var(--pp-text-muted)]">O cupom é da venda inteira, de {formatCurrency(totalDoCupom)}. O restante foi pago em outra forma.</p>}
          {cupom?.nota && <DadosDoCupom nota={cupom.nota} danfe={cupom.danfe} />}
          {cupom?.erro && <p role="alert" className="text-sm text-[var(--pp-danger)]">{cupom.erro}</p>}
          {!titulo.notaIndividualId && !notaVale(cupom?.nota) && <p className="text-sm text-[var(--pp-text)]">{textoSemCupom(lote)}</p>}
          {erro && !ehPapel && <p role="alert" className="text-sm text-[var(--pp-danger)]">{erro}</p>}
          {ehPapel ? <PapelDoCupom danfe={cupom.danfe} /> : !erro && <ItensDoPedido pedidos={pedidos} />}
          {doLote?.nota && <DadosDoCupom titulo="NF-e do lote" nota={doLote.nota} danfe={doLote.danfe} />}
          {doLote?.erro && <p role="alert" className="text-sm text-[var(--pp-danger)]">{doLote.erro}</p>}
          {aviso && <p role="alert" className="text-sm text-[var(--pp-danger)]">{aviso}</p>}
        </div>
      )}
    </PrimeModal>
  );
}
