import { useMemo, useState } from "react";
import { Receipt } from "lucide-react";
import ModalCentral from "../../ModalCentral.jsx";
import { documentoCupomSemValorFiscal, AVISO_CUPOM_NAO_FISCAL } from "../../../lib/fiscal/danfeNfceHtml";
import { PrimeButton } from "../../Prime.jsx";

// "Ver venda" da tela Venda Balcão: consulta dos produtos e valores ANTES de efetivar a nota. Usa o mesmo layout do cupom da NFC-e
// (80 mm), sem as informações fiscais (chave, QR Code, número, protocolo e tributos).
export const AVISO_PREVIA = AVISO_CUPOM_NAO_FISCAL;
const centavos = (v) => Math.round((Number(v) || 0) * 100);

/** Itens e linhas de total da venda, como o caixa cobrou (venda sem registro: só os produtos e o subtotal). */
// eslint-disable-next-line react-refresh/only-export-components -- exportado junto do componente e importado por outros arquivos; só afeta a recarga a quente no DEV
export function dadosDoCupom(venda) {
  const itens = (venda?.pedidos || []).flatMap((o) => (o.items || []).map((it) => ({
    codigo: it.productId ?? it.produtoId ?? "", nome: it.name || "", quantidade: Number(it.quantity) || 0, unitario: Number(it.price) || 0,
    total: Math.round((Number(it.price) || 0) * (Number(it.quantity) || 0) * 100) / 100,
  })));
  const c = venda?.composicao;
  const subtotal = c ? c.subtotal : venda?.total;
  const acrescimos = c ? (centavos(c.taxaServico) + centavos(c.acrescimo)) / 100 : 0;
  const descontos = c ? (centavos(c.descontoManual) + centavos(c.descontoCupom)) / 100 : 0;
  const pagamentos = venda?.pagamento?.detalhes || [];
  const troco = Number(venda?.pagamento?.troco) || 0;
  return { itens, subtotal, acrescimos, descontos, total: venda?.total, pagamentos, troco };
}

/** Dados no formato do layout do cupom. */
// eslint-disable-next-line react-refresh/only-export-components -- exportado junto do componente e importado por outros arquivos; só afeta a recarga a quente no DEV
export function dadosDoLayout(venda, lojaInfo, emitente) {
  const d = dadosDoCupom(venda);
  const e = emitente || {};
  const endereco = [[e.logradouro, e.numero, e.complemento].filter(Boolean).join(", "), e.bairro,
    [e.municipio, e.uf].filter(Boolean).join(" - "), e.cep ? `CEP ${e.cep}` : ""].filter(Boolean).join(" · ");
  return {
    emitente: { cnpj: lojaInfo?.documento || e.cnpj || "", nome: e.razaoSocial || lojaInfo?.nome || "", endereco },
    itens: d.itens.map((i) => ({ cProd: i.codigo, xProd: i.nome, qCom: i.quantidade, uCom: "UN", vUnCom: i.unitario, vProd: i.total })),
    totais: { qtdItens: d.itens.length, vProd: d.subtotal, vAcresc: d.acrescimos, vDesc: d.descontos, vNF: d.total },
    pagamentos: d.pagamentos, troco: d.troco,
    identificacao: [venda?.mesa, (venda?.pedidosIds || []).join(", ")].filter(Boolean).join(" · "),
    dhVenda: venda?.quando || null,
  };
}

export default function CupomVendaBalcao({ venda, lojaInfo, emitente = null, onFechar }) {
  const dados = useMemo(() => dadosDoLayout(venda, lojaInfo, emitente), [venda, lojaInfo, emitente]);
  const [altura, setAltura] = useState(420);
  const [erro, setErro] = useState("");
  const ajustarAltura = (ev) => {
    const h = ev.currentTarget.contentDocument?.body?.scrollHeight;
    if (h) setAltura(h + 2); // folga de arredondamento: sem ela o quadro ganha barras de rolagem
  };
  const imprimir = () => {
    const j = window.open("", "_blank", "width=420,height=760");
    if (!j) { setErro("Permita pop-ups para imprimir o cupom."); return; }
    j.document.open();
    j.document.write(documentoCupomSemValorFiscal(dados, { imprimir: true }));
    j.document.close();
  };
  return (
    <ModalCentral ariaLabel="Conferência da venda" tamanho="md" icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><Receipt className="h-[18px] w-[18px]" /></span>}
      titulo="Conferência da venda" subtitulo={`Prévia — ${AVISO_PREVIA.toLowerCase()}`} onFechar={onFechar}
      rodape={(
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <PrimeButton onClick={onFechar} variante="ghost">Fechar</PrimeButton>
          <button type="button" onClick={imprimir} className="btn-imprimir h-11 rounded-xl px-5 text-[13px] font-semibold">Imprimir prévia</button>
        </div>
      )}>
      <div data-testid="cupom-previa" className="rounded-xl bg-[var(--pp-bg)] p-3">
        {/* Papel de 80 mm, isolado em um quadro: o estilo do cupom não mistura com o da tela. */}
        <iframe title="Cupom da venda" data-testid="cupom-papel" srcDoc={documentoCupomSemValorFiscal(dados)} onLoad={ajustarAltura}
          className="mx-auto block w-[calc(80mm+3px)] max-w-full border-0 bg-white shadow" style={{ height: altura }} />
      </div>
      {erro && <p role="alert" className="text-xs font-semibold text-[var(--pp-danger)]">{erro}</p>}
    </ModalCentral>
  );
}
