import { PageHeader } from "../../components/Prime";
import { Cartao } from "../../components/graficos/Graficos.jsx";
import EntregadoresCadastro from "../../components/EntregadoresCadastro";
import { ConfirmarEntregaCodigo, DesempenhoEntregadores, EmRotaAgora } from "./entregadores/PainelEntregas.jsx";
import MapaEntregasAoVivo from "./entregadores/MapaEntregasAoVivo.jsx";
import AlertasEntregas from "./entregadores/AlertasEntregas.jsx";

// Tela "Entregadores" do menu lateral (Gestão): o que está na rua agora, o
// desempenho de cada entregador no período, a confirmação com o código e o
// cadastro (o mesmo componente usado em Cardápio externo → Entrega e retirada).
export default function EntregadoresAdmin({ lojaInfo, orders = [], usuarios = null, definirAcessos = null }) {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <PageHeader
        titulo="Entregadores"
        descricao="No cadastro, ligue cada entregador ao usuário do aplicativo. Ao despachar, o pedido vai para o celular dele e o cliente recebe um código de 4 dígitos. O entregador digita esse código para confirmar a entrega (5 tentativas por pedido)."
      />
      <AlertasEntregas lojaId={lojaInfo?.id ?? null} orders={orders} />
      <ConfirmarEntregaCodigo />
      <EmRotaAgora orders={orders} />
      <MapaEntregasAoVivo lojaId={lojaInfo?.id ?? null} />
      <DesempenhoEntregadores orders={orders} />
      <Cartao titulo="Cadastro de entregadores" descricao="Quem aparece para o caixa escolher ao despachar. Ligue cada entregador ao usuário do aplicativo para ele confirmar as entregas no celular.">
        <EntregadoresCadastro lojaId={lojaInfo?.id ?? null} semTitulo usuarios={usuarios} definirAcessos={definirAcessos} />
      </Cartao>
    </div>
  );
}
