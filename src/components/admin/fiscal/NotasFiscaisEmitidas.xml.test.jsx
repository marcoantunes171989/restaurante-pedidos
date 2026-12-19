// @vitest-environment jsdom  -- DOM simulado
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NotasFiscaisEmitidas from './NotasFiscaisEmitidas';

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
  vi.restoreAllMocks();
});

const expandirCartoes = () =>
  act(async () => {
    const botoesRecolhidos = document.querySelectorAll('[data-testid="btn-expandir"][aria-expanded="false"]');
    botoesRecolhidos.forEach((botaoExpandir) => botaoExpandir.click());
  });

const aguardar = async (milissegundos = 30) => {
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

// ---------------------------------------------------------------------------
// Massa de dados: NFC-e autorizada com dois itens e seu XML
// ---------------------------------------------------------------------------
const CHAVE_DE_ACESSO = '3'.repeat(44);

const XML_DA_NOTA = [
  '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe>',
  `<infNFe Id="NFe${CHAVE_DE_ACESSO}">`,
  '<det nItem="1"><prod><xProd>X-Burger</xProd><vProd>30.00</vProd></prod></det>',
  '<det nItem="2"><prod><xProd>Refri Lata</xProd><vProd>6.00</vProd></prod></det>',
  '<total><ICMSTot><vNF>36.00</vNF></ICMSTot></total>',
  '</infNFe></NFe></nfeProc>',
].join('');

const NOTA_AUTORIZADA = {
  id: 'd1',
  modelo: 65,
  serie: 1,
  numero: 3,
  ambiente: 'homologacao',
  status: 'autorizado',
  chave: CHAVE_DE_ACESSO,
  protocolo: '135',
  cstat: 100,
  xmotivo: 'Autorizado',
  valor_total: 36,
  criado_em: '2026-11-20T16:31:00Z',
  dh_autorizacao: '2026-11-20T16:31:05Z',
  tp_emis: 1,
};

const RESPOSTA_XML_OK = {
  status: 200,
  json: async () => ({ ok: true, xml: XML_DA_NOTA, chave: CHAVE_DE_ACESSO, modelo: 65, serie: 1, numero: 3 }),
};

/** Descobre a ação pedida no corpo de uma chamada ao fetch falso. */
const acaoDaChamada = (chamada) => JSON.parse(chamada[1].body).acao;

function montarTela(respostaDoXml = RESPOSTA_XML_OK) {
  const rpcFalso = vi.fn(async (nomeFuncao) => {
    if (nomeFuncao === 'app_fiscal_listar_documentos') {
      return { data: { ok: true, documentos: [NOTA_AUTORIZADA] }, error: null };
    }
    return { data: { ok: true }, error: null };
  });

  globalThis.fetch = vi.fn(async (endereco, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    if (corpo.acao === 'xml') {
      return respostaDoXml;
    }
    return { status: 200, json: async () => ({ ok: true }) };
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
}

describe('Notas emitidas: acesso ao XML da nota', () => {
  it('a nota autorizada oferece "Baixar XML" e "Ver / pesquisar XML"', async () => {
    montarTela();
    await aguardar();

    expect(acharBotao('Baixar XML')).toBeTruthy();
    expect(acharBotao('Ver / pesquisar XML')).toBeTruthy();
  });

  it('Ver / pesquisar: lista as tags, filtra por tag=valor e exibe o resumo', async () => {
    montarTela();
    await aguardar();
    await clicarNoBotao('Ver / pesquisar XML');
    await aguardar();

    const painelXml = porId('xml-nota');
    expect(painelXml.textContent).toContain('XML da NFC-e nº 3');
    expect(porId('xml-resumo').textContent).toContain('36.00');

    const campoBusca = porId('xml-busca');
    await act(async () => {
      const setterNativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setterNativo.call(campoBusca, 'xProd=refri');
      campoBusca.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(porId('xml-contagem').textContent).toContain('1 de ');
    expect(porId('xml-linhas').textContent).toContain('Refri Lata');
    expect(porId('xml-linhas').textContent).not.toContain('X-Burger');
  });

  it('o XML é pedido uma única vez, mesmo com a tela se atualizando', async () => {
    montarTela();
    await aguardar();
    await clicarNoBotao('Ver / pesquisar XML');
    await aguardar(80);

    const pedidosDeXml = globalThis.fetch.mock.calls.filter((chamada) => acaoDaChamada(chamada) === 'xml');
    expect(pedidosDeXml).toHaveLength(1);
  });

  it('Baixar XML (no próprio cartão) pede ao servidor e salva o arquivo com a chave no nome', async () => {
    const blobsGerados = [];
    const nomesBaixados = [];
    globalThis.URL.createObjectURL = vi.fn((blob) => {
      blobsGerados.push(blob);
      return 'blob:x';
    });
    globalThis.URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      nomesBaixados.push(this.download);
    });
    montarTela();
    await aguardar();

    await clicarNoBotao('Baixar XML');
    await aguardar(60);

    expect(nomesBaixados).toEqual([`${CHAVE_DE_ACESSO}-nfce.xml`]);
    expect(areaMontagem.textContent).toContain(`XML baixado: ${CHAVE_DE_ACESSO}-nfce.xml`);
  });

  it('sem permissão, a mensagem do servidor é exibida', async () => {
    const respostaProibida = {
      status: 400,
      json: async () => ({ ok: false, code: 'FORBIDDEN', erro: 'Você não tem permissão para esta ação fiscal.' }),
    };
    montarTela(respostaProibida);
    await aguardar();

    await clicarNoBotao('Ver / pesquisar XML');
    await aguardar(60);

    expect(porId('xml-erro').textContent).toContain('permissão');
  });
});
