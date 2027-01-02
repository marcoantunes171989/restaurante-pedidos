import { PrimeButton } from "../components/Prime";
import { TriangleAlert } from "lucide-react";
import React from "react";

// Limite de erro por seção: um crash em uma tela do admin mostra um aviso contido
// (com a mensagem do erro) em vez de derrubar o app inteiro (tela preta).
export class SecaoErrorBoundary extends React.Component {
  state = { erro: null };

  static getDerivedStateFromError(erro) {
    return { erro };
  }

  componentDidCatch(erro, info) {
    console.error("Erro ao renderizar a seção do admin:", erro, info);
  }

  tentarNovamente = () => this.setState({ erro: null });

  render() {
    const { erro } = this.state;
    if (!erro) return this.props.children;
    return (
      <div className="rounded-xl border border-[rgba(220,38,38,0.3)] bg-white p-8 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-[rgba(220,38,38,0.08)] text-[var(--pp-danger-text)]"><TriangleAlert className="h-7 w-7" aria-hidden="true" /></div>
        <h2 className="page-title text-lg font-semibold text-[var(--pp-text)]">Não foi possível abrir esta tela</h2>
        <p className="mt-2 text-sm text-[var(--pp-text-body)]">Ocorreu um erro ao carregar esta seção. Tente novamente; se persistir, avise o suporte.</p>
        <p className="mt-2 break-words text-xs text-[var(--pp-danger)]">{String(erro?.message || erro)}</p>
        <PrimeButton onClick={this.tentarNovamente} className="mt-4">Tentar novamente</PrimeButton>
      </div>
    );
  }
}
