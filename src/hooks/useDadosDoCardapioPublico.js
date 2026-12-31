import { useEffect, useState } from "react";
import {
  fetchLojaPublica,
  fetchProdutosPublicos,
  fetchCategoriasPublicas,
  fetchGruposOpcoesPublicos,
  fetchOpcoesPublicas,
  fetchPromocoesPublicas,
  escutarLojaPublica,
  escutarPedidos,
  rpcSetoresPublico,
  rpcPedidosComanda,
  rpcPedidosCliente,
} from "../lib/supabase";
import { cardapioViaRpc } from "../lib/authMode";

// Intervalo da consulta de pedidos quando o cardápio usa RPC (RLS estrita).
const INTERVALO_POLLING_PEDIDOS_MS = 4000;
// Menor telefone (com DDD) aceito para buscar os pedidos de um cliente externo.
const DIGITOS_MINIMOS_TELEFONE = 10;

// QR de mesa respeita visivelQr; o link geral respeita visivelExterno
// (migration 034). Loja e ativo já vêm garantidos pela RPC (escopo da
// empresa e só itens ativos), então só a regra de canal é aplicada aqui.
const visiveisNoCanal = (produtos, mesaURL) =>
  (produtos || []).filter((produto) => (mesaURL ? produto.visivelQr !== false : produto.visivelExterno !== false));

// Dados do cardápio público (cliente anônimo): empresa, catálogo e os pedidos
// acompanhados. Concentra a leitura e a atualização ao vivo; a tela só consome.
//
// Parâmetros:
//   prefixo          prefixo da empresa na URL (?e=)
//   mesaURL          número da mesa do QR ("" no link externo)
//   modoExterno      true no link geral de divulgação
//   consultaComanda  true na consulta somente leitura por comanda
//   comanda          comanda escaneada ou informada
//   telefone         telefone digitado pelo cliente (pedidos do canal externo)
export function useDadosDoCardapioPublico({ prefixo, mesaURL, modoExterno, consultaComanda, comanda, telefone }) {
  // undefined = carregando, null = empresa não encontrada.
  const [loja, setLoja] = useState(undefined);
  const [produtos, setProdutos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [promocoes, setPromocoes] = useState([]);
  const [gruposOpcoes, setGruposOpcoes] = useState([]);
  const [opcoes, setOpcoes] = useState([]);
  const [setores, setSetores] = useState([]);
  const [orders, setOrders] = useState([]);
  // true quando a atualização dos pedidos (polling ou realtime) está falhando.
  const [pedidosOffline, setPedidosOffline] = useState(false);
  // A consulta por comanda só assume "sem pedidos" DEPOIS da 1ª resposta, para
  // não mostrar um falso vazio em rede lenta de celular enquanto a busca corre.
  const [pedidosSync, setPedidosSync] = useState(false);

  // Empresa (por prefixo) + catálogo.
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        // Mesas: não usa fetchMesas()/app_listar_mesas. A migration 122 fechou
        // tab_mesas e essa RPC é só para authenticated, e o cardápio público é
        // anônimo. A existência e o status reais da mesa do QR vêm de
        // pub_status_mesa (security definer, migration 067), no efeito de
        // statusMesa da tela, autoridade única do fluxo mesa.
        //
        // Setores: não usa fetchSetoresCozinha()/app_listar_setores_cozinha,
        // que devolve a linha completa (com metadados de impressão) para o
        // admin autenticado. O público usa pub_setores_publico (migration
        // 119), reduzida a id, nome, ordem e ativo, e só pode ser chamada
        // DEPOIS de resolver a loja (precisa do lojaId).
        //
        // Loja, categorias, produtos, grupos de opções, opções e promoções
        // seguem a migration 123: só RPC, escopo da empresa desde a origem
        // (pub_loja_por_prefixo resolve a loja; as demais recebem loja.id e
        // revalidam contra tab_lojas.ativo). Sem SELECT direto nem
        // lerRpcOuSelect: erro de RPC propaga ao catch e nunca vira lista
        // vazia em silêncio. A exceção são as promoções (catch local), conteúdo
        // não crítico: falha nas ofertas não derruba o cardápio inteiro.
        const lojaEncontrada = await fetchLojaPublica(prefixo);
        if (!vivo) return;
        setLoja(lojaEncontrada);
        if (!lojaEncontrada) return;

        const [cats, prods, promos, grupos, ops] = await Promise.all([
          fetchCategoriasPublicas(lojaEncontrada.id),
          fetchProdutosPublicos(lojaEncontrada.id),
          fetchPromocoesPublicas(lojaEncontrada.id).catch(() => []),
          fetchGruposOpcoesPublicos(lojaEncontrada.id),
          fetchOpcoesPublicas(lojaEncontrada.id),
        ]);
        if (!vivo) return;
        setGruposOpcoes(grupos || []);
        setOpcoes(ops || []);
        rpcSetoresPublico(lojaEncontrada.id).then((lista) => {
          if (vivo) setSetores(lista);
        });
        setProdutos(visiveisNoCanal(prods, mesaURL));
        setCategorias(cats || []);
        // loja, ativo e mostrarCardapio também já vêm garantidos por
        // pub_promocoes_publico.
        setPromocoes(promos || []);
      } catch {
        if (vivo) setLoja(null);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [prefixo, mesaURL]);

  // Preços e promoções de agora, lidos de novo antes do envio do pedido. Qualquer
  // falha sobe: quem chama decide usar o que já estava na tela.
  async function recarregarPrecos() {
    const [prods, promos, grupos, ops] = await Promise.all([
      fetchProdutosPublicos(loja.id),
      fetchPromocoesPublicas(loja.id),
      fetchGruposOpcoesPublicos(loja.id),
      fetchOpcoesPublicas(loja.id),
    ]);
    const visiveis = visiveisNoCanal(prods, mesaURL);
    setProdutos(visiveis);
    setPromocoes(promos);
    setGruposOpcoes(grupos);
    setOpcoes(ops);
    return { produtos: visiveis, promocoes: promos, opcoes: ops };
  }

  // Config da empresa ao vivo (modo de uso, horários, pagamento...): se o
  // admin salvar, o cardápio do cliente reflete sem recarregar.
  useEffect(() => {
    if (!prefixo) return;
    let cancelarEscuta;
    try {
      cancelarEscuta = escutarLojaPublica(prefixo, (lojaAtualizada) => {
        if (lojaAtualizada) setLoja(lojaAtualizada);
      });
    } catch {
      /* falha aqui não impede o restante */
    }
    return () => {
      try {
        cancelarEscuta && cancelarEscuta();
      } catch {
        /* a escuta pode já ter sido encerrada */
      }
    };
  }, [prefixo]);

  const idDaLoja = loja?.id;
  // Acompanhamento dos pedidos.
  //  - Modo legado: realtime direto.
  //  - Modo RPC (RLS estrita): polling por RPC security definer, por comanda
  //    (mesa) ou por telefone (externo).
  useEffect(() => {
    if (!idDaLoja) return;

    if (cardapioViaRpc()) {
      let vivo = true;
      const telefoneDigitos = (telefone || "").replace(/\D/g, "");

      const buscarPedidos = async () => {
        try {
          let lista;
          if (consultaComanda) {
            lista = comanda ? await rpcPedidosComanda({ lojaId: idDaLoja, comanda }) : [];
          } else if (modoExterno) {
            lista =
              telefoneDigitos.length >= DIGITOS_MINIMOS_TELEFONE
                ? await rpcPedidosCliente({ lojaId: idDaLoja, telefone: telefoneDigitos })
                : [];
          } else {
            lista = comanda ? await rpcPedidosComanda({ lojaId: idDaLoja, comanda }) : [];
          }
          if (!vivo) return;
          setOrders(lista);
          // A consulta respondeu: conexão OK e 1º carregamento concluído (libera
          // o estado vazio).
          setPedidosOffline(false);
          setPedidosSync(true);
        } catch {
          // Falha de rede ou RLS: mantém os últimos dados válidos e só sinaliza.
          if (vivo) setPedidosOffline(true);
        }
      };

      buscarPedidos();
      const intervalo = setInterval(buscarPedidos, INTERVALO_POLLING_PEDIDOS_MS);
      return () => {
        vivo = false;
        clearInterval(intervalo);
      };
    }

    const cancelarEscuta = escutarPedidos(
      (todos) => {
        setOrders(todos.filter((pedido) => pedido.lojaId === idDaLoja));
        setPedidosOffline(false);
        setPedidosSync(true);
      },
      (status) => setPedidosOffline(status === "TIMED_OUT" || status === "CHANNEL_ERROR" || status === "CLOSED"),
    );
    return () => cancelarEscuta && cancelarEscuta();
  }, [idDaLoja, modoExterno, comanda, telefone, consultaComanda]);

  return {
    loja,
    produtos,
    categorias,
    promocoes,
    gruposOpcoes,
    opcoes,
    setores,
    orders,
    setOrders,
    pedidosOffline,
    pedidosSync,
    recarregarPrecos,
  };
}
