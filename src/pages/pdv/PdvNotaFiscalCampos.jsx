// E8 parte 3: "CPF/CNPJ na nota" e NF-e para empresa, no confirmar fechamento.

// Pacotes externos
import { useEffect, useRef, useState } from "react";

// Bibliotecas, hooks e componentes compartilhados
import { buscarEnderecoPorCep } from "../../lib/fiscal/cep";
import { destinatarioDaConsulta, faltasDoDestinatario } from "../../lib/fiscal/destinatario";
import { tipoDaNota } from "../../lib/fiscal/emissaoPdv";
import {
  completarComEnderecoDoPedido,
  enderecoEmLinha,
} from "../../lib/enderecoEntrega";
import {
  normalizarEntregaNfce,
  problemaMarketplace,
  temTerceiro,
} from "../../lib/fiscal/entregaNfce";
import { consultarCnpj, consultarInscricaoEstadual } from "../../lib/cnpjLookup";
import {
  validarDocumentoFiscal,
  normalizarDocumentoFiscal,
} from "../../lib/emitenteFiscalService";
import { Tecla } from "../../components/caixa/ui.jsx";
import CampoDocumentoFiscal from "../../components/CampoDocumentoFiscal";
import DadosDestinatario, { ResumoDestinatario } from "./DadosDestinatario.jsx";
import { CLASSE_CAMPO as campo, CLASSE_ROTULO as rotulo } from "./estiloNota";

const TIPOS = [
  { id: "balcao", rotulo: "Venda Balcão", ajuda: "A venda fecha sem nota fiscal. Ela fica em Fiscal › Venda Balcão para emitir a NFC-e ou a NF-e depois. A lei exige documento fiscal na venda: confirme com o contador antes de deixar sem emitir." },
  { id: "nfce", rotulo: "NFC-e", ajuda: "Cupom fiscal do consumidor: sai e imprime ao fechar." },
  { id: "nfe", rotulo: "NF-e", ajuda: "Nota para empresa (CNPJ e endereço). O DANFE abre pelo botão Imprimir nota fiscal." },
];

/** Os três botões de escolha. `tipos` limita quais aparecem; `bloqueados` diz por que um tipo está desligado na loja. */
export function SeletorTipoNota({ selecionado, onSelecionar, tipos = ["balcao", "nfce", "nfe"], bloqueados = {}, ajudas = {}, atalhos = {} }) {
  const lista = TIPOS.filter((t) => tipos.includes(t.id)).map((t) => ({ ...t, ajuda: ajudas[t.id] || t.ajuda }));
  const atual = lista.find((t) => t.id === selecionado);
  const desligados = lista.filter((t) => bloqueados[t.id]);
  return (
    <div data-testid="seletor-tipo-nota">
      <div role="radiogroup" aria-label="Tipo de venda" className={`grid gap-2 ${lista.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
        {lista.map((t) => {
          const ativo = t.id === selecionado;
          return (
            <button key={t.id} type="button" role="radio" aria-checked={ativo} disabled={!!bloqueados[t.id]} onClick={() => onSelecionar(t.id)} data-testid={`tipo-${t.id}`} aria-keyshortcuts={atalhos[t.id]}
              className={`min-h-12 rounded-xl border px-2 py-1.5 text-sm font-semibold leading-tight transition disabled:cursor-not-allowed disabled:opacity-45 ${ativo ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[#012E46]"}`}>
              {t.rotulo}
              {atalhos[t.id] && <Tecla clara={ativo} className="ml-1.5 hidden sm:inline">{atalhos[t.id]}</Tecla>}
            </button>
          );
        })}
      </div>
      {atual && <p className="mt-1.5 text-xs text-[var(--pp-text-muted)]" data-testid="ajuda-tipo-nota">{atual.ajuda}</p>}
      {desligados.length > 0 && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">{desligados.map((t) => bloqueados[t.id]).join(" ")}</p>}
    </div>
  );
}

export default function PdvNotaFiscalCampos({ valor, onChange, nfceDisponivel = true, nfeDisponivel = false, entregaDisponivel = false, pedidoDeEntrega = false, pedidoComEndereco = null, entregaConfig = null, permiteBalcao = true, ajudas = undefined, atalhos = undefined }) {
  const tipo = tipoDaNota(valor, { nfceDisponivel, nfeDisponivel });
  const cfgEntrega = normalizarEntregaNfce(entregaConfig);
  const marketplaces = cfgEntrega.marketplaces.filter((m) => !problemaMarketplace(m));
  const [cnpjEstado, setCnpjEstado] = useState({ buscando: false, erro: "", aviso: "" });
  // Campos abertos só quando é preciso digitar: dado que veio completo da consulta aparece como resumo.
  const [aberto, setAberto] = useState(() => !!valor.nome && faltasDoDestinatario(valor).length > 0);
  const ultimo = useRef(valor); // a consulta demora: a resposta entra sobre o que está na tela AGORA, não sobre o que estava no clique
  useEffect(() => { ultimo.current = valor; }, [valor]);
  const vivo = useRef(true); // venda fechada no meio da consulta: a resposta não pode cair na venda seguinte
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const consultado = useRef({ documento: "", ie: "" });
  const mudar = (campos) => {
    const novo = { ...ultimo.current, ...(typeof campos === "function" ? campos(ultimo.current) : campos) };
    ultimo.current = novo;
    onChange(novo);
  };
  const nfce = tipo === "nfce";
  const nfe = tipo === "nfe";
  const entrega = entregaDisponivel && nfce && !!valor.entrega;
  const docNorm = normalizarDocumentoFiscal(valor.documento);

  const ehCnpjValido = (d) => { const v = d ? validarDocumentoFiscal(d) : null; return !!v?.valido && v.tipo === "cnpj"; };

  function escolher(t) {
    mudar({ balcao: t === "balcao", nfe: t === "nfe", ...(t === "nfce" ? {} : { entrega: false }) });
    if (t === "nfe" && !valor.nome && ehCnpjValido(docNorm)) buscarCnpjDados(docNorm);
  }

  // CNPJ completo na NF-e: a consulta sai sozinha, uma vez por CNPJ. O botão fica para tentar de novo.
  function digitarDocumento(documento) {
    mudar({ documento });
    const d = normalizarDocumentoFiscal(documento);
    if (nfe && ehCnpjValido(d) && d !== consultado.current.documento) buscarCnpjDados(d);
  }

  // Cadastro pelo CNPJ (Receita Federal via BrasilAPI, mesma fonte de Parâmetros › Dados da Empresa).
  async function buscarCnpjDados(documento) {
    const anterior = consultado.current;
    consultado.current = { documento, ie: "" };
    setCnpjEstado({ buscando: true, erro: "", aviso: "" });
    const mudouOuSaiu = () => !vivo.current || normalizarDocumentoFiscal(ultimo.current.documento) !== documento;
    const r = await consultarCnpj(documento);
    if (mudouOuSaiu()) return;
    if (!r.ok) { setCnpjEstado({ buscando: false, erro: `${r.motivo} Preencha os dados abaixo.`, aviso: "" }); setAberto(true); return; }
    const irregular = r.dados.situacao.descricao && !r.dados.situacao.ativa;
    // IE ativa no estado e não informada = rejeição 232.
    const consulta = irregular ? { ok: false } : await consultarInscricaoEstadual(documento, r.dados.campos.uf);
    // A Receita não divulga a rua do MEI: vem do CEP, e sobra só o número para digitar.
    const { cep, logradouro } = r.dados.campos;
    const endereco = cep && !logradouro ? await buscarEnderecoPorCep(cep) : null;
    const ruaPeloCep = endereco?.ok ? Object.fromEntries(Object.entries(endereco.ender).filter(([, v]) => v)) : {};
    if (mudouOuSaiu()) return;
    // A IE escrita à mão é mantida só para o mesmo CNPJ; a que veio de outra consulta sai junto com a empresa anterior.
    const naTela = String(ultimo.current.ie || "").trim();
    const ieDigitada = naTela && naTela !== anterior.ie && (!anterior.documento || anterior.documento === documento) ? naTela : "";
    consultado.current = { documento, ie: consulta.ie || "" };
    setCnpjEstado({
      buscando: false, erro: "",
      aviso: irregular
        ? `Situação cadastral na Receita: ${r.dados.situacao.descricao}. A SEFAZ não autoriza nota para CNPJ que não está ativo.`
        : !consulta.ok && !ieDigitada ? "Não foi possível consultar a Inscrição Estadual. Pergunte ao cliente: se a empresa tiver, a nota sem ela é rejeitada."
          : consulta.ok && consulta.ie && ieDigitada && ieDigitada.replace(/\D/g, "") !== consulta.ie ? `Confira a Inscrição Estadual: a consulta pública mostra ${consulta.ie}.` : "",
    });
    const dados = { ...destinatarioDaConsulta(r.dados, { ie: consulta.ie, ieDigitada }), ...ruaPeloCep };
    mudar(dados);
    setAberto(irregular || !consulta.ok || faltasDoDestinatario(dados).length > 0);
  }

  const larguraDoDocumento = nfe ? "flex-1" : undefined;

  return (
    <fieldset className="mt-4 rounded-xl border border-[var(--pp-border)] p-3">
      <legend className="px-1 text-xs font-semibold text-[var(--pp-text)]">Nota fiscal</legend>
      <SeletorTipoNota selecionado={tipo} onSelecionar={escolher} ajudas={ajudas} atalhos={atalhos} tipos={permiteBalcao ? ["balcao", "nfce", "nfe"] : ["nfce", "nfe"]}
        bloqueados={{ ...(nfceDisponivel ? {} : { nfce: "NFC-e desligada para esta empresa." }), ...(nfeDisponivel ? {} : { nfe: "NF-e desligada para esta empresa." }) }} />
      {tipo !== "balcao" && (
        <div className="mt-2">
          <label className="block">
            <span className={rotulo}>{nfe ? "CNPJ da empresa (obrigatório)" : entrega ? "CPF/CNPJ do cliente (obrigatório na entrega)" : "CPF/CNPJ na nota (opcional)"}</span>
            <div className={nfe ? "flex gap-2" : undefined}>
              <div className={larguraDoDocumento}>
                <CampoDocumentoFiscal
                  mostrarValido={false}
                  testId="campo-documento-nota"
                  value={valor.documento}
                  onChange={digitarDocumento}
                  placeholder={nfe ? "00.000.000/0000-00" : undefined}
                  className={campo}
                />
              </div>
              {nfe && (
                <button type="button" onClick={() => buscarCnpjDados(docNorm)} disabled={cnpjEstado.buscando || !ehCnpjValido(docNorm)} className="min-h-11 shrink-0 whitespace-nowrap rounded-xl bg-[#012E46] px-3 text-sm font-semibold text-white disabled:opacity-60">
                  {cnpjEstado.buscando ? "Buscando…" : "Buscar CNPJ"}
                </button>
              )}
            </div>
          </label>
          {nfe && <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Digite o CNPJ: o nome, o endereço e a Inscrição Estadual são preenchidos sozinhos.</p>}
          {cnpjEstado.erro && <p role="status" className="mt-1 text-xs font-semibold text-[var(--pp-danger)]">{cnpjEstado.erro}</p>}
          {cnpjEstado.aviso && <p role="status" className="mt-1 text-xs font-semibold text-[#8A5200]">{cnpjEstado.aviso}</p>}
        </div>
      )}
      {entregaDisponivel && nfce && (
        <label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--pp-text-body)]">
          <input checked={!!valor.entrega} type="checkbox" onChange={(evento) => mudar(evento.target.checked ? completarComEnderecoDoPedido({ ...valor, entrega: true }, pedidoComEndereco) : { entrega: false })} className="h-5 w-5" />
          Entrega a domicílio (a nota leva o endereço)
        </label>
      )}
      {pedidoDeEntrega && entregaDisponivel && nfce && !valor.entrega && (
        <p role="status" className="text-xs font-semibold text-[var(--pp-laranja)]">Pedido de entrega: marque a opção acima para a nota levar o endereço do cliente.</p>
      )}
      {entregaDisponivel && nfce && !valor.entrega && pedidoComEndereco && (
        <p className="text-xs text-[var(--pp-text-body)]">Endereço informado no pedido: <b>{enderecoEmLinha(pedidoComEndereco.endereco)}</b>. Ao marcar, os campos já vêm preenchidos.</p>
      )}
      {entrega && <p className="text-xs text-[var(--pp-text-muted)]">Avise o cliente: o CPF/CNPJ e o endereço são pedidos para a nota fiscal da entrega.</p>}
      {entrega && (temTerceiro(cfgEntrega) || marketplaces.length > 0) && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {temTerceiro(cfgEntrega) && (
            <label className="block"><span className={rotulo}>Quem entrega</span>
              <select className={campo} value={valor.quemEntrega || (cfgEntrega.modFrete === "0" ? "terceiro" : "propria")} onChange={(evento) => mudar({ quemEntrega: evento.target.value })}>
                <option value="propria">A própria loja</option>
                <option value="terceiro">{cfgEntrega.terceiro.nome}</option>
              </select>
            </label>
          )}
          {marketplaces.length > 0 && (
            <label className="block"><span className={rotulo}>Origem da venda</span>
              <select className={campo} value={valor.intermediador || ""} onChange={(evento) => mudar({ intermediador: evento.target.value })}>
                <option value="">Venda direta da loja</option>
                {marketplaces.map((m) => <option key={m.cnpj} value={m.cnpj}>{m.nome}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {nfe && !aberto && !cnpjEstado.buscando && (valor.nome
        ? <ResumoDestinatario valor={valor} onAlterar={() => setAberto(true)} />
        : <button type="button" onClick={() => setAberto(true)} className="mt-1 min-h-11 text-sm font-semibold text-[#012E46] underline">Preencher à mão</button>)}
      {(entrega || (nfe && aberto)) && <DadosDestinatario valor={valor} onChange={mudar} nfe={nfe} />}
    </fieldset>
  );
}
