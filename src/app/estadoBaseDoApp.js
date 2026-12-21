// Estados-base do app: sessão, aba atual e as coleções lidas do Supabase.
// Todos começam VAZIOS: os dados sempre vêm do banco (ver cargaInicialDoApp).
import { useState } from "react";

export function useEstadoBaseDoApp() {
  const [currentUser, setCurrentUser] = useState(null); // sem sessão até o login
  const [loginForm, setLoginForm] = useState({ usuario: "", password: "" });
  const [users, setUsers] = useState([]);
  const [accesses, setAccesses] = useState([]);
  const [cozinhaBloqueadaPlano, setCozinhaBloqueadaPlano] = useState(false); // plano sem o módulo Cozinha
  // "Filtrar cozinha": setor escolhido na tela de Setores e levado ao painel
  const [cozinhaSetorInicial, setCozinhaSetorInicial] = useState(null);
  const [activeTab, setActiveTab] = useState("tablet"); // aba inicial do app
  const [opmobileTab, setOpmobileTab] = useState("central"); // sub-aba da Operação Mobile (rotas /operacional/*)
  // `productsAll` e `ordersAll` trazem todas as lojas; `products` e `orders`
  // (mais abaixo) já são filtrados pela loja atual.
  const [productsAll, setProducts] = useState([]);
  const [ordersAll, setOrders] = useState([]);
  const [cargos, setCargos] = useState([]); // cargos e permissões
  const [mesas, setMesas] = useState([]); // mesas da loja
  const [formasPagamento, setFormasPagamento] = useState([]); // formas de pagamento da loja
  const [lojas, setLojas] = useState([]); // lojas do estabelecimento
  const [categoriasDb, setCategoriasDb] = useState([]); // categorias do cardápio
  // falha ao carregar (RPC), distinta de "zero mesas" (migration 122)
  const [mesasErro, setMesasErro] = useState("");
  const [clientes, setClientes] = useState([]);
  const [empresasConvenioGlobal, setEmpresasConvenioGlobal] = useState([]); // razão social/CNPJ p/ o comprovante assinado do PDV (258/267)
  const [dispositivos, setDispositivos] = useState([]);
  const [comandas, setComandas] = useState([]); // comandas geradas (registro para validação)
  const [comandasCarregadas, setComandasCarregadas] = useState(false); // a tabela da migration 019 existe?
  const [planos, setPlanos] = useState([]);                // catálogo de planos (migration 037)
  const [assinaturas, setAssinaturas] = useState([]);      // assinatura por empresa
  const [planoModulos, setPlanoModulos] = useState([]);    // vínculo plano × módulo
  const [liberacoes, setLiberacoes] = useState([]);        // ajustes por empresa (migration 326)
  const [promocoes, setPromocoes] = useState([]);          // promoções por empresa (migration 039)
  const [cupons, setCupons] = useState([]); // cupons de desconto por loja (migrations 075/121)
  const [cuponsErro, setCuponsErro] = useState(""); // falha ao carregar (RPC), distinta de "zero cupons"
  const [gruposOpcoes, setGruposOpcoes] = useState([]);    // grupos de adicionais/variações (migration 040)
  const [opcoes, setOpcoes] = useState([]);                // opções dos grupos
  const [fiscalIcms, setFiscalIcms] = useState([]);        // regras de ICMS (migration 081)
  const [fiscalNcm, setFiscalNcm] = useState([]);          // NCMs, cada um vincula uma regra de ICMS (migration 081)
  const [fiscalCfop, setFiscalCfop] = useState([]);        // CFOP (migration 082)
  const [fiscalPis, setFiscalPis] = useState([]);          // PIS (migration 082)
  const [fiscalCofins, setFiscalCofins] = useState([]);    // COFINS (migration 082)
  const [fiscalIpi, setFiscalIpi] = useState([]);          // IPI (migration 082)
  const [fiscalCest, setFiscalCest] = useState([]);        // CEST (migration 082)
  const [fiscalLoteLog, setFiscalLoteLog] = useState([]);  // histórico de atualização em lote (migration 084)
  // Central Fiscal Prime — catálogos GLOBAIS (migration 085, só super admin)
  const [catNcm, setCatNcm] = useState([]);
  const [catCest, setCatCest] = useState([]);
  const [catCfop, setCatCfop] = useState([]);
  const [catCstIcms, setCatCstIcms] = useState([]);
  const [catCsosn, setCatCsosn] = useState([]);
  const [catCstPis, setCatCstPis] = useState([]);
  const [catCstCofins, setCatCstCofins] = useState([]);
  const [fiscalRegras, setFiscalRegras] = useState([]);        // regras fiscais (migration 086)
  const [fiscalRegraVersoes, setFiscalRegraVersoes] = useState([]); // versões das regras
  const [lojaFiscalRegras, setLojaFiscalRegras] = useState([]); // config fiscal importada por loja (migration 087)
  const [fiscalTemplates, setFiscalTemplates] = useState([]);   // templates por segmento (migration 104)
  const [fiscalTemplateRegras, setFiscalTemplateRegras] = useState([]); // vínculos template×regra
  const [setoresCozinha, setSetoresCozinha] = useState([]); // setores de cozinha (migration 041)
  const [impressoesCozinha, setImpressoesCozinha] = useState([]); // fila de impressão por setor (migration 077)
  const [impressoras, setImpressoras] = useState([]); // impressoras cadastradas nos setores (migration 078)
  const [caixas, setCaixas] = useState([]);                // sessões de caixa (migration 042)
  const [operadoresCaixa, setOperadoresCaixa] = useState([]); // operadores do caixa (migration 266)
  const [fidRegras, setFidRegras] = useState([]);          // fidelidade: regras (migration 043)
  const [fidRecompensas, setFidRecompensas] = useState([]); // fidelidade: recompensas
  const [fidTransacoes, setFidTransacoes] = useState([]);  // fidelidade: transações de pontos
  const [pesquisas, setPesquisas] = useState([]);          // pesquisas de satisfação (migration 059)
  const [chamados, setChamados] = useState([]);            // chamados de mesa (migration 044)
  const [auditoria, setAuditoria] = useState([]);          // trilha de auditoria (migration 045)
  return {
    accesses, setAccesses, users, setUsers, currentUser, setCurrentUser, loginForm, setLoginForm, activeTab, setActiveTab, cozinhaSetorInicial, setCozinhaSetorInicial, cozinhaBloqueadaPlano, setCozinhaBloqueadaPlano, opmobileTab, setOpmobileTab, productsAll, setProducts, ordersAll, setOrders, formasPagamento, setFormasPagamento, categoriasDb, setCategoriasDb, lojas, setLojas, cargos, setCargos, mesas, setMesas, mesasErro, setMesasErro, clientes, setClientes, empresasConvenioGlobal, setEmpresasConvenioGlobal, dispositivos, setDispositivos, comandas, setComandas, comandasCarregadas, setComandasCarregadas, planos, setPlanos, assinaturas, setAssinaturas, planoModulos, setPlanoModulos, liberacoes, setLiberacoes, promocoes, setPromocoes, cupons, setCupons, cuponsErro, setCuponsErro, gruposOpcoes, setGruposOpcoes, opcoes, setOpcoes, fiscalIcms, setFiscalIcms, fiscalNcm, setFiscalNcm, fiscalCfop, setFiscalCfop, fiscalPis, setFiscalPis, fiscalCofins, setFiscalCofins, fiscalIpi, setFiscalIpi, fiscalCest, setFiscalCest, fiscalLoteLog, setFiscalLoteLog, catNcm, setCatNcm, catCest, setCatCest, catCfop, setCatCfop, catCstIcms, setCatCstIcms, catCsosn, setCatCsosn, catCstPis, setCatCstPis, catCstCofins, setCatCstCofins, fiscalRegras, setFiscalRegras, fiscalRegraVersoes, setFiscalRegraVersoes, lojaFiscalRegras, setLojaFiscalRegras, fiscalTemplates, setFiscalTemplates, fiscalTemplateRegras, setFiscalTemplateRegras, setoresCozinha, setSetoresCozinha, impressoesCozinha, setImpressoesCozinha, impressoras, setImpressoras, caixas, setCaixas, operadoresCaixa, setOperadoresCaixa, fidRegras, setFidRegras, fidRecompensas, setFidRecompensas, fidTransacoes, setFidTransacoes, pesquisas, setPesquisas, chamados, setChamados, auditoria, setAuditoria,
  };
}
