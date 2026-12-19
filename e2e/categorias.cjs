// Teste ponta a ponta: sincronia entre as categorias e os produtos do cardápio digital.
// Cobre a barra fixa de categorias, o clique com scroll compensado e o scroll-spy.
//
// Roda em navegador real (Playwright, com Chromium e WebKit) contra a loja demo
// "Matriz" (prefixo CMD, sempre presente no banco). Como executar:
//   node e2e/categorias.cjs                           # contra produção
//   PW_URL="http://localhost:5173/cardapio?e=CMD" \
//     node e2e/categorias.cjs                          # contra o servidor local
//
// Por que existe: os testes unitários (src/lib/cardapioCategorias.test.js) cobrem só a
// lógica pura. Os dois defeitos mais sérios já achados nessa função só aparecem com
// scroll, layout e tempo de um navegador de verdade, e não dá para reproduzir no jsdom:
//   - um conflito de scrollIntoView que cancelava o scroll vertical;
//   - headerH/catBarH travados em 0 por uma corrida entre o skeleton e o carregamento
//     dos dados.
const { chromium, webkit } = require('playwright');

const URL_DO_CARDAPIO = process.env.PW_URL || 'https://www.pedidoprime.com.br/cardapio?e=CMD';
const SELETOR_BARRA_CATEGORIAS = '.pp-noscrollbar.sticky.z-20';

// Tira a estrela de destaque que pode prefixar o nome da categoria.
const removerEstrela = (texto) => (texto || '').replace(/^★\s*/, '');

// Lê do DOM tudo o que as verificações precisam: posição de rolagem, alturas fixas,
// botões de categoria (e quais estão ativos) e o topo de cada seção do cardápio.
async function lerEstadoDaTela(pagina) {
  return pagina.evaluate(() => {
    const raiz = document.getElementById('root');
    const cabecalho = document.querySelector('header');
    const barraCategorias = document.querySelector('.pp-noscrollbar.sticky.z-20');
    const botoes = [...document.querySelectorAll('button')]
      .filter((botao) => botao.closest('.pp-noscrollbar.sticky.z-20'));
    const ativos = botoes.filter((botao) => botao.getAttribute('aria-current') === 'true');
    const secoes = [...document.querySelectorAll('section[id^="cat-"]')];
    return {
      scrollTop: raiz.scrollTop,
      scrollHeight: raiz.scrollHeight,
      clientHeight: raiz.clientHeight,
      headerH: cabecalho ? Math.round(cabecalho.getBoundingClientRect().height) : null,
      catBarH: barraCategorias ? Math.round(barraCategorias.getBoundingClientRect().height) : null,
      catBarBg: barraCategorias ? getComputedStyle(barraCategorias).backgroundColor : null,
      activeCount: ativos.length,
      activeLabels: ativos.map((botao) => botao.textContent.trim()),
      catLabels: botoes.map((botao) => botao.textContent.trim()),
      sectionTops: secoes.map((secao) => ({
        id: secao.id,
        top: Math.round(secao.getBoundingClientRect().top),
      })),
    };
  });
}

// Clica no botão da categoria na barra fixa e espera a rolagem suave terminar.
async function clicarNaCategoria(pagina, rotulo) {
  const botaoDaCategoria = pagina
    .locator(`${SELETOR_BARRA_CATEGORIAS} button`, { hasText: rotulo })
    .first();
  await botaoDaCategoria.click();
  // Espera a rolagem suave assentar (o scrollend real, com folga).
  await pagina.waitForTimeout(1100);
}

// Executa o roteiro completo num navegador/viewport e devolve a lista de verificações.
async function executarRoteiro(tipoDeNavegador, nomeDoMotor, viewport) {
  const navegador = await tipoDeNavegador.launch();
  const pagina = await navegador.newPage({ viewport });
  const problemasNoConsole = [];
  pagina.on('console', (mensagem) => {
    if (mensagem.type() === 'error') {
      problemasNoConsole.push(mensagem.text());
    }
  });
  pagina.on('pageerror', (erro) => problemasNoConsole.push('PAGEERROR: ' + erro.message));

  await pagina.goto(URL_DO_CARDAPIO, { waitUntil: 'networkidle' });
  await pagina.waitForTimeout(1200);

  const resultado = { engine: nomeDoMotor, viewport, checks: [] };
  const registrar = (desc, pass, detail) => resultado.checks.push({ desc, pass, detail });

  // Etapa 1: estado inicial. "Todos" ativo, exatamente 1 ativo e barra opaca.
  let estadoInicial = await lerEstadoDaTela(pagina);
  registrar(
    'Todos ativo ao abrir',
    estadoInicial.activeLabels.length === 1 && /Todos/.test(estadoInicial.activeLabels[0]),
    estadoInicial.activeLabels,
  );
  registrar('Exatamente 1 categoria ativa (inicial)', estadoInicial.activeCount === 1, estadoInicial.activeCount);
  registrar(
    'Barra de categorias com fundo opaco (rgb sólido, alpha=1)',
    /rgba?\(255,\s*255,\s*255(,\s*1)?\)/.test(estadoInicial.catBarBg),
    estadoInicial.catBarBg,
  );
  const ALTURA_FIXA_TOTAL = (estadoInicial.headerH || 0) + (estadoInicial.catBarH || 0);
  registrar(
    'headerH+catBarH medidos (~150px)',
    ALTURA_FIXA_TOTAL > 100 && ALTURA_FIXA_TOTAL < 220,
    ALTURA_FIXA_TOTAL,
  );

  // Etapa 2: clica em cada categoria (menos "Todos") e confere o pouso ~8px abaixo da barra.
  // Exceção esperada: num cardápio curto, as últimas categorias não têm conteúdo
  // suficiente abaixo para pousar exatamente no offset (o scroll trava no máximo
  // possível). Nesse caso basta o scroll estar no máximo, sem sobra de rolagem.
  const rolagemMaximaInicial = estadoInicial.scrollHeight - estadoInicial.clientHeight;
  const categoriasParaClicar = estadoInicial.catLabels.filter((rotulo) => !/Todos/.test(rotulo));
  for (const rotulo of categoriasParaClicar) {
    await clicarNaCategoria(pagina, rotulo);
    const depoisDoClique = await lerEstadoDaTela(pagina);
    const linhaDePouso = ALTURA_FIXA_TOTAL + 8;
    const pousouNaLinha = depoisDoClique.sectionTops
      .some((secao) => Math.abs(secao.top - linhaDePouso) <= 20);
    const estaNoScrollMaximo = depoisDoClique.scrollTop >= rolagemMaximaInicial - 2;
    registrar(
      `Clique "${rotulo}": pousa a ~${ALTURA_FIXA_TOTAL + 8}px do topo OU no scroll máximo (cardápio curto)`,
      pousouNaLinha || estaNoScrollMaximo,
      {
        sectionTops: depoisDoClique.sectionTops,
        scrollTop: depoisDoClique.scrollTop,
        maxScroll: rolagemMaximaInicial,
      },
    );
    registrar(`Clique "${rotulo}": exatamente 1 categoria ativa`, depoisDoClique.activeCount === 1, depoisDoClique.activeLabels);
    registrar(
      `Clique "${rotulo}": categoria ativa é a clicada`,
      removerEstrela(depoisDoClique.activeLabels[0]) === rotulo,
      depoisDoClique.activeLabels,
    );
  }

  // Etapa 3: clicar em "Todos" leva de volta ao topo.
  await clicarNaCategoria(pagina, 'Todos');
  const depoisDeTodos = await lerEstadoDaTela(pagina);
  // "Todos" usa stickyOffset 0: rola até o topoRef, que fica logo depois do cabeçalho
  // no fluxo do documento. O pouso correto é scrollTop ≈ headerH (cabeçalho e barra
  // ficam presos e o conteúdo aparece logo abaixo), e não scrollTop = 0.
  registrar(
    'Clique "Todos": volta pro topo (scrollTop ≈ headerH)',
    depoisDeTodos.scrollTop <= (depoisDeTodos.headerH || 0) + 15,
    { scrollTop: depoisDeTodos.scrollTop, headerH: depoisDeTodos.headerH },
  );
  registrar(
    'Clique "Todos": categoria ativa volta a ser Todos',
    depoisDeTodos.activeLabels.length === 1 && /Todos/.test(depoisDeTodos.activeLabels[0]),
    depoisDeTodos.activeLabels,
  );

  // Etapa 4: rolagem manual, em passos, conferindo SEMPRE que há exatamente 1 ativo.
  await pagina.evaluate(() => document.getElementById('root').scrollTo({ top: 0 }));
  await pagina.waitForTimeout(300);
  const amostras = [];
  const rolagemMaxima = estadoInicial.scrollHeight - estadoInicial.clientHeight;
  const TOTAL_DE_PASSOS = 12;
  let houveMaisDeUmAtivo = false;
  let ultimoRotuloAtivo = null;
  for (let passo = 0; passo <= TOTAL_DE_PASSOS; passo++) {
    const posicaoAlvo = Math.round((rolagemMaxima * passo) / TOTAL_DE_PASSOS);
    await pagina.evaluate(
      (y) => document.getElementById('root').scrollTo({ top: y, behavior: 'instant' }),
      posicaoAlvo,
    );
    await pagina.waitForTimeout(250); // deixa o IntersectionObserver assentar
    const leitura = await lerEstadoDaTela(pagina);
    amostras.push({
      scrollTop: leitura.scrollTop,
      activeCount: leitura.activeCount,
      active: leitura.activeLabels,
    });
    if (leitura.activeCount !== 1) {
      houveMaisDeUmAtivo = true;
    }
    ultimoRotuloAtivo = leitura.activeLabels[0];
  }
  registrar(
    'Durante rolagem manual (12 amostras), SEMPRE exatamente 1 categoria ativa',
    !houveMaisDeUmAtivo,
    amostras,
  );

  // Etapa 5: no fim da página, fica ativa a categoria que REALMENTE está fixa no topo,
  // e não necessariamente a última do cardápio. Se sobrar espaço (categorias curtas
  // empilhadas no fim, sem conteúdo para rolar cada uma até a linha), a fixa é a primeira
  // delas cujo topo já passou da linha. A conferência usa a MESMA regra do app, e não um
  // valor fixo do tipo "deveria ser a última", para não validar o próprio defeito.
  await pagina.evaluate(() => document.getElementById('root').scrollTo({ top: 999999 }));
  await pagina.waitForTimeout(600);
  const estadoNoFim = await lerEstadoDaTela(pagina);
  const linhaDeReferencia = ALTURA_FIXA_TOTAL;
  // Refaz a varredura "última seção cujo topo já passou da linha". As seções vêm na
  // ordem do DOM, que é a ordem do cardápio.
  let ultimaSecaoQuePassou = null;
  for (const secao of estadoNoFim.sectionTops) {
    if (secao.top - linhaDeReferencia <= 0) {
      ultimaSecaoQuePassou = secao;
    }
  }
  const tituloEsperado = ultimaSecaoQuePassou
    ? await pagina.evaluate(
      (id) => document.querySelector(`#${id} h2`)?.textContent,
      ultimaSecaoQuePassou.id,
    )
    : null;
  registrar(
    `No final da página, a seção realmente fixa no topo ("${tituloEsperado}") fica ativa`,
    tituloEsperado ? removerEstrela(estadoNoFim.activeLabels[0]) === tituloEsperado : true,
    { ativos: estadoNoFim.activeLabels, secoes: estadoNoFim.sectionTops, linha: linhaDeReferencia },
  );

  registrar('Sem erros no console durante todo o fluxo', problemasNoConsole.length === 0, problemasNoConsole);

  await navegador.close();
  return resultado;
}

// Executa o roteiro em três combinações de navegador/tela e imprime o relatório.
(async () => {
  const execucoes = [];
  execucoes.push(await executarRoteiro(chromium, 'Chromium', { width: 390, height: 844 })); // celular
  execucoes.push(await executarRoteiro(chromium, 'Chromium', { width: 1440, height: 900 })); // desktop
  execucoes.push(await executarRoteiro(webkit, 'WebKit (proxy Safari)', { width: 390, height: 844 })); // celular estilo Safari

  let totalAprovadas = 0;
  let totalReprovadas = 0;
  for (const execucao of execucoes) {
    console.log(`\n════════ ${execucao.engine} — ${execucao.viewport.width}x${execucao.viewport.height} ════════`);
    for (const verificacao of execucao.checks) {
      const marca = verificacao.pass ? 'OK  ' : 'FAIL';
      console.log(`[${marca}] ${verificacao.desc}`);
      if (verificacao.pass) {
        totalAprovadas++;
      } else {
        console.log('       detail:', JSON.stringify(verificacao.detail));
        totalReprovadas++;
      }
    }
  }
  console.log(`\n════════ TOTAL: ${totalAprovadas} passaram, ${totalReprovadas} falharam ════════`);
})();
