// Janela do cadastro de fornecedor: a mesma na tela Fornecedores e dentro da conta (`naConta`).
import { useState } from "react";
import CampoDocumentoFiscal from "../../CampoDocumentoFiscal.jsx";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS, CampoTexto, PrimeButton, PrimeModal } from "../../Prime.jsx";
import { confirmar } from "../../../lib/confirmar.js";
import { validarDocumentoFiscal } from "../../../lib/emitenteFiscalService.js";
import { letrasDoTexto, motivoDaRecusa } from "../../../lib/financeiro.js";
import { fornecedorParecido } from "../../../lib/fornecedores.js";
import { ativarFornecedor, salvarFornecedor } from "../../../lib/fornecedoresApi.js";
import { mascaraDocumentoFiscal, mascaraTelefone } from "../../../lib/masks.js";

const CAMPOS = ["nome", "documento", "telefone", "email", "contato", "observacao"];
const FALHA = "Não foi possível salvar o fornecedor. Tente de novo.";
const DICA = "mt-1 text-[12px] text-[var(--pp-text-muted)]";

/**
 * `fornecedor`: o cadastro a editar; sem ele, é novo. `lista`: os já carregados, para avisar de nome parecido.
 * `onPronto(fornecedor, mensagem)`: gravou ou, na conta, escolheu um que já existe. `onAbrir(fornecedor)`: abrir outro cadastro.
 */
export default function FornecedorForm({ lojaId, fornecedor = null, nomeInicial = "", lista = [], naConta = false, onPronto, onAbrir, onFechar }) {
  const inicial = (c) => (fornecedor ? fornecedor[c] || "" : c === "nome" ? nomeInicial : "");
  const [f, setF] = useState(() => Object.fromEntries(CAMPOS.map((c) => [c, inicial(c)])));
  const [erro, setErro] = useState("");
  const [pergunta, setPergunta] = useState(null); // { texto, acoes: [[rotulo, ao clicar]] }, no lugar dos botões
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo, valor) => { setF((c) => ({ ...c, [campo]: valor })); setErro(""); setPergunta(null); };
  const mudou = CAMPOS.some((c) => f[c] !== inicial(c));

  async function gravar(fazer) {
    setSalvando(true); setErro("");
    try { await fazer(); } catch (e) { setPergunta(null); setErro(motivoDaRecusa(e, FALHA)); }
    setSalvando(false);
  }
  const completa = (o) => !!f.documento && !o.documento;

  // O fornecedor já está cadastrado: nada foi gravado, e a pessoa decide.
  function jaExiste(o) {
    if (!o.ativo) return setPergunta({ texto: `"${o.nome}" já está cadastrado, mas inativo.`, acoes: [["Reativar", () => gravar(async () => {
      const r = await ativarFornecedor(lojaId, o.id, true, o.atualizadoEm);
      if (completa(r)) jaExiste(r); else onPronto(r, "Fornecedor reativado.");
    })]] });
    if (completa(o)) return setPergunta({
      texto: `"${o.nome}" já está cadastrado, sem CNPJ ou CPF. Quer completar o cadastro com ${mascaraDocumentoFiscal(f.documento)}? Se for outro fornecedor, volte e use um nome diferente.`,
      acoes: [["Voltar", () => setPergunta(null)], ["Completar cadastro", () => gravar(async () => onPronto(await salvarFornecedor(lojaId, o.id, { documento: f.documento, completar: true }, o.atualizadoEm), "Cadastro completado."))]],
    });
    return setPergunta({ texto: `"${o.nome}" já está cadastrado.`, acoes: [naConta ? ["Usar este", () => onPronto(o, "")] : ["Abrir cadastro", () => onAbrir(o)]] });
  }

  const cadastrar = () => gravar(async () => {
    const r = await salvarFornecedor(lojaId, fornecedor?.id ?? null, f, fornecedor?.atualizadoEm ?? null);
    if (r.jaExistia) jaExiste(r); else onPronto(r, "Fornecedor salvo.");
  });
  function salvar() {
    if (letrasDoTexto(f.nome) < 2) return setErro("Escreva o nome, com pelo menos 2 letras.");
    if (f.documento && !validarDocumentoFiscal(f.documento).valido) return setErro("CNPJ ou CPF inválido. Confira ou deixe vazio.");
    const parecido = fornecedor ? null : fornecedorParecido(lista, f.nome);
    if (parecido) return setPergunta({ texto: `Há fornecedor com nome parecido: "${parecido.nome}". É o mesmo?`, acoes: [["É o mesmo", () => jaExiste(parecido)], ["Cadastrar outro", cadastrar]] });
    return cadastrar();
  }

  async function mudarSituacao() {
    const ativo = !fornecedor.ativo;
    const resposta = await confirmar({
      titulo: ativo ? "Reativar fornecedor" : "Inativar fornecedor", confirmar: ativo ? "Reativar" : "Inativar", desistir: "Voltar", perigo: !ativo,
      mensagem: ativo ? `"${fornecedor.nome}" volta a aparecer ao lançar contas.` : `"${fornecedor.nome}" deixa de aparecer nas contas novas. As contas já lançadas continuam com ele, e as que se repetem também.`,
    });
    if (resposta === null) return;
    await gravar(async () => onPronto(await ativarFornecedor(lojaId, fornecedor.id, ativo, fornecedor.atualizadoEm), ativo ? "Fornecedor reativado." : "Fornecedor inativado."));
  }

  return (
    <PrimeModal titulo={fornecedor ? "Editar fornecedor" : "Novo fornecedor"} onFechar={() => { if (!salvando) onFechar(); }}
      footer={pergunta ? (
        <div role="alert" data-testid="fornecedor-pergunta" className="flex w-full flex-wrap items-center justify-end gap-2">
          <p className="w-full break-words rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.10)] px-3 py-2 text-[13px] font-semibold text-[#012E46]">{pergunta.texto}</p>
          {pergunta.acoes.map(([rotulo, aoClicar], i) => <PrimeButton key={rotulo} variante={i < pergunta.acoes.length - 1 ? "ghost" : "blue"} disabled={salvando} onClick={aoClicar}>{rotulo}</PrimeButton>)}
        </div>
      ) : (<>
        {erro && <p role="alert" className="w-full break-words rounded-xl border border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.08)] px-3 py-2 text-[13px] font-semibold text-[var(--pp-danger-text)]">{erro}</p>}
        <PrimeButton variante="ghost" onClick={onFechar} disabled={salvando}>{naConta ? "Voltar" : "Cancelar"}</PrimeButton>
        <PrimeButton onClick={salvar} carregando={salvando}>{salvando ? "Salvando…" : naConta ? "Salvar e usar" : "Salvar fornecedor"}</PrimeButton>
      </>)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <CampoTexto rotulo="Nome *" autoFocus value={f.nome} maxLength={120} onChange={(e) => mudar("nome", e.target.value)} />
          <p className={DICA}>Como você conhece a empresa ou a pessoa.</p>
        </div>
        <div className="sm:col-span-2">
          <CampoDocumentoFiscal id="fornecedor-documento" label="CNPJ ou CPF" value={f.documento} onChange={(v) => mudar("documento", v)} className={CAMPO_INPUT_CLS} labelClassName={CAMPO_LABEL_CLS} mostrarValido={false} />
          <p className={DICA}>Opcional. Evita cadastro repetido.</p>
        </div>
        <CampoTexto rotulo="Telefone" inputMode="tel" autoComplete="off" value={f.telefone} maxLength={20} onChange={(e) => mudar("telefone", mascaraTelefone(e.target.value))} />
        <CampoTexto rotulo="E-mail" type="email" autoComplete="off" value={f.email} maxLength={120} onChange={(e) => mudar("email", e.target.value)} />
        <CampoTexto className="sm:col-span-2" rotulo="Contato" value={f.contato} maxLength={80} placeholder="Ex.: nome do vendedor" onChange={(e) => mudar("contato", e.target.value)} />
        <CampoTexto className="sm:col-span-2" rotulo="Observação" value={f.observacao} maxLength={500} placeholder="Ex.: entrega às terças" onChange={(e) => mudar("observacao", e.target.value)} />
        {fornecedor && (
          <div className="sm:col-span-2">
            <PrimeButton variante={fornecedor.ativo ? "danger" : "ghost"} disabled={salvando || mudou} title={mudou ? "Salve ou cancele as mudanças antes" : undefined} onClick={mudarSituacao}>{fornecedor.ativo ? "Inativar fornecedor" : "Reativar fornecedor"}</PrimeButton>
          </div>
        )}
      </div>
    </PrimeModal>
  );
}
