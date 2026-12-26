import { useState } from "react";
import { PP_INP } from "../lib/classesCampoAdmin.js";
import {
  BOTAO_ADICIONAR_BRANCO,
  OPCAO_CATEGORIA_LIVRE,
  OPCAO_CATEGORIA_MARCADA,
  TAG_PETROLEO,
} from "../lib/estilosAdmin.js";

// Campos e janelas pequenas reutilizadas pelos cadastros do painel admin.

// Janela de reautenticação: reaparece quando a senha do admin já não está em
// memória (caso típico: após F5) e vale só para liberar a RPC administrativa
// em andamento. A senha digitada nunca vai para storage (ver obterSenhaAdminAtual).
const CLASSE_REAUTH_FUNDO = "fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4";
const CLASSE_REAUTH_ACOES = "mt-4 flex justify-end gap-2";
const CLASSE_REAUTH_INPUT =
  "mt-3 w-full rounded-xl border border-[var(--pp-border)] px-3 py-2 text-[14px] outline-none focus:border-[#012E46]";

const TextoReauth = () => (
  <>
    <p
      className="text-[15px] font-semibold text-[#012E46]"
    >
      Confirme sua senha
    </p>
    <p
      className="mt-1 text-[13px] text-[var(--pp-text-muted)]"
    >
      Por segurança, essa ação precisa confirmar sua senha de administrador
      novamente nesta sessão.
    </p>
  </>
);

const AcoesReauth = ({ senhaVazia, onCancelar }) => (
  <div className={CLASSE_REAUTH_ACOES}>
    <button
      type="button"
      onClick={onCancelar}
      className="rounded-xl border border-[var(--pp-border)] px-3 py-2 text-[13px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]"
    >
      Cancelar
    </button>
    <button
      type="submit"
      disabled={senhaVazia}
      className="rounded-xl bg-[#F38525] px-3 py-2 text-[13px] font-semibold text-[#012E46] transition hover:bg-[#F38525] disabled:opacity-40"
    >
      Confirmar
    </button>
  </div>
);

const CampoSenhaReauth = ({ valor, aoDigitar }) => (
  <input
    aria-label="Sua senha"
    type="password"
    autoFocus
    value={valor}
    onChange={(evento) => aoDigitar(evento.target.value)}
    placeholder="Sua senha"
    className={CLASSE_REAUTH_INPUT}
  />
);

export function ReautenticarAdminModal({ onConfirmar, onCancelar }) {
  const [senha, setSenha] = useState("");

  function enviar(e) {
    e.preventDefault();
    onConfirmar(senha);
  }

  const formulario = (
    <form onSubmit={enviar} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
      <TextoReauth />
      <CampoSenhaReauth valor={senha} aoDigitar={setSenha} />
      <AcoesReauth senhaVazia={!senha} onCancelar={onCancelar} />
    </form>
  );

  return <div className={CLASSE_REAUTH_FUNDO} role="dialog" aria-modal="true">{formulario}</div>;
}

const CLASSE_REMOVER_TAG =
  "relative flex h-7 w-7 items-center justify-center rounded-full bg-[rgba(1,46,70,0.15)] text-xs text-[#012E46] transition before:absolute before:-inset-2 before:content-[''] hover:bg-[rgba(200,30,74,0.2)] hover:text-[#C81E4A]";

// Campo de tags (ingredientes etc.): aceita vários valores separados por vírgula.
export function TagsInput({ tags, setTags, placeholder = "Adicionar + Enter" }) {
  const [digitado, setDigitado] = useState("");

  function incluirDigitadas() {
    const novas = digitado
      .split(",")
      .map((parte) => parte.trim())
      .filter((parte) => parte && !tags.includes(parte));
    if (novas.length) setTags([...tags, ...novas]);
    setDigitado("");
  }

  function aoTeclar(e) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    incluirDigitadas();
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          aria-label="Adicionar item"
          value={digitado}
          onChange={(e) => setDigitado(e.target.value)}
          onKeyDown={aoTeclar}
          placeholder={placeholder}
          className={`${PP_INP} flex-1`}
        />
        <button type="button" onClick={incluirDigitadas} className={BOTAO_ADICIONAR_BRANCO}>Adicionar</button>
      </div>
      {tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span key={tag} className={TAG_PETROLEO}>
              {tag}
              <button
                type="button"
                aria-label={`Remover ${tag}`}
                onClick={() => setTags(tags.filter((outra) => outra !== tag))}
                className={CLASSE_REMOVER_TAG}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// Migration 068: escolhe a categoria pelo ID real (nunca pelo nome). `categorias`
// recebe objetos { id, nome }; `aoMudar` devolve o objeto inteiro para o
// chamador gravar categoriaId + o nome de exibição.
export function SeletorCategoria({ valorId, aoMudar, categorias }) {
  return (
    <div className="flex flex-wrap gap-2">
      {categorias.map((categoria) => {
        const marcada = valorId === categoria.id;
        const estado = marcada ? OPCAO_CATEGORIA_MARCADA : OPCAO_CATEGORIA_LIVRE;
        return (
          <button
            key={categoria.id}
            type="button"
            onClick={() => aoMudar(categoria)}
            className={`group inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold tracking-tight transition active:scale-95 ${estado}`}
          >
            {marcada && <span className="text-[13px] leading-none">✓</span>}
            {categoria.nome}
          </button>
        );
      })}
    </div>
  );
}
