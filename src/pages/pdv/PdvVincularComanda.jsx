// Janela "Informe a comanda" da Nova venda: nenhum produto entra na venda sem uma comanda
// cadastrada (no canal Mesa, também sem uma mesa cadastrada). Serve ainda para TROCAR a
// comanda — nunca para deixar a venda sem ela.
import { useEffect, useRef, useState } from "react";
import { Camera, ScanLine } from "lucide-react";

import LeitorComandaCamera from "../../components/LeitorComandaCamera";
import { extrairCodigoComanda, situacaoComanda } from "../../lib/comandaCadastro";
import { validarMesaCadastrada } from "./pdvValidacaoVenda";
import { normalizarComanda } from "./pdvHelpers";
import { Janela } from "../../components/caixa/ui.jsx";
import { botao } from "../../components/caixa/estilos.js";

const CAMPO = "min-h-11 w-full rounded-lg border-2 bg-white text-base font-semibold tabular-nums text-[var(--pp-text)] outline-none";
const borda = (erro) => (erro ? "border-[var(--pp-danger)]" : "border-[var(--pp-border)] focus:border-[#012E46]");

export default function PdvVincularComanda({
  produtoNome = "",
  precisaMesa = false,
  mesaInicial = "",
  comandaInicial = "",
  mesas = [],
  comandasRegistradas = [],
  lojaId,
  prefixoLoja = "",
  onConfirmar, // ({ mesa, comanda }) — só é chamado com os dois conferidos
  onFechar,
}) {
  const [mesa, setMesa] = useState(mesaInicial);
  const [comanda, setComanda] = useState(comandaInicial);
  const [erroMesa, setErroMesa] = useState("");
  const [erroComanda, setErroComanda] = useState("");
  const [cameraAberta, setCameraAberta] = useState(false);
  const mesaRef = useRef(null);
  const comandaRef = useRef(null);

  // Começa pelo que falta: a mesa (canal Mesa sem mesa válida) ou a comanda.
  const faltaMesa = precisaMesa && !validarMesaCadastrada(mesas, mesaInicial).ok;

  useEffect(() => {
    const tratar = (evento) => {
      if (cameraAberta) return;
      if (evento.key === "Escape") { evento.preventDefault(); onFechar?.(); return; }
      // F1–F9 não valem com a janela aberta (e F5 não pode recarregar a página no meio da venda).
      if (/^F[1-9]$/.test(evento.key)) evento.preventDefault();
    };
    window.addEventListener("keydown", tratar);
    return () => window.removeEventListener("keydown", tratar);
  }, [cameraAberta, onFechar]);

  function confirmar(textoComanda = comanda) {
    if (precisaMesa) {
      const vm = validarMesaCadastrada(mesas, mesa);
      if (!vm.ok) { setErroMesa(vm.motivo); mesaRef.current?.focus(); return; }
    }
    const codigo = normalizarComanda(extrairCodigoComanda(textoComanda, prefixoLoja), prefixoLoja, { comandas: comandasRegistradas, lojaId });
    const situacao = situacaoComanda(codigo, { comandas: comandasRegistradas, lojaId, prefixoLoja });
    if (!situacao.ok) {
      setErroComanda(situacao.texto || "Informe o número da comanda ou leia o cartão.");
      comandaRef.current?.focus();
      return;
    }
    onConfirmar?.({ mesa, comanda: codigo });
  }

  return (
    <>
      <Janela titulo={precisaMesa ? "Informe a mesa e a comanda" : "Informe a comanda"} testid="modal-vincular-comanda" camada="z-[130]" fecharNoFundo={false} onFechar={onFechar}
        subtitulo={<>{produtoNome ? <>Para incluir <b className="text-[var(--pp-text-body)]">{produtoNome}</b>. </> : null}Todo produto precisa pertencer a uma comanda.</>}
        rodape={(
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onFechar} className={botao("secundario")}>Voltar</button>
            <button type="submit" form="form-vincular" data-testid="vincular-confirmar" className={botao("primario")}>{produtoNome ? "Incluir produto" : "Confirmar"}</button>
          </div>
        )}>
        <form id="form-vincular" onSubmit={(evento) => { evento.preventDefault(); confirmar(); }} noValidate>
        {precisaMesa && (
          <label className="mt-3 block">
            <span className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">Número da mesa</span>
            <input
              ref={mesaRef}
              autoFocus={faltaMesa}
              value={mesa}
              onChange={(evento) => { setMesa(evento.target.value.replace(/\D/g, "").slice(0, 3)); setErroMesa(""); }}
              onKeyDown={(evento) => {
                if (evento.key !== "Enter") return;
                evento.preventDefault();
                const vm = validarMesaCadastrada(mesas, mesa);
                if (!vm.ok) setErroMesa(vm.motivo);
                else comandaRef.current?.focus();
              }}
              inputMode="numeric"
              autoComplete="off"
              placeholder="Ex.: 04"
              aria-invalid={!!erroMesa}
              data-testid="vincular-mesa"
              className={`${CAMPO} px-3 ${borda(erroMesa)}`}
            />
          </label>
        )}
        {erroMesa && <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="vincular-erro-mesa">{erroMesa}</p>}

        <label className="mt-3 block">
          <span className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">Número da comanda ou leitura do cartão</span>
          <span className="relative block">
            <ScanLine size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#012E46]" />
            <input
              ref={comandaRef}
              autoFocus={!faltaMesa}
              value={comanda}
              onChange={(evento) => { setComanda(evento.target.value.toUpperCase().replace(/\s+/g, "").slice(0, 20)); setErroComanda(""); }}
              // O leitor do cartão termina com Enter: confirma direto.
              onKeyDown={(evento) => { if (evento.key === "Enter") { evento.preventDefault(); confirmar(); } }}
              autoCapitalize="characters"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="Leia ou digite o número"
              aria-invalid={!!erroComanda}
              data-testid="vincular-comanda"
              className={`${CAMPO} pl-10 pr-12 uppercase ${borda(erroComanda)}`}
            />
            <button type="button" onClick={() => setCameraAberta(true)} aria-label="Ler a comanda com a câmera" title="Ler QR ou código de barras com a câmera"
              className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg bg-[#012E46] text-white">
              <Camera size={16} aria-hidden="true" />
            </button>
          </span>
        </label>
        {erroComanda && <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="vincular-erro-comanda">{erroComanda}</p>}

        </form>
      </Janela>
      {cameraAberta && (
        <LeitorComandaCamera prefixoLoja={prefixoLoja} titulo="Ler a comanda do cliente"
          onLido={(codigo) => { setCameraAberta(false); setComanda(codigo); setErroComanda(""); confirmar(codigo); }}
          onFechar={() => { setCameraAberta(false); comandaRef.current?.focus(); }} />
      )}
    </>
  );
}
