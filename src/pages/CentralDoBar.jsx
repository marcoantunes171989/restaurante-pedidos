import PainelOperacionalDoSetor from "./PainelOperacionalDoSetor";

const CONFIG_BAR = {
  chaveBusca: "bar",
  titulo: "Bar",
  tituloFluxo: "Fluxo do bar",
  mensagemAguardandoOutroSetor: "Bar pronto · aguardando o outro setor",
  vazioDaLista: "Nenhum pedido para o bar.",
  menuAtivo: "bar",
};

/** Bar (/operacional/bar): o painel de setor com os textos do bar. */
export default function CentralDoBar({ context = "bar", ...props }) {
  return <PainelOperacionalDoSetor config={CONFIG_BAR} context={context} {...props} />;
}
