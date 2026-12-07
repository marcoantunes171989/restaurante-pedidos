import { Bike } from "lucide-react";
import { PageHeader } from "../../components/Prime";
import EntregadoresCadastro from "../../components/EntregadoresCadastro";
import RelatorioEntregas from "../../components/RelatorioEntregas";

// Tela "Entregadores" do menu lateral (Gestão). O cadastro é o mesmo componente
// usado antes dentro de Cardápio externo → Entrega e retirada.
export default function EntregadoresAdmin({ lojaInfo, usuarios = null, definirAcessos = null }) {
  return (
    <div className="space-y-4">
      <PageHeader
        icone={<Bike />}
        titulo="Entregadores"
        descricao="Cadastre quem faz as entregas e ligue cada um a um usuário do aplicativo. No caixa, ao despachar, você escolhe o entregador; ele confirma a entrega no celular (Operação Mobile → Entregas) com o código que o cliente informa."
      />
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <EntregadoresCadastro lojaId={lojaInfo?.id ?? null} semTitulo usuarios={usuarios} definirAcessos={definirAcessos} />
      </div>
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <RelatorioEntregas lojaId={lojaInfo?.id ?? null} />
      </div>
    </div>
  );
}
