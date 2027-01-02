// Validação antes de emitir: pega no navegador o que a SEFAZ rejeitaria (empresa, certificado, itens, venda e destinatário).
import { it, describe, expect } from 'vitest'
import {
  problemasDaEmpresa, problemasDoCertificado, problemasDosItens, problemasDaVenda,
  validarAntesDeEmitir, textoDosProblemas,
} from './validacaoPreEmissao.js'

// ---------------------------------------------------------------- Dados de referência (tudo válido)
const EMITENTE_VALIDO = {
  razaoSocial: 'Burger Ltda', inscricaoEstadual: '110042490114', crt: '1', cep: '01001000', logradouro: 'Rua A', numero: '1',
  bairro: 'Centro', municipio: 'São Paulo', codigoMunicipioIbge: '3550308', uf: 'SP', nfceSerie: 1,
}
const CNPJ_DA_EMPRESA = '11222333000181'
const ITEM_VALIDO = {
  nome: 'X-Burger', quantidade: 1, valorBruto: 30,
  fiscal: { ncm: '21069090', cfop: '5102', csosn: '102', cstPis: '49', cstCofins: '49' },
}

const codigosDe = (problemas) => problemas.map((problema) => problema.codigo)
// Item válido com campos fiscais trocados.
const itemComFiscal = (alteracoes) => ({ ...ITEM_VALIDO, fiscal: { ...ITEM_VALIDO.fiscal, ...alteracoes } })
const emitenteCom = (alteracoes) => ({ ...EMITENTE_VALIDO, ...alteracoes })

describe('validação dos dados da empresa', () => {
  it('cadastro correto não gera problemas', () => expect(problemasDaEmpresa(EMITENTE_VALIDO, CNPJ_DA_EMPRESA)).toEqual([]))

  it('CNPJ com dígito verificador errado', () => expect(codigosDe(problemasDaEmpresa(EMITENTE_VALIDO, '11222333000182'))).toContain('CNPJ_INVALIDO'))

  it('IE de SP com dígito verificador errado (rejeição 209) e IE fora do formato', () => {
    expect(codigosDe(problemasDaEmpresa(emitenteCom({ inscricaoEstadual: '123456789012' }), CNPJ_DA_EMPRESA))).toContain('IE_DV')
    expect(codigosDe(problemasDaEmpresa(emitenteCom({ inscricaoEstadual: 'ABC' }), CNPJ_DA_EMPRESA))).toContain('IE_FORMATO')
  })

  it('IE ISENTO e IE com máscara (ou de produtor rural) não são tratadas como erro', () => {
    expect(problemasDaEmpresa(emitenteCom({ inscricaoEstadual: 'ISENTO' }), CNPJ_DA_EMPRESA)).toEqual([])
    expect(problemasDaEmpresa(emitenteCom({ inscricaoEstadual: '110.042.490.114' }), CNPJ_DA_EMPRESA)).toEqual([])
  })

  it('município de outra UF e CEP incompleto', () => {
    expect(codigosDe(problemasDaEmpresa(emitenteCom({ codigoMunicipioIbge: '3304557' }), CNPJ_DA_EMPRESA))).toContain('IBGE_UF')
    expect(codigosDe(problemasDaEmpresa(emitenteCom({ uf: 'RJ' }), CNPJ_DA_EMPRESA))).toContain('IBGE_UF')
    expect(codigosDe(problemasDaEmpresa(emitenteCom({ cep: '0100' }), CNPJ_DA_EMPRESA))).toContain('FALTA_CEP')
  })

  it('lista o campo que falta; sem CNPJ informado (caixa) não acusa a falta do CNPJ', () => {
    expect(codigosDe(problemasDaEmpresa(emitenteCom({ bairro: '' }), CNPJ_DA_EMPRESA))).toContain('FALTA_Bairro')
    expect(validarAntesDeEmitir({ emitente: EMITENTE_VALIDO, venda: { itens: [ITEM_VALIDO] } }).ok).toBe(true)
  })
})

describe('validação do certificado e do CSC', () => {
  const AGORA = new Date(Date.UTC(2026, 10, 20, 12, 0, 0))
  // Credenciais com certificado A1 válido (alterável) e CSC de homologação.
  const credenciais = (alteracoesDoCertificado = {}) => [
    { tipo: 'certificado_a1', validadeFim: '2027-11-16T00:00:00Z', documentoTitular: CNPJ_DA_EMPRESA, ...alteracoesDoCertificado },
    { tipo: 'csc', ambiente: 'homologacao', cadastrado: true },
  ]

  it('tudo certo', () => expect(problemasDoCertificado({ credenciais: credenciais(), documento: CNPJ_DA_EMPRESA, agora: AGORA })).toEqual([]))

  it('sem lista de credenciais (caixa) não inventa problema', () => expect(problemasDoCertificado({ credenciais: null })).toEqual([]))

  it('certificado ausente, vencido, de outro CNPJ (raiz diferente) e CSC ausente na NFC-e', () => {
    expect(codigosDe(problemasDoCertificado({ credenciais: [], documento: CNPJ_DA_EMPRESA, agora: AGORA }))).toEqual(['SEM_CERTIFICADO'])
    expect(codigosDe(problemasDoCertificado({ credenciais: credenciais({ validadeFim: '2026-01-01T00:00:00Z' }), documento: CNPJ_DA_EMPRESA, agora: AGORA }))).toContain('CERT_VENCIDO')
    expect(codigosDe(problemasDoCertificado({ credenciais: credenciais({ documentoTitular: '99888777000166' }), documento: CNPJ_DA_EMPRESA, agora: AGORA }))).toContain('CERT_OUTRO_CNPJ')
    expect(codigosDe(problemasDoCertificado({ credenciais: credenciais().slice(0, 1), documento: CNPJ_DA_EMPRESA, modelo: 65, agora: AGORA }))).toContain('SEM_CSC')
  })

  it('filial (mesma raiz de CNPJ) com o certificado da matriz passa', () => {
    expect(problemasDoCertificado({ credenciais: credenciais({ documentoTitular: '11222333000262' }), documento: CNPJ_DA_EMPRESA, agora: AGORA })).toEqual([])
  })
})

describe('validação dos itens', () => {
  it.each(['10', '30', '50', '51', '70'])('regime normal com CST %s é barrado antes de reservar número (o emissor ainda não monta)', (cstIcms) => {
    expect(codigosDe(problemasDosItens([itemComFiscal({ csosn: '', cstIcms })], { crt: '3', modelo: 65 }))).toContain('ICMS_NAO_SUPORTADO')
  })
  it('regime normal com CST 00 passa', () => {
    expect(problemasDosItens([itemComFiscal({ csosn: '', cstIcms: '00' })], { crt: '3', modelo: 65 })).toEqual([])
  })
  it('Simples: CSOSN 201, 202, 203 e 900 com ST são barrados; 900 sem ST passa', () => {
    const codigos = (fiscal) => codigosDe(problemasDosItens([itemComFiscal(fiscal)], { crt: '1', modelo: 65 }))
    for (const csosn of ['201', '202', '203']) expect(codigos({ csosn })).toContain('ICMS_NAO_SUPORTADO')
    expect(codigos({ csosn: '900', icmsSt: true })).toContain('ICMS_NAO_SUPORTADO')
    expect(codigos({ csosn: '900' })).toEqual([])
  })
  it('CSOSN 500 sem CEST: barra na NF-e e não na NFC-e', () => {
    const codigos = (modelo, cest) => codigosDe(problemasDosItens([itemComFiscal({ csosn: '500', cfop: '5405', cest })], { crt: '1', modelo }))
    expect(codigos(55, '')).toContain('CEST_FALTA')
    expect(codigos(55, '03.007.00')).toEqual([])
    expect(codigos(65, '')).toEqual([])
  })
  it('produto correto não gera problemas', () => expect(problemasDosItens([ITEM_VALIDO], { crt: '1', modelo: 65 })).toEqual([]))

  it('MEI (CRT 4) na NFC-e só aceita CFOP 5102: barra o 5101 antes de reservar o número', () => {
    expect(codigosDe(problemasDosItens([itemComFiscal({ cfop: '5101' })], { crt: '4', modelo: 65 }))).toContain('CFOP_MEI')
    expect(problemasDosItens([itemComFiscal({ cfop: '5102' })], { crt: '4', modelo: 65 })).toEqual([])
    expect(codigosDe(problemasDosItens([itemComFiscal({ cfop: '5101' })], { crt: '1', modelo: 65 }))).not.toContain('CFOP_MEI')
  })

  it('MEI: CSOSN permitido por modelo (NFC-e 102/300; NF-e 102/300/400/900), rejeição 782', () => {
    const codigosMei = (csosn, modelo, cfop = '5102') => codigosDe(problemasDosItens([itemComFiscal({ csosn, cfop })], { crt: '4', modelo }))
    for (const csosn of ['102', '300']) expect(codigosMei(csosn, 65)).toEqual([]);
    for (const csosn of ['103', '400', '500', '900']) expect(codigosMei(csosn, 65)).toContain('CSOSN_MEI');
    for (const csosn of ['102', '300', '400', '900']) expect(codigosMei(csosn, 55)).toEqual([]);
    for (const csosn of ['103', '500']) expect(codigosMei(csosn, 55)).toContain('CSOSN_MEI');
  })

  it('MEI na NF-e: venda com 5102/6102; a lista ampla de CFOP só com CSOSN 900 (rejeição 337)', () => {
    const codigosMei = (cfop, csosn = '102') => codigosDe(problemasDosItens([itemComFiscal({ csosn, cfop })], { crt: '4', modelo: 55 }))
    expect(codigosMei('5102')).toEqual([])
    expect(codigosMei('6102')).toEqual([])
    expect(codigosMei('5101')).toContain('CFOP_MEI')
    expect(codigosMei('5904')).toContain('CFOP_MEI')
    expect(codigosMei('5904', '900')).toEqual([])
  })

  it('NFC-e: a partir de R$ 10.000 exige identificação e a partir de R$ 200.000 é vedada', () => {
    expect(problemasDaVenda({ modelo: 65, valorTotal: 9999.99 })).toEqual([])
    expect(codigosDe(problemasDaVenda({ modelo: 65, valorTotal: 10000 }))).toContain('NFCE_IDENTIFICAR')
    expect(problemasDaVenda({ modelo: 65, valorTotal: 10000, cpfConsumidor: '123.456.789-09' })).toEqual([])
    expect(codigosDe(problemasDaVenda({ modelo: 65, valorTotal: 200000, cpfConsumidor: '123.456.789-09' }))).toContain('NFCE_VALOR_VEDADO')
  })

  it('MEI (CRT 4) é Simples Nacional: confere o CSOSN e não exige CST de ICMS', () => {
    expect(problemasDosItens([ITEM_VALIDO], { crt: '4', modelo: 65 })).toEqual([])
    expect(codigosDe(problemasDosItens([itemComFiscal({ csosn: '' })], { crt: '4', modelo: 65 }))).toContain('CSOSN')
  })

  it('NCM curto, CFOP inválido ou fora de 5xxx na NFC-e, CSOSN e CST inválidos', () => {
    const itemInvalido = itemComFiscal({ ncm: '2106', cfop: '6102', csosn: '999', cstPis: '', cstCofins: '77x' })
    const codigos = codigosDe(problemasDosItens([itemInvalido], { crt: '1', modelo: 65 }))
    expect(codigos).toEqual(expect.arrayContaining(['NCM', 'CFOP_NFCE', 'CSOSN', 'CST_PIS', 'CST_COFINS']))
  })

  it('no regime normal o CST de ICMS precisa ser válido', () => {
    expect(codigosDe(problemasDosItens([ITEM_VALIDO], { crt: '3', modelo: 65 }))).toContain('CST_ICMS')
  })

  it('nome sem texto válido, quantidade zerada e valor zerado', () => {
    const itemZerado = { ...ITEM_VALIDO, nome: '🍔', quantidade: 0, valorBruto: 0 }
    expect(codigosDe(problemasDosItens([itemZerado], { crt: '1' }))).toEqual(expect.arrayContaining(['DESCRICAO', 'QUANTIDADE', 'VALOR']))
  })
})

describe('validação da venda e do destinatário', () => {
  const DESTINATARIO = {
    documento: '11222333000181', nome: 'Cliente Ltda', ie: 'ISENTO',
    ender: { xLgr: 'Av A', nro: '1', xBairro: 'Centro', xMun: 'São Paulo', UF: 'SP', CEP: '01001000', cMun: '3550308' },
  }

  it('NFC-e com CPF de consumidor inválido', () => expect(codigosDe(problemasDaVenda({ modelo: 65, cpfConsumidor: '11111111112' }))).toContain('CPF_CONSUMIDOR'))

  it('NF-e completa passa; endereço incompleto, documento inválido e município de outra UF não', () => {
    expect(problemasDaVenda({ modelo: 55, destinatario: DESTINATARIO })).toEqual([])
    const destinatarioRuim = { ...DESTINATARIO, documento: '123', ender: { ...DESTINATARIO.ender, xBairro: '', cMun: '3304557' } }
    const codigos = codigosDe(problemasDaVenda({ modelo: 55, destinatario: destinatarioRuim }))
    expect(codigos).toEqual(expect.arrayContaining(['DEST_DOC', 'DEST_END', 'DEST_IBGE_UF']))
  })
})

describe('validação completa antes de emitir', () => {
  it('tudo certo resulta em ok; havendo erro, devolve o texto pronto apontando a tela de correção', () => {
    expect(validarAntesDeEmitir({ emitente: EMITENTE_VALIDO, documento: CNPJ_DA_EMPRESA, venda: { itens: [ITEM_VALIDO] } }).ok).toBe(true)
    const resultado = validarAntesDeEmitir({
      emitente: emitenteCom({ inscricaoEstadual: '123456789012' }),
      documento: CNPJ_DA_EMPRESA,
      venda: { itens: [itemComFiscal({ ncm: '1' })] },
    })
    expect(resultado.ok).toBe(false)
    expect(resultado.texto).toMatch(/Inscrição Estadual.*NCM.*Corrigir em: Parâmetros › Dados da Empresa \/ Parâmetros › Tributação › Produtos\./)
  })

  it('o texto mostra no máximo 4 problemas e conta os demais', () => {
    const seisProblemas = Array.from({ length: 6 }, (_, indice) => ({ codigo: `X${indice}`, msg: `Erro ${indice}.`, onde: 'Tela' }))
    expect(textoDosProblemas(seisProblemas)).toContain('(e mais 2)')
  })
})
