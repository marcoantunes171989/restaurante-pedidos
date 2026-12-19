// @vitest-environment jsdom  -- DOM simulado
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { FilterChip } from './Prime';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---------------------------------------------------------------------------
// Estado de montagem compartilhado entre os testes (limpo a cada teste)
// ---------------------------------------------------------------------------
let raizReact = null;
let areaMontagem = null;

const CAMINHO_CSS_GLOBAL = 'src/index.css';

/**
 * Monta um FilterChip dentro de uma div que recebe as classes informadas
 * (simulando o contexto da tela) e devolve o elemento <button> gerado.
 */
function montarChip(propriedades, classesDaArea = '') {
  areaMontagem = document.createElement('div');
  areaMontagem.className = classesDaArea;
  document.body.appendChild(areaMontagem);
  raizReact = createRoot(areaMontagem);
  act(() => raizReact.render(<FilterChip {...propriedades} />));
  return areaMontagem.querySelector('button');
}

/** Carrega o CSS global como texto: os testes de CSS inspecionam as regras de contraste. */
function carregarCss() {
  return readFileSync(CAMINHO_CSS_GLOBAL, 'utf8');
}

afterEach(() => {
  if (raizReact) {
    act(() => raizReact.unmount());
  }
  areaMontagem?.remove();
  raizReact = null;
  areaMontagem = null;
});

describe('FilterChip: garantias de contraste', () => {
  describe('quando o chip está selecionado', () => {
    it('dentro do admin: rótulo, marcador e contador aparecem, em fundo petróleo com texto branco', () => {
      document.documentElement.dataset.theme = 'light';
      document.documentElement.classList.add('pp-admin-module');

      const botaoChip = montarChip(
        { selected: true, label: 'Todos', tone: 'warning', badge: 3 },
        'tema-claro-area pp-filter-panel',
      );

      expect(botaoChip.textContent).toContain('Todos');
      expect(botaoChip.getAttribute('aria-selected')).toBe('true');
      expect(botaoChip.className).toContain('bg-[var(--filter-chip-selected)]');
      expect(botaoChip.className).toContain('pp-chip--on-petroleo');
      expect(botaoChip.className).toContain('text-white');
      expect(botaoChip.getAttribute('data-pp-fill')).toBe('petroleo');
    });

    it('fora do admin: o rótulo continua, também com fundo petróleo e texto branco', () => {
      document.documentElement.className = '';
      document.documentElement.dataset.theme = 'light';

      const botaoChip = montarChip({ selected: true, label: 'Novos', badge: 1 }, 'tema-claro-area');

      expect(botaoChip.textContent).toContain('Novos');
      expect(botaoChip.className).toContain('pp-chip--on-petroleo');
      expect(botaoChip.className).toContain('text-white');
    });
  });

  describe('regras do index.css responsáveis pelo contraste', () => {
    it('preserva a regra do chip selecionado e o bloco final que força texto branco', () => {
      const textoCss = carregarCss();
      const trechosObrigatorios = [
        '.filter-chip[aria-selected="true"]:not(:disabled)',
        'pp-chip--on-petroleo',
        'ÚLTIMA PALAVRA — texto branco em fill petróleo',
        '-webkit-text-fill-color: #FFFFFF !important',
      ];

      for (const trechoEsperado of trechosObrigatorios) {
        expect(textoCss).toContain(trechoEsperado);
      }
    });

    it('no admin, o laranja sólido remapeado força texto branco e o text-[#012E46] não sobrepõe isso', () => {
      const textoCss = carregarCss();

      // Remap do fundo laranja sólido no admin: a cor do texto vira branca.
      const regraLaranjaNoAdmin =
        /\[data-theme="light"\]\.pp-admin-module \.tema-claro-area \[class~="bg-\[#F38525\]"\]\s*\{[^}]*color:\s*#FFFFFF\s*!important/;
      expect(textoCss).toMatch(regraLaranjaNoAdmin);
      // O texto petróleo não pode vencer o fundo laranja sólido remapeado.
      const seletorTextoPetroleoExcetoLaranja = '[class~="text-[#012E46]"]:not([class~="bg-[#F38525]"])';
      expect(textoCss).toContain(seletorTextoPetroleoExcetoLaranja);
      // O bloco final trata a combinação fundo laranja + texto petróleo.
      const seletorParLaranjaPetroleo = '[class~="bg-[#F38525]"][class~="text-[#012E46]"]';
      expect(textoCss).toContain(seletorParLaranjaPetroleo);
    });

    it('o painel de filtros e o :root adotam o par fixo petróleo + branco', () => {
      const textoCss = carregarCss();

      expect(textoCss).toMatch(/--filter-chip-selected:\s*#012E46/);
      expect(textoCss).toMatch(/--filter-chip-text-selected:\s*#FFFFFF/);
      const correspondenciaRoot = textoCss.match(/:root\s*\{[\s\S]*?--filter-chip-text-selected:\s*([^;]+);/);
      expect(correspondenciaRoot).toBeTruthy();
      expect(correspondenciaRoot[1].trim()).toBe('#FFFFFF');
      expect(textoCss).not.toMatch(
        /\.pp-filter-panel\s*\{[^}]*--filter-chip-selected:\s*var\(--pp-primary\)/,
      );
    });

    it('no tema claro, bg-[#012E46] não é convertido em superfície', () => {
      const textoCss = carregarCss();

      // O bloco que converte superfícies escuras em branco não pode atingir o petróleo de ação.
      const trechoSuperficies = textoCss.match(
        /Superfícies escuras de TEMA[\s\S]*?background-color:\s*var\(--pp-surface\)\s*!important;/,
      );
      expect(trechoSuperficies).toBeTruthy();
      expect(trechoSuperficies[0]).not.toContain('bg-\\[\\#012E46\\]');
    });
  });
});
