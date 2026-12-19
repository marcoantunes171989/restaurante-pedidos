/** @vitest-environment jsdom */
import { afterEach as depoisDeCada, describe as grupo, expect as esperar, it as caso } from 'vitest'
import { montarContextoPlanoCozinha } from './adminCozinhaNav'
import { CHAVE_LOJA_CONTEXTO, hidratarLojaContextoPersistido as hidratar,
  LOJA_PRINCIPAL_SUPER_ADMIN_ID, lerLojaContextoPersistido as lerPersistido,
  limparLojaContextoPersistido as limparPersistido,
  persistirLojaContextoSePronto as persistirSePronto, podeMontarPainelCozinha as podeMontarCozinha,
  resolverLojaContextoPersistido as resolverPersistido,
  resolverLojaPrincipalSuperAdmin as resolverPrincipal,
  salvarLojaContextoPersistido as salvarPersistido } from './lojaContextoStorage'

// Roda o corpo e garante a limpeza no final, mesmo se o corpo lançar.
const executarComLimpeza = (corpo, limpeza) => {
  try {
    return corpo()
  } finally {
    limpeza()
  }
}

// ── Usuários e empresas usados nos cenários ─────────────────────────────────
const PERFIS = {
  superAdmin: { id: 1, superAdmin: true, active: true },
  superInativo: { id: 1, superAdmin: true, active: false },
  outroSuper: { id: 9, superAdmin: true, active: true },
  gestor: { id: 2, superAdmin: false, active: true, lojaId: 10 },
}
const { superAdmin, superInativo, outroSuper, gestor } = PERFIS

const LOJA_BURGER = 4
const LOJA_SUSHI = 7
const LOJA_INATIVA = 8
const LOJA_INEXISTENTE = 99
const EMPRESAS = [
  { id: LOJA_BURGER, nome: 'Burger Station', active: true },
  { id: LOJA_SUSHI, nome: 'Sushi House', active: true },
  { id: LOJA_INATIVA, nome: 'Loja Inativa', active: false },
]

// ── Atalhos para ler e escrever direto no storage ───────────────────────────
const conteudoDaChave = () => localStorage.getItem(CHAVE_LOJA_CONTEXTO)
const exigirChaveAusente = () => esperar(conteudoDaChave()).toBeNull()
const escreverNaChave = (texto) => localStorage.setItem(CHAVE_LOJA_CONTEXTO, texto)
const exigirPersistido = (userId, lojaId) => esperar(lerPersistido()).toEqual({ userId, lojaId })

depoisDeCada(() => {
  try { localStorage.removeItem(CHAVE_LOJA_CONTEXTO) } catch { /* ignore */ }
})

grupo('persistência da empresa em foco', () => {
  caso('só userId e lojaId são gravados e lidos', () => {
    salvarPersistido(1, LOJA_BURGER)
    exigirPersistido(1, LOJA_BURGER)
    const objetoGravado = JSON.parse(conteudoDaChave())
    esperar(Object.keys(objetoGravado).sort()).toEqual(['lojaId', 'userId'])
    esperar(JSON.stringify(objetoGravado)).not.toMatch(/email|token|jwt|password|senha/i)
  })

  caso.each([
    ['sem userId', null, LOJA_BURGER],
    ['com a empresa limpa (visão geral)', 1, null],
  ])('salvar %s remove a chave em vez de gravar', (_rotulo, userId, lojaId) => {
    salvarPersistido(1, LOJA_BURGER)
    salvarPersistido(userId, lojaId)
    esperar(lerPersistido()).toBeNull()
    exigirChaveAusente()
  })

  caso('limpar esvazia o storage', () => {
    salvarPersistido(1, LOJA_BURGER)
    limparPersistido()
    esperar(lerPersistido()).toBeNull()
  })

  caso.each([
    ['JSON inválido', '{'],
    ['JSON sem userId', JSON.stringify({ lojaId: LOJA_BURGER })],
  ])('%s: a leitura devolve null e a entrada é removida do storage', (_rotulo, conteudo) => {
    escreverNaChave(conteudo)
    esperar(lerPersistido()).toBeNull()
    exigirChaveAusente()
  })
})

grupo('resolverLojaContextoPersistido', () => {
  const SALVO_DO_SUPER = { userId: 1, lojaId: LOJA_BURGER }

  caso.each([
    ['restaura para super admin ativo com loja autorizada', superAdmin, SALVO_DO_SUPER, EMPRESAS, LOJA_BURGER],
    ['userId diferente não restaura', outroSuper, SALVO_DO_SUPER, EMPRESAS, null],
    ['userId ausente não restaura', superAdmin, { userId: null, lojaId: LOJA_BURGER }, EMPRESAS, null],
    ['gestor não usa o storage (a loja vem do cadastro)', gestor, SALVO_DO_SUPER, EMPRESAS, null],
    ['loja fora da lista atual é descartada', superAdmin, SALVO_DO_SUPER, [{ id: LOJA_SUSHI, active: true }], null],
    ['lista vazia não autoriza (espera as lojas atuais)', superAdmin, SALVO_DO_SUPER, [], null],
    ['loja explicitamente inativa não restaura', superAdmin, { userId: 1, lojaId: LOJA_INATIVA }, EMPRESAS, null],
    ['usuário inativo não restaura', superInativo, SALVO_DO_SUPER, EMPRESAS, null],
  ])('%s', (_rotulo, usuario, salvo, listaDeLojas, resultadoEsperado) => {
    esperar(resolverPersistido(usuario, salvo, listaDeLojas)).toBe(resultadoEsperado)
  })
})

grupo('hidratarLojaContextoPersistido: caminho real do App', () => {
  caso('mesmo userId com loja autorizada restaura a Burger Station', () => {
    salvarPersistido(1, LOJA_BURGER)
    esperar(hidratar(superAdmin, EMPRESAS)).toBe(LOJA_BURGER)
    exigirPersistido(1, LOJA_BURGER)
  })

  caso.each([
    ['userId diferente', outroSuper, 1, LOJA_BURGER],
    ['loja fora da lista', superAdmin, 1, LOJA_INEXISTENTE],
    ['loja inativa', superAdmin, 1, LOJA_INATIVA],
    ['gestor comum (ignora o contexto de super admin)', gestor, 1, LOJA_BURGER],
  ])('%s: não restaura e remove a chave', (_rotulo, usuario, userIdSalvo, lojaIdSalva) => {
    salvarPersistido(userIdSalvo, lojaIdSalva)
    esperar(hidratar(usuario, EMPRESAS)).toBeNull()
    exigirChaveAusente()
  })

  caso('quem entra depois não herda a seleção do usuário anterior', () => {
    salvarPersistido(1, LOJA_BURGER)
    esperar(hidratar(outroSuper, EMPRESAS)).toBeNull()
    salvarPersistido(9, LOJA_SUSHI)
    esperar(hidratar(outroSuper, EMPRESAS)).toBe(LOJA_SUSHI)
    esperar(hidratar(superAdmin, EMPRESAS)).toBeNull()
  })

  caso('sem usuário autenticado, não aplica lojaId e deixa o storage como está', () => {
    salvarPersistido(1, LOJA_BURGER)
    esperar(hidratar(null, EMPRESAS)).toBeNull()
    exigirPersistido(1, LOJA_BURGER)
  })
})

grupo('empresa principal do super admin ao entrar', () => {
  const hidratarComPrincipal = (lojaPrincipalId, usuario = superAdmin) =>
    hidratar(usuario, EMPRESAS, { lojaPrincipalId })

  caso('a constante é a Burger Station de PROD (loja 9)', () => {
    esperar(LOJA_PRINCIPAL_SUPER_ADMIN_ID).toBe(9)
  })

  caso('sem empresa escolhida, o login abre a principal', () => {
    esperar(hidratarComPrincipal(LOJA_BURGER)).toBe(LOJA_BURGER)
  })

  caso('a empresa escolhida após o login (F5) vale mais que a principal', () => {
    salvarPersistido(1, LOJA_SUSHI)
    esperar(hidratarComPrincipal(LOJA_BURGER)).toBe(LOJA_SUSHI)
  })

  caso('seleção salva inválida volta à principal e sai do storage', () => {
    salvarPersistido(1, LOJA_INEXISTENTE)
    esperar(hidratarComPrincipal(LOJA_BURGER)).toBe(LOJA_BURGER)
    exigirChaveAusente()
  })

  caso.each([
    ['inexistente', LOJA_INEXISTENTE],
    ['inativa', LOJA_INATIVA],
  ])('principal %s não força nada (visão geral)', (_rotulo, lojaPrincipalId) => {
    esperar(hidratarComPrincipal(lojaPrincipalId)).toBeNull()
  })

  caso('gestor comum não ganha a empresa principal', () => {
    esperar(hidratarComPrincipal(LOJA_BURGER, gestor)).toBeNull()
  })

  caso('super admin inativo não ganha a empresa principal', () => {
    esperar(resolverPrincipal(superInativo, EMPRESAS, LOJA_BURGER)).toBeNull()
  })
})

grupo('persistirLojaContextoSePronto: evita corrida com a hidratação', () => {
  const persistir = (ajustes) => persistirSePronto({ hydrated: true, user: superAdmin, lojaId: null, ...ajustes })

  caso('o estado inicial null não apaga o storage antes de hidratar', () => {
    salvarPersistido(1, LOJA_BURGER)
    esperar(persistir({ hydrated: false })).toBe(false)
    exigirPersistido(1, LOJA_BURGER)
  })

  caso('a seleção manual válida é gravada depois da hidratação', () => {
    persistir({ lojaId: LOJA_BURGER })
    exigirPersistido(1, LOJA_BURGER)
    persistir({ lojaId: LOJA_SUSHI })
    exigirPersistido(1, LOJA_SUSHI)
  })

  caso('não regrava quando o valor hidratado não mudou', () => {
    salvarPersistido(1, LOJA_BURGER)
    esperar(persistir({ lojaId: LOJA_BURGER })).toBe(false)
    exigirPersistido(1, LOJA_BURGER)
  })

  caso('a Visão geral apaga a chave depois da hidratação', () => {
    salvarPersistido(1, LOJA_BURGER)
    esperar(persistir({ lojaId: null })).toBe(true)
    exigirChaveAusente()
  })

  caso('gestor não grava contexto de super admin', () => {
    persistir({ user: gestor, lojaId: LOJA_BURGER })
    exigirChaveAusente()
  })

  caso('o logout apaga a chave', () => {
    salvarPersistido(1, LOJA_BURGER)
    limparPersistido()
    exigirChaveAusente()
  })
})

grupo('podeMontarPainelCozinha', () => {
  const montarEntrada = (ajustes) => ({ permitido: true, superAdmin: true, hydrated: true, lojaId: LOJA_BURGER, lojas: EMPRESAS, ...ajustes })

  caso.each([
    ['ainda não hidratado', { hydrated: false }],
    ['empresa inexistente', { lojaId: LOJA_INEXISTENTE }],
    ['empresa inativa', { lojaId: LOJA_INATIVA }],
  ])('super admin com contexto %s não monta o KitchenView', (_rotulo, ajustes) => {
    esperar(podeMontarCozinha(montarEntrada(ajustes))).toBe(false)
  })

  caso.each([
    ['hidratado com Burger Station', { lojaId: LOJA_BURGER }],
    ['em Visão geral hidratada (sem nome de empresa)', { lojaId: null }],
  ])('super admin %s pode montar', (_rotulo, ajustes) => {
    esperar(podeMontarCozinha(montarEntrada(ajustes))).toBe(true)
  })

  caso('gestor autorizado independe da hidratação de super admin', () => {
    esperar(podeMontarCozinha(montarEntrada({ superAdmin: false, hydrated: false, lojaId: 10 }))).toBe(true)
  })
})

grupo('deep-link /admin/cozinha recupera a Burger Station', () => {
  caso('a hidratação validada alimenta o contexto de plano da Cozinha', () => {
    salvarPersistido(1, LOJA_BURGER)
    const lojaHidratada = hidratar(superAdmin, EMPRESAS)
    esperar(lojaHidratada).toBe(LOJA_BURGER)
    esperar(EMPRESAS.find((empresa) => empresa.id === lojaHidratada).nome).toBe('Burger Station')
    const contextoDoPlano = montarContextoPlanoCozinha(superAdmin, {
      lojaContexto: lojaHidratada,
      assinaturas: [{ lojaId: LOJA_BURGER, planoId: 2 }],
      planos: [{ id: 2, slug: 'profissional' }],
      planoModulos: [{ planoId: 2, moduloSlug: 'kitchen', podeAcessar: true }],
    })
    esperar(contextoDoPlano.assinatura.lojaId).toBe(LOJA_BURGER)
    esperar(contextoDoPlano.isSuperAdmin).toBe(true)
  })
})

grupo('storage indisponível', () => {
  caso('leitura, gravação, hidratação e persistência não quebram', () => {
    const protoStorage = Storage.prototype
    const metodosOriginais = { getItem: protoStorage.getItem, setItem: protoStorage.setItem, removeItem: protoStorage.removeItem }
    const falharPorCota = () => { throw new Error('quota') }
    Object.assign(protoStorage, { getItem: falharPorCota, setItem: falharPorCota, removeItem: falharPorCota })
    executarComLimpeza(() => {
      esperar(lerPersistido()).toBeNull()
      esperar(() => salvarPersistido(1, LOJA_BURGER)).not.toThrow()
      esperar(() => limparPersistido()).not.toThrow()
      esperar(hidratar(superAdmin, EMPRESAS)).toBeNull()
      esperar(() => persistirSePronto({ hydrated: true, user: superAdmin, lojaId: LOJA_BURGER })).not.toThrow()
    }, () => {
      Object.assign(protoStorage, metodosOriginais)
    })
  })
})
