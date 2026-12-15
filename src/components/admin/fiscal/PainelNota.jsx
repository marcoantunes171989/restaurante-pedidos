import { useState } from "react";
import { dadosDaNotaNoCaixa, tipoDaNota, NOTA_VAZIA } from "../../../lib/fiscal/emissaoPdv";
import { abrirJanelaDeImpressao } from "../../../lib/fiscal/imprimirNota";
import { normalizarEntregaNfce } from "../../../lib/fiscal/entregaNfce";
import { useEnderecoDoPedido } from "../../../hooks/useEnderecoDoPedido";
import PdvNotaFiscalCampos from "../../../pages/pdv/PdvNotaFiscalCampos";
import { dadosDoCupom } from "./CupomVendaBalcao";

// Formulário "emitir NFC-e ou NF-e" de uma venda já paga (Venda Balcão e iFood).
const botao = "inline-flex min-h-11 items-center justify-center rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Sem impressora marcada em Setor Impressoras, a nota não imprime sozinha aqui (texto do botão
// pede pra tocar em Imprimir); com ela marcada, sai sozinha igual ao caixa (ver AJUDAS_AUTO).
const AJUDAS_DA_TELA = {
  nfce: "Cupom fiscal do consumidor. Depois de autorizada, toque em Imprimir nota fiscal.",
  nfe: "Nota para empresa (CNPJ e endereço). Depois de autorizada, toque em Imprimir nota fiscal.",
};
const AJUDAS_AUTO = {
  nfce: "Cupom fiscal do consumidor. Sai sozinho na impressora marcada assim que a SEFAZ autorizar.",
  nfe: "Nota para empresa (CNPJ e endereço). Sai sozinha na impressora marcada assim que a SEFAZ autorizar.",
};

export default function PainelNota({ venda, supabase, nfceDisponivel, nfeDisponivel, entregaConfig, ufEmitente, ocupado, onEmitir, impressorasNfce = [], impressorasNfe = [] }) {
  const entregaDisponivel = nfceDisponivel && normalizarEntregaNfce(entregaConfig).ativo;
  // 268: CPF/CNPJ, endereço de entrega etc já digitados no caixa (tab_venda_caixa.nota_caixa) —
  // pré-preenche em vez de abrir tudo em branco e obrigar o operador a digitar de novo.
  const [nota, setNota] = useState(() => (venda.notaCaixa
    ? { ...NOTA_VAZIA, ...venda.notaCaixa }
    : { ...NOTA_VAZIA, nfe: nfeDisponivel && (venda.tipo === "nfe" || !nfceDisponivel) }));
  const [erro, setErro] = useState("");
  const endereco = useEnderecoDoPedido(supabase, venda.pedidos);
  const tipo = tipoDaNota(nota, { nfceDisponivel, nfeDisponivel });
  const resumo = dadosDoCupom(venda);
  const impressorasDoTipo = tipo === "nfe" ? impressorasNfe : impressorasNfce;
  const ajudas = impressorasDoTipo.length > 0 ? AJUDAS_AUTO : AJUDAS_DA_TELA;

  const emitir = () => {
    const d = dadosDaNotaNoCaixa(nota, { nfceDisponivel, nfeDisponivel, entregaDisponivel, ufEmitente });
    if (!d.ok) { setErro(d.erro); return; }
    if (d.balcao) { setErro("Escolha NFC-e ou NF-e."); return; }
    setErro("");
    // Mesma trava do caixa (CashierPdv/CentralDoCaixa): só abre a(s) janela(s) AGORA, no clique
    // (senão o navegador bloqueia o pop-up), quando há impressora(s) marcada(s) "imprime sozinho"
    // p/ este tipo — uma cópia por impressora marcada.
    const impressorasAlvo = d.modelo === 55 ? impressorasNfe : impressorasNfce;
    const janelas = impressorasAlvo.length ? impressorasAlvo.map(() => abrirJanelaDeImpressao()) : [];
    if (impressorasAlvo.length && !janelas.some(Boolean)) setErro("Permita pop-ups para a nota imprimir sozinha. Toque em \"Imprimir nota fiscal\" ao final.");
    onEmitir(venda, d, janelas, impressorasAlvo.map((i) => i.destino));
  };

  return (
    <div className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" data-testid="painel-emissao-venda">
      <p className="text-[13px] font-semibold text-[var(--pp-text)]" data-testid="total-nota">Total da nota: {brl(venda.total)}</p>
      <p className="text-[12px] text-[var(--pp-text-body)]" data-testid="pagamento-travado">
        Pago em: {resumo.pagamentos.map((p) => `${p.forma} ${brl(p.valor)}`).join(" + ")}{resumo.troco > 0 ? ` · troco ${brl(resumo.troco)}` : ""}
      </p>
      <p className="text-[11px] text-[var(--pp-text-muted)]">Itens, valores e forma de pagamento são os do caixa e não podem ser alterados aqui.</p>
      <PdvNotaFiscalCampos valor={nota} onChange={(v) => { setNota(v); setErro(""); }} permiteBalcao={false} ajudas={ajudas} nfceDisponivel={nfceDisponivel} nfeDisponivel={nfeDisponivel}
        entregaDisponivel={entregaDisponivel} entregaConfig={entregaConfig} pedidoDeEntrega={/entreg/i.test(venda.mesa || "")}
        pedidoComEndereco={endereco ? { endereco, cliente: "" } : null} />
      {erro && <p role="alert" className="mt-2 text-[12px] font-semibold text-[#C81E4A]" data-testid="erro-nota">{erro}</p>}
      <button type="button" className={`${botao} mt-3 w-full sm:w-auto`} disabled={ocupado || (tipo !== "nfce" && tipo !== "nfe")} onClick={emitir} data-testid="btn-emitir-venda">
        {ocupado ? "Emitindo…" : tipo === "nfe" ? "Emitir NF-e" : "Emitir NFC-e"}
      </button>
    </div>
  );
}
