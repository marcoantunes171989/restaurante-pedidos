// @vitest-environment jsdom  -- DOM simulado
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DetalhesNotaFiscal from './DetalhesNotaFiscal';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---------------------------------------------------------------------------
// Estado e utilitários
// ---------------------------------------------------------------------------
let raizReact = null;
let areaMontagem = null;

afterEach(() => {
  if (raizReact) {
    act(() => raizReact.unmount());
  }
  areaMontagem?.remove();
  raizReact = null;
  areaMontagem = null;
});

const aguardar = (milissegundos = 30) =>
  act(async () => {
    await new Promise((resolver) => setTimeout(resolver, milissegundos));
  });

/** Primeiro elemento com o data-testid informado. */
const porId = (identificador) => areaMontagem.querySelector(`[data-testid="${identificador}"]`);

/** Todos os elementos com o data-testid informado. */
const todosPorId = (identificador) => [...areaMontagem.querySelectorAll(`[data-testid="${identificador}"]`)];

const clicarPorId = (identificador) =>
  act(async () => {
    porId(identificador).click();
  });

// ---------------------------------------------------------------------------
// Massa de dados: um envio rejeitado, uma manutenção fiscal e um reenvio autorizado
// ---------------------------------------------------------------------------
let contadorDeEventos = 0;

function criarEvento(tipo, horario, payload = {}, complemento = {}) {
  contadorDeEventos += 1;
  return {
    id: `e${contadorDeEventos}`,
    tipo,
    criado_em: `2026-11-20T${horario}Z`,
    payload,
    status_anterior: null,
    status_novo: null,
    ...complemento,
  };
}

const criarEnvioSefaz = (horario) =>
  criarEvento('SEFAZ_ENVIADO', horario, { xMotivo: 'Enviando à SEFAZ' }, { status_anterior: 'reservado', status_novo: 'enviado' });

const ALTERACAO_DA_MANUTENCAO = {
  campo: 'Emitente › Inscrição Estadual',
  de: '123456789012',
  para: '110042490114',
};

const EVENTOS_DA_NOTA = [
  criarEvento('RESERVADO', '13:31:12'),
  criarEvento('DADOS_MONTADOS', '13:31:14'),
  criarEnvioSefaz('13:31:15'),
  criarEvento(
    'SEFAZ_REJEITADO',
    '13:31:16',
    { cStat: 209, xMotivo: 'Rejeição: IE do emitente inválida' },
    { status_anterior: 'enviado', status_novo: 'rejeitado' },
  ),
  criarEvento('MANUTENCAO_FISCAL', '16:00:00', {
    motivo: 'Corrigir a IE da empresa',
    usuario: { nome: 'Marco Antunes' },
    alteracoes: [ALTERACAO_DA_MANUTENCAO],
  }),
  criarEnvioSefaz('16:01:00'),
  criarEvento(
    'SEFAZ_AUTORIZADO',
    '16:01:02',
    { cStat: 100, xMotivo: 'Autorizado o uso da NF-e', protocolo: '135260000000001' },
    { status_anterior: 'enviado', status_novo: 'autorizado' },
  ),
];

const NOTA_FISCAL = {
  id: 'd1',
  modelo: 65,
  serie: 1,
  numero: 1,
  ambiente: 'homologacao',
  status: 'autorizado',
  chave: '3'.repeat(44),
  protocolo: '135260000000001',
  cStat: 100,
  xMotivo: 'Autorizado',
  criadoEm: '2026-11-20T13:31:12Z',
  dhAutorizacao: '2026-11-20T16:01:02Z',
  tpEmis: 1,
};

function montarTela() {
  const clienteSupabase = {
    rpc: vi.fn(async () => ({ data: { ok: true, eventos: EVENTOS_DA_NOTA }, error: null })),
  };
  areaMontagem = document.createElement('div');
  document.body.appendChild(areaMontagem);
  raizReact = createRoot(areaMontagem);
  act(() =>
    raizReact.render(
      <DetalhesNotaFiscal nota={NOTA_FISCAL} supabase={clienteSupabase} tentativas={[]} onFechar={() => {}} />,
    ),
  );
}

/** Monta a tela e navega até a aba Histórico. */
async function abrirAbaHistorico() {
  montarTela();
  await aguardar();
  await clicarPorId('aba-historico');
  await aguardar();
}

describe('Detalhes da nota fiscal: histórico organizado por tentativa de envio', () => {
  it('tem duas abas, abre em Detalhes e a aba Histórico mostra quantos envios houve', async () => {
    montarTela();
    await aguardar();

    expect(porId('painel-detalhes')).toBeTruthy();
    expect(porId('painel-historico')).toBeNull();
    expect(porId('aba-historico').textContent).toBe('Histórico (2 envios)');
  });

  it('cada tentativa é um cartão, do envio mais recente para o mais antigo, com o resultado de cada um', async () => {
    await abrirAbaHistorico();

    const cartoesTentativa = todosPorId('tentativa');
    expect(
      cartoesTentativa.map((cartao) => [cartao.getAttribute('data-numero'), cartao.getAttribute('data-resultado')]),
    ).toEqual([
      ['2', 'autorizada'],
      ['1', 'rejeitada'],
    ]);
    expect(cartoesTentativa[0].textContent).toContain('(mais recente)');
    expect(cartoesTentativa[0].textContent).toContain('Autorizada pela SEFAZ');
    expect(cartoesTentativa[0].textContent).toContain('protocolo 135260000000001');
    expect(cartoesTentativa[1].textContent).toContain('Rejeitada pela SEFAZ (código 209)');
  });

  it('a rejeição traz causa provável e orientação; a tentativa autorizada não precisa disso', async () => {
    await abrirAbaHistorico();

    const [tentativaAutorizada, tentativaRejeitada] = todosPorId('tentativa');
    expect(tentativaAutorizada.querySelector('[data-testid="analise-tentativa"]')).toBeNull();
    expect(tentativaRejeitada.querySelector('[data-testid="analise-tentativa"]').textContent).toMatch(
      /Inscrição Estadual.*Dados da Empresa/,
    );
    expect(tentativaRejeitada.textContent).toContain('Cliente');
  });

  it('a manutenção fiscal aparece ANTES da tentativa seguinte, com usuário, motivo e campos alterados', async () => {
    await abrirAbaHistorico();

    const [tentativaRecente, tentativaInicial] = todosPorId('tentativa');
    const textoPreparo = tentativaRecente.querySelector('[data-testid="preparo-tentativa"]').textContent;
    expect(textoPreparo).toContain('Manutenção fiscal');
    expect(textoPreparo).toContain('Marco Antunes');
    expect(textoPreparo).toContain('Corrigir a IE da empresa');
    expect(textoPreparo).toContain('“123456789012” → “110042490114”');
    expect(tentativaInicial.querySelector('[data-testid="preparo-tentativa"]').textContent).toContain(
      'Número reservado',
    );
  });

  it('o resumo no topo totaliza tentativas, rejeições, manutenções e a última situação', async () => {
    await abrirAbaHistorico();

    const textoResumo = porId('historico-resumo').textContent;
    expect(textoResumo).toContain('2 tentativa(s) de envio');
    expect(textoResumo).toContain('1 rejeição(ões) da SEFAZ');
    expect(textoResumo).toContain('1 manutenção(ões) fiscal(is)');
    expect(textoResumo).toContain('Última: Tentativa 2: Autorizada pela SEFAZ');
  });

  it('os filtros separam manutenções, eventos do sistema e envios', async () => {
    await abrirAbaHistorico();

    await clicarPorId('filtro-manutencoes');
    expect(todosPorId('tentativa')).toHaveLength(0);
    expect(porId('historico-manutencoes').textContent).toMatch(/Marco Antunes.*Corrigir a IE/);

    await clicarPorId('filtro-sistema');
    expect(porId('historico-sistema').textContent).toContain('Número reservado');
    expect(porId('historico-sistema').textContent).not.toContain('Marco Antunes');

    await clicarPorId('filtro-envios');
    expect(todosPorId('tentativa')).toHaveLength(2);
    // O filtro "Envios" oculta o que veio antes de cada tentativa.
    expect(todosPorId('tentativa')[0].querySelector('[data-testid="preparo-tentativa"]')).toBeNull();
  });

  it('os detalhes técnicos vêm recolhidos e listam os campos de cada evento para o suporte', async () => {
    await abrirAbaHistorico();

    const blocoTecnico = todosPorId('tentativa')[1].querySelector('[data-testid="detalhes-tecnicos"]');
    expect(blocoTecnico.hasAttribute('open')).toBe(false);
    expect(blocoTecnico.textContent).toContain('Código SEFAZ (cStat)');
    expect(blocoTecnico.textContent).toContain('enviado → rejeitado');
  });
});
