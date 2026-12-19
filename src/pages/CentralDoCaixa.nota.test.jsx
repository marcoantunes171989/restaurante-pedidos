// @vitest-environment jsdom
// Caixa Operacional (/operacional/caixa): quando existe uma impressora marcada como "imprime sozinho"
// para NFC-e (cadastro em Setor Impressoras, mesma trava do PDV principal), o cupom da nota sai
// na hora em que a SEFAZ autoriza, sem exigir novo clique do operador.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const matchMediaFalso = (consulta) => ({
  matches: true,
  media: consulta,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
window.matchMedia = window.matchMedia || matchMediaFalso;

class ObservadorMudo {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = globalThis.ResizeObserver || ObservadorMudo;
globalThis.IntersectionObserver = globalThis.IntersectionObserver || ObservadorMudo;

vi.stubEnv('VITE_FISCAL_EMISSAO_PDV', 'true');
const LIMITE_DO_TESTE_MS = 60000;
vi.setConfig({ testTimeout: LIMITE_DO_TESTE_MS });
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,AAAA' } }));
vi.mock('../lib/fiscal/qzTray.js', () => ({ imprimirViaQz: vi.fn() }));

// Estado compartilhado entre o cenário e as asserções.
let root;
let el;
let chamadas; // registro, em ordem, das chamadas de rpc e fetch
let janela; // janela de impressão simulada
let abertas; // quantas vezes window.open foi chamado

beforeEach(async () => {
  chamadas = [];
  abertas = 0;
  janela = {
    escritos: [],
    closed: false,
    document: {
      write(html) {
        janela.escritos.push(html);
      },
      open() {},
      close() {},
    },
    close() {
      janela.closed = true;
    },
  };
  vi.spyOn(window, 'open').mockImplementation(() => {
    abertas += 1;
    return janela;
  });
  const { imprimirViaQz } = await import('../lib/fiscal/qzTray.js');
  imprimirViaQz.mockReset().mockResolvedValue({ ok: false, erro: 'QZ_INDISPONIVEL' });
});

afterEach(() => {
  if (root) {
    act(() => root.unmount());
  }
  el?.remove();
  root = null;
  el = null;
  vi.restoreAllMocks();
});

const aguardar = (ms = 30) => act(async () => {
  await new Promise((resolver) => setTimeout(resolver, ms));
});
const botaoComTexto = (rotulo) => [...el.querySelectorAll('button')]
  .find((candidato) => (candidato.textContent || '').trim() === rotulo);

// ---- Fixtures do cenário ----------------------------------------------------------------------
const CONTA_ABERTA = {
  id: 'P1',
  lojaId: 9,
  table: 'Mesa 4 · Salão',
  command: 'C1',
  status: 'delivered',
  paymentStatus: 'open',
  createdAtISO: '2026-11-20T10:00:00Z',
  items: [{ productId: 45, name: 'X-Salada', price: 25.9, quantity: 2 }],
};
const PRODUTOS_DA_LOJA = [
  { id: 45, name: 'X-Salada', lojaId: 9, active: true, lojaFiscalRegraId: 3 },
];
const CONTEXTO_FISCAL = {
  lojaFiscalRegras: [
    { id: 3, ncmCodigo: '21069090', cfopCodigo: '5102', csosn: '102', cstPis: '49', cstCofins: '49' },
  ],
};
const EMITENTE_FISCAL = {
  razaoSocial: 'Burger Teste Ltda',
  inscricaoEstadual: '110042490114',
  crt: '1',
  cep: '01001000',
  logradouro: 'Rua das Flores',
  numero: '100',
  bairro: 'Centro',
  municipio: 'São Paulo',
  codigoMunicipioIbge: '3550308',
  uf: 'SP',
  nfceSerie: 1,
  lojaId: 9,
  nfceHabilitada: true,
  nfeHabilitada: false,
  nfceAmbiente: 'homologacao',
};
const DANFE_AUTORIZADO = {
  numero: 7,
  serie: 1,
  chave: '3'.repeat(44),
  urlChave: 'https://www.nfce.fazenda.sp.gov.br/consulta',
  dhEmi: '2026-11-20T15:00:00Z',
  homologacao: true,
  qrCode: 'https://qr',
  emitente: { cnpj: '44422195000133', nome: 'Burger Station', endereco: 'Rua A, 1' },
  itens: [{ cProd: '45', xProd: 'X-Salada', qCom: 2, uCom: 'UN', vUnCom: 25.9, vProd: 51.8 }],
  totais: { qtdItens: 1, vProd: 51.8, vNF: 51.8 },
  pagamentos: [{ tPag: '01', vPag: 51.8 }],
  troco: 0,
  protocolo: { nProt: '135', dhRecbto: '2026-11-20T15:00:05Z' },
  consumidor: null,
};
const IMPRESSORA_AUTOMATICA = {
  id: 1,
  nome: 'Caixa 01',
  ativo: true,
  imprimeNfce: true,
  impressaoAuto: true,
};
const RESERVA_DE_NUMERO = {
  ok: true,
  documento_id: 'D1',
  modelo: 65,
  serie: 1,
  numero: 7,
  ambiente: 'homologacao',
  status: 'reservado',
};
const NFCE_AUTORIZADA = { ok: true, situacao: 'autorizada', numero: 7 };
const TEXTO_DANFE = 'Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica';

// Monta o Caixa, paga a conta em dinheiro e espera a emissão terminar.
// `emissao` é o que o endpoint fiscal responde; `baixa` é o resultado da baixa da comanda.
async function pagar(emissao, baixa = { alertas: [] }, impressoras = [IMPRESSORA_AUTOMATICA]) {
  const { default: CentralDoCaixa } = await import('./CentralDoCaixa.jsx');
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) },
    rpc: async (nome) => {
      chamadas.push(`rpc:${nome}`);
      if (nome === 'app_fiscal_reservar_documento') {
        return { data: RESERVA_DE_NUMERO, error: null };
      }
      return { data: { ok: true }, error: null };
    },
  };
  globalThis.fetch = async (url, init) => {
    const corpo = JSON.parse(init.body);
    chamadas.push(`fetch:${corpo.acao}`);
    const resposta = corpo.acao === 'danfe'
      ? { ok: true, modelo: 65, danfe: DANFE_AUTORIZADO }
      : emissao;
    return { status: 200, json: async () => resposta };
  };
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  const formasDePagamento = [{ id: 1, nome: 'Dinheiro', tipo: 'dinheiro', active: true }];
  const configFiscalVenda = { mapaMeios: { 'id:1': '01', dinheiro: '01' }, regras: {} };
  await act(async () => root.render(
    <CentralDoCaixa
      lojaInfo={{ id: 9, nome: 'Burger Station' }}
      contas={[CONTA_ABERTA]}
      totalCom={() => 51.8}
      haTxt={() => 'agora'}
      numeroPedido={{}}
      telMascarado={(telefone) => telefone}
      subtotalDe={() => 51.8}
      formasPagamento={formasDePagamento}
      baixarComandas={async () => baixa}
      supabase={supabase}
      emitenteFiscal={EMITENTE_FISCAL}
      configFiscalVenda={configFiscalVenda}
      ctxFiscal={CONTEXTO_FISCAL}
      produtos={PRODUTOS_DA_LOJA}
      impressoras={impressoras}
    />,
  ));
  await aguardar(50);
  await act(async () => {
    botaoComTexto('Detalhes').click();
  });
  await act(async () => {
    botaoComTexto('Dinheiro').click();
  });
  await act(async () => {
    botaoComTexto('Finalizar pagamento').click();
  });
  await act(async () => {
    botaoComTexto('Confirmar pagamento').click();
  });
  await aguardar(400);
}

describe('Caixa operacional: impressão imediata da NFC-e', () => {
  it('nota autorizada: reaproveita a janela aberta no clique e imprime o cupom sem novo clique', async () => {
    await pagar(NFCE_AUTORIZADA);
    // São 2 janelas: a da NFC-e (reaproveita a aberta no clique) e a 2ª via
    // "cupom não fiscal" com assinatura, aberta em seguida (migration 265, fase 4).
    expect(abertas).toBe(2);
    expect(chamadas).toContain('fetch:danfe');
    const htmlEscrito = janela.escritos.join('');
    expect(htmlEscrito).toContain('Emitindo a nota fiscal');
    expect(htmlEscrito).toContain(TEXTO_DANFE);
    expect(htmlEscrito).toContain('window.print()');
    expect(htmlEscrito).toContain('Assinatura do cliente');
    expect(htmlEscrito).toContain('NÃO É DOCUMENTO FISCAL');
    expect(janela.closed).toBe(false);
  });

  it('nota rejeitada: nada é impresso e a janela em branco é fechada', async () => {
    await pagar({ ok: false, situacao: 'rejeitada', cStat: 373, xMotivo: 'Rejeição: teste' });
    expect(abertas).toBe(1);
    expect(chamadas).not.toContain('fetch:danfe');
    expect(janela.closed).toBe(true);
  });
});

describe('Caixa operacional: QZ Tray disponível nesta máquina', () => {
  it('imprime direto na impressora do Destino e a janela aberta no clique nunca recebe conteúdo', async () => {
    const { imprimirViaQz } = await import('../lib/fiscal/qzTray.js');
    imprimirViaQz.mockResolvedValue({ ok: true });
    const impressoraComDestino = {
      ...IMPRESSORA_AUTOMATICA,
      destino: 'EPSON TM-T20 (Caixa 01)',
    };
    await pagar(NFCE_AUTORIZADA, { alertas: [] }, [impressoraComDestino]);
    expect(imprimirViaQz).toHaveBeenCalledWith('EPSON TM-T20 (Caixa 01)', expect.any(String), { larguraMm: 80 });
    expect(janela.escritos.join('')).not.toContain(TEXTO_DANFE);
    // Fechada sem nunca ter sido escrita: quem imprimiu foi o QZ Tray.
    expect(janela.closed).toBe(true);
  });
});

describe('Caixa operacional: nenhuma impressora marcada', () => {
  it('sem janela e sem impressão: a nota é emitida e o cupom fica para impressão manual depois', async () => {
    await pagar(NFCE_AUTORIZADA, { alertas: [] }, []);
    expect(abertas).toBe(0);
    expect(chamadas).toContain('rpc:app_fiscal_reservar_documento');
    expect(chamadas).not.toContain('fetch:danfe');
  });
});

describe('Caixa operacional: baixa que termina com falha parcial', () => {
  it('pagamento gravado (falhou só estoque/histórico): a NFC-e é emitida e impressa', async () => {
    await pagar(NFCE_AUTORIZADA, { alertas: [], erro: true, pagamentoGravado: true });
    expect(chamadas).toContain('rpc:app_fiscal_reservar_documento');
    expect(chamadas).toContain('fetch:danfe');
  });

  it('pagamento não gravado: nenhum número é reservado e a janela é fechada', async () => {
    await pagar(NFCE_AUTORIZADA, { alertas: [], erro: true });
    expect(chamadas).not.toContain('rpc:app_fiscal_reservar_documento');
    expect(janela.closed).toBe(true);
  });
});
