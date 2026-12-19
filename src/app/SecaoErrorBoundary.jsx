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
      <div className="rounded-[2rem] border border-red-400/25 bg-red-500/[0.06] p-8 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-2xl">⚠️</div>
        <h2 className="page-title text-lg font-semibold text-white">Não foi possível abrir esta tela</h2>
        <p className="mt-2 text-sm text-slate-300">Ocorreu um erro ao carregar esta seção. Tente novamente; se persistir, avise o suporte.</p>
        <p className="mt-2 break-words text-xs text-red-300/80">{String(erro?.message || erro)}</p>
        <button onClick={this.tentarNovamente} className="mt-4 rounded-2xl bg-gold-400 px-5 py-2.5 text-sm font-semibold text-blue-950 hover:bg-gold-300">Tentar novamente</button>
      </div>
    );
  }
}
