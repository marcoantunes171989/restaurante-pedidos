import { Bike } from "lucide-react";
import { PageHeader } from "../../components/Prime";
import EntregadoresCadastro from "../../components/EntregadoresCadastro";

// Tela "Entregadores" do menu lateral (Gestão). O cadastro é o mesmo componente
// usado antes dentro de Cardápio externo → Entrega e retirada.
export default function EntregadoresAdmin({ lojaInfo }) {
  return (
    <div className="space-y-4">
      <PageHeader
        icone={<Bike />}
        titulo="Entregadores"
        descricao="Cadastre quem faz as entregas. No caixa, ao despachar um pedido de entrega pronto, você escolhe o entregador; o cliente vê o nome, a hora de saída e o código de entrega no acompanhamento."
      />
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <EntregadoresCadastro lojaId={lojaInfo?.id ?? null} semTitulo />
      </div>
    </div>
  );
}
