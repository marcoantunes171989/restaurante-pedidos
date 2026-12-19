// @vitest-environment jsdom  -- DOM simulado
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NotasFiscaisEmitidas from './NotasFiscaisEmitidas';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---------------------------------------------------------------------------
// Estado e utilitários de interação
// ---------------------------------------------------------------------------
let raizReact = null;
let areaMontagem = null;
let corposEnviados = [];

afterEach(() => {
  if (raizReact) {
    act(() => raizReact.unmount());
  }
  areaMontagem?.remove();
  raizReact = null;
  areaMontagem = null;
  vi.restoreAllMocks();
});

/** Expande todos os cartões de nota que ainda estão recolhidos. */
const expandirCartoes = () =>
  act(async () => {
    const botoesRecolhidos = document.querySelectorAll('[data-testid="btn-expandir"][aria-expanded="false"]');
    botoesRecolhidos.forEach((botaoExpandir) => botaoExpandir.click());
  });

/** Espera a tela assentar e já abre os cartões, como o usuário faria. */
const aguardar = async (milissegundos = 40) => {
  await act(async () => {
    await new Promise((resolver) => setTimeout(resolver, milissegundos));
  });
  await expandirCartoes();
};

const acharBotao = (rotulo) =>
  [...areaMontagem.querySelectorAll('button')].find((candidato) => (candidato.textContent || '').trim() === rotulo);

const porId = (identificador) => areaMontagem.querySelector(`[data-testid="${identificador}"]`);

/** Escreve num <input> usando o setter nativo, para o React reagir. */
const preencherInput = (campoTexto, conteudo) =>
  act(async () => {
    const setterNativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setterNativo.call(campoTexto, conteudo);
    campoTexto.dispatchEvent(new Event('input', { bubbles: true }));
  });

/** Campo editável do painel de manutenção, localizado pelo caminho do dado. */
const campoEditavel = (caminhoDoDado) => areaMontagem.querySelector(`[data-caminho="${caminhoDoDado}"]`);

// ---------------------------------------------------------------------------
// Massa de dados: NFC-e rejeitada com um item e pagamento em dinheiro
// ---------------------------------------------------------------------------
const CHAVE_DE_ACESSO = '35261112345678000195650010000000071482135790';

const ENDERECO_EMITENTE = {
  xLgr: 'Rua A',
  nro: '1',
  xBairro: 'Centro',
  cMun: '3550308',
  xMun: 'São Paulo',
  UF: 'SP',
  CEP: '01001000',
};

const ITEM_X_BURGER = {
  cProd: '10',
  xProd: 'X-Burger',
  NCM: '21069090',
  CFOP: '5102',
  uCom: 'UN',
  qCom: 1,
  vUnCom: 30,
  vProd: 30,
  icms: { grupo: 'ICMSSN102', orig: '0', CSOSN: '102' },
  pis: { grupo: 'PISNT', CST: '04' },
  cofins: { grupo: 'COFINSNT', CST: '04' },
};

const DADOS_DA_NOTA = {
  chave: CHAVE_DE_ACESSO,
  ide: {
    cUF: '35',
    natOp: 'Venda',
    mod: 65,
    serie: 1,
    nNF: 7,
    dhEmi: '2026-11-15T15:30:00Z',
    tpAmb: 2,
    cMunFG: '3550308',
    cNF: '48213579',
  },
  emit: {
    CNPJ: '12345678000195',
    xNome: 'Burger Ltda',
    IE: '110042490114',
    CRT: '1',
    ender: ENDERECO_EMITENTE,
  },
  itens: [ITEM_X_BURGER],
  pag: { detPag: [{ tPag: '01', vPag: 30 }] },
};

const NOTA_REJEITADA = {
  id: 'd1',
  modelo: 65,
  serie: 1,
  numero: 7,
  ambiente: 'homologacao',
  status: 'rejeitado',
  chave: CHAVE_DE_ACESSO,
  protocolo: null,
  cstat: 373,
  xmotivo: 'Rejeição: teste',
  valor_total: 30,
  criado_em: '2026-11-20T16:31:00Z',
  dh_autorizacao: null,
  tp_emis: 1,
};

const EVENTO_MANUTENCAO_ANTERIOR = {
  id: 'e1',
  tipo: 'MANUTENCAO_FISCAL',
  status_anterior: 'rejeitado',
  status_novo: 'rejeitado',
  criado_em: '2026-11-20T21:00:00Z',
  payload: {
    motivo: 'NCM errado',
    usuario: { nome: 'Marco Antunes' },
    alteracoes: [{ campo: 'Item 1 › NCM', de: '21069090', para: '21069010' }],
  },
};

const RESPOSTA_ABRIR_PADRAO = {
  ok: true,
  dados: DADOS_DA_NOTA,
  celulas: [],
  documento: { id: 'd1', modelo: 65, numero: 7, status: 'rejeitado', cStat: 373, xMotivo: 'Rejeição: teste' },
};

const RESPOSTA_SALVAR_PADRAO = {
  ok: true,
  salva: true,
  usuario: { nome: 'Marco Antunes' },
  em: '2026-11-20T21:00:00Z',
};

/**
 * Monta a tela com supabase e fetch falsos. O parâmetro `respostas` permite
 * trocar a resposta do servidor por ação (manutencao_abrir, manutencao_salvar...).
 */
function montarTela({ respostas = {}, nota = NOTA_REJEITADA } = {}) {
  corposEnviados = [];

  const rpcFalso = vi.fn(async (nomeFuncao) => {
    if (nomeFuncao === 'app_fiscal_listar_documentos') {
      return { data: { ok: true, documentos: [nota] }, error: null };
    }
    if (nomeFuncao === 'app_fiscal_documento_historico') {
      return { data: { ok: true, eventos: [EVENTO_MANUTENCAO_ANTERIOR] }, error: null };
    }
    return { data: { ok: true }, error: null };
  });

  globalThis.fetch = vi.fn(async (endereco, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    corposEnviados.push(corpo);
    const respostaPadrao = corpo.acao === 'manutencao_abrir' ? RESPOSTA_ABRIR_PADRAO : RESPOSTA_SALVAR_PADRAO;
    const conteudo = respostas[corpo.acao] ?? respostaPadrao;
    return { status: 200, json: async () => conteudo };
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

/** Abre o painel de manutenção fiscal da primeira nota. */
async function abrirPainelDeManutencao() {
  await aguardar();
  await act(async () => {
    acharBotao('Manutenção fiscal').click();
  });
  await aguardar(80);
}

describe('Manutenção fiscal dentro das Notas emitidas', () => {
  it('a nota rejeitada oferece o botão de manutenção; a autorizada não', async () => {
    montarTela();
    await aguardar();
    expect(acharBotao('Manutenção fiscal')).toBeTruthy();

    act(() => raizReact.unmount());
    areaMontagem.remove();

    montarTela({ nota: { ...NOTA_REJEITADA, status: 'autorizado', cstat: 100 } });
    await aguardar();
    expect(acharBotao('Manutenção fiscal')).toBeUndefined();
  });

  it('abre os dados em células: as editáveis com campo e as travadas em cinza', async () => {
    montarTela();
    await abrirPainelDeManutencao();

    expect(corposEnviados[0]).toMatchObject({ acao: 'manutencao_abrir', documentoId: 'd1' });
    expect(campoEditavel('itens.0.NCM').value).toBe('21069090');
    expect(campoEditavel('itens.0.xProd').value).toBe('X-Burger');
    // O valor do item é travado: não existe campo de edição para ele.
    expect(campoEditavel('itens.0.vProd')).toBeNull();
    expect(areaMontagem.querySelectorAll('[data-travado="true"]').length).toBeGreaterThan(5);
    expect(porId('manutencao-resumo').textContent).toContain('Nenhuma alteração');
    expect(acharBotao('Gravar e transmitir novamente').disabled).toBe(true);
  });

  it('um valor inválido mostra o erro no campo e impede a gravação', async () => {
    montarTela();
    await abrirPainelDeManutencao();

    await preencherInput(campoEditavel('itens.0.NCM'), '123');
    expect(porId('manutencao-resumo').textContent).toContain('1 campo(s) com erro');

    await preencherInput(porId('manutencao-motivo'), 'Corrigir NCM do lanche');
    expect(acharBotao('Gravar e transmitir novamente').disabled).toBe(true);
  });

  it('altera, informa o motivo e transmite: envia só as alterações e exibe quem gravou e o retorno da SEFAZ', async () => {
    const respostaSalvarComEmissao = {
      ok: true,
      salva: true,
      usuario: { nome: 'Marco Antunes' },
      em: '2026-11-20T21:00:00Z',
      emissao: { ok: true, situacao: 'autorizada', numero: 7, protocolo: '135' },
    };
    montarTela({ respostas: { manutencao_salvar: respostaSalvarComEmissao } });
    await abrirPainelDeManutencao();

    await preencherInput(campoEditavel('itens.0.NCM'), '2106.90.10');
    expect(porId('manutencao-resumo').textContent).toContain('1 alteração');
    // Sem motivo o botão continua desabilitado.
    expect(acharBotao('Gravar e transmitir novamente').disabled).toBe(true);

    await preencherInput(porId('manutencao-motivo'), 'NCM do lanche estava errado');
    await act(async () => {
      acharBotao('Gravar e transmitir novamente').click();
    });
    await aguardar(80);

    const corpoDoSalvar = corposEnviados.find((corpo) => corpo.acao === 'manutencao_salvar');
    expect(corpoDoSalvar).toMatchObject({
      documentoId: 'd1',
      motivo: 'NCM do lanche estava errado',
      transmitir: true,
      alteracoes: [{ caminho: 'itens.0.NCM', valor: '21069010' }],
    });
    const textoResultado = porId('manutencao-resultado').textContent;
    expect(textoResultado).toContain('Manutenção gravada por Marco Antunes');
    expect(textoResultado).toContain('autorizada');
  });

  it('o botão "Só gravar" salva sem transmitir', async () => {
    montarTela();
    await abrirPainelDeManutencao();

    await preencherInput(campoEditavel('itens.0.NCM'), '21069010');
    await preencherInput(porId('manutencao-motivo'), 'NCM do lanche estava errado');
    await act(async () => {
      acharBotao('Só gravar').click();
    });
    await aguardar(80);

    expect(corposEnviados.find((corpo) => corpo.acao === 'manutencao_salvar').transmitir).toBe(false);
  });

  it('a aba XML exibe o XML formatado já com as alterações aplicadas', async () => {
    montarTela();
    await abrirPainelDeManutencao();

    await preencherInput(campoEditavel('itens.0.NCM'), '21069010');
    await act(async () => {
      acharBotao('XML formatado').click();
    });
    await aguardar();

    const textoXml = porId('manutencao-xml').textContent;
    expect(textoXml).toContain('<NCM>21069010</NCM>');
    expect(textoXml).toContain('<xProd>');
  });

  it('a aba Log lista as manutenções com usuário, motivo e campos alterados', async () => {
    montarTela();
    await abrirPainelDeManutencao();

    await act(async () => {
      acharBotao('Log de manutenções').click();
    });
    await aguardar(80);

    const textoLog = porId('manutencao-log').textContent;
    expect(textoLog).toContain('Marco Antunes');
    expect(textoLog).toContain('NCM errado');
    expect(textoLog).toContain('"21069090" → "21069010"');
  });

  it('sem permissão, a mensagem do servidor aparece e nenhum campo é liberado', async () => {
    const respostaProibida = {
      ok: false,
      code: 'FORBIDDEN',
      erro: 'Você não tem permissão para a manutenção fiscal desta loja (só administrador da loja ou super admin).',
    };
    montarTela({ respostas: { manutencao_abrir: respostaProibida } });
    await abrirPainelDeManutencao();

    expect(porId('manutencao-erro').textContent).toContain('administrador');
    expect(campoEditavel('itens.0.NCM')).toBeNull();
  });
});
