/** O resultado da contagem: o que bateu, o que explica a diferença e a conclusão. */
import { useState } from "react";
import { QuebraDoCaixa } from "../../../components/admin/QuebraDeCaixa.jsx";
import { confirmar } from "../../../lib/confirmar.js";
import { imprimirVia } from "../../../lib/quebraDeCaixa.js";
import {
  MOTIVO_MINIMO, buscarResultado, concluirConferencia, mensagemDaTesouraria, motivoValido, parcelasDasVendas, reabrirConferencia, textoDoImpedimento,
} from "../../../lib/tesouraria.js";
import { reais } from "../../../components/painel/valores.js";
import CorrigirFormaModal from "../financeiro/CorrigirFormaModal.jsx";
import { CampoReais } from "../../../components/painel/PecasDeCadastro.jsx";
import { useAosPoucos } from "../../../components/painel/lista.js";
import { Botao, Campo, Escolhas, Linha, Pares, Quadro, Vazio, VerMais } from "../../../components/painel/Pecas.jsx";
import { useConsulta } from "../relatorios/useConsulta.js";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { comSinal, composicaoDoDinheiro, diaEHora, htmlDoComprovante } from "./contas.js";

const SUGESTOES = 3;
const tomDaDiferenca = (v) => (v < 0 ? "te-ruim" : v > 0 ? "te-atencao" : "te-bom");
const nomeDaVenda = (p) => [p.venda.referencia, p.venda.mesa].filter(Boolean).join(", ") || "Venda";

function Comparacao({ resumo, semContagem }) {
  const diferenca = (v, total) => (semContagem ? "—" : v === 0 && !total ? "Bateu" : comSinal(v));
  const celulas = (l, total) => <>
    <td data-rotulo="Contado" className="rs-n rs-forte">{semContagem ? "—" : reais(l.contado)}</td>
    <td data-rotulo="Sistema" className="rs-n">{reais(l.esperado)}</td>
    <td data-rotulo="Operador" className="rs-n">{total ? "" : l.informado == null ? "Não informou" : reais(l.informado)}</td>
    <td data-rotulo="Diferença" className={`rs-n ${semContagem ? "" : tomDaDiferenca(l.diferenca)}`}>{diferenca(l.diferenca, total)}</td>
  </>;
  return (
    <Quadro titulo="Por forma de pagamento" className="te-tabela te-resultado">
      <div className="rs-rolar">
        <table className="rs-tabela">
          <thead><tr><th scope="col">Forma</th>{["Contado", "Sistema", "Operador", "Diferença"].map((t) => <th key={t} scope="col" className="rs-n">{t}</th>)}</tr></thead>
          <tbody>{resumo.linhas.map((l) => <tr key={l.forma} data-testid="tesouraria-linha"><th scope="row">{l.forma}</th>{celulas(l)}</tr>)}</tbody>
          <tfoot><tr><th scope="row">Total</th>{celulas(resumo, true)}</tr></tfoot>
        </table>
      </div>
    </Quadro>
  );
}

function Explicacao({ trocas, semExplicacao, parcelas, podeCorrigir, onCorrigir }) {
  return (
    <Quadro titulo="O que explica a diferença">
      {trocas.map((t) => {
        const iguais = parcelas.filter((p) => p.sugestao === t.para && p.forma === t.de);
        return (
          <div key={`${t.de}-${t.para}`} data-testid="tesouraria-troca">
            {!iguais.length && <div className="te-caixa te-destaque"><p><b>{reais(t.valor)} faltam em {t.de} e sobram em {t.para}</b>Pode haver venda lançada na forma errada, mas nenhuma tem exatamente esse valor. Veja as vendas do caixa.</p></div>}
            {iguais.slice(0, SUGESTOES).map((p) => (
              <div key={p.chave} className="te-caixa te-destaque">
                <p><b>{nomeDaVenda(p)}, {reais(p.valor)}</b>Está em {t.de}, mas o valor sobrou em {t.para}. {iguais.length > 1 ? "Há mais de uma venda com esse valor: confira antes de trocar." : "Pode ter sido lançada na forma errada."}</p>
                {podeCorrigir && <Botao onClick={() => onCorrigir(p)}>Passar para {t.para}</Botao>}
              </div>
            ))}
          </div>
        );
      })}
      {semExplicacao.map((r) => (
        <div key={r.forma} className="te-caixa" data-testid="tesouraria-sem-explicacao">
          <p><b>{reais(Math.abs(r.valor))} {r.valor < 0 ? "a menos" : "a mais"} em {r.forma}, sem explicação</b>{/dinheiro/i.test(r.forma) ? "Confira o troco e as sangrias antes de concluir." : "Confira os comprovantes antes de concluir."}</p>
        </div>
      ))}
    </Quadro>
  );
}

function VendasDoCaixa({ parcelas, podeCorrigir, permite, onCorrigir }) {
  const [forma, setForma] = useState("");
  const formas = [...new Set(parcelas.map((p) => p.forma))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const [naTela, rodape] = useAosPoucos(parcelas.filter((p) => !forma || p.forma === forma), forma, 10);
  return (
    <Quadro titulo="Vendas do caixa" apoio={plural(parcelas.length, ["pagamento", "pagamentos"])}>
      {!permite && <p className="wz-aviso">Para corrigir uma venda lançada na forma errada, ligue “Permitir corrigir a forma de pagamento?” em Parâmetros do caixa.</p>}
      {formas.length > 1 && <Escolhas rotulo="Forma de pagamento" opcoes={[["", "Todas"], ...formas.map((f) => [f, f])]} valor={forma} mudar={setForma} />}
      {!parcelas.length && <Vazio>Nenhuma venda ligada a este caixa.</Vazio>}
      <ul className="op-linhas" aria-label="Vendas do caixa">
        {naTela.map((p) => (
          <Linha key={p.chave} data-testid="tesouraria-venda" className={`op-linha${p.sugestao ? " te-sugestao" : ""}`} titulo={p.forma} situacao={nomeDaVenda(p)} valor={reais(p.valor)}
            texto={p.sugestao && `Tem o valor que falta: pode ter sido ${p.sugestao}.`}
            extra={[diaEHora(p.venda.quando), p.venda.parcelas.length > 1 && `parte de ${reais(p.venda.total)}`, p.venda.comNota && "com nota fiscal", textoDoImpedimento(p.motivo)].filter(Boolean).join(", ")}>
            {podeCorrigir && !p.motivo && <Botao variante="ghost" aria-label={`Corrigir a forma: ${p.forma}, ${reais(p.valor)}, ${nomeDaVenda(p)}`} onClick={() => onCorrigir(p)}>Corrigir</Botao>}
          </Linha>
        ))}
      </ul>
      <VerMais {...rodape} />
    </Quadro>
  );
}

const trechoDaContagem = (contado) => Object.entries(contado).filter(([, v]) => v > 0).map(([f, v]) => `${f} ${reais(v)}`).join(", ") || "Tudo zero";

export const LinhaDaCorrecao = ({ k }) => (
  <Linha data-testid="correcao" titulo={`${k.de} passou para ${k.para}`} valor={reais(k.valor)} texto={k.motivo} extra={[diaEHora(k.quando), k.por, k.referencia, k.mesa, k.comNota && "venda com nota fiscal"].filter(Boolean).join(", ")} />
);

/** `analise`: { resumo, trocas, semExplicacao }, calculada por quem abre a tela, que também usa no título. */
export default function Resultado({ resultado: r, analise, onResultado, supabase, caixa, abertura, nomeLoja, lerMovimentos, formasPagamento, onMudou, onVoltar }) {
  const { resumo, trocas, semExplicacao } = analise;
  const conferido = r.situacao === "conferido";
  const semContagem = !r.contagens; // conferido antes da 401
  const linhaDoDinheiro = resumo.linhas.find((l) => /dinheiro/i.test(l.forma));
  const podeCorrigir = r.permiteCorrigir && !conferido;
  const [corrigindo, setCorrigindo] = useState(null);
  const [verVendas, setVerVendas] = useState(false);
  const [fundo, setFundo] = useState(r.proximoFundo ?? abertura ?? null);
  const [motivo, setMotivo] = useState("");
  const [aviso, setAviso] = useState(null);
  const [gravando, setGravando] = useState(false);
  const { dados: movimentos } = useConsulta(() => lerMovimentos(r.caixaId), `${r.caixaId}|${r.correcoes.length}`);
  const composicao = composicaoDoDinheiro({ abertura, movimentos, esperado: linhaDoDinheiro?.esperado ?? 0 });
  const parcelas = parcelasDasVendas(r.vendas, trocas);
  const cofre = linhaDoDinheiro?.contado == null ? null : (Math.round(linhaDoDinheiro.contado * 100) - Math.round((fundo || 0) * 100)) / 100;

  async function fazer(acao, depois) {
    if (gravando) return;
    setGravando(true); setAviso(null);
    try { await depois(await acao()); } catch (e) { setAviso({ tipo: "erro", texto: mensagemDaTesouraria(e) }); }
    setGravando(false);
  }
  const concluir = () => fazer(() => concluirConferencia(supabase, { caixaId: r.caixaId, contagem: r.contagens, proximoFundo: fundo, justificativa: motivo.trim() }), (novo) => { onResultado(novo); setAviso({ tipo: "ok", texto: "Conferência concluída." }); onMudou(); });
  async function reabrir() {
    const porque = await confirmar({
      titulo: "Reabrir a conferência", confirmar: "Reabrir", desistir: "Voltar", perigo: false,
      mensagem: "O caixa volta para a lista a conferir. As contagens e as correções continuam no histórico.",
      campo: { rotulo: `Motivo (pelo menos ${MOTIVO_MINIMO} letras)`, obrigatorio: true, valido: motivoValido },
    });
    if (porque === null) return;
    await fazer(() => reabrirConferencia(supabase, { caixaId: r.caixaId, motivo: porque }), () => { onMudou(); onVoltar(); });
  }
  function imprimir() {
    if (!imprimirVia(htmlDoComprovante({ resultado: r, caixa, loja: nomeLoja }))) setAviso({ tipo: "erro", texto: "O navegador bloqueou a janela de impressão. Libere os pop-ups para este site." });
  }

  return (
    <>
    {aviso && <div className="te-aviso"><Aviso aviso={aviso} /></div>}
    <div className="te-duas">
      <div>
        <Comparacao resumo={resumo} semContagem={semContagem} />
        {!semContagem && <QuebraDoCaixa supabase={supabase} caixaId={r.caixaId} conferido={conferido} diferenca={resumo.diferenca} />}
        {!conferido && !semContagem && !resumo.bateu && <Explicacao trocas={trocas} semExplicacao={semExplicacao} parcelas={parcelas} podeCorrigir={podeCorrigir} onCorrigir={setCorrigindo} />}
        {verVendas
          ? <VendasDoCaixa parcelas={parcelas} podeCorrigir={podeCorrigir} permite={r.permiteCorrigir || conferido} onCorrigir={setCorrigindo} />
          : <div><Botao variante="ghost" className="op-branco" onClick={() => setVerVendas(true)}>Ver as vendas do caixa</Botao></div>}
        {r.semLigacao > 0 && <p className="dp-detalhe">{r.semLigacao === 1 ? "1 venda antiga não aparece" : `${r.semLigacao} vendas antigas não aparecem`} na lista: foram gravadas sem ligação com o caixa e não podem ser corrigidas.</p>}
        {r.correcoes.length > 0 && <Quadro titulo="Correções deste caixa"><ul className="op-linhas">{r.correcoes.map((k) => <LinhaDaCorrecao key={k.id} k={k} />)}</ul></Quadro>}
        {r.historicoDeContagens.length > 0 && (
          <Quadro titulo="Contagens">
            <ul className="op-linhas">{r.historicoDeContagens.map((c) => <Linha key={c.numero} titulo={`${c.numero}ª contagem`} texto={trechoDaContagem(c.contado)} extra={[diaEHora(c.quando), c.por].filter(Boolean).join(", ")} />)}</ul>
          </Quadro>
        )}
      </div>
      <div>
        {composicao && (
          <Quadro titulo={`Como o sistema chegou em ${reais(linhaDoDinheiro?.esperado ?? 0)}`} apoio="Só o dinheiro da gaveta">
            <ul className="op-itens" data-testid="tesouraria-composicao">{composicao.map((l, i) => <li key={i}><span>{l.nome}{l.apoio && <span className="dp-detalhe">{l.apoio}</span>}</span><span>{i ? comSinal(l.valor) : reais(l.valor)}</span></li>)}</ul>
          </Quadro>
        )}
        {r.estornos > 0 && <p className="dp-detalhe">O valor do sistema já desconta {reais(r.estornos)} de estornos feitos neste caixa.</p>}
        <Quadro titulo={conferido ? "Conferência concluída" : "Concluir"}>
          <div className="te-concluir">
            {conferido ? <>
              <Pares itens={[["Por", r.conferidoPor || "—"], ["Quando", diaEHora(r.conferidoEm)], ["Próximo fundo de troco", reais(r.proximoFundo)]]} />
              {r.justificativa && <p><b>Motivo da diferença</b><br />{r.justificativa}</p>}
            </> : <>
              <CampoReais id="te-fundo" rotulo="Fundo de troco do próximo turno" valor={fundo} mudar={setFundo} />
              {cofre != null && <p className="te-total"><span>{cofre < 0 ? "Falta para o fundo" : "Vai para o cofre"}</span><b>{reais(Math.abs(cofre))}</b></p>}
              {!resumo.bateu && <Campo id="tesouraria-justificativa" rotulo="Motivo da diferença" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: troco errado na Mesa 7" ajuda={`Pelo menos ${MOTIVO_MINIMO} letras`} />}
            </>}
            {aviso?.tipo === "erro" && <p className="dp-detalhe dp-ruim" aria-hidden="true">{aviso.texto}</p>}
            {conferido
              ? <Botao variante="ghost" onClick={reabrir} disabled={gravando}>Reabrir</Botao>
              : <Botao onClick={concluir} disabled={gravando || (!resumo.bateu && !motivoValido(motivo))}>{gravando ? "Concluindo" : "Concluir conferência"}</Botao>}
            {conferido && !semContagem && <Botao variante="ghost" onClick={imprimir}>Imprimir comprovante</Botao>}
          </div>
        </Quadro>
      </div>
      {corrigindo && (
        <CorrigirFormaModal parcela={corrigindo} formas={formasPagamento} supabase={supabase} onFechar={() => setCorrigindo(null)}
          onCorrigida={(k) => {
            setCorrigindo(null);
            fazer(() => buscarResultado(supabase, r.caixaId), (novo) => { onResultado(novo); setAviso({ tipo: "ok", texto: `Forma corrigida: ${k.de} passou para ${k.para}.` }); });
          }} />
      )}
    </div>
    </>
  );
}
