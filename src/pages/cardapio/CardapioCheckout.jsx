import { useRef, useState } from "react";
import { formatCurrency } from "../../App";
import EntradaReais from "../../components/EntradaReais.jsx";
import { numeroDeTexto, textoDoNumero } from "../../lib/valorEmReais.js";
import { useScrollLock } from "../../lib/scrollLock";
import { resumoDoItem } from "../../lib/resumoDoItem";
import { CxCabecalhoInterno } from "../../components/cardapio/CxBase.jsx";
import EnderecoEntregaCampos from "../../components/EnderecoEntregaCampos.jsx";
import {
  CkIconCheck, CkIconMoto, CkIconLoja, CkIconGarfo, CkIconPix, CkIconCartao, CkIconDinheiro, CkIconPresente,
  CkIconPin, CkIconPessoa, CkIconEditar, CkIconMesa, CkIconRelogio, CkIconSpinner, CkIconCadeado,
} from "../../components/cardapio/CkIcons.jsx";
import "../../styles/cardapio-premium.css";

const ICONES_ENTREGA = Object.fromEntries([["local", CkIconGarfo], ["retirada", CkIconLoja], ["entrega", CkIconMoto]]);
const ICONES_PAGTO = Object.fromEntries([["pix", CkIconPix], ["cartao", CkIconCartao], ["dinheiro", CkIconDinheiro]]);

// Uma forma de receber o pedido (local, retirada ou entrega), no grupo de opções do passo "como".
function OpcaoDeEntrega({ opcao, marcada, onEscolher }) {
  const Icone = ICONES_ENTREGA[opcao.id] || CkIconLoja;
  return (
    <button type="button" role="radio" aria-checked={marcada} className={`cx-opt ${marcada ? "cx-on" : ""}`} onClick={() => onEscolher(opcao.id)}>
      <span className={`cx-rd ${marcada ? "cx-s" : ""}`} />
      <span className="cx-ck-ico"><Icone width={22} height={22} /></span>
      <span className="cx-opt-txt"><b>{opcao.label}</b>{opcao.desc && <span className="cx-ck-opt-desc">{opcao.desc}</span>}</span>
    </button>
  );
}

function Etapas({ passos, atual }) {
  return (
    <ol className="cx-etapas" aria-label="Etapas do pedido">
      {passos.map((p, i) => (
        <li key={p.id} className={i < atual ? "cx-feita" : i === atual ? "cx-atual" : ""} aria-current={i === atual ? "step" : undefined}>
          <span className="cx-etapa-num">{i < atual ? <CkIconCheck width={13} height={13} strokeWidth={3} /> : i + 1}</span>
          <span className="cx-etapa-nome">{p.rotulo}</span>
          {i < passos.length - 1 && <span className="cx-etapa-linha" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

// ════════════════════════════════════════════════════════════
//  Fechamento do pedido no visual "Premium".
//  Link de entrega/retirada: Entrega → Seus dados → Pagamento.
//  Mesa (QR): Sua mesa → Confirmação (o pagamento é no caixa).
//  Só apresentação: os dados, as validações (`validarPasso`) e o envio
//  (`onEnviar`) continuam no CardapioPublico.
// ════════════════════════════════════════════════════════════
export default function CardapioCheckout({
  loja, modoExterno, onSair, onEditarItens, validarPasso, onErro,
  // Entrega
  aceitaExterno = true, opcoesEntrega = [], tipoPedido, onTipoPedido, recebimentoJaEscolhido = false, pedeEndereco = false, endereco, onEndereco, enderecoResumo = "", salvarEndereco = false, onSalvarEndereco,
  // Mesa (QR)
  mesaConfirmada = false, mesa = "", onMesa, comandaFixa = false, comanda = "", onComanda,
  // Dados
  telefone = "", onTelefone, cliente = "", onCliente, observacao = "", onObservacao,
  saldoPontos = 0, saldoReais = 0, pontosGanhar = 0,
  // Pagamento e resumo
  formasPagto = [], formaPagto, onFormaPagto, exigePagamento = false, momentoPagto = "",
  trocoResposta = "", onTrocoResposta, trocoValor = "", onTrocoValor, trocoParaNum = 0,
  cart, subtotal, economia = 0, taxaServico = 0, rotuloTaxaServico = "Taxa de serviço", taxaEntrega = 0, total,
  minimo = 0, minimoFalta = 0, bloqueado = false, podeEnviar, enviando = false, onEnviar, viaWhatsapp = false,
}) {
  useScrollLock();
  const passos = modoExterno
    ? [{ id: "entrega", rotulo: "Entrega" }, { id: "dados", rotulo: "Seus dados" }, { id: "pagamento", rotulo: "Pagamento" }]
    : [{ id: "mesa", rotulo: "Sua mesa" }, { id: "confirmar", rotulo: "Confirmação" }];
  // Quem já escolheu retirada ou consumo no topo do cardápio não responde de novo
  // (a etapa continua ali para trocar). Entrega com endereço sempre passa por ela.
  const [idx, setIdx] = useState(() => (modoExterno && recebimentoJaEscolhido && !pedeEndereco && !validarPasso?.("entrega") ? 1 : 0));
  const [campoComErro, setCampoComErro] = useState(null); // { campo: "nome" | "telefone", texto }
  const nomeRef = useRef(null);
  const telefoneRef = useRef(null);
  const passo = passos[idx].id;
  const ultimo = idx === passos.length - 1;

  const voltar = () => (idx === 0 ? onSair() : setIdx(idx - 1));
  function continuar() {
    const erro = validarPasso?.(passo);
    if (erro && passo === "dados") {
      // O aviso fica no próprio campo, que já recebe o cursor.
      const campo = cliente.trim() ? "telefone" : "nome";
      setCampoComErro({ campo, texto: erro });
      (campo === "nome" ? nomeRef : telefoneRef).current?.focus();
      return;
    }
    if (erro) { onErro?.(erro); return; }
    setCampoComErro(null);
    setIdx(idx + 1);
  }
  const opcaoSel = opcoesEntrega.find((o) => o.id === tipoPedido);

  const erroDe = (campo) => (campoComErro?.campo === campo ? campoComErro.texto : "");
  const camposContato = (opcional) => (
    <>
      <label className="cx-lbl">{opcional ? "Seu nome (opcional)" : "Seu nome"}
        <input ref={nomeRef} className="cx-in" autoComplete="name" value={cliente} aria-invalid={erroDe("nome") ? true : undefined}
          onChange={(e) => { setCampoComErro(null); onCliente(e.target.value); }} placeholder="Ex.: Ana Souza" />
        {erroDe("nome") && <span className="cx-ck-erro" role="alert">{erroDe("nome")}</span>}
      </label>
      <label className="cx-lbl">Celular (WhatsApp)
        <input ref={telefoneRef} className="cx-in" type="tel" inputMode="numeric" autoComplete="tel" value={telefone} aria-invalid={erroDe("telefone") ? true : undefined}
          onChange={(e) => { setCampoComErro(null); onTelefone(e.target.value); }} placeholder="(11) 98765-4321" maxLength={16} />
        {erroDe("telefone") && <span className="cx-ck-erro" role="alert">{erroDe("telefone")}</span>}
        <span className="cx-ck-ajuda">{opcional ? "Opcional. Informe para somar pontos." : "Usamos para avisar sobre o pedido e somar seus pontos."}</span>
      </label>
    </>
  );

  const resumo = (
    <section className="cx-card cx-ck-bloco">
      <div className="cx-row">
        <h2 className="cx-display cx-h2 cx-h2--menor">Resumo</h2>
        <button type="button" className="cx-ck-link" onClick={onEditarItens}>Editar itens</button>
      </div>
      {cart.map((i) => {
        const det = resumoDoItem(i, "");
        return (
          <div key={i._uid} className="cx-ck-item">
            <span className="cx-ck-item-qtd">{i.quantity}x</span>
            <div className="cx-ck-item-info"><p>{i.name}</p>{det && <p className="cx-ck-item-det">{det}</p>}</div>
            <span className="cx-ck-item-preco">{formatCurrency(i.price * i.quantity)}</span>
          </div>
        );
      })}
      <div className="cx-ck-fio" />
      <div className="cx-totais">
        <div><span>Subtotal</span><span>{formatCurrency(subtotal + economia)}</span></div>
        {economia > 0 && <div><span>Desconto</span><span>-{formatCurrency(economia)}</span></div>}
        {taxaServico > 0 && <div><span>{rotuloTaxaServico}</span><span>{formatCurrency(taxaServico)}</span></div>}
        {taxaEntrega > 0 && <div><span>Taxa de entrega</span><span>{formatCurrency(taxaEntrega)}</span></div>}
        <div className="cx-total"><span>Total</span><span>{formatCurrency(total)}</span></div>
      </div>
    </section>
  );

  return (
    <div className="cx cx-tela cx-tela--sobre">
      <CxCabecalhoInterno loja={loja.nome} titulo="Finalizar pedido" onVoltar={voltar} />
      <Etapas passos={passos} atual={idx} />
      <div className="cx-tela-rolo">
        <div className="cx-corpo cx-corpo--ck">
          {bloqueado && (
            <div className="cx-aviso cx-aviso--bloco" role="status">
              <CkIconCadeado width={22} height={22} style={{ flexShrink: 0 }} />
              <div><b>Fechado no momento</b>Os pedidos ficam indisponíveis fora do horário de atendimento.</div>
            </div>
          )}

          {passo === "entrega" && (
            <>
              <section className="cx-ck-sec">
                <h2 className="cx-display cx-h2">Como deseja receber?</h2>
                {!aceitaExterno ? (
                  <p className="cx-ck-alerta">Esta empresa não está aceitando pedidos pelo cardápio no momento.</p>
                ) : opcoesEntrega.length === 0 ? (
                  <p className="cx-ck-alerta">Nenhuma forma de pedido disponível no momento.</p>
                ) : (
                  <div role="radiogroup" aria-label="Como deseja receber o pedido" className="cx-ck-sec">
                    {opcoesEntrega.map((o) => (
                      <OpcaoDeEntrega key={o.id} opcao={o} marcada={tipoPedido === o.id} onEscolher={onTipoPedido} />
                    ))}
                  </div>
                )}
              </section>
              {pedeEndereco && <EnderecoEntregaCampos valor={endereco} onChange={onEndereco} salvar={salvarEndereco} onSalvar={onSalvarEndereco} />}
            </>
          )}

          {passo === "dados" && (
            <>
              <section className="cx-card cx-ck-bloco">
                <h2 className="cx-display cx-h2">{tipoPedido === "entrega" ? "Quem vai receber?" : "Quem está pedindo?"}</h2>
                {camposContato(false)}
              </section>
              <section className="cx-card cx-ck-bloco">
                <h2 className="cx-display cx-h2">Alguma orientação?</h2>
                <label className="cx-lbl">Observação do pedido (opcional)
                  <textarea className="cx-in" value={observacao} onChange={(e) => onObservacao(e.target.value.slice(0, 500))} maxLength={500} placeholder={tipoPedido === "entrega" ? "Ex.: interfone quebrado, ligar ao chegar" : "Ex.: mandar guardanapos"} />
                </label>
              </section>
              {saldoPontos > 0 && (
                <div className="cx-card cx-cart-pontos">
                  <CkIconPresente width={20} height={20} style={{ flexShrink: 0 }} />
                  <p>Seu saldo: <b>{saldoPontos.toLocaleString("pt-BR")} pontos</b>{saldoReais > 0 ? ` (≈ ${formatCurrency(saldoReais)})` : ""}.</p>
                </div>
              )}
            </>
          )}

          {passo === "mesa" && (
            <>
              <section className="cx-card cx-ck-bloco">
                <h2 className="cx-display cx-h2">Confirme sua mesa</h2>
                {mesaConfirmada ? (
                  <div className="cx-ck-mesa">
                    <span className="cx-ck-ico"><CkIconMesa width={22} height={22} /></span>
                    <p><span className="cx-cap">SUA MESA</span><b>Mesa Nº {mesa}</b></p>
                    <span className="cx-selo"><CkIconCheck width={12} height={12} style={{ marginRight: 4 }} /> Confirmada</span>
                  </div>
                ) : (
                  <label className="cx-lbl">Mesa
                    <input className="cx-in" type="tel" inputMode="numeric" value={mesa} onChange={(e) => onMesa(e.target.value)} placeholder="Nº" />
                  </label>
                )}
                {!comandaFixa && (
                  <label className="cx-lbl">Comanda
                    <input className="cx-in cx-in--codigo" value={comanda} onChange={(e) => onComanda(e.target.value)} placeholder={`Ex.: ${loja.prefixo}-000001`}
                      autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done" name="comanda" />
                    <span className="cx-ck-ajuda">Escaneie o QR Code da mesa ou digite a comanda.</span>
                  </label>
                )}
              </section>
              <section className="cx-card cx-ck-bloco">
                <h2 className="cx-display cx-h2">Quer somar pontos?</h2>
                {camposContato(true)}
              </section>
              {pontosGanhar > 0 && (
                <div className="cx-card cx-cart-pontos">
                  <CkIconPresente width={20} height={20} style={{ flexShrink: 0 }} />
                  <p>Informe seu celular e ganhe <b>{pontosGanhar.toLocaleString("pt-BR")} pontos</b> nesta compra.</p>
                </div>
              )}
            </>
          )}

          {passo === "pagamento" && (
            <>
              {exigePagamento ? (
                <section className="cx-ck-sec cx-ck-sec--pg">
                  <h2 className="cx-display cx-h2">Forma de pagamento</h2>
                  <p className="cx-ck-ajuda cx-ck-ajuda--maior">Você paga {momentoPagto.toLowerCase()}.</p>
                  <div role="radiogroup" aria-label="Forma de pagamento" className="cx-ck-formas">
                    {formasPagto.map((f) => {
                      const Icone = ICONES_PAGTO[f.id] || CkIconCartao;
                      const sel = formaPagto === f.id;
                      return (
                        <button key={f.id} type="button" role="radio" aria-checked={sel} className={`cx-opt cx-ck-forma ${sel ? "cx-on" : ""}`} onClick={() => onFormaPagto(f.id)}>
                          <span className="cx-ck-ico"><Icone width={22} height={22} /></span><b>{f.label}</b>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <div className="cx-card cx-ck-info">
                  <span className="cx-ck-ico"><CkIconRelogio width={22} height={22} /></span>
                  <p><b>Pagamento após o consumo</b>Seu pedido é enviado agora. A forma de pagamento é escolhida no fechamento da conta.</p>
                </div>
              )}

              {exigePagamento && formaPagto === "dinheiro" && (
                <section className="cx-card cx-ck-bloco cx-ck-bloco--troco">
                  <h2 className="cx-display cx-h2 cx-h2--menor">Precisa de troco?</h2>
                  <div role="radiogroup" aria-label="Precisa de troco?" className="cx-ck-formas">
                    {[["sim", "Sim"], ["nao", "Não"]].map(([id, l]) => (
                      <button key={id} type="button" role="radio" aria-checked={trocoResposta === id} className={`cx-opt cx-ck-simnao ${trocoResposta === id ? "cx-on" : ""}`} onClick={() => onTrocoResposta(id)}>{l}</button>
                    ))}
                  </div>
                  {trocoResposta === "sim" && (
                    <>
                      <label className="cx-lbl">Troco para quanto?
                        <EntradaReais className="cx-in" type="text" valor={numeroDeTexto(trocoValor)} aoMudar={(v) => onTrocoValor(textoDoNumero(v))} placeholder={formatCurrency(total)} />
                      </label>
                      {trocoParaNum > 0 && trocoParaNum < total && <p className="cx-ck-erro">O valor deve ser de pelo menos {formatCurrency(total)} (total do pedido).</p>}
                      {trocoParaNum >= total && trocoParaNum > 0 && <p className="cx-ck-ok">Seu troco será de {formatCurrency(trocoParaNum - total)}.</p>}
                    </>
                  )}
                </section>
              )}

              {resumo}

              <section className="cx-card cx-ck-bloco cx-ck-bloco--recap">
                <div className="cx-ck-recap">
                  <CkIconPin width={20} height={20} />
                  <div className="cx-ck-recap-txt"><p>{pedeEndereco && enderecoResumo ? enderecoResumo : opcaoSel?.label}</p>{pedeEndereco && enderecoResumo && <p className="cx-ck-item-det">{opcaoSel?.label}</p>}</div>
                  <button type="button" className="cx-ck-editar" aria-label={pedeEndereco ? "Alterar endereço" : "Alterar forma de recebimento"} onClick={() => setIdx(0)}><CkIconEditar width={18} height={18} /></button>
                </div>
                <div className="cx-ck-recap">
                  <CkIconPessoa width={20} height={20} />
                  <div className="cx-ck-recap-txt"><p>{[cliente, telefone].filter(Boolean).join(" · ")}</p></div>
                  <button type="button" className="cx-ck-editar" aria-label="Alterar seus dados" onClick={() => setIdx(1)}><CkIconEditar width={18} height={18} /></button>
                </div>
              </section>
            </>
          )}

          {passo === "confirmar" && (
            <>
              <div className="cx-card cx-ck-info">
                <span className="cx-ck-ico"><CkIconRelogio width={22} height={22} /></span>
                <p><b>Pagamento no caixa</b>Seu pedido é enviado agora para a cozinha. A conta é fechada no caixa.</p>
              </div>
              {resumo}
            </>
          )}
        </div>
      </div>

      <div className="cx-rodape">
        {minimo > 0 && minimoFalta > 0 && <p className="cx-nota cx-nota--alerta">Pedido mínimo de {formatCurrency(minimo)} — faltam {formatCurrency(minimoFalta)}.</p>}
        {!ultimo ? (
          <>
            {idx === 0 && <div className="cx-row cx-ck-total"><span>Total</span><b>{formatCurrency(total)}</b></div>}
            <button type="button" className="cx-cta" onClick={continuar}>Continuar</button>
          </>
        ) : (
          <>
            <button type="button" className="cx-cta cx-cta--valor" disabled={!podeEnviar || enviando} onClick={onEnviar}>
              <span className="cx-pm-cta-txt">{enviando && <CkIconSpinner />}{enviando ? "Enviando…" : bloqueado ? "Pedido indisponível" : viaWhatsapp ? "Confirmar no WhatsApp" : "Confirmar pedido"}</span>
              <span className="cx-cta-valor">{formatCurrency(total)}</span>
            </button>
            <p className="cx-nota cx-nota--mini">{viaWhatsapp ? "Ao confirmar, o pedido é registrado e o WhatsApp abre para continuar o atendimento." : "Ao confirmar, o pedido é enviado direto para a cozinha."}</p>
          </>
        )}
      </div>
    </div>
  );
}
