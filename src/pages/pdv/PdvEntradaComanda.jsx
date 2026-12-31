// Controle por comanda (migration 417): nada acontece antes de identificar a comanda.
import { useEffect, useRef, useState } from "react";
import { Camera, ScanLine } from "lucide-react";

import LeitorComandaCamera from "../../components/LeitorComandaCamera";
import { extrairCodigoComanda, situacaoComanda } from "../../lib/comandaCadastro";
import { normalizarComanda } from "./pdvHelpers";
import { botao } from "../../components/caixa/estilos.js";

export default function PdvEntradaComanda({ comandasRegistradas = [], lojaId, prefixoLoja = "", outrasContas = 0, onIdentificar, onVerOutras }) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [cameraAberta, setCameraAberta] = useState(false);
  const campoRef = useRef(null);
  useEffect(() => { campoRef.current?.focus(); }, []);

  function confirmar(valor = texto) {
    const codigo = normalizarComanda(extrairCodigoComanda(valor, prefixoLoja), prefixoLoja, { comandas: comandasRegistradas, lojaId });
    const situacao = situacaoComanda(codigo, { comandas: comandasRegistradas, lojaId, prefixoLoja });
    if (!situacao.ok) {
      setErro(situacao.texto || "Informe o número da comanda ou leia o cartão.");
      campoRef.current?.focus();
      return;
    }
    setTexto("");
    onIdentificar?.(codigo);
  }

  return (
    <main data-testid="entrada-comanda" className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto bg-[var(--pp-surface)] p-4">
      <form noValidate className="w-full max-w-md" onSubmit={(evento) => { evento.preventDefault(); confirmar(); }}>
        <h2 className="text-center text-xl font-semibold text-[var(--pp-text)]">Identifique a comanda</h2>
        <p className="mt-1 text-center text-sm text-[var(--pp-text-muted)]">Leia o cartão ou digite o número para lançar os produtos.</p>
        <span className="relative mt-4 block">
          <ScanLine size={22} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#012E46]" />
          <input
            ref={campoRef}
            value={texto}
            onChange={(evento) => { setTexto(evento.target.value.toUpperCase().replace(/\s+/g, "").slice(0, 20)); setErro(""); }}
            // Letras digitadas aqui não podem disparar os atalhos do caixa; as teclas F continuam valendo.
            onKeyDown={(evento) => { if (!/^F\d+$/.test(evento.key)) evento.stopPropagation(); }}
            autoCapitalize="characters"
            autoComplete="off"
            enterKeyHint="go"
            aria-label="Número da comanda"
            aria-invalid={!!erro}
            placeholder="Número da comanda"
            data-testid="entrada-comanda-campo"
            className={`min-h-14 w-full rounded-xl border-2 bg-white py-2 pl-12 pr-14 text-xl font-semibold uppercase tabular-nums text-[var(--pp-text)] outline-none ${erro ? "border-[var(--pp-danger)]" : "border-[var(--pp-border)] focus:border-[#012E46]"}`}
          />
          <button type="button" onClick={() => setCameraAberta(true)} aria-label="Ler a comanda com a câmera" title="Ler QR ou código de barras com a câmera"
            className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg bg-[#012E46] text-white">
            <Camera size={18} aria-hidden="true" />
          </button>
        </span>
        {erro && <p className="mt-2 text-sm font-semibold text-[var(--pp-danger)]" role="alert" data-testid="entrada-comanda-erro">{erro}</p>}
        <button type="submit" data-testid="entrada-comanda-confirmar" className={botao("primario", "grande", "mt-3 w-full")}>Continuar</button>
        {outrasContas > 0 && (
          <button type="button" onClick={onVerOutras} data-testid="ver-outras-contas" className={botao("secundario", "medio", "mt-3 w-full")}>
            Contas abertas ({outrasContas})
          </button>
        )}
      </form>
      {cameraAberta && (
        <LeitorComandaCamera prefixoLoja={prefixoLoja} titulo="Ler a comanda do cliente"
          onLido={(codigo) => { setCameraAberta(false); confirmar(codigo); }}
          onFechar={() => { setCameraAberta(false); campoRef.current?.focus(); }} />
      )}
    </main>
  );
}
