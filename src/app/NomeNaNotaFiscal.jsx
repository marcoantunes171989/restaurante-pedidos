import { descricaoProdutoFiscal } from "../lib/fiscal/nfeXml.js";

// A nota fiscal só aceita texto no padrão da SEFAZ (até 120 caracteres, sem
// emoji/aspas especiais): o sistema ajusta sozinho na emissão e este aviso
// mostra como o nome do produto vai sair.
export function NomeNaNotaFiscal({ nomeProduto }) {
  const nomeDigitado = String(nomeProduto || "").trim();
  const nomeNaNota = descricaoProdutoFiscal(nomeProduto);
  if (!nomeDigitado || nomeNaNota === nomeDigitado) return null;
  return (
    <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]" data-testid="nome-na-nota">
      {nomeNaNota
        ? <>Na nota fiscal sairá: <b className="text-[var(--pp-text)]">{nomeNaNota}</b> (ajustado ao padrão da SEFAZ; o cardápio mantém o nome acima).</>
        : <span className="font-semibold text-[var(--pp-danger)]">Este nome não tem texto válido para a nota fiscal: use letras ou números.</span>}
    </p>
  );
}
