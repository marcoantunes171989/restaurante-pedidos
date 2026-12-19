// @vitest-environment jsdom  -- DOM simulado
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NotasFiscaisEmitidas from './NotasFiscaisEmitidas';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---------------------------------------------------------------------------
// Estado e utilitários
// ---------------------------------------------------------------------------
let raizReact = null;
let areaMontagem = null;
let registroDeChamadas = [];

beforeEach(() => {
  registroDeChamadas = [];
});

afterEach(() => {
  if (raizReact) {
    act(() => raizReact.unmount());
  }
  areaMontagem?.remove();
  raizReact = null;
  areaMontagem = null;
});

const expandirCartoes = () =>
  act(async () => {
    const botoesRecolhidos = document.querySelectorAll('[data-testid="btn-expandir"][aria-expanded="false"]');
    botoesRecolhidos.forEach((botaoExpandir) => botaoExpandir.click());
  });

const aguardar = async (milissegundos = 20) => {
  await act(async () => {
    await new Promise((resolver) => setTimeout(resolver, milissegundos));
  });
  await expandirCartoes();
};

const acharBotao = (rotulo) =>
  [...areaMontagem.querySelectorAll('button')].find((candidato) => (candidato.textContent || '').trim() === rotulo);

const porId = (identificador) => areaMontagem.querySelector(`[data-testid="${identificador}"]`);

const clicarNoBotao = (rotulo) =>
  act(async () => {
    acharBotao(rotulo).click();
  });

/** Quantas vezes a listagem de documentos foi consultada no rpc falso. */
const contarListagens = (rpcFalso) =>
  rpcFalso.mock.calls.filter((chamada) => chamada[0] === 'app_fiscal_listar_documentos').length;

// ---------------------------------------------------------------------------
// Massa de dados: nota com falha técnica de envio (não chegou à SEFAZ)
// ---------------------------------------------------------------------------
const CHAVE_DE_ACESSO = '3'.repeat(44);

const NOTA_COM_FALHA_TECNICA = {
  id: 'd1',
  modelo: 65,
  serie: 1,
  numero: 1,
  ambiente: 'homologacao',
  status: 'erro',
  chave: CHAVE_DE_ACESSO,
  protocolo: null,
  cstat: null,
  xmotivo: 'Falha técnica ao enviar (a nota não chegou à SEFAZ): ENOENT — arquivo ausente',
  valor_total: 31.79,
  criado_em: '2026-11-20T16:31:00Z',
  dh_autorizacao: null,
  tp_emis: 1,
};

const EVENTOS_DA_FALHA = [
  { id: 'e1', tipo: 'RESERVADO', status_anterior: null, status_novo: 'reservado', payload: {}, criado_em: '2026-11-20T16:31:00Z' },
  {
    id: 'e2',
    tipo: 'SEFAZ_ENVIADO',
    status_anterior: 'reservado',
    status_novo: 'enviado',
    payload: { xMotivo: 'Enviando à SEFAZ' },
    criado_em: '2026-11-20T16:31:01Z',
  },
  {
    id: 'e3',
    tipo: 'SEFAZ_ERRO',
    status_anterior: 'enviado',
    status_novo: 'erro',
    payload: { falhaInterna: true, etapa: 'envio', detalhe: 'ENOENT: arquivo ausente' },
    criado_em: '2026-11-20T16:31:02Z',
  },
];

const HISTORICO_PADRAO = { data: { ok: true, eventos: EVENTOS_DA_FALHA }, error: null };

/** Monta a tela e devolve o rpc falso, para os testes que contam chamadas. */
function montarTela({ historico = HISTORICO_PADRAO, documentos = [NOTA_COM_FALHA_TECNICA] } = {}) {
  const rpcFalso = vi.fn(async (nomeFuncao) => {
    registroDeChamadas.push(`rpc:${nomeFuncao}`);
    if (nomeFuncao === 'app_fiscal_listar_documentos') {
      return { data: { ok: true, documentos }, error: null };
    }
    if (nomeFuncao === 'app_fiscal_documento_historico') {
      return historico;
    }
    return { data: { ok: true }, error: null };
  });

  globalThis.fetch = vi.fn(async (endereco, opcoes) => {
    registroDeChamadas.push(`fetch:${endereco}:${JSON.parse(opcoes.body).acao}`);
    return { status: 200, json: async () => ({ ok: true, situacao: 'autorizada', numero: 1 }) };
  });

  areaMontagem = document.createElement('div');
  document.body.appendChild(areaMontagem);
  raizReact = createRoot(areaMontagem);

  const clienteSupabase = {
    rpc: rpcFalso,
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) },
  };
  const loja = { id: 9, nome: 'Burger Station' };
  act(() => raizReact.render(<NotasFiscaisEmitidas supabase={clienteSupabase} lojaInfo={loja} />));
  return rpcFalso;
}

/** Corpo (já convertido) da primeira chamada ao fetch falso. */
const corpoDaPrimeiraRequisicao = () => JSON.parse(globalThis.fetch.mock.calls[0][1].body);

/** Textos dos itens da lista de tentativas exibida no painel de detalhes. */
const textosDasTentativas = () =>
  [...areaMontagem.querySelectorAll('[data-testid="tentativas-lista"] li')].map((item) => item.textContent);

describe('Notas emitidas: nota com problema, detalhes, histórico e ações', () => {
  it('a nota com falha oferece "Reenviar à SEFAZ", "Consultar" e "Detalhes e histórico"', async () => {
    montarTela();
    await aguardar();

    expect(areaMontagem.textContent).toContain('SEFAZ indisponível');
    expect(acharBotao('Reenviar à SEFAZ')).toBeTruthy();
    expect(acharBotao('Consultar na SEFAZ')).toBeTruthy();
    expect(acharBotao('Detalhes e histórico')).toBeTruthy();
  });

  it('a aba Detalhes explica a falha e traz os dados da nota', async () => {
    montarTela();
    await aguardar();
    await clicarNoBotao('Detalhes e histórico');
    await aguardar();

    expect(porId('painel-detalhes')).toBeTruthy();
    expect(porId('explicacao-nota').textContent).toMatch(
      /Falha técnica no envio.*NÃO chegou à SEFAZ.*Reenviar à SEFAZ/,
    );
    const painelDetalhes = porId('detalhes-nota');
    // Chave de acesso completa e ambiente por extenso.
    expect(painelDetalhes.textContent).toContain('3'.repeat(44));
    expect(painelDetalhes.textContent).toContain('Homologação');
  });

  it('a aba Histórico agrupa por tentativa, com resultado, causa provável e o que fazer', async () => {
    montarTela();
    await aguardar();
    await clicarNoBotao('Detalhes e histórico');
    await aguardar();
    await act(async () => {
      porId('aba-historico').click();
    });
    await aguardar();

    expect(registroDeChamadas).toContain('rpc:app_fiscal_documento_historico');
    const cartoesTentativa = [...areaMontagem.querySelectorAll('[data-testid="tentativa"]')];
    expect(cartoesTentativa).toHaveLength(1);
    expect(cartoesTentativa[0].getAttribute('data-resultado')).toBe('tecnica');
    expect(cartoesTentativa[0].textContent).toContain('Tentativa 1');
    expect(cartoesTentativa[0].textContent).toContain('Falha técnica antes de chegar à SEFAZ');
    expect(porId('analise-tentativa').textContent).toMatch(/Causa provável.*O que fazer/);
    expect(porId('preparo-tentativa').textContent).toContain('Número reservado');
    expect(porId('detalhes-tecnicos').textContent).toContain('ENOENT: arquivo ausente');
    expect(porId('historico-resumo').textContent).toContain('1 tentativa(s) de envio · 1 falha(s) técnica(s)');
  });

  it('com a migration do histórico pendente, avisa com clareza e a aba Detalhes segue com os dados atuais', async () => {
    const historicoSemFuncao = {
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function' },
    };
    montarTela({ historico: historicoSemFuncao });
    await aguardar();
    await clicarNoBotao('Detalhes e histórico');
    await aguardar();

    expect(porId('explicacao-nota')).toBeTruthy();
    await act(async () => {
      porId('aba-historico').click();
    });
    expect(porId('historico-erro').textContent).toMatch(/migration 191/);
  });

  it('Reenviar à SEFAZ: pede ao servidor a emissão da MESMA nota e recarrega a lista', async () => {
    const rpcFalso = montarTela();
    await aguardar();
    const listagensAntesDoReenvio = contarListagens(rpcFalso);

    await clicarNoBotao('Reenviar à SEFAZ');
    await aguardar(60);

    expect(registroDeChamadas).toContain('fetch:/api/fiscal-emitir:emitir');
    expect(corpoDaPrimeiraRequisicao()).toMatchObject({ acao: 'emitir', documentoId: 'd1' });
    expect(contarListagens(rpcFalso)).toBeGreaterThan(listagensAntesDoReenvio);
    expect(areaMontagem.textContent).toContain('NFC-e nº 1 autorizada');
  });

  it('falha técnica no reenvio: o motivo técnico aparece na própria nota', async () => {
    montarTela();
    await aguardar();
    globalThis.fetch = vi.fn(async () => ({
      status: 400,
      json: async () => ({
        ok: false,
        code: 'FALHA_ENVIO',
        erro: 'Falha técnica ao enviar: a nota NÃO chegou à SEFAZ.',
        detalhe: 'ENOENT: arquivo ausente',
      }),
    }));

    await clicarNoBotao('Reenviar à SEFAZ');
    await aguardar(60);

    expect(areaMontagem.textContent).toMatch(/Nota fiscal pendente.*Falha técnica ao enviar.*ENOENT: arquivo ausente/);
  });

  it('Copiar diagnóstico: o texto copiado traz situação, motivo, chave e histórico', async () => {
    montarTela();
    await aguardar();
    const textosCopiados = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (texto) => {
          textosCopiados.push(texto);
        },
      },
      configurable: true,
    });
    await clicarNoBotao('Detalhes e histórico');
    await aguardar();
    await clicarNoBotao('Copiar diagnóstico');
    await aguardar();

    expect(textosCopiados[0]).toContain('NFC-e nº 1 · série 1 · homologação');
    expect(textosCopiados[0]).toContain('Falha técnica ao enviar');
    expect(textosCopiados[0]).toContain('3'.repeat(44));
    expect(textosCopiados[0]).toContain('Histórico:');
    expect(areaMontagem.textContent).toContain('Diagnóstico copiado');
  });

  it('nota autorizada: sem painel de problema nem "Reenviar", mas com "Imprimir NFC-e" e os detalhes', async () => {
    const notaAutorizada = {
      ...NOTA_COM_FALHA_TECNICA,
      status: 'autorizado',
      protocolo: '135000000000001',
      cstat: 100,
      xmotivo: 'Autorizado o uso da NF-e',
      dh_autorizacao: '2026-11-20T16:31:05Z',
    };
    montarTela({ documentos: [notaAutorizada] });
    await aguardar();

    expect(acharBotao('Reenviar à SEFAZ')).toBeUndefined();
    expect(acharBotao('Imprimir NFC-e')).toBeTruthy();
    await clicarNoBotao('Detalhes e histórico');
    await aguardar();
    expect(porId('explicacao-nota')).toBeNull();
  });

  it('Consultar na SEFAZ: avisa que a SEFAZ não recebeu, destaca o "Reenviar" e registra a ação no painel', async () => {
    montarTela();
    await aguardar();
    globalThis.fetch = vi.fn(async () => ({
      status: 200,
      ok: true,
      json: async () => ({
        ok: true,
        situacao: 'nao_encontrada',
        numeroNaoUsado: false,
        cStat: 217,
        xMotivo: 'Não chegou à SEFAZ: pode reenviar com segurança.',
      }),
    }));

    await clicarNoBotao('Consultar na SEFAZ');
    await aguardar(60);

    expect(corpoDaPrimeiraRequisicao()).toMatchObject({ acao: 'consultar', documentoId: 'd1' });
    expect(porId('aviso-nota').textContent).toMatch(/SEFAZ NÃO recebeu.*217.*Reenviar à SEFAZ/);
    expect(porId('btn-reenviar').className).toContain('ring-2');
    await clicarNoBotao('Detalhes e histórico');
    await aguardar();
    const itensDaLista = textosDasTentativas();
    expect(itensDaLista).toHaveLength(1);
    expect(itensDaLista[0]).toContain('Consultar na SEFAZ');
  });

  it('Reenviar com servidor antigo devolvendo 500 genérico: mostra o motivo e registra a falha no painel (nada some em silêncio)', async () => {
    montarTela();
    await aguardar();
    globalThis.fetch = vi.fn(async () => ({
      status: 500,
      json: async () => ({ ok: false, erro: 'Não foi possível concluir. Tente novamente.' }),
    }));

    await clicarNoBotao('Reenviar à SEFAZ');
    await aguardar(60);

    expect(porId('aviso-nota').textContent).toContain('Nota fiscal pendente');
    await clicarNoBotao('Detalhes e histórico');
    await aguardar();
    expect(textosDasTentativas().join(' ')).toContain('Nota fiscal pendente');
  });
});
