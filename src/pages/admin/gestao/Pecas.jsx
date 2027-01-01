// Peças das telas de Gestão, por cima das de Operação.
import "./gestao.css";
import { useState } from "react";
import ConfirmModal from "../../../components/ConfirmModal.jsx";
import EntradaReais from "../../../components/EntradaReais.jsx";
import { fallbackImage } from "../../../lib/fallbackImage.js";
import { semFoto } from "../../../lib/listaProdutos.js";
import { Aviso } from "../whatsapp/Pagina.jsx";

/** Miniatura do produto; sem foto, a inicial do nome. */
export function Foto({ produto }) {
  const [falhou, setFalhou] = useState(false);
  if (falhou || semFoto(produto, fallbackImage)) return <span className="ge-foto" aria-hidden="true">{(produto.name || "?").trim().replace(/^x-/i, "").charAt(0).toUpperCase()}</span>;
  return <img className="ge-foto" src={produto.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFalhou(true)} />;
}

/** Campo de dinheiro com o rótulo em cima. `valor`: número ou null. */
export const CampoReais = ({ id, rotulo, valor, mudar, ajuda, ...props }) => (
  <div><label htmlFor={id} className="wz-rotulo">{rotulo}</label><EntradaReais id={id} prefixo className="wz-campo pp-controle-livre" valor={valor} aoMudar={mudar} {...props} />{ajuda && <p className="dp-detalhe">{ajuda}</p>}</div>
);

export const AvisoGeral = ({ aviso }) => aviso && <div className="wz-aviso-geral ge-aviso"><Aviso aviso={aviso} /></div>;

/** Exclusão confirmada. `excluir` devolve o texto do erro, ou nada quando deu certo. */
export function Excluir({ titulo, nome, texto = "Esta ação não pode ser desfeita.", confirmar = "Excluir", excluir, fechar }) {
  const [estado, setEstado] = useState({ ocupado: false, erro: "" });
  async function seguir() {
    if (estado.ocupado) return;
    setEstado({ ocupado: true, erro: "" });
    let erro;
    try { erro = await excluir(); } catch { erro = "Não foi possível excluir. Tente de novo."; }
    if (erro) setEstado({ ocupado: false, erro });
    else fechar();
  }
  return (
    <ConfirmModal tema="claro" titulo={titulo} mensagem={<><b>{nome}</b>. {texto}</>} confirmar={confirmar} processando={estado.ocupado} textoProcessando="Excluindo" erro={estado.erro}
      focoInicial escFecha onConfirmar={seguir} onCancelar={() => !estado.ocupado && fechar()} />
  );
}
