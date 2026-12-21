/** @vitest-environment jsdom */
// MICROGATE 03: costura entre a URL, o estado do App e o RelatoriosAdmin.
//
// Montar o App.jsx inteiro (RestaurantePedidoApp) custaria infraestrutura
// demais para o que se quer provar; a mesma escolha vale em
// App.deviceIntegrity.test.js. Então o teste tem duas frentes:
//
// 1. O caminho URL → estado → URL roda de verdade: chama as funções puras que
//    aplicarRota e o efeito central usam (classificarPathname,
//    ehIdRelatorioValido, rotaDoEstado), importadas dos mesmos módulos do
//    App, sem copiar a lógica para dentro do teste.
// 2. O encaixe desses módulos no componente (onde o estado é lido e gravado e
//    o que desce para AdminView/RelatoriosAdmin) é vigiado por âncoras no
//    texto-fonte real do App.jsx, que quebram se alguém mover ou apagar o trecho.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classificarPathname, rotaDoEstado } from './lib/historicoNavegacao.js'
import { ehIdRelatorioValido, RELATORIOS_IDS } from './lib/relatoriosNav.js'

const appSource = readFileSync('src/App.jsx', 'utf8')
// RelatoriosAdmin, o menu de relatórios e o shell do admin saíram do App.jsx para src/app/.
const relatoriosSource = readFileSync('src/app/RelatoriosAdmin.jsx', 'utf8')
// Fim do corpo de uma função de topo: a próxima declaração, ou o fim do arquivo quando é a última.
const fimDaFuncao = (texto, inicio) => {
  const proxima = texto.indexOf('\nfunction ', inicio + 10)
  return proxima === -1 ? texto.length : proxima
}
const relatoriosMenuSource = readFileSync('src/app/relatoriosMenu.js', 'utf8')
const shellAdminSource = readFileSync('src/app/ShellAdmin.jsx', 'utf8')
// Trechos exatos do App.jsx que as sentinelas procuram.
const ANCORA_TROCA_DE_SECAO = 'setAdminSection={(id) => { setCozinhaBloqueadaPlano(false); if (id === "relatorios") setRelatorioSub("geral"); setAdminSection(id); }}'
const ANCORA_ADMIN_VIEW_COM_SUB = 'setAdminSection={(id) => { setCozinhaBloqueadaPlano(false); if (id === "relatorios") setRelatorioSub("geral"); setAdminSection(id); }} relatorioSub={relatorioSub} onRelatorioSubChange={(id) => setRelatorioSub(ehIdRelatorioValido(id) ? id : "geral")}'
const ANCORA_USO_DO_RELATORIOS_ADMIN = '{ativo === "relatorios" && <RelatoriosAdmin orders={orders} products={products} lojaInfo={lojaInfo} pesquisas={filtraLoja(pesquisas)} irParaMesas={() => setAdminSection("mesas")} irParaProdutos={() => setAdminSection("products")} currentUser={currentUser} aba={relatorioSub} onAbaChange={onRelatorioSubChange} vendePorPeso={vendePorPeso} pdvs={pdvsCaixa} />}'
// O menu lateral (SidebarNavItems, SidebarSubItem…) saiu do App e vive em src/app/MenuLateralAdmin.jsx.
const menuSource = readFileSync('src/app/MenuLateralAdmin.jsx', 'utf8')
// Decisão de rota e efeitos de histórico foram extraídos do App.
const appRotaSource = readFileSync('src/lib/appRota.js', 'utf8')
const hookRotas = readFileSync('src/hooks/useRotasDoApp.js', 'utf8')

// Espelha o trecho de aplicarRota (App.jsx) que decide o relatorioSub, apoiado
// nas funções puras que o próprio App importa, sem reimplementar a regra.
// Origem: bloco `classe.tipo === "admin"` dentro de aplicarRota().
const relatorioSubDaUrl = (pathname) => {
  const classe = classificarPathname(pathname)
  const seg = classe.tipo === 'admin_raiz' ? 'dashboard' : classe.secao
  if (seg !== 'relatorios') return null;
  return ehIdRelatorioValido(classe.sub) ? classe.sub : 'geral'
}

describe('MICROGATE 03 — URL → relatorioSub (via classificarPathname + ehIdRelatorioValido reais)', () => {
  it('1/2. /admin/relatorios (raiz) resulta em relatorioSub = geral', () => {
    expect(relatorioSubDaUrl('/admin/relatorios')).toBe('geral')
  })

  it('3. /admin/relatorios/vendas resulta em vendas', () => {
    expect(relatorioSubDaUrl('/admin/relatorios/vendas')).toBe('vendas')
  })

  it('4. /admin/relatorios/cupom-mesa-comanda resulta em cupom', () => {
    expect(relatorioSubDaUrl('/admin/relatorios/cupom-mesa-comanda')).toBe('cupom')
  })

  it('5. /admin/relatorios/estoque resulta em estoque', () => {
    expect(relatorioSubDaUrl('/admin/relatorios/estoque')).toBe('estoque')
  })

  it('6. /admin/relatorios/clientes resulta em clientes', () => {
    expect(relatorioSubDaUrl('/admin/relatorios/clientes')).toBe('clientes')
  })

  it('7. /admin/relatorios/permanencia resulta em permanencia', () => {
    expect(relatorioSubDaUrl('/admin/relatorios/permanencia')).toBe('permanencia')
  })

  it('8. /admin/relatorios/satisfacao resulta em satisfacao', () => {
    expect(relatorioSubDaUrl('/admin/relatorios/satisfacao')).toBe('satisfacao')
  })

  it('outras seções admin não populam relatorioSub (rota raiz de Relatórios não vaza para Dashboard/CRM/etc.)', () => {
    expect(relatorioSubDaUrl('/admin/dashboard')).toBeNull()
    expect(relatorioSubDaUrl('/admin/crm')).toBeNull()
    expect(relatorioSubDaUrl('/admin')).toBeNull()
  })
})

describe('MICROGATE 03 — relatorioSub → URL (via rotaDoEstado real, 5º argumento)', () => {
  it('12/13/14. cobre os 10 ids e a raiz sempre volta para geral em id inválido', () => {
    const previsto = {
      geral: '/admin/relatorios',
      vendas: '/admin/relatorios/vendas',
      canais: '/admin/relatorios/controle-por-canal',
      pdv: '/admin/relatorios/vendas-por-pdv',
      quilo: '/admin/relatorios/vendas-por-quilo',
      cupom: '/admin/relatorios/cupom-mesa-comanda',
      estoque: '/admin/relatorios/estoque',
      clientes: '/admin/relatorios/clientes',
      permanencia: '/admin/relatorios/permanencia',
      satisfacao: '/admin/relatorios/satisfacao',
    }
    RELATORIOS_IDS.forEach((id) => {
      expect(rotaDoEstado('admin', 'relatorios', null, null, id)).toBe(previsto[id])
    })
    expect(rotaDoEstado('admin', 'relatorios', null, null, 'id-invalido')).toBe('/admin/relatorios')
  })

  it('15. relatorioSub é ignorado fora da seção relatorios — não interfere em outras telas admin', () => {
    expect(rotaDoEstado('admin', 'dashboard', null, null, 'vendas')).toBe('/admin/dashboard')
    expect(rotaDoEstado('admin', 'crm', null, null, 'estoque')).toBe('/admin/crm')
  })

  it('relatorioSub é ignorado fora do tab admin (kitchen/opmobile/etc.)', () => {
    expect(rotaDoEstado('kitchen', 'dashboard', 3, null, 'vendas')).toBe('/admin/cozinha?setorId=3')
    expect(rotaDoEstado('opmobile', 'dashboard', null, 'pedidos', 'vendas')).toBe('/operacional/pedidos')
  })
})

describe('MICROGATE 03 — wiring estrutural em App.jsx (sentinela sobre o texto-fonte real)', () => {
  it('1. App possui estado relatorioSub com default geral', () => {
    expect(appSource).toContain('const [relatorioSub, setRelatorioSub] = useState("geral");')
  })

  it('9/12. aplicarRota deriva o sub (fallback geral) e propaga ao rotaDoEstado central (URL → estado)', () => {
    const corpo = appRotaSource.slice(appRotaSource.indexOf('function rotaAdmin('), appRotaSource.indexOf('function rotaOperacional('))
    expect(corpo).toContain('sub = ehIdRelatorioValido(classe.sub) ? classe.sub : "geral";')
    expect(corpo).toContain('ctx.setRelatorioSub(sub);')
    expect(corpo).toContain('rotaDoEstado("admin", secao, null, null, sub)')
  })

  it('12. o efeito central estado → URL passa relatorioSub como 5º argumento de rotaDoEstado e nas deps', () => {
    expect(hookRotas).toContain(
      'const pathNovo = rotaDoEstado(activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub);',
    )
    expect(hookRotas).toContain(
      '}, [currentUser, activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub]);',
    )
  })

  it('16/17. popstate e NotificationBell continuam usando rotaDoEstado central (com relatorioSubRef) — nenhuma History API paralela introduzida', () => {
    // O path da tela atual vem de caminhoDaTelaAtual() (refs, incl. relatorioSub).
    expect(hookRotas).toContain('tela.relatorioSub,')
    const idxOnPop = hookRotas.indexOf('const aoVoltar = async () => {')
    const fimOnPop = hookRotas.indexOf('window.addEventListener("popstate", aoVoltar);')
    const corpoOnPop = hookRotas.slice(idxOnPop, fimOnPop)
    expect(corpoOnPop).toContain('caminhoDaTelaAtual()')
    expect(corpoOnPop).not.toMatch(/window\.history\.pushState/)

    const idxOnNav = hookRotas.indexOf('const aoNavegar = (evento) => {')
    const fimOnNav = hookRotas.indexOf('window.addEventListener(EVENTO_NAVEGAR_INTERNA, aoNavegar);')
    const corpoOnNav = hookRotas.slice(idxOnNav, fimOnNav)
    expect(corpoOnNav).toContain('caminhoDaTelaAtual()')
    expect(corpoOnNav).not.toMatch(/window\.history\.pushState/)
  })

  it(`8. clique no item raiz 'Relatórios' (setAdminSection central) reseta relatorioSub para geral`, () => {
    expect(appSource).toContain(ANCORA_TROCA_DE_SECAO)
  })

  it('9. AdminView recebe e repassa relatorioSub/onRelatorioSubChange somente a RelatoriosAdmin (alteração cirúrgica)', () => {
    const idxAdminView = appSource.indexOf('function AdminView({')
    const assinaturaAdminView = appSource.slice(idxAdminView, appSource.indexOf(') {', idxAdminView))
    expect(assinaturaAdminView).toContain('relatorioSub = "geral"')
    expect(assinaturaAdminView).toContain('onRelatorioSubChange = () => {}')

    expect(appSource).toContain(ANCORA_ADMIN_VIEW_COM_SUB)
    expect(appSource).toContain(ANCORA_USO_DO_RELATORIOS_ADMIN)
  })

  it('10/11. RelatoriosAdmin NÃO possui useState local para a aba — recebe prop controlada + callback', () => {
    const idxInicio = relatoriosSource.indexOf('function RelatoriosAdmin({')
    const idxFim = fimDaFuncao(relatoriosSource, idxInicio)
    const corpo = relatoriosSource.slice(idxInicio, idxFim)
    expect(idxInicio).toBeGreaterThan(-1)
    expect(idxFim).toBeGreaterThan(idxInicio)

    // Assinatura: a prop chega como abaProp com callback controlado; nada de
    // useState(prop), que duplicaria o estado (vetado pelo MG03).
    expect(corpo).toContain('aba: abaProp = "geral", onAbaChange = () => {}')
    expect(corpo).not.toMatch(/useState\(\s*abaProp\s*\)/)
    expect(corpo).not.toMatch(/const \[aba, setAba\] = useState/)
    expect(corpo).toContain('const aba = ehIdRelatorioValido(abaProp) && relatorioVisivelNaLoja(abaProp, { vendePorPeso }) ? abaProp : "geral";')

    // Sem setAba local: toda troca de aba é delegada ao App
    expect(corpo).not.toMatch(/setAba\(/)
    // Microgate 04 tirou a barra de sub-abas (7 botões repetidos); sobraram só
    // os atalhos internos (Ver estoque, clientes, vendas e permanência).
    // Os atalhos viraram dados (ATALHOS_DA_VISAO_GERAL) e todos chamam onAbaChange(destino).
    expect(corpo).toContain('onClick={() => onAbaChange(destino)}')
    expect(corpo).toContain('irParaVendas={() => onAbaChange("vendas")}')
    for (const aba of ['canais', 'vendas', 'quilo', 'cupom', 'estoque', 'clientes', 'permanencia', 'satisfacao']) {
      expect(relatoriosSource).toContain('aba: "' + aba + '"')
    }
  })

  it('18. login/logout não foram tocados por este microgate (nenhuma referência a relatorioSub neles)', () => {
    const idxLogout = appSource.indexOf('async function logout() {')
    const idxFimLogout = appSource.indexOf('logoutRef.current = logout;')
    const corpoLogout = appSource.slice(idxLogout, idxFimLogout)
    expect(corpoLogout).not.toContain('relatorioSub')
  })
})

// ------------------------------------------------------------
// MICROGATE 04: submenu lateral de Relatórios (filhos do item) e fim da barra
// de sub-abas repetida dentro do RelatoriosAdmin.
//
// Segue a estratégia do MG03: âncoras no texto-fonte do App.jsx (montar o
// AdminView/Sidebar completo não compensa) somadas aos ids de RELATORIOS_IDS,
// fonte única da verdade (MG02), para o teste não duplicar ids, slugs e paths.
// ------------------------------------------------------------
describe('MICROGATE 04 — submenu lateral de Relatórios', () => {
  it('1/3. o submenu possui exatamente 10 subitens, sem ids duplicados (derivados de RELATORIOS_IDS)', () => {
    expect(RELATORIOS_IDS.length).toBe(10)
    expect(new Set(RELATORIOS_IDS).size).toBe(10)
    expect(relatoriosMenuSource).toContain('RELATORIOS_IDS.map((id) => Object.freeze({ id, label: RELATORIOS_SUBMENU_LABELS[id] }))')
  })

  it('2/4-10. labels visuais corretos para cada um dos 10 ids (geral/vendas/canais/pdv/quilo/cupom/estoque/clientes/permanencia/satisfacao)', () => {
    const previsto = {
      geral: 'Visão geral',
      vendas: 'Vendas',
      canais: 'Canais',
      pdv: 'Vendas por PDV',
      quilo: 'Vendas por quilo',
      cupom: 'Cupom / Mesa / Comanda',
      estoque: 'Estoque',
      clientes: 'Clientes',
      permanencia: 'Permanência',
      satisfacao: 'Satisfação',
    }
    const idx = relatoriosMenuSource.indexOf('const RELATORIOS_SUBMENU_LABELS = {')
    const fim = relatoriosMenuSource.indexOf('};', idx)
    expect(idx).toBeGreaterThan(-1)
    const bloco = relatoriosMenuSource.slice(idx, fim)
    RELATORIOS_IDS.forEach((id) => {
      expect(Object.prototype.hasOwnProperty.call(previsto, id)).toBe(true)
      expect(bloco).toContain(`${id}: "${previsto[id]}"`)
    })
  })

  it(`11/12. o item pai 'Relatórios' expande o submenu somente quando adminSection === 'relatorios', sem afetar os demais itens`, () => {
    const idx = menuSource.indexOf('export function SidebarNavItems(')
    const fim = menuSource.indexOf('\n// Gaveta do celular')
    expect(idx).toBeGreaterThan(-1)
    const corpo = menuSource.slice(idx, fim)
    expect(corpo).toContain('const ehRelatorios = it.id === "relatorios";')
    expect(corpo).toContain('const expandido = ehRelatorios && sel;')
    // aria-expanded existe apenas no item Relatórios; nos demais fica indefinido
    expect(corpo).toContain('ariaExpanded={ehRelatorios ? expandido : undefined}')
    // O clique no item pai segue passando pelo setAdminSection central
    expect(corpo).toContain('else setAdminSection(it.id);')
  })

  it(`13/14. o filho correspondente a relatorioSub recebe destaque (selected) e aria-current='page'`, () => {
    const idxItens = menuSource.indexOf('export function SidebarNavItems(')
    const fimItens = menuSource.indexOf('\n// Gaveta do celular')
    const corpoItens = menuSource.slice(idxItens, fimItens)
    expect(corpoItens).toContain('selected={relatorioSub === sub.id}')

    const idxSub = menuSource.indexOf('export const SidebarSubItem = React.memo(')
    const fimSub = menuSource.indexOf('// Grupo do menu')
    expect(idxSub).toBeGreaterThan(-1)
    const corpoSub = menuSource.slice(idxSub, fimSub)
    expect(corpoSub).toContain('aria-current={selected ? "page" : undefined}')
  })

  it('15/16. desktop (aside fixo) e mobile (MobileAdminDrawer) usam o MESMO SidebarNavItems — nenhuma segunda definição do submenu', () => {
    const ocorrencias = [...shellAdminSource.matchAll(/<SidebarNavItems[\s\S]*?\/>/g)].map((m) => m[0])
    expect(ocorrencias.length).toBe(2)
    // Os dois recebem o mesmo pacote de atalhos ({...relatorios}), montado uma única vez no App.
    for (const bloco of ocorrencias) {
      expect(bloco).toContain('{...relatorios}')
      expect(appSource).toContain('const atalhosRelatorios = { subitensRelatorios: RELATORIOS_SUBMENU_ITENS, relatorioSub, onRelatorioSubChange, vendePorPeso }')
    }
  })

  it('17/19/20/21. clique no filho usa exclusivamente onRelatorioSubChange + onNavigate central — nenhuma History API paralela na Sidebar', () => {
    const idx = menuSource.indexOf('export function SidebarNavItems(')
    const fim = menuSource.indexOf('\n// Gaveta do celular')
    const corpo = menuSource.slice(idx, fim)
    expect(corpo).toContain('onClick={() => { onRelatorioSubChange(sub.id); onNavigate?.(); }}')
    expect(corpo).not.toMatch(/window\.location/)
    expect(corpo).not.toMatch(/history\.pushState/)
    expect(corpo).not.toMatch(/replaceState/)
  })

  it(`18. clicar no pai 'Relatórios' resulta em Visão geral (reaproveita o reset central do MG03)`, () => {
    expect(appSource).toContain(ANCORA_TROCA_DE_SECAO)
  })

  it('22. a barra antiga de sub-abas (FilterChip) foi removida de dentro de RelatoriosAdmin', () => {
    const idxInicio = relatoriosSource.indexOf('function RelatoriosAdmin({')
    const idxFim = fimDaFuncao(relatoriosSource, idxInicio)
    expect(idxInicio).toBeGreaterThan(-1)
    expect(idxFim).toBeGreaterThan(idxInicio)
    const corpo = relatoriosSource.slice(idxInicio, idxFim)
    expect(corpo).not.toContain('Sub-abas de relatório')
    expect(corpo).not.toMatch(/FilterChip key=\{t\.id\}/)
  })

  it('23. atalhos internos (Ver todos/Ver estoque/Ver permanência/Ver clientes) continuam chamando onAbaChange', () => {
    const idxInicio = relatoriosSource.indexOf('function RelatoriosAdmin({')
    const idxFim = fimDaFuncao(relatoriosSource, idxInicio)
    const corpo = relatoriosSource.slice(idxInicio, idxFim)
    expect(corpo).toContain('onClick={() => onAbaChange(destino)}')
    for (const aba of ['vendas', 'estoque', 'permanencia', 'clientes']) {
      expect(relatoriosSource).toContain('{ aba: "' + aba + '"')
    }
  })

  it('título contextual — cobre geral/vendas/estoque/clientes/satisfacao sem repetir o título fixo antigo', () => {
    const idxInicio = relatoriosSource.indexOf('function RelatoriosAdmin({')
    const idxFim = fimDaFuncao(relatoriosSource, idxInicio)
    const corpo = relatoriosSource.slice(idxInicio, idxFim)
    // O título agora é montado no cabeçalho do módulo (CabecalhoDoRelatorio).
    expect(relatoriosSource).toContain('aba === "geral" ? "Relatórios" : `Relatórios — ${RELATORIOS_SUBMENU_LABELS[aba]}`')
    expect(corpo).not.toContain('>Relatórios de vendas<');
    ['geral', 'vendas', 'estoque', 'clientes', 'satisfacao'].forEach((id) => {
      expect(RELATORIOS_IDS).toContain(id)
    })
  })

  it('27. RelatoriosAdmin continua sem useState próprio para a aba (reafirma o contrato do MG03 após a remoção da barra)', () => {
    const idxInicio = relatoriosSource.indexOf('function RelatoriosAdmin({')
    const idxFim = fimDaFuncao(relatoriosSource, idxInicio)
    const corpo = relatoriosSource.slice(idxInicio, idxFim)
    expect(corpo).not.toMatch(/const \[aba, setAba\] = useState/)
  })
})

// ============================================================
// Suspense local nas abas com React.lazy() de RelatoriosAdmin: sem boundary
// PRÓPRIO, RelatorioVisaoGeral/RelatorioVendas/HistoricoVendas/
// MovimentacoesEstoque (todas lazy, ver topo de App.jsx) bolhavam pro
// Suspense RAIZ (main.jsx) na 1ª visita a cada aba (chunk ainda não
// baixado) — apagando a tela inteira (cabeçalho, menu) em vez de só o
// painel do relatório. Corrigido envolvendo o switch de abas com um
// <React.Suspense> local.
// ============================================================
describe('Suspense local das abas lazy de RelatoriosAdmin (não bolha pro Suspense raiz)', () => {
  it('o switch de abas (aba === ...) fica dentro de um React.Suspense local, com as 4 abas lazy dentro dele', () => {
    const idxInicio = relatoriosSource.indexOf('function RelatoriosAdmin({')
    const idxFim = fimDaFuncao(relatoriosSource, idxInicio)
    const corpo = relatoriosSource.slice(idxInicio, idxFim)

    const idxSuspense = corpo.indexOf('<React.Suspense fallback={<FallbackPainel')
    expect(idxSuspense).toBeGreaterThan(-1)
    const idxFimSuspense = corpo.indexOf('</React.Suspense>', idxSuspense)
    expect(idxFimSuspense).toBeGreaterThan(idxSuspense)

    const dentroDoSuspense = corpo.slice(idxSuspense, idxFimSuspense)
    expect(dentroDoSuspense).toContain('<RelatorioVisaoGeral')
    expect(dentroDoSuspense).toContain('<RelatorioVendas')
    expect(dentroDoSuspense).toContain('<HistoricoVendas')
    expect(dentroDoSuspense).toContain('<MovimentacoesEstoque')
  })

  it('FallbackPainel é importado como componente próprio (não misturado em exports de preguicoso.jsx)', () => {
    expect(appSource).toMatch(/import FallbackPainel from ".\/components\/FallbackPainel\.jsx";/)
  })
})
