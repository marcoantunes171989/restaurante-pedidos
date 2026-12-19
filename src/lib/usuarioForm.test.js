import { describe as grupo, it as caso, expect as esperar } from 'vitest'
import {
  validarUsuarioForm as validar, emailValido as emailOk, normalizarEmail as normEmail, normalizarNome as normNome,
  forcaSenha as medirSenha, agruparCargos as agruparPerfis, metaDoPerfil as metaPerfil, acessosIniciaisDoPerfil as acessosDoPerfil,
  mensagemErroUsuario as textoDoErro, SENHA_MIN,
} from './usuarioForm'

grupo('e-mail: validação e normalização', () => {
  caso('aceita um e-mail bem formado', () => {
    esperar(emailOk('usuario@empresa.com')).toBe(true)
  })
  caso.each(['marco', 'marco@', '@empresa.com', 'marco empresa@email.com', ''])(
    'recusa "%s"', (texto) => esperar(emailOk(texto)).toBe(false),
  )
  caso('e-mail vai para minúsculas sem espaços e o nome só perde os espaços', () => {
    esperar(normEmail('  Marco@Empresa.COM ')).toBe('marco@empresa.com')
    esperar(normNome('  Marco  ')).toBe('Marco')
  })
})

grupo('formulário de usuário: cadastro novo', () => {
  const FORM_COMPLETO = { nome: 'Ana', usuario: 'ana', email: 'ana@x.com', lojaId: 3, cargoId: 1, senha: 'abc123', confirmarSenha: 'abc123' }
  const NOVO = { modo: 'novo' }
  caso('com todos os campos é válido', () => {
    esperar(validar(FORM_COMPLETO, NOVO).valido).toBe(true)
  })
  caso('recusa nome em branco', () => {
    esperar(validar({ ...FORM_COMPLETO, nome: ' ' }, NOVO).erros.nome).toBeTruthy()
  })
  caso('recusa e-mail inválido', () => {
    esperar(validar({ ...FORM_COMPLETO, email: 'marco@' }, NOVO).erros.email).toBeTruthy()
  })
  caso('exige empresa quando a regra pede', () => {
    esperar(validar({ ...FORM_COMPLETO, lojaId: '' }, { modo: 'novo', exigeEmpresa: true }).erros.lojaId).toBeTruthy()
  })
  caso('não exigir empresa (gestor) não impede o cadastro', () => {
    esperar(validar({ ...FORM_COMPLETO, lojaId: '' }, { modo: 'novo', exigeEmpresa: false }).valido).toBe(true)
  })
  caso('exige o perfil', () => {
    esperar(validar({ ...FORM_COMPLETO, cargoId: '' }, NOVO).erros.cargoId).toBeTruthy()
  })
  caso('a senha é obrigatória no cadastro novo', () => {
    esperar(validar({ ...FORM_COMPLETO, senha: '', confirmarSenha: '' }, NOVO).erros.senha).toBeTruthy()
  })
  caso(`recusa senha menor que ${SENHA_MIN}`, () => {
    esperar(validar({ ...FORM_COMPLETO, senha: 'a1', confirmarSenha: 'a1' }, NOVO).erros.senha).toBeTruthy()
  })
  caso('recusa confirmação diferente da senha', () => {
    esperar(validar({ ...FORM_COMPLETO, confirmarSenha: 'outra9' }, NOVO).erros.confirmarSenha).toBeTruthy()
  })
})

grupo('formulário de usuário: edição', () => {
  const FORM_SEM_SENHA = { nome: 'Ana', usuario: 'ana', email: 'ana@x.com', lojaId: 3, cargoId: 1 }
  const EDITAR = { modo: 'editar' }
  caso('sem senha continua válido (mantém a atual)', () => {
    esperar(validar(FORM_SEM_SENHA, EDITAR).valido).toBe(true)
  })
  caso('ao digitar senha, a confirmação precisa ser igual', () => {
    const retorno = validar({ ...FORM_SEM_SENHA, senha: 'nova123', confirmarSenha: 'nova124' }, EDITAR)
    esperar(retorno.erros.confirmarSenha).toBeTruthy()
  })
  caso('senha nova válida com confirmação igual é aceita', () => {
    esperar(validar({ ...FORM_SEM_SENHA, senha: 'nova123', confirmarSenha: 'nova123' }, EDITAR).valido).toBe(true)
  })
})

grupo('força da senha', () => {
  caso('separa fraca de forte', () => {
    esperar(medirSenha('abc')).toBe('fraca')
    esperar(medirSenha('Abcdef12!x')).toBe('forte')
  })
  caso('senha vazia retorna null', () => esperar(medirSenha('')).toBeNull())
})

grupo('perfis: agrupamento e metadados', () => {
  caso('perfis conhecidos entram em seus grupos e os demais em Outros', () => {
    const perfis = [
      { id: 1, nome: 'Gestor' }, { id: 2, nome: 'Caixa' }, { id: 3, nome: 'Cozinha' },
      { id: 4, nome: 'Painel' }, { id: 5, nome: 'Consultor' },
    ]
    const agrupados = agruparPerfis(perfis)
    const doGrupo = (nome) => agrupados.find((x) => x.grupo === nome)
    esperar(doGrupo('Gestão').cargos.map((c) => c.id)).toEqual([1])
    esperar(doGrupo('Atendimento').cargos.map((c) => c.id)).toEqual([2])
    esperar(doGrupo('Produção').cargos.map((c) => c.id)).toEqual([3])
    esperar(doGrupo('Exibição').cargos.map((c) => c.id)).toEqual([4])
    esperar(doGrupo('Outros').cargos.map((c) => c.id)).toEqual([5])
  })
  caso('os metadados do perfil trazem ícone e descrição', () => {
    esperar(metaPerfil('Caixa').icone).toBe('CircleDollarSign')
    esperar(metaPerfil('desconhecido').descricao).toBeTruthy()
  })
})

grupo('acessos iniciais por perfil', () => {
  caso('Gestor recebe o painel administrativo completo', () => {
    esperar(acessosDoPerfil('Gestor')).toEqual(
      esperar.arrayContaining(['admin', 'tablet', 'kitchen', 'panel', 'cashier']),
    )
  })
  caso('perfis especializados vão direto ao módulo certo', () => {
    esperar(acessosDoPerfil('Caixa')).toEqual(['cashier'])
    esperar(acessosDoPerfil('Cozinha')).toEqual(['kitchen'])
    esperar(acessosDoPerfil('Painel')).toEqual(['panel'])
    esperar(acessosDoPerfil('Cliente')).toEqual(['tablet'])
  })
  caso('cargo personalizado não ganha acesso implícito', () => {
    esperar(acessosDoPerfil('Consultor')).toEqual([])
  })
})

grupo('mensagens de erro do cadastro de usuário', () => {
  caso('DUPLICATE explica que o e-mail já está em uso', () => {
    esperar(textoDoErro('DUPLICATE')).toMatch(/já está vinculado/i)
  })
  caso('AUTH_SYNC_FAILED fala de acesso sem expor detalhe técnico', () => {
    const mensagem = textoDoErro('AUTH_SYNC_FAILED')
    esperar(mensagem).toMatch(/acesso do usuário/i)
    esperar(mensagem).not.toMatch(/service_role|jwt|token/i)
  })
})
