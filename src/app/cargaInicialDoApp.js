// Carga inicial e Realtime do app, separados do componente principal.
// O hook roda UMA vez (montagem): lê os dados em paralelo e depois assina o
// tempo real de cada tabela. Tudo que é "opcional" tolera tabela de migration
// pendente sem derrubar as demais.
import { useEffect } from "react";
import {
  fetchProdutos, fetchUsuarios, fetchAcessos, fetchPedidos,
  fetchFormasPagamento, fetchCategorias, fetchLojas, fetchCargos, fetchClientes,
  fetchEmpresasConvenio, fetchDispositivos, fetchComandas, fetchPlanos, fetchAssinaturas,
  fetchPlanoModulos, fetchLiberacoes, fetchPromocoes, fetchGruposOpcoes, fetchOpcoes,
  fetchSetoresCozinha, fetchImpressoras, fetchImpressoesCozinha, fetchCaixas,
  fetchOperadoresCaixa, fetchFidelidadeRegras, fetchFidelidadeRecompensas, fetchFidelidadeTransacoes,
  fetchFiscalIcms, fetchFiscalCfop, fetchFiscalPis, fetchFiscalCofins, fetchFiscalIpi, fetchFiscalCest,
  fetchFiscalLoteLog, fetchCatNcm, fetchCatCest, fetchCatCfop, fetchCatCstIcms, fetchCatCsosn,
  fetchCatCstPis, fetchCatCstCofins, fetchFiscalRegras, fetchFiscalRegraVersoes, fetchLojaFiscalRegras,
  fetchFiscalTemplates, fetchFiscalTemplateRegras, fetchChamados, fetchAuditoria, fetchPesquisas,
  escutarProdutos, escutarUsuarios, escutarAcessos, escutarPedidos,
  escutarFormasPagamento, escutarCategorias, escutarLojas, escutarCargos, escutarClientes,
  escutarEmpresasConvenio, escutarComandas, escutarAssinaturas, escutarLiberacoes, escutarPromocoes,
  escutarGruposOpcoes, escutarOpcoes, escutarFiscalIcms, escutarFiscalCfop, escutarFiscalPis,
  escutarFiscalCofins, escutarFiscalIpi, escutarFiscalCest, escutarFiscalLoteLog, escutarCatNcm,
  escutarCatCest, escutarCatCfop, escutarCatCstIcms, escutarCatCsosn, escutarCatCstPis, escutarCatCstCofins,
  escutarFiscalRegras, escutarFiscalRegraVersoes, escutarLojaFiscalRegras, escutarFiscalTemplates,
  escutarFiscalTemplateRegras, escutarSetoresCozinha, escutarImpressoras, escutarImpressoesCozinha,
  escutarCaixas, escutarOperadoresCaixa, escutarFidelidadeTransacoes, escutarFidelidadeRegras,
  escutarPesquisas, escutarChamados, escutarAuditoria,
  aguardarSessao,
} from "../lib/supabase";
import { usandoSupabaseAuth } from "../lib/authMode";
import { marcarCargaInicial } from "../lib/tempoReal.js";
import { CHAVE_RESTORE_ONCE, CHAVE_SESSAO_ATIVA } from "../lib/appSessaoLogin";
import { ACESSOS_PADRAO, CARGOS_INICIAIS, PEDIDOS_EXEMPLO, PRODUTOS_EXEMPLO, USUARIOS_INICIAIS } from "./dadosIniciais";

const LIMITE_CARGA_PRINCIPAL_MS = 10000;
const LIMITE_ESPERA_COMPLEMENTARES_MS = 8000;

const comLimite = (promessa, ms) => Promise.race([
  promessa,
  new Promise((_, rejeitar) => setTimeout(() => rejeitar(new Error("timeout")), ms)),
]);

// Só confiamos no JWT guardado pelo supabase-js quando a própria aba marcou
// que há sessão ativa (ou restauração única logo após as credenciais).
function abaMarcouSessaoAtiva() {
  try {
    return sessionStorage.getItem(CHAVE_SESSAO_ATIVA) === "1"
      || sessionStorage.getItem(CHAVE_RESTORE_ONCE) === "1";
  } catch {
    return false; // sem acesso ao sessionStorage
  }
}

async function sessaoParaCarga() {
  if (!abaMarcouSessaoAtiva()) return null;
  try { return await aguardarSessao(); } catch { return null; }
}

// Cada leitura complementar falha sozinha, sem impedir as outras.
const lerOpcional = (buscar, aplicar) => Promise.resolve().then(buscar).then(aplicar).catch(() => {});
const lerTodasOpcionais = (pares) => Promise.all(pares.map(([buscar, aplicar]) => lerOpcional(buscar, aplicar)));

function leiturasComplementares(s, lojaAtual) {
  return [
    [fetchFormasPagamento, s.setFormasPagamento],
    [fetchCategorias, s.setCategoriasDb],
    [fetchLojas, s.setLojas],
    [fetchCargos, s.setCargos],
    [fetchClientes, s.setClientes],
    [fetchEmpresasConvenio, s.setEmpresasConvenioGlobal],
    [fetchDispositivos, s.setDispositivos],
    [fetchComandas, (lista) => { s.setComandas(lista); s.setComandasCarregadas(true); }],
    [fetchPlanos, s.setPlanos],
    [fetchAssinaturas, s.setAssinaturas],
    [fetchPlanoModulos, s.setPlanoModulos],
    [fetchLiberacoes, s.setLiberacoes],
    [fetchPromocoes, s.setPromocoes],
    [fetchGruposOpcoes, s.setGruposOpcoes],
    [fetchOpcoes, s.setOpcoes],
    [fetchSetoresCozinha, s.setSetoresCozinha],
    // Sem esta carga a lista de impressoras ficaria vazia até alguém editar uma:
    // o Realtime assume que ela já aconteceu e pula a releitura na 1ª conexão.
    [() => fetchImpressoras(lojaAtual), s.setImpressoras],
    [() => fetchImpressoesCozinha(lojaAtual), s.setImpressoesCozinha],
    [() => fetchCaixas(null), s.setCaixas],
    [() => fetchOperadoresCaixa(null), s.setOperadoresCaixa],
    [fetchFidelidadeRegras, s.setFidRegras],
    [fetchFidelidadeRecompensas, s.setFidRecompensas],
    [() => fetchFidelidadeTransacoes(null), s.setFidTransacoes],
  ];
}

// Telas de baixo tráfego (fiscal, chamados, auditoria, satisfação): chegam em
// segundo plano, sem segurar a primeira tela.
function leiturasAdiaveis(s) {
  return [
    [fetchFiscalIcms, s.setFiscalIcms],
    [fetchFiscalCfop, s.setFiscalCfop],
    [fetchFiscalPis, s.setFiscalPis],
    [fetchFiscalCofins, s.setFiscalCofins],
    [fetchFiscalIpi, s.setFiscalIpi],
    [fetchFiscalCest, s.setFiscalCest],
    [fetchFiscalLoteLog, s.setFiscalLoteLog],
    [fetchCatNcm, s.setCatNcm],
    [fetchCatCest, s.setCatCest],
    [fetchCatCfop, s.setCatCfop],
    [fetchCatCstIcms, s.setCatCstIcms],
    [fetchCatCsosn, s.setCatCsosn],
    [fetchCatCstPis, s.setCatCstPis],
    [fetchCatCstCofins, s.setCatCstCofins],
    [fetchFiscalRegras, s.setFiscalRegras],
    [fetchFiscalRegraVersoes, s.setFiscalRegraVersoes],
    [fetchLojaFiscalRegras, s.setLojaFiscalRegras],
    [fetchFiscalTemplates, s.setFiscalTemplates],
    [fetchFiscalTemplateRegras, s.setFiscalTemplateRegras],
    [() => fetchChamados(null), s.setChamados],
    [() => fetchAuditoria(null), s.setAuditoria],
    [fetchPesquisas, s.setPesquisas],
  ];
}

// [assinar, aplicar, ...extras]: assinatura tolerante (sem Realtime ou
// migration pendente, a carga inicial já trouxe os dados). Mesas e cupons
// não entram: ficam em efeitos próprios, pois dependem da loja em foco.
function assinaturasTolerantes(s, lojaAtual) {
  return [
    [escutarFormasPagamento, s.setFormasPagamento],
    [escutarCategorias, s.setCategoriasDb],
    [escutarLojas, s.setLojas],
    [escutarCargos, s.setCargos],
    [escutarClientes, s.setClientes],
    [escutarEmpresasConvenio, s.setEmpresasConvenioGlobal],
    [escutarComandas, s.setComandas],
    [escutarAssinaturas, s.setAssinaturas],
    [escutarLiberacoes, s.setLiberacoes],
    [escutarPromocoes, s.setPromocoes],
    [escutarGruposOpcoes, s.setGruposOpcoes],
    [escutarOpcoes, s.setOpcoes],
    [escutarFiscalIcms, s.setFiscalIcms],
    [escutarFiscalCfop, s.setFiscalCfop],
    [escutarFiscalPis, s.setFiscalPis],
    [escutarFiscalCofins, s.setFiscalCofins],
    [escutarFiscalIpi, s.setFiscalIpi],
    [escutarFiscalCest, s.setFiscalCest],
    [escutarFiscalLoteLog, s.setFiscalLoteLog],
    [escutarCatNcm, s.setCatNcm],
    [escutarCatCest, s.setCatCest],
    [escutarCatCfop, s.setCatCfop],
    [escutarCatCstIcms, s.setCatCstIcms],
    [escutarCatCsosn, s.setCatCsosn],
    [escutarCatCstPis, s.setCatCstPis],
    [escutarCatCstCofins, s.setCatCstCofins],
    [escutarFiscalRegras, s.setFiscalRegras],
    [escutarFiscalRegraVersoes, s.setFiscalRegraVersoes],
    [escutarLojaFiscalRegras, s.setLojaFiscalRegras],
    [escutarFiscalTemplates, s.setFiscalTemplates],
    [escutarFiscalTemplateRegras, s.setFiscalTemplateRegras],
    [escutarSetoresCozinha, s.setSetoresCozinha],
    [escutarImpressoras, s.setImpressoras, lojaAtual],
    [escutarImpressoesCozinha, s.setImpressoesCozinha, lojaAtual],
    [escutarCaixas, s.setCaixas],
    [escutarOperadoresCaixa, s.setOperadoresCaixa],
    [escutarFidelidadeTransacoes, s.setFidTransacoes],
    [escutarFidelidadeRegras, s.setFidRegras],
    [escutarPesquisas, s.setPesquisas],
    [escutarChamados, s.setChamados],
    [escutarAuditoria, s.setAuditoria],
  ];
}

function usarDadosDeExemplo(s) {
  s.setProducts(PRODUTOS_EXEMPLO);
  s.setUsers(USUARIOS_INICIAIS);
  s.setAccesses(ACESSOS_PADRAO);
  s.setOrders(PEDIDOS_EXEMPLO);
  s.setCargos(CARGOS_INICIAIS);
  s.setErroBackend(true);
  s.setLoading(false);
  s.setDbReady(false);
}

/**
 * @param {object} setters  todos os setters de estado que a carga preenche
 * @param {{ lojaAtual: () => any, aoMudarAcessosRemoto: Function, aoMudarConexao: Function }} contexto
 *   `lojaAtual` é função porque a loja só existe depois deste hook na ordem do componente.
 */
export function useCargaInicialDoApp(setters, { lojaAtual, aoMudarAcessosRemoto, aoMudarConexao }) {
  useEffect(() => {
    const s = setters;
    s.setLoading(true);
    let assinaturas = [];
    // Se o unmount ocorrer com o bootstrap em voo, a assinatura de acessos
    // não pode nascer depois do cleanup (ficaria sem quem a removesse).
    let desmontado = false;

    async function carregar() {
      try {
        // Sem sessão real da aba isso NÃO é falha de backend: as tabelas
        // administrativas exigem JWT (RLS) e a tela de login aparece normal.
        if (usandoSupabaseAuth() && !(await sessaoParaCarga())) {
          s.setLoading(false);
          s.setErroBackend(false);
          return;
        }
        const loja = lojaAtual();
        const [prods, usrs, accs, ords] = await comLimite(Promise.all([
          fetchProdutos(), fetchUsuarios(), fetchAcessos(), fetchPedidos(),
        ]), LIMITE_CARGA_PRINCIPAL_MS);
        s.setProducts(prods);
        s.setUsers(usrs);
        s.setAccesses(accs);
        s.setOrders(ords);

        const complementares = lerTodasOpcionais(leiturasComplementares(s, loja));
        const adiaveis = lerTodasOpcionais(leiturasAdiaveis(s));
        // Uma busca travada não segura a abertura: segue após o limite e aplica quando chegar.
        await Promise.race([complementares, new Promise((seguir) => setTimeout(seguir, LIMITE_ESPERA_COMPLEMENTARES_MS))]);
        s.setLoading(false);
        s.setDbReady(true);
        void adiaveis; // já é tolerante; só não entra na corrida acima

        // A partir daqui os dados chegam em tempo real, sem reler o que acabou de ser carregado.
        marcarCargaInicial();
        assinaturas = [
          escutarProdutos(s.setProducts),
          escutarUsuarios(s.setUsers),
          desmontado ? null : escutarAcessos(aoMudarAcessosRemoto),
          escutarPedidos(s.setOrders, (status) => aoMudarConexao(status !== "TIMED_OUT" && status !== "CHANNEL_ERROR" && status !== "CLOSED")),
        ];
        for (const [assinar, aplicar, ...extras] of assinaturasTolerantes(s, loja)) {
          try { assinaturas.push(assinar(aplicar, ...extras)); } catch { /* sem Realtime / migration pendente */ }
        }
      } catch (erro) {
        console.warn("Supabase indisponível — usando fallback local:", erro.message);
        usarDadosDeExemplo(s);
      }
    }

    void carregar();
    return () => {
      desmontado = true;
      assinaturas.forEach((cancelar) => cancelar && cancelar());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carga única, na montagem
  }, []);
}
