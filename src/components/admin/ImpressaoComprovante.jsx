import { useEffect, useState } from "react";
import {
  MODO_DIRETA, MODO_PERGUNTAR, buscarModoComprovante, definirModoComprovante, mensagemModoComprovante,
} from "../../lib/comprovanteImpressaoParametro";
import { LinhaConfig } from "./LayoutConfig";

// Parâmetros do caixa: "Impressão do comprovante de compra" (migration 362). Grava na hora.
const OPCOES = [
  { valor: MODO_PERGUNTAR, rotulo: "Perguntar", teste: "param-comprovante-perguntar" },
  { valor: MODO_DIRETA, rotulo: "Imprimir direto", teste: "param-comprovante-direta" },
];

export default function ImpressaoComprovante({ supabase, lojaId }) {
  const [modo, setModo] = useState(null); // null = carregando/indisponível
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    let ativo = true;
    buscarModoComprovante(supabase, lojaId).then((m) => { if (ativo) setModo(m); }).catch(() => {});
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  if (!modo) return null;

  async function escolher(novo) {
    if (salvando || novo === modo) return;
    setSalvando(true);
    setAviso(null);
    try {
      const salvo = await definirModoComprovante(supabase, lojaId, novo);
      setModo(salvo);
      setAviso({ tipo: "ok", texto: salvo === MODO_DIRETA ? "O comprovante passa a ser impresso direto, sem perguntar." : "O PDV passa a perguntar se deseja imprimir o comprovante." });
    } catch (err) {
      setAviso({ tipo: "erro", texto: mensagemModoComprovante(err) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <LinhaConfig testid="impressao-comprovante" titulo="Impressão do comprovante de compra"
      descricao={<>
        Vale para todos os caixas da empresa. Com <strong>Perguntar</strong>, ao concluir o pagamento o PDV pergunta “Deseja imprimir o comprovante?”:
        em <strong>Sim</strong> mostra a prévia para imprimir; em <strong>Não</strong> só volta ao PDV.
        Com <strong>Imprimir direto</strong>, o comprovante sai sozinho, sem perguntar.
      </>}>
      <div role="radiogroup" aria-label="Impressão do comprovante de compra" className="flex gap-2">
        {OPCOES.map((o) => (
          <label key={o.valor} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border px-4 text-sm font-semibold ${modo === o.valor ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)]"}`}>
            <input type="radio" name="impressao-comprovante" checked={modo === o.valor} disabled={salvando} onChange={() => escolher(o.valor)} className="sr-only" data-testid={o.teste} />
            {o.rotulo}
          </label>
        ))}
      </div>
      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${aviso.tipo === "erro" ? "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]" : "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]"}`}>{aviso.texto}</p>}
    </LinhaConfig>
  );
}
