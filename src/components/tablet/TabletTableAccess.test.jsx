// @vitest-environment jsdom  -- DOM simulado
/*
 * A associação inicial da mesa do tablet precisa ser fail-closed.
 * Contexto: registrarDispositivo virou uma RPC (migration 125) que pode ser
 * rejeitada (ex.: HTTP 403 visto em HML antes da correção). Antes, onConfirmar
 * era chamado sem await e o erro do heartbeat morria em App.jsx, então a UI
 * seguia para o cardápio sem nada gravado no servidor.
 *
 * Aqui o componente que decide "avançar ou não" é exercitado diretamente:
 *   1) RPC com sucesso -> avança (mostra o estado de sucesso).
 *   2) RPC com falha   -> NÃO avança, mostra erro amigável e fica na seleção.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TabletTableAccess from './TabletTableAccess';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TEXTO_SUCESSO = 'Tablet configurado com sucesso';
const TEXTO_FALHA = 'Não foi possível configurar este tablet agora';
const SELETOR_CONFIRMAR = 'button.btn-laranja';

let raiz = null;
let recipiente = null;

/** Monta a tela com valores neutros; `extras` sobrescreve qualquer propriedade. */
async function montarTela(extras) {
  recipiente = document.createElement('div');
  document.body.appendChild(recipiente);
  raiz = createRoot(recipiente);
  await act(async () => {
    raiz.render(
      <TabletTableAccess
        lojaInfo={null}
        mesas={[]}
        mesasOcupadasPorDispositivo={new Set()}
        mesasComPedidoAberto={new Set()}
        tableNumber=""
        mesaManual={extras.mesaManual ?? '3'}
        setMesaManual={extras.setMesaManual ?? (() => {})}
        {...extras}
      />,
    );
  });
  return recipiente;
}

const clicar = (elemento) => elemento.dispatchEvent(new MouseEvent('click', { bubbles: true }));

afterEach(() => {
  if (raiz) {
    act(() => raiz.unmount());
  }
  recipiente?.remove();
  raiz = null;
  recipiente = null;
});

describe('Acesso do tablet à mesa: primeira associação (fail-closed)', () => {
  it('quando o servidor aceita, a tela confirma e libera o uso', async () => {
    const confirmarNoServidor = vi.fn().mockResolvedValue(undefined);
    const tela = await montarTela({ onConfirmar: confirmarNoServidor });

    const botaoConfirmar = tela.querySelector(SELETOR_CONFIRMAR);
    await act(async () => {
      clicar(botaoConfirmar);
      // deixa resolver a promise interna de confirmarManual()
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(confirmarNoServidor).toHaveBeenCalledWith('3');
    expect(tela.textContent).toContain(TEXTO_SUCESSO);
  });

  it('quando o servidor recusa, NÃO avança: exibe o erro e continua na seleção', async () => {
    const confirmarNoServidor = vi
      .fn()
      .mockRejectedValue(new Error('permission denied for table tab_dispositivos'));
    const tela = await montarTela({ onConfirmar: confirmarNoServidor });

    const botaoConfirmar = tela.querySelector(SELETOR_CONFIRMAR);
    await act(async () => {
      clicar(botaoConfirmar);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(confirmarNoServidor).toHaveBeenCalledWith('3');
    expect(tela.textContent).not.toContain(TEXTO_SUCESSO);
    expect(tela.textContent).toContain(TEXTO_FALHA);
    // segue na entrada manual, pronta para outra tentativa
    expect(tela.querySelector('input[inputmode="numeric"]')).toBeTruthy();
  });
});

/*
 * Gate 8.29: o botão "Trocar" reabre esta tela sem desfazer a mesa atual
 * (tableNumber intacto, opção B da auditoria do Gate 8.28). Os cenários abaixo
 * usam a grade de mesas, e não a entrada manual, para cobrir a troca direta
 * 03 -> 04 e o cancelamento pelo X sem mexer na associação vigente.
 */
describe('Acesso do tablet à mesa: troca direta (tela reaberta por "Trocar")', () => {
  const MESA_TRES = { id: 1, numero: 3 };
  const MESA_QUATRO = { id: 2, numero: 4 };
  const DEBOUNCE_CONFIRMAR_MS = 500; // confirmar() segura 450ms internamente

  it('ao escolher a Mesa 04 estando na 03, faz UMA chamada com a mesa nova (sem mesa:null antes)', async () => {
    const confirmarNoServidor = vi.fn().mockResolvedValue(undefined);
    const tela = await montarTela({
      onConfirmar: confirmarNoServidor,
      mesas: [MESA_TRES, MESA_QUATRO],
      tableNumber: '3',
      podeFechar: true,
      onFechar: vi.fn(),
    });

    // A Mesa 03 segue marcada como atual: abrir o seletor por "Trocar" não desassociou nada.
    expect(tela.querySelector('[aria-label^="Mesa 3"]')?.getAttribute('aria-pressed')).toBe('true');

    const cartaoMesaQuatro = tela.querySelector('[aria-label^="Mesa 4"]');
    await act(async () => {
      clicar(cartaoMesaQuatro);
    });

    const botaoConfirmar = tela.querySelector(SELETOR_CONFIRMAR);
    await act(async () => {
      clicar(botaoConfirmar);
      await new Promise((resolver) => setTimeout(resolver, DEBOUNCE_CONFIRMAR_MS));
    });

    expect(confirmarNoServidor).toHaveBeenCalledTimes(1);
    expect(confirmarNoServidor).toHaveBeenCalledWith(4);
    expect(confirmarNoServidor).not.toHaveBeenCalledWith(null);
  });

  it('fechar pelo X sem escolher outra mesa não chama a rede e preserva a mesa atual', async () => {
    const confirmarNoServidor = vi.fn();
    const aoFechar = vi.fn();
    const tela = await montarTela({
      onConfirmar: confirmarNoServidor,
      mesas: [MESA_TRES, MESA_QUATRO],
      tableNumber: '3',
      podeFechar: true,
      onFechar: aoFechar,
    });

    const botaoX = tela.querySelector('[aria-label="Fechar seleção de mesa"]');
    await act(async () => {
      clicar(botaoX);
    });

    expect(aoFechar).toHaveBeenCalledTimes(1);
    expect(confirmarNoServidor).not.toHaveBeenCalled();
  });
});
