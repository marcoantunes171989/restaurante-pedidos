import PainelOperacionalDoSetor from "./PainelOperacionalDoSetor";

const CONFIG_COZINHA = {
  chaveBusca: "cozinha",
  titulo: "Cozinha",
  tituloFluxo: "Fluxo da cozinha",
  mensagemAguardandoOutroSetor: "Cozinha pronta · aguardando o outro setor",
  vazioDaLista: "Nenhum pedido para a cozinha.",
  menuAtivo: "cozinha",
};

/** Cozinha (/operacional/cozinha): o painel de setor com os textos da cozinha. */
export default function CentralDaCozinha({ context = "kitchen", ...props }) {
  return <PainelOperacionalDoSetor config={CONFIG_COZINHA} context={context} {...props} />;
}
