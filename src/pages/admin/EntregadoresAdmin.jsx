import { Bike } from "lucide-react";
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
        icone={<Bike />}
        titulo="Entregadores"
        descricao="Veja quem está na rua agora, o tempo médio e a quantidade de entregas de cada entregador. O entregador confirma a entrega no celular com o código que o cliente informa."
      />
      <AlertasEntregas lojaId={lojaInfo?.id ?? null} orders={orders} />
      <MapaEntregasAoVivo lojaId={lojaInfo?.id ?? null} />
      <EmRotaAgora orders={orders} />
      <DesempenhoEntregadores orders={orders} />
      <ConfirmarEntregaCodigo />
      <Cartao titulo="Cadastro de entregadores" descricao="Quem aparece para o caixa escolher ao despachar. Ligue cada entregador ao usuário do aplicativo para ele confirmar as entregas no celular.">
        <EntregadoresCadastro lojaId={lojaInfo?.id ?? null} semTitulo usuarios={usuarios} definirAcessos={definirAcessos} />
      </Cartao>
    </div>
  );
}
