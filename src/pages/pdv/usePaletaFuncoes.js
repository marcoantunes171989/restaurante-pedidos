// Estado e comportamento da paleta de funções do PDV (PdvPaletaFuncoes.jsx cuida só do desenho).
import { useEffect, useMemo, useRef, useState } from "react";
import { agruparFuncoes, filtrarFuncoes, funcaoPorCodigo, teclaReservada } from "./pdvFuncoes";

// Espera antes de executar sozinha a função cujo código foi digitado completo,
// para não atropelar quem ainda está digitando outro número.
const ATRASO_ABERTURA_AUTOMATICA_MS = 220;

/** Busca, item destacado, captura da tecla de atalho e execução das funções da paleta. */
export function usePaletaFuncoes({ aberta, funcoes, onAtalhoChange, onExecutar, onFechar, onBloqueada }) {
  const [termo, setTermo] = useState("");
  const [indiceAtivo, setIndiceAtivo] = useState(0);
  const [capturandoAtalho, setCapturandoAtalho] = useState(false);
  const campoRef = useRef(null);
  const temporizadorRef = useRef(null);
  const cancelarExecucaoAgendada = () => clearTimeout(temporizadorRef.current);

  // Ao abrir: sai do modo de captura e leva o foco para o campo de busca.
  useEffect(() => {
    if (!aberta) return undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cada abertura sai do modo de captura
    setCapturandoAtalho(false);
    const focar = setTimeout(() => campoRef.current?.focus(), 0);
    return () => clearTimeout(focar);
  }, [aberta]);
  useEffect(() => cancelarExecucaoAgendada, []);

  const visiveis = useMemo(() => filtrarFuncoes(funcoes, termo), [funcoes, termo]);
  const grupos = useMemo(() => agruparFuncoes(visiveis), [visiveis]);

  const zerarBusca = () => {
    setTermo("");
    setIndiceAtivo(0);
  };
  const fechar = () => {
    cancelarExecucaoAgendada();
    zerarBusca();
    onFechar?.();
  };
  const executar = (funcao) => {
    if (!funcao) return;
    cancelarExecucaoAgendada();
    if (!funcao.disponivel) {
      onBloqueada?.(`${funcao.nome}: ${funcao.bloqueio}`);
      return;
    }
    zerarBusca();
    onExecutar?.(funcao);
  };
  const aoDigitar = (valor) => {
    setTermo(valor);
    setIndiceAtivo(0);
    cancelarExecucaoAgendada();
    const achada = funcaoPorCodigo(funcoes, valor);
    if (!achada) return;
    temporizadorRef.current = setTimeout(() => executar(achada), ATRASO_ABERTURA_AUTOMATICA_MS);
  };

  // Em captura, a PRÓXIMA tecla (exceto Esc, que cancela) vira o atalho salvo e não chega
  // à busca nem à navegação da lista enquanto o modo estiver ligado.
  const capturarTeclaDoAtalho = (evento) => {
    evento.preventDefault();
    if (evento.key === "Escape") {
      setCapturandoAtalho(false);
    } else if (evento.key.length !== 1 || teclaReservada(evento.key)) {
      onBloqueada?.(`"${evento.key}" não pode ser o atalho — escolha outra tecla.`);
    } else {
      setCapturandoAtalho(false);
      onAtalhoChange?.(evento.key);
    }
  };
  const aoTeclar = (evento) => {
    if (capturandoAtalho) return capturarTeclaDoAtalho(evento);
    const acoesPorTecla = {
      Escape: fechar,
      ArrowDown: () => setIndiceAtivo((atual) => Math.min(visiveis.length - 1, atual + 1)),
      ArrowUp: () => setIndiceAtivo((atual) => Math.max(0, atual - 1)),
      Enter: () => executar(visiveis[indiceAtivo] || funcaoPorCodigo(funcoes, termo)),
    };
    if (!Object.hasOwn(acoesPorTecla, evento.key)) return undefined;
    evento.preventDefault();
    return acoesPorTecla[evento.key]();
  };
  const iniciarTrocaDeAtalho = () => {
    setCapturandoAtalho(true);
    campoRef.current?.focus();
  };
  const fecharAoClicarNoFundo = (evento) => {
    if (evento.target === evento.currentTarget) fechar();
  };

  return {
    termo, indiceAtivo, setIndiceAtivo, capturandoAtalho, campoRef, visiveis, grupos,
    fechar, executar, aoDigitar, aoTeclar, iniciarTrocaDeAtalho, fecharAoClicarNoFundo,
  };
}
