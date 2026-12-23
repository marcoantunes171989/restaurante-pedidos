import { describe, it, expect } from 'vitest'
import { etapasDaEmissao, progressoDaEmissao } from './pdvEtapasEmissao'

const ok = (chave) => ({ chave, estado: 'ok', titulo: chave, hora: '06:55:39' })

describe('roteiro da emissão fiscal', () => {
  it('mostra as 4 etapas desde o início, todas aguardando', () => {
    const etapas = etapasDaEmissao()
    expect(etapas.map((e) => e.chave)).toEqual(['venda', 'validacao', 'reserva', 'envio'])
    expect(etapas.every((e) => e.estado === 'aguardando' && e.situacao === 'Aguardando')).toBe(true)
    expect(progressoDaEmissao({ etapas })).toEqual({ porcento: 0, rotulo: 'Etapa 1 de 4' })
  })

  it('enviando à SEFAZ: etapa 4 de 4, 75%', () => {
    const passos = [ok('venda'), ok('validacao'), ok('reserva'), { chave: 'envio', estado: 'andamento', titulo: 'Enviando' }]
    expect(progressoDaEmissao({ etapas: etapasDaEmissao({ passos }) })).toEqual({ porcento: 75, rotulo: 'Etapa 4 de 4' })
  })

  it('a contingência só aparece quando acontece', () => {
    const etapas = etapasDaEmissao({ passos: [{ chave: 'contingencia', estado: 'andamento', titulo: 'Registrando' }], nfe: true })
    expect(etapas).toHaveLength(5)
  })

  it('pendência na venda: o resto fica como não executado', () => {
    const passos = [{ chave: 'venda', estado: 'erro', titulo: 'Venda com pendência' }]
    const etapas = etapasDaEmissao({ passos, concluido: true })
    expect(etapas[3].situacao).toBe('Não executado')
    expect(progressoDaEmissao({ etapas, resultado: { estado: 'erro' } })).toEqual({ porcento: 0, rotulo: 'Emissão não concluída' })
  })

  it('prazo estourado: a etapa aberta para de girar', () => {
    const passos = [{ chave: 'envio', estado: 'andamento', titulo: 'Enviando' }]
    const envio = etapasDaEmissao({ passos, concluido: true })[3]
    expect(envio.estado).toBe('alerta')
    expect(envio.detalhe).toBe('Sem resposta dentro do prazo.')
  })
})
