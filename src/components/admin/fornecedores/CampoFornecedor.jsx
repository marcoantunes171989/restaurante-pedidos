// Escolha do fornecedor na conta, com busca e cadastro rápido. A lista abre no lugar, sem cobrir nem ser cortada pela janela.
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS } from "../../Prime.jsx";
import { buscarFornecedores, mesmoNome, nomeComSituacao } from "../../../lib/fornecedores.js";
import FornecedorForm from "./FornecedorForm.jsx";

const MOSTRADOS = 30;
const OPCAO = "pp-controle-livre block min-h-11 w-full whitespace-normal px-4 [overflow-wrap:anywhere] py-2.5 text-left text-sm hover:bg-[rgba(1,46,70,0.06)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#012E46]";

/** `obrigatorio`: a empresa exige (migration 414); sai a opção "Sem fornecedor". `valor`: número do fornecedor ou nulo. `onCadastro(fornecedor)`: cadastrou, completou ou reativou por aqui. */
export default function CampoFornecedor({ lojaId, lista, valor, obrigatorio = false, onMudar, onCadastro }) {
  const id = useId();
  const caixa = useRef(null);
  const botao = useRef(null);
  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState("");
  const [novo, setNovo] = useState(null); // nome digitado, na janela do cadastro rápido
  const escolhido = lista.find((f) => f.id === valor);
  const achados = buscarFornecedores(lista.filter((f) => f.ativo), termo);
  const digitado = termo.replace(/\s+/g, " ").trim();
  const oferece = digitado.length >= 2 && !lista.some((f) => mesmoNome(f.nome, digitado) && f.ativo);

  useEffect(() => {
    if (!aberto || novo !== null) return undefined;
    const fora = (e) => { if (!caixa.current?.contains(e.target)) setAberto(false); };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberto, novo]);

  const fechar = () => { setAberto(false); setTermo(""); setTimeout(() => botao.current?.focus(), 0); };
  const escolher = (fornecedorId) => { onMudar(fornecedorId); fechar(); };
  // Saiu com Tab: fecha sem puxar o foco de volta. Sem destino (clique, troca de janela), quem decide é o clique fora.
  const aoSair = (e) => { if (novo === null && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) { setAberto(false); setTermo(""); } };
  function noTeclado(e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(); return; }
    if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); if (achados.length === 1) escolher(achados[0].id); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const itens = [...caixa.current.querySelectorAll("input, [data-opcao]")];
    itens[Math.min(itens.length - 1, Math.max(0, itens.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  }

  return (
    <div ref={caixa}>
      <label htmlFor={id} className={CAMPO_LABEL_CLS}>Fornecedor{obrigatorio ? " *" : ""}</label>
      {!aberto ? (
        <button ref={botao} id={id} type="button" aria-haspopup="true" aria-expanded="false" data-testid="fornecedor-campo" onClick={() => setAberto(true)}
          className={`pp-controle-livre ${CAMPO_INPUT_CLS} flex min-h-11 items-center justify-between gap-2 text-left focus-visible:border-[#012E46]`}>
          <span className={`min-w-0 [overflow-wrap:anywhere] ${escolhido ? "" : "text-[var(--pp-text-muted)]"}`}>{escolhido ? nomeComSituacao(escolhido) : obrigatorio ? "Escolha o fornecedor" : "Sem fornecedor"}</span>
          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      ) : (
        <div onKeyDown={noTeclado} onBlur={aoSair}>
          <input id={id} autoFocus autoComplete="off" value={termo} maxLength={120} onChange={(e) => setTermo(e.target.value)} placeholder="Buscar fornecedor" data-testid="fornecedor-busca" className={CAMPO_INPUT_CLS} />
          <p role="status" className="sr-only">{achados.length === 0 ? "Nenhum fornecedor encontrado." : achados.length === 1 ? "1 fornecedor." : `${achados.length} fornecedores.`}</p>
          <div role="group" aria-label="Fornecedores" className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-[var(--pp-border)] bg-white [&>*+*]:border-t [&>*+*]:border-[var(--pp-border)]">
            {achados.slice(0, MOSTRADOS).map((f) => <button key={f.id} type="button" data-opcao aria-pressed={f.id === valor} onClick={() => escolher(f.id)} className={`${OPCAO} font-semibold text-[var(--pp-text)]`}>{f.nome}</button>)}
            {achados.length > MOSTRADOS && <p className="px-4 py-2 text-[12px] text-[var(--pp-text-muted)]">Há mais {achados.length - MOSTRADOS}. Digite para encontrar.</p>}
            {oferece && <button type="button" data-opcao onClick={() => setNovo(digitado)} className={`${OPCAO} font-semibold text-[#012E46]`}>Cadastrar "{digitado}"</button>}
            {!obrigatorio && <button type="button" data-opcao aria-pressed={valor == null} onClick={() => escolher(null)} className={`${OPCAO} text-[var(--pp-text-muted)]`}>Sem fornecedor</button>}
          </div>
        </div>
      )}
      <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{obrigatorio ? "Para quem o dinheiro vai. Não achou? Digite o nome e cadastre." : "Opcional. Aluguel, salário e imposto podem ficar sem."}</p>
      {novo !== null && (
        <FornecedorForm naConta lojaId={lojaId} lista={lista} nomeInicial={novo} onFechar={() => setNovo(null)}
          onPronto={(f) => { onCadastro(f); setNovo(null); escolher(f.id); }} />
      )}
    </div>
  );
}
