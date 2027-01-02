/** @vitest-environment node */
// Manutenção fiscal de notas recusadas: abrir os dados, gravar correções e retransmitir.
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { processarEmissao } from './emissaoService.js'

// ---------------------------------------------------------------- Dados da nota usada nos cenários
const CERTIFICADO_BASE64 = readFileSync(new URL('./__fixtures__/certificado-teste.pfx', import.meta.url)).toString('base64')
const DADOS_DA_NOTA = {
  chave: '35261112345678000195650010000000071482135790',
  ide: {
    cUF: '35', cNF: '48213579', natOp: 'Venda de mercadoria', mod: 65, serie: 1, nNF: 7,
    dhEmi: '2026-11-15T15:30:00Z', tpAmb: 2, cMunFG: '3550308',
  },
  emit: {
    CNPJ: '12345678000195', xNome: 'Burger Teste Ltda', IE: '110042490114', CRT: '1',
    ender: { xLgr: 'Rua das Flores', nro: '100', xBairro: 'Centro', cMun: '3550308', xMun: 'São Paulo', UF: 'SP', CEP: '01001000' },
  },
  itens: [{
    cProd: '10', xProd: 'X-Burger', NCM: '21069090', CFOP: '5102', uCom: 'UN', qCom: 1, vUnCom: 30, vProd: 30,
    icms: { grupo: 'ICMSSN102', orig: '0', CSOSN: '102' }, pis: { grupo: 'PISNT', CST: '04' }, cofins: { grupo: 'COFINSNT', CST: '04' },
  }],
  pag: {
    detPag: [{ tPag: '01', vPag: 30 }],
  },
}
const USUARIO_ADMIN = { id: 5, nome: 'Marco Antunes', email: 'marco@x.com' }

// Retorno da SEFAZ para o lote, com o status (cStat) e o motivo do protocolo da nota.
const retornoDaSefaz = (cStat, xMotivo) =>
  `<retEnviNFe versao="4.00"><tpAmb>2</tpAmb><verAplic>SIM</verAplic><cStat>104</cStat><xMotivo>Lote processado</xMotivo><cUF>35</cUF>` +
  `<dhRecbto>2026-11-15T12:30:05-03:00</dhRecbto><protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>SIM</verAplic><chNFe>${DADOS_DA_NOTA.chave}</chNFe>` +
  `<dhRecbto>2026-11-15T12:30:05-03:00</dhRecbto><nProt>135260000000007</nProt><digVal>AAAA</digVal><cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo></infProt></protNFe></retEnviNFe>`

// ---------------------------------------------------------------- Montagem das dependências
function montarDependencias({ status = 'rejeitado', administra = true, usuario = USUARIO_ADMIN } = {}) {
  const documento = {
    id: 'd1', loja_id: 7, modelo: 65, serie: 1, numero: 7, ambiente: 'homologacao',
    status, chave: DADOS_DA_NOTA.chave, rascunho: { dados: structuredClone(DADOS_DA_NOTA) },
  }
  const gravacaoConfirmada = { ok: true, em: '2026-11-20T21:00:00Z' }
  const autorizada = () => ({ ok: true, xml: retornoDaSefaz(100, 'Autorizado o uso da NF-e') })
  return ({
    podeConfigurar: vi.fn().mockResolvedValue(administra), podeEmitir: vi.fn().mockResolvedValue(true),
    ufDaLoja: vi.fn().mockResolvedValue('SP'),
    segredoCertificado: vi.fn().mockResolvedValue({ pfx: CERTIFICADO_BASE64, senha: 'teste-pedido-prime' }),
    documento: vi.fn().mockResolvedValue(documento), usuarioAtual: vi.fn().mockResolvedValue(usuario),
    registrar: vi.fn(async () => ({ ok: true })),
    salvarManutencao: vi.fn().mockResolvedValue(gravacaoConfirmada), enviar: vi.fn(async () => autorizada()),
  })
}

// Pedido de gravação; por padrão corrige o NCM do primeiro item.
const gravarManutencao = (dependencias, extras = {}) =>
  processarEmissao({
    acao: 'manutencao_salvar', documentoId: 'd1', motivo: 'Corrigir NCM do lanche',
    alteracoes: [{ caminho: 'itens.0.NCM', valor: '21069010' }], ...extras,
  }, dependencias)

const alterar = (caminho, valor) => ({ alteracoes: [{ caminho, valor }] })

describe('manutenção fiscal: abrir os dados', () => {
  it('devolve os dados e as células (editáveis e travadas) e não grava nada', async () => {
    const dependencias = montarDependencias()
    const resposta = await processarEmissao({ acao: 'manutencao_abrir', documentoId: 'd1' }, dependencias)
    expect(resposta.ok).toBe(true)
    expect(resposta.documento).toMatchObject({ numero: 7, status: 'rejeitado', modelo: 65 })
    expect(resposta.celulas.find((celula) => celula.caminho === 'itens.0.NCM')).toMatchObject({ editavel: true, valor: '21069090' })
    expect(resposta.celulas.find((celula) => celula.caminho === 'itens.0.vProd')).toMatchObject({ editavel: false })
    expect(dependencias.salvarManutencao).not.toHaveBeenCalled()
  })

  it('é exclusivo do administrador da loja: sem permissão nada é devolvido', async () => {
    const resposta = await processarEmissao({ acao: 'manutencao_abrir', documentoId: 'd1' }, montarDependencias({ administra: false }))
    expect(resposta).toMatchObject({ ok: false, code: 'FORBIDDEN' })
    expect(resposta.dados).toBeUndefined()
  })

  it('nota autorizada, enviada ou cancelada não aceita manutenção', async () => {
    const statusSemManutencao = ['autorizado', 'enviado', 'cancelado']
    for (const status of statusSemManutencao) {
      const resposta = await processarEmissao({ acao: 'manutencao_abrir', documentoId: 'd1' }, montarDependencias({ status }))
      expect(resposta).toMatchObject({ ok: false, code: 'STATUS_NAO_PERMITE' })
    }
  })
})

describe('manutenção fiscal: gravar as correções', () => {
  it('grava os dados corrigidos com usuário, motivo e cada campo alterado (de → para)', async () => {
    const dependencias = montarDependencias()
    const resposta = await gravarManutencao(dependencias)
    expect(resposta).toMatchObject({ ok: true, salva: true, usuario: { nome: 'Marco Antunes' } })
    expect(resposta.emissao).toBeUndefined()
    const gravado = dependencias.salvarManutencao.mock.calls[0][0]
    expect(gravado.dados.itens[0].NCM).toBe('21069010')
    expect(gravado.dados.chave).toBe(DADOS_DA_NOTA.chave)
    expect(gravado.usuario).toMatchObject({ id: 5, email: 'marco@x.com' })
    expect(gravado.motivo).toBe('Corrigir NCM do lanche')
    expect(gravado.alteracoes).toEqual([{ campo: 'Item 1 › NCM', caminho: 'itens.0.NCM', de: '21069090', para: '21069010' }])
    expect(dependencias.enviar).not.toHaveBeenCalled()
  })

  it('campo travado (valor, chave) ou inexistente é recusado e nada é gravado', async () => {
    const dependencias = montarDependencias()
    const resposta = await gravarManutencao(dependencias, {
      alteracoes: [{ caminho: 'itens.0.vProd', valor: '1' }, { caminho: 'chave', valor: '9' }, { caminho: 'campo.inexistente', valor: 'x' }],
    })
    expect(resposta).toMatchObject({ ok: false, code: 'ALTERACAO_INVALIDA' })
    expect(resposta.erros).toHaveLength(3)
    expect(dependencias.salvarManutencao).not.toHaveBeenCalled()
  })

  it('valor inválido (NCM curto, CFOP 6xxx em NFC-e) é recusado com a mensagem do próprio campo', async () => {
    const resposta = await gravarManutencao(montarDependencias(), {
      alteracoes: [{ caminho: 'itens.0.NCM', valor: '123' }, { caminho: 'itens.0.CFOP', valor: '6102' }],
    })
    expect(resposta.code).toBe('ALTERACAO_INVALIDA')
    expect(resposta.erros.join(' ')).toMatch(/NCM precisa ter 8.*NFC-e só aceita CFOP 5/)
  })

  it('não grava com motivo curto, sem mudança real ou sem usuário identificado', async () => {
    expect((await gravarManutencao(montarDependencias(), { motivo: 'ok' })).code).toBe('MOTIVO_OBRIGATORIO')
    expect((await gravarManutencao(montarDependencias(), alterar('itens.0.NCM', '21069090'))).code).toBe('SEM_ALTERACAO')
    const semUsuario = montarDependencias({ usuario: null })
    expect((await gravarManutencao(semUsuario)).code).toBe('SEM_USUARIO')
    expect(semUsuario.salvarManutencao).not.toHaveBeenCalled()
  })

  it('sem permissão nada é gravado', async () => {
    const dependencias = montarDependencias({ administra: false })
    expect((await gravarManutencao(dependencias)).code).toBe('FORBIDDEN')
    expect(dependencias.salvarManutencao).not.toHaveBeenCalled()
  })

  it('descrição composta só por emoji não é gravada', async () => {
    const dependencias = montarDependencias()
    const resposta = await gravarManutencao(dependencias, alterar('itens.0.xProd', '🍔'))
    expect(resposta.code).toBe('ALTERACAO_INVALIDA')
    expect(dependencias.salvarManutencao).not.toHaveBeenCalled()
  })

  it('CSOSN 102 → 500 reagrupa o ICMS; 101 é recusado', async () => {
    const dependencias = montarDependencias()
    await gravarManutencao(dependencias, { alteracoes: [{ caminho: 'itens.0.icms.CSOSN', valor: '500' }, { caminho: 'itens.0.CFOP', valor: '5405' }] })
    expect(dependencias.salvarManutencao.mock.calls[0][0].dados.itens[0].icms).toEqual({ grupo: 'ICMSSN500', orig: '0', CSOSN: '500' })
    expect((await gravarManutencao(montarDependencias(), alterar('itens.0.icms.CSOSN', '101'))).code).toBe('ALTERACAO_INVALIDA')
    // CSOSN 500 com CFOP 5102 na NFC-e: a SEFAZ recusaria (386), então nem é gravado
    const soCsosn = montarDependencias()
    expect((await gravarManutencao(soCsosn, alterar('itens.0.icms.CSOSN', '500'))).code).toBe('ALTERACAO_INVALIDA')
    expect(soCsosn.salvarManutencao).not.toHaveBeenCalled()
  })
})

describe('manutenção fiscal: gravar e transmitir de novo', () => {
  it('grava, registra o histórico e retransmite a MESMA nota (mesma chave) até ser autorizada', async () => {
    const dependencias = montarDependencias()
    const resposta = await gravarManutencao(dependencias, { transmitir: true })
    expect(resposta.salva).toBe(true)
    expect(dependencias.salvarManutencao).toHaveBeenCalledTimes(1)
    expect(dependencias.enviar).toHaveBeenCalled()
    expect(resposta.emissao).toMatchObject({ ok: true, situacao: 'autorizada', numero: 7, chave: DADOS_DA_NOTA.chave })
    expect(dependencias.salvarManutencao.mock.invocationCallOrder[0]).toBeLessThan(dependencias.enviar.mock.invocationCallOrder[0])
  })

  it('se a SEFAZ rejeitar de novo a manutenção continua gravada e o resultado da SEFAZ acompanha a resposta', async () => {
    const dependencias = montarDependencias()
    dependencias.enviar = vi.fn(async () => ({ ok: true, xml: retornoDaSefaz(373, 'Rejeição: teste') }))
    const resposta = await gravarManutencao(dependencias, { transmitir: true })
    expect(resposta.salva).toBe(true)
    expect(resposta.emissao).toMatchObject({ ok: false, situacao: 'rejeitada', cStat: 373 })
  })
})

describe('resultado da SEFAZ que o banco recusa', () => {
  it(`quando o registro falha não anuncia 'autorizada': devolve FALHA_REGISTRO com o código do banco`, async () => {
    const dependencias = montarDependencias()
    dependencias.registrar = vi.fn(async (registro) => (registro.status === 'autorizado' ? { ok: false, code: 'XML_OBRIGATORIO' } : { ok: true }))
    const resposta = await processarEmissao({ acao: 'emitir', documentoId: 'd1' }, dependencias)
    expect(resposta).toMatchObject({ ok: false, code: 'FALHA_REGISTRO', detalhe: 'XML_OBRIGATORIO', podeConsultar: true })
  })
})
