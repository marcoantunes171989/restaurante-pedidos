import { useEffect, useState } from "react";
import Confirmacao from "./admin/Confirmacao.jsx";
import { registrarExibidor } from "../lib/confirmar.js";

// Janela única das perguntas feitas com confirmar() (lib/confirmar.js). Fica por cima de qualquer tela.
export default function ConfirmacaoGlobal() {
  const [pedido, setPedido] = useState(null);

  useEffect(() => registrarExibidor((opcoes) => new Promise((resolver) => {
    setPedido((anterior) => {
      anterior?.resolver(null);
      return { opcoes, resolver };
    });
  })), []);

  // Como no diálogo do navegador: enquanto a pergunta está aberta, os atalhos da tela por trás não respondem.
  useEffect(() => {
    if (!pedido) return undefined;
    const bloquear = (e) => {
      if (e.key === "Tab") return; // a janela mantém o foco dentro dela
      e.stopImmediatePropagation();
      if (e.key === "Escape") { e.preventDefault(); pedido.resolver(null); setPedido(null); }
    };
    window.addEventListener("keydown", bloquear, true);
    return () => window.removeEventListener("keydown", bloquear, true);
  }, [pedido]);

  if (!pedido) return null;
  const { opcoes, resolver } = pedido;
  return (
    <Confirmacao
      {...opcoes}
      camada="z-[10001]"
      // O botão de confirmar fecha e só depois entrega a resposta: a desistência espera essa vez.
      onFechar={() => { setPedido(null); queueMicrotask(() => resolver(null)); }}
      onConfirmar={(texto, escolha) => resolver(opcoes.escolha ? { texto, escolha } : texto)}
    />
  );
}
