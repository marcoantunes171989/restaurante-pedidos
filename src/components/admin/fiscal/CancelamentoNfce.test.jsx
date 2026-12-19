// @vitest-environment jsdom  -- DOM simulado
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CancelamentoNfce from './CancelamentoNfce';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---------------------------------------------------------------------------
// Estado e utilitários de interação
// ---------------------------------------------------------------------------
let raizReact = null;
let areaMontagem = null;
let requisicoesEnviadas = [];

// Relógio congelado: a contagem regressiva do prazo legal depende dele.
const RELOGIO_FIXO = new Date('2026-11-20T15:20:00Z');
const JUSTIFICATIVA_VALIDA = 'Venda desfeita pelo cliente no caixa';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(RELOGIO_FIXO);
});

afterEach(() => {
  if (raizReact) {
    act(() => raizReact.unmount());
  }
  areaMontagem?.remove();
  raizReact = null;
  areaMontagem = null;
  vi.useRealTimers();
});

/** Deixa a tela processar efeitos assíncronos (timers reais de verdade, só Date é falso). */
const aguardar = (milissegundos = 30) =>
  act(async () => {
    await new Promise((resolver) => setTimeout(resolver, milissegundos));
  });

/** Procura um botão pelo texto exato visível. */
const acharBotao = (rotulo) =>
  [...areaMontagem.querySelectorAll('button')].find((candidato) => (candidato.textContent || '').trim() === rotulo);

/** Atalho para elementos identificados por data-testid. */
const porId = (identificador) => areaMontagem.querySelector(`[data-testid="${identificador}"]`);

/** Preenche a textarea usando o setter nativo, para o React enxergar a mudança. */
const preencherTextarea = (campoTexto, conteudo) =>
  act(async () => {
    const setterNativo = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setterNativo.call(campoTexto, conteudo);
    campoTexto.dispatchEvent(new Event('input', { bubbles: true }));
  });

const clicar = (elemento) =>
  act(async () => {
    elemento.click();
  });

// ---------------------------------------------------------------------------
// Massa de dados: notas em situações distintas em relação ao prazo de 30 min
// ---------------------------------------------------------------------------
function criarNota(sobrescritas) {
  return {
    id: 'n1',
    modelo: 65,
    serie: 1,
    numero: 10,
    ambiente: 'homologacao',
    status: 'autorizado',
    chave: '3'.repeat(44),
    protocolo: '135',
    cstat: 100,
    xmotivo: 'Autorizado',
    valor_total: 36.9,
    criado_em: '2026-11-20T15:00:00Z',
    dh_autorizacao: '2026-11-20T15:10:00Z',
    tp_emis: 1,
    ...sobrescritas,
  };
}

// Ordem: dentro do prazo (10 min), fora do prazo (45 min), NF-e, rejeitada, contingência.
const NOTAS_DE_TESTE = [
  criarNota({ id: 'n1', numero: 10 }),
  criarNota({ id: 'n2', numero: 11, dh_autorizacao: '2026-11-20T14:35:00Z' }),
  criarNota({ id: 'n3', numero: 12, modelo: 55, dh_autorizacao: '2026-11-20T15:15:00Z' }),
  criarNota({ id: 'n4', numero: 13, status: 'rejeitado', protocolo: null, dh_autorizacao: null }),
  criarNota({ id: 'n5', numero: 14, contingencia_numero: 99, dh_autorizacao: '2026-11-20T15:15:00Z' }),
];

const RESPOSTA_CANCELAMENTO_OK = {
  status: 200,
  json: async () => ({ ok: true, situacao: 'registrado', protocolo: '135260000000099' }),
};

/** Monta a tela com um supabase e um fetch falsos; registra o corpo de cada POST. */
function montarTela({ docs = NOTAS_DE_TESTE, respostaCancelar = RESPOSTA_CANCELAMENTO_OK } = {}) {
  requisicoesEnviadas = [];

  const rpcFalso = vi.fn(async (nomeFuncao) => {
    if (nomeFuncao === 'app_fiscal_listar_documentos') {
      return { data: { ok: true, documentos: docs }, error: null };
    }
    return { data: { ok: true }, error: null };
  });

  const consultaLoja = { loja_id: 9, uf: 'SP', crt: '1' };
  const fromFalso = () => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: consultaLoja, error: null }),
      }),
    }),
  });

  globalThis.fetch = vi.fn(async (endereco, opcoes) => {
    requisicoesEnviadas.push(JSON.parse(opcoes.body));
    return respostaCancelar;
  });

  areaMontagem = document.createElement('div');
  document.body.appendChild(areaMontagem);
  raizReact = createRoot(areaMontagem);

  const clienteSupabase = {
    rpc: rpcFalso,
    from: fromFalso,
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) },
  };
  const loja = { id: 9, nome: 'Burger Station' };
  act(() => raizReact.render(<CancelamentoNfce supabase={clienteSupabase} lojaInfo={loja} />));
}

/** Percorre o fluxo completo até o clique final em "Sim, cancelar". */
async function cancelarPrimeiraNotaAteConfirmar() {
  await clicar(acharBotao('Cancelar esta NFC-e'));
  await preencherTextarea(porId('justificativa'), JUSTIFICATIVA_VALIDA);
  await clicar(porId('mercadoria-nao-saiu'));
  await clicar(acharBotao('Cancelar NFC-e'));
  await clicar(acharBotao('Sim, cancelar'));
  await aguardar(60);
}

describe('Cancelamento de NFC-e: tela de prazo legal', () => {
  it('só exibe NFC-e autorizada dentro do prazo; fora do prazo, NF-e, rejeitada e contingência não aparecem', async () => {
    montarTela();
    await aguardar(60);

    const linhasExibidas = [...areaMontagem.querySelectorAll('[data-testid="linha-cancelamento"]')];
    expect(linhasExibidas.map((linha) => linha.getAttribute('data-nota'))).toEqual(['n1']);
    expect(linhasExibidas[0].textContent).toContain('NFC-e nº 10');
    expect(areaMontagem.textContent).not.toContain('nº 11');
    expect(areaMontagem.textContent).not.toContain('nº 12');
    expect(areaMontagem.textContent).not.toContain('nº 13');
    expect(areaMontagem.textContent).not.toContain('nº 14');
  });

  it('informa o prazo legal, a contagem regressiva e quantas notas já ficaram fora do prazo', async () => {
    montarTela();
    await aguardar(60);

    expect(porId('canc-regra').textContent).toMatch(
      /30 minutos.*contados da autorização.*mercadoria não tenha saído/,
    );
    // Autorizada às 15:10, limite 15:40; o relógio marca 15:20.
    expect(porId('contagem').textContent).toBe('20:00');
    expect(porId('canc-fora').textContent).toContain('1 NFC-e');
    expect(porId('canc-fora').textContent).toMatch(/SIPET/);
  });

  it('quando nenhuma NFC-e está no prazo, aparece a mensagem de lista vazia', async () => {
    montarTela({ docs: [NOTAS_DE_TESTE[1]] });
    await aguardar(60);

    expect(porId('canc-vazio')).toBeTruthy();
    expect(porId('linha-cancelamento')).toBeNull();
  });

  it('cancelar pede justificativa com 15+ letras e a confirmação de que a mercadoria não saiu, e só então pergunta de novo', async () => {
    montarTela();
    await aguardar(60);

    await clicar(acharBotao('Cancelar esta NFC-e'));
    expect(acharBotao('Cancelar NFC-e').disabled).toBe(true);

    await preencherTextarea(porId('justificativa'), 'curta');
    expect(acharBotao('Cancelar NFC-e').disabled).toBe(true);

    await preencherTextarea(porId('justificativa'), JUSTIFICATIVA_VALIDA);
    // Ainda falta marcar que a mercadoria não saiu.
    expect(acharBotao('Cancelar NFC-e').disabled).toBe(true);

    await clicar(porId('mercadoria-nao-saiu'));
    expect(acharBotao('Cancelar NFC-e').disabled).toBe(false);

    await clicar(acharBotao('Cancelar NFC-e'));
    expect(areaMontagem.textContent).toContain('não pode ser desfeito');
    // Nada foi enviado antes da confirmação final.
    expect(requisicoesEnviadas).toEqual([]);

    await clicar(acharBotao('Sim, cancelar'));
    await aguardar(60);
    expect(requisicoesEnviadas[0]).toEqual({
      acao: 'cancelar',
      documentoId: 'n1',
      xJust: 'Venda desfeita pelo cliente no caixa',
    });
  });

  it('cancelamento registrado exibe o protocolo da SEFAZ', async () => {
    montarTela();
    await aguardar(60);

    await cancelarPrimeiraNotaAteConfirmar();

    expect(areaMontagem.textContent).toContain(
      'NFC-e nº 10 cancelada na SEFAZ. Protocolo 135260000000099.',
    );
  });

  it('quando o servidor informa que o prazo acabou, a mensagem dele aparece (e nada é cancelado)', async () => {
    const respostaPrazoExpirado = {
      status: 400,
      json: async () => ({
        ok: false,
        code: 'PRAZO_EXPIRADO',
        erro: 'O prazo legal para cancelar a NFC-e é de 30 minutos da autorização e já passou.',
      }),
    };
    montarTela({ respostaCancelar: respostaPrazoExpirado });
    await aguardar(60);

    await cancelarPrimeiraNotaAteConfirmar();

    expect(porId('resultado-cancelamento').textContent).toContain('já passou');
  });
});
