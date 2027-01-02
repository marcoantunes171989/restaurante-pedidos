import { useEffect, useMemo, useRef, useState } from "react";
import CadastroComandasManual from "../../../components/CadastroComandasManual";
import { CAMPO_INPUT_CLS, CampoRotulado, PrimeButton, PrimeModal } from "../../../components/Prime";
import { MAX_NUMERO_COMANDA, chaveComanda, extrairCodigoComanda } from "../../../lib/comandaCadastro";
import { rotuloNumeroPedidoDia } from "../../../lib/numeroPedido";
import { uploadImagemProduto, validarImagemProduto } from "../../../lib/supabase";
import { inteiro } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Botao, Campo, Chave, Escolhas, Faixas, Linha, Quadro, Tela, Vazio, VerMais } from "../../../components/painel/Pecas.jsx";
import { useAosPoucos } from "../../../components/painel/lista.js";
import { nomeDaMesa } from "./comandas.js";
import { MAX_COMANDAS_POR_LOTE, PREFIXO_MAX_LETRAS, PREFIXO_PADRAO, TAMANHOS_DE_IMPRESSAO, calcularIndicadores, filtrarComandas, gerarCodigo, gerarLoteDeQR, gerarQR, imprimirComandas } from "./etiquetas.js";

const UNIDADE = ["comanda", "comandas"];
const FRASE = "Escaneie e faça seu pedido";
const POPUP = { tipo: "erro", texto: "O navegador bloqueou a janela de impressão. Libere os pop-ups e tente de novo." };
const chaveDoModelo = (lojaId) => `pp_modelo_comanda_${lojaId || "default"}`;
const MODELO = { chamada: FRASE, colunas: 3, tamanho: "58x80", instrucaoUso: true, mostrarLogo: true, densidade: "alta", layout: "padrao" };
// O modelo do cartão fica guardado neste aparelho.
function lerModelo(lojaId) { try { return { ...MODELO, ...JSON.parse(localStorage.getItem(chaveDoModelo(lojaId)) || "{}") }; } catch { return MODELO; } }
function guardarModelo(lojaId, m) { try { localStorage.setItem(chaveDoModelo(lojaId), JSON.stringify(m)); } catch { /* armazenamento bloqueado: vale só para esta visita */ } }

/** Mostra a imagem do QR de um código assim que ela fica pronta. */
function useQr(codigo, densidade = "alta") {
  const [qr, setQr] = useState({ codigo: "", url: "" });
  useEffect(() => {
    let vivo = true;
    if (codigo) gerarQR(codigo, densidade).then((url) => { if (vivo) setQr({ codigo, url }); });
    return () => { vivo = false; };
  }, [codigo, densidade]);
  return qr.codigo === codigo ? qr.url : "";
}

function Gerar({ prefixoLoja, empresa, onGerar, lojaId, logoSalvo, onSalvarLogo, comandasRegistradas }) {
  const [m, setM] = useState(() => lerModelo(lojaId));
  const [nomeDigitado, setNome] = useState(null);
  const [prefixoDigitado, setPrefixo] = useState(null);
  const [inicioDigitado, setInicio] = useState(null);
  const [quantidade, setQuantidade] = useState(10);
  const [lote, setLote] = useState([]);
  const [mais, setMais] = useState(false);
  const [estado, setEstado] = useState({ ocupado: "", aviso: null });
  const arquivo = useRef(null);
  const nome = nomeDigitado ?? empresa;
  const prefixo = prefixoDigitado ?? prefixoLoja;
  const { proximoNumero } = useMemo(() => calcularIndicadores(comandasRegistradas, prefixoLoja), [comandasRegistradas, prefixoLoja]);
  // Sugere o próximo número livre até a pessoa digitar outro. Outro prefixo tem numeração própria e começa no 1.
  const inicio = inicioDigitado ?? ((prefixo || PREFIXO_PADRAO) === prefixoLoja ? proximoNumero : 1);
  // O número da comanda vai de 1 a 9999: o lote nunca passa disso.
  const teto = Math.min(MAX_COMANDAS_POR_LOTE, MAX_NUMERO_COMANDA - inicio + 1);
  const qtd = Math.max(1, Math.min(quantidade, teto));
  const exemplo = gerarCodigo(prefixo || PREFIXO_PADRAO, inicio);
  const qr = useQr(exemplo, m.densidade);
  const mudar = (campos) => { const novo = { ...m, ...campos }; setM(novo); guardarModelo(lojaId, novo); };
  const avisar = (aviso) => setEstado({ ocupado: "", aviso });

  const opcoes = { nomeEmpresa: nome, logoUrl: m.mostrarLogo ? logoSalvo : "", chamada: m.chamada, colunas: m.colunas, tamanho: m.tamanho, instrucao: m.instrucaoUso, layout: m.layout };
  const folhas = m.tamanho === "a4" ? plural(Math.max(1, Math.ceil(qtd / (m.colunas * 5))), ["folha", "folhas"]) : plural(qtd, ["etiqueta", "etiquetas"]);
  async function gerar() {
    setEstado({ ocupado: "gerar", aviso: null });
    const novo = await gerarLoteDeQR({ prefixo: prefixo || PREFIXO_PADRAO, inicio, quantidade: qtd, densidade: m.densidade });
    setLote(novo);
    setInicio(null); // o próximo lote já parte do próximo número livre
    await onGerar?.(novo.map((c) => c.codigo));
    avisar({ tipo: "ok", texto: `${plural(novo.length, ["comanda gerada", "comandas geradas"])}, de ${novo[0].codigo} até ${novo.at(-1).codigo}. Agora é só imprimir.` });
  }
  const imprimir = (lista) => { if (!imprimirComandas(lista, opcoes)) avisar(POPUP); };
  const imprimirTeste = async () => imprimir([{ codigo: exemplo, qrUrl: qr || await gerarQR(exemplo, m.densidade) }]);
  async function trocarLogo(e) {
    const a = e.target.files?.[0];
    e.target.value = "";
    if (!a) return;
    const erro = validarImagemProduto(a);
    if (erro) { avisar({ tipo: "erro", texto: erro }); return; }
    setEstado({ ocupado: "logo", aviso: null });
    try { await onSalvarLogo?.(await uploadImagemProduto(a, lojaId || "logos")); avisar({ tipo: "ok", texto: "Logo da loja atualizado." }); } catch (x) { avisar({ tipo: "erro", texto: x?.message || "Falha ao enviar o logo." }); }
  }

  return (
    <div className="op-gerar">
      <section className="dp-cartao op-quadro" aria-label="Novas comandas">
        <div><h2 className="pp-titulo-item">Novas comandas</h2><p className="dp-detalhe">Escolha, confira ao lado e imprima.</p></div>
        <div>
          <h3>Quantas</h3>
          <div className="op-quantas wz-abaixo"><Escolhas rotulo="Quantas" opcoes={[10, 20, 50, 100].filter((n) => n <= teto).map((n) => [n, String(n)])} valor={qtd} mudar={setQuantidade} />
            <input id="qrcomandas-quantidade" type="number" min={1} max={teto} className="wz-campo pp-controle-livre" aria-label="Outra quantidade" value={qtd} onChange={(e) => setQuantidade(Math.max(1, Number(e.target.value) || 1))} /></div>
          <p className="dp-detalhe wz-abaixo">Vão de {exemplo} até {gerarCodigo(prefixo || PREFIXO_PADRAO, inicio + qtd - 1)}</p>
        </div>
        <div><h3>Papel</h3><Escolhas rotulo="Papel" opcoes={TAMANHOS_DE_IMPRESSAO.map((t) => [t.id, t.label])} valor={m.tamanho} mudar={(tamanho) => mudar({ tamanho })} /></div>
        <div className="op-duas">
          <Campo rotulo="Nome da loja" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome que sai no cartão" />
          <Campo rotulo="Frase no rodapé" value={m.chamada} onChange={(e) => mudar({ chamada: e.target.value })} placeholder={FRASE} />
        </div>
        <div className="op-chaves">
          <Chave rotulo="Mostrar o logo" ligada={m.mostrarLogo} mudar={(mostrarLogo) => mudar({ mostrarLogo })} />
          {m.mostrarLogo && onSalvarLogo && (
            <div className="op-logo-acoes">
              <input ref={arquivo} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" className="hidden" onChange={trocarLogo} aria-label="Arquivo do logo" />
              <Botao variante="ghost" disabled={estado.ocupado === "logo"} onClick={() => arquivo.current?.click()}>{estado.ocupado === "logo" ? "Enviando" : logoSalvo ? "Trocar logo" : "Enviar logo"}</Botao>
              {logoSalvo && <Botao variante="ghost" onClick={() => onSalvarLogo("")}>Remover logo</Botao>}
              <span className="dp-detalhe">PNG ou JPG, até 2 MB. Vale para toda a loja.</span>
            </div>
          )}
          <Chave rotulo="Explicar como pedir" ligada={m.instrucaoUso} mudar={(instrucaoUso) => mudar({ instrucaoUso })} />
        </div>
        <div>
          <button type="button" className="rs-link" aria-expanded={mais} onClick={() => setMais(!mais)}>{mais ? "Menos opções" : "Mais opções"}</button>
          {mais && (
            <div className="op-duas wz-abaixo">
              <Campo id="qrcomandas-prefixo" rotulo="Prefixo" maxLength={PREFIXO_MAX_LETRAS} value={prefixo} onChange={(e) => { setPrefixo(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, PREFIXO_MAX_LETRAS)); }} />
              <Campo id="qrcomandas-numero-inicial" rotulo="Começar no número" type="number" min={1} max={MAX_NUMERO_COMANDA} value={inicio} onChange={(e) => setInicio(Math.min(MAX_NUMERO_COMANDA, Math.max(1, Number(e.target.value))))} />
              {m.tamanho === "a4" && <Campo rotulo="Na folha" value={m.colunas} onChange={(e) => mudar({ colunas: Number(e.target.value) })} opcoes={[2, 3, 4].map((n) => [n, `${n} por linha`])} />}
              <Campo rotulo="Código QR" value={m.densidade} onChange={(e) => mudar({ densidade: e.target.value })} opcoes={[["alta", "Mais resistente"], ["media", "Mais leve"]]} />
              <Campo rotulo="Espaço do cartão" value={m.layout} onChange={(e) => mudar({ layout: e.target.value })} opcoes={[["padrao", "Padrão"], ["compacto", "Compacto"]]} />
            </div>
          )}
        </div>
        <Aviso aviso={estado.aviso} />
        <div className="op-botoes">
          {lote.length > 0 && <Botao onClick={() => imprimir(lote)}>Imprimir ou salvar PDF ({lote.length})</Botao>}
          <Botao variante={lote.length ? "ghost" : "principal"} disabled={!!estado.ocupado || !prefixo} onClick={gerar}>{estado.ocupado === "gerar" ? "Gerando" : `Gerar ${plural(qtd, UNIDADE)}`}</Botao>
          <Botao variante="ghost" onClick={imprimirTeste}>Imprimir teste</Botao>
        </div>
      </section>
      <section className="dp-cartao op-quadro" aria-label="Como vai ficar">
        <div><h2 className="pp-titulo-item">Como vai ficar</h2><p className="dp-detalhe">{TAMANHOS_DE_IMPRESSAO.find((t) => t.id === m.tamanho)?.label}, {folhas}</p></div>
        <div className="op-palco"><div className="op-etiqueta">
          {m.mostrarLogo && logoSalvo && <img src={logoSalvo} alt="" className="op-logo" />}
          <b>{nome || "Restaurante"}</b>
          {qr ? <img src={qr} alt={`Código QR de ${exemplo}`} /> : <p className="dp-vazio">Preparando o código</p>}
          <b>{exemplo}</b>
          {m.chamada && <p className="dp-detalhe">{m.chamada}</p>}
          {m.instrucaoUso && <p className="dp-detalhe op-instrucao">Aponte a câmera, escolha no cardápio e envie. O pedido vai para esta comanda.</p>}
        </div></div>
      </section>
    </div>
  );
}

const LinhaComQr = ({ codigo }) => { const qr = useQr(codigo); return qr ? <img src={qr} alt="" /> : null; };

function Registradas({ comandas, todas, orders, empresa, prefixoLoja, emUso, onExcluir, onRenomear, onToggle, cadastrar }) {
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState(() => new Set());
  const [janela, setJanela] = useState(null); // { editar | excluir: comanda }
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const lista = useMemo(() => filtrarComandas(comandas, busca), [comandas, busca]);
  const [visiveis, rodape] = useAosPoucos(lista, busca, 20);
  const pedidosDa = (codigo) => orders.filter((o) => o.command === codigo);
  const alternar = (codigo) => setMarcadas((a) => { const n = new Set(a); if (!n.delete(codigo)) n.add(codigo); return n; });
  const escolhidas = lista.filter((c) => marcadas.has(c.codigo));
  const todasMarcadas = lista.length > 0 && escolhidas.length === lista.length;
  async function reimprimir(alvo) {
    setOcupado(true); setAviso(null);
    const prontas = [];
    for (const c of alvo) prontas.push({ codigo: c.codigo, qrUrl: await gerarQR(c.codigo) });
    setOcupado(false);
    if (!imprimirComandas(prontas, { nomeEmpresa: empresa, chamada: FRASE, colunas: 3 })) setAviso(POPUP);
  }
  return (
    <Quadro titulo="Comandas registradas" apoio={plural(lista.length, UNIDADE)} busca={busca} buscar={setBusca} dica="Código ou número"
      acoes={<>{cadastrar && <Botao variante="ghost" onClick={cadastrar}>Cadastrar cartões prontos</Botao>}<Botao disabled={ocupado || !lista.length} onClick={() => reimprimir(escolhidas.length ? escolhidas : lista)}>{ocupado ? "Preparando" : escolhidas.length ? `Reimprimir ${escolhidas.length}` : "Reimprimir todas"}</Botao></>}>
      <Aviso aviso={aviso} />
      {lista.length ? (
        <ul className="op-linhas op-marcas">
          <li><label><input type="checkbox" checked={todasMarcadas} onChange={() => setMarcadas(todasMarcadas ? new Set() : new Set(lista.map((c) => c.codigo)))} /><span>{todasMarcadas ? "Desmarcar todas" : `Selecionar todas (${lista.length})`}</span></label></li>
          {visiveis.map((c) => {
            const inativa = c.ativo === false;
            const uso = emUso.get(c.codigo);
            const quantos = pedidosDa(c.codigo).length;
            return (
              <Linha key={c.codigo} situacao={inativa ? "Inativa" : uso ? "Em uso" : "Livre"} tom={inativa || uso ? "" : "bom"} texto={uso ? [nomeDaMesa(uso.table), uso.customer].filter(Boolean).join(", ") || "Com pedido aberto" : inativa ? "Não aceita pedido" : "Pronta para usar"} extra={quantos ? plural(quantos, ["pedido no histórico", "pedidos no histórico"]) : ""}
                titulo={<span className="op-comanda"><input type="checkbox" className="op-marcar" aria-label={`Selecionar ${c.codigo}`} checked={marcadas.has(c.codigo)} onChange={() => alternar(c.codigo)} /><LinhaComQr codigo={c.codigo} />{c.codigo}</span>}>
                <Botao variante="ghost" disabled={ocupado} aria-label={`Reimprimir ${c.codigo}`} onClick={() => reimprimir([c])}>Reimprimir</Botao>
                {onRenomear && <Botao variante="ghost" aria-label={`Editar ${c.codigo}`} onClick={() => setJanela({ editar: c })}>Editar</Botao>}
                {onToggle && <Botao variante="ghost" aria-label={`${inativa ? "Ativar" : "Inativar"} ${c.codigo}`} onClick={() => onToggle(c.codigo, inativa)}>{inativa ? "Ativar" : "Inativar"}</Botao>}
                {onExcluir && <Botao variante="danger" aria-label={`Excluir ${c.codigo}`} onClick={() => setJanela({ excluir: c })}>Excluir</Botao>}
              </Linha>
            );
          })}
        </ul>
      ) : <Vazio titulo={comandas.length ? "" : "Nenhuma comanda aqui."}>{comandas.length ? "Nenhuma comanda com esse código. Confira o número digitado." : "Gere as primeiras em Gerar novas."}</Vazio>}
      <VerMais {...rodape} />
      {janela?.editar && <EditarComanda comanda={janela.editar} prefixoLoja={prefixoLoja} comandas={todas} fechar={() => setJanela(null)} salvar={async (codigo) => { await onRenomear(janela.editar.codigo, codigo); setJanela(null); }} />}
      {janela?.excluir && <ExcluirComanda comanda={janela.excluir} pedidos={pedidosDa(janela.excluir.codigo)} fechar={() => setJanela(null)} excluir={async () => { await onExcluir(janela.excluir.codigo); setJanela(null); }} inativar={onToggle && (async () => { await onToggle(janela.excluir.codigo, false); setJanela(null); })} />}
    </Quadro>
  );
}

// Comanda com pedidos não é excluída: apagar quebraria o histórico. A saída é inativar.
function ExcluirComanda({ comanda, pedidos, fechar, excluir, inativar }) {
  const bloqueada = pedidos.length > 0;
  return (
    <PrimeModal titulo={bloqueada ? `${comanda.codigo} tem histórico` : `Excluir ${comanda.codigo}?`} onFechar={fechar} maxWidth="max-w-md"
      footer={<><PrimeButton variante="ghost" onClick={fechar}>Cancelar</PrimeButton>{!bloqueada ? <PrimeButton variante="danger" onClick={excluir}>Excluir</PrimeButton> : inativar && comanda.ativo !== false && <PrimeButton onClick={inativar}>Inativar comanda</PrimeButton>}</>}>
      {bloqueada ? (
        <div className="space-y-3 text-sm text-[var(--pp-text-body)]">
          <p>Ela tem {plural(pedidos.length, ["pedido registrado", "pedidos registrados"])} e não pode ser excluída. Inativa, ela para de aceitar pedidos e o histórico continua.</p>
          <ul className="max-h-40 space-y-1 overflow-y-auto">{pedidos.slice(0, 10).map((o) => <li key={o.id} className="flex justify-between gap-3"><span>{[rotuloNumeroPedidoDia(o), nomeDaMesa(o.table)].filter(Boolean).join(", ")}</span><span>{o.paymentStatus === "paid" ? "Pago" : "Em aberto"}</span></li>)}</ul>
          {pedidos.length > 10 && <p>e mais {pedidos.length - 10}</p>}
        </div>
      ) : <p className="text-sm text-[var(--pp-text-body)]">A comanda sai do sistema de vez. O cartão impresso deixa de funcionar.</p>}
    </PrimeModal>
  );
}

export function EditarComanda({ comanda, prefixoLoja, comandas = [], salvar, fechar }) {
  const [texto, setTexto] = useState(comanda.codigo);
  // "HAM-2", "HAM-0002" e "HAM-000002" são o mesmo número: grava-se sempre o código padrão.
  const codigo = extrairCodigoComanda(texto, prefixoLoja);
  const valido = chaveComanda(codigo) !== "";
  const repetida = valido && comandas.find((c) => c.codigo !== comanda.codigo && chaveComanda(c.codigo) === chaveComanda(codigo));
  const qr = useQr(valido ? codigo : "");
  return (
    <PrimeModal titulo={`Editar ${comanda.codigo}`} onFechar={fechar} maxWidth="max-w-sm" footer={<><PrimeButton variante="ghost" onClick={fechar}>Cancelar</PrimeButton><PrimeButton disabled={!valido || codigo === comanda.codigo || !!repetida} onClick={() => salvar(codigo)}>Salvar</PrimeButton></>}>
      <div className="space-y-3">
        <CampoRotulado rotulo="Novo código"><input aria-label="Novo código" className={CAMPO_INPUT_CLS} value={texto} onChange={(e) => setTexto(e.target.value.toUpperCase())} placeholder={`Número ou ${prefixoLoja}-000001`} /></CampoRotulado>
        {!valido && texto.trim() && <p className="text-sm text-[var(--pp-text-body)]">Use o número da comanda, de 1 a {MAX_NUMERO_COMANDA}, ou {prefixoLoja}-000001.</p>}
        {repetida && <p role="alert" className="text-sm font-semibold text-[var(--pp-danger)]">Já existe a comanda {repetida.codigo} com este número. Escolha outro.</p>}
        {qr && <p className="flex items-center gap-3 text-sm text-[var(--pp-text-body)]"><img src={qr} alt="" width="72" height="72" />{codigo}. O cartão precisa ser reimpresso.</p>}
      </div>
    </PrimeModal>
  );
}

/** Operação › QR Code: gerar, imprimir e cuidar das comandas com QR. */
export default function ComandasQr({ prefixoLoja = PREFIXO_PADRAO, empresa = "Restaurante", onGerar, comandasRegistradas = [], orders = [], onExcluirComanda, onRenomearComanda, onToggleComanda, lojaId, logoSalvo = "", onSalvarLogo, onIrCardapioExterno, telas, irPara }) {
  const [faixa, setFaixa] = useState("gerar"); // gerar | todas | uso | inativas | manual
  const { proximo, total, inativas } = useMemo(() => calcularIndicadores(comandasRegistradas, prefixoLoja), [comandasRegistradas, prefixoLoja]);
  const emUso = useMemo(() => new Map(orders.filter((o) => o.command && o.paymentStatus !== "paid" && o.status !== "cancelled").map((o) => [o.command, o])), [orders]);
  const usadas = comandasRegistradas.filter((c) => emUso.has(c.codigo));
  const lista = faixa === "uso" ? usadas : faixa === "inativas" ? comandasRegistradas.filter((c) => c.ativo === false) : comandasRegistradas;
  return (
    <Tela id="comandas" titulo="QR Code" apoio="Comandas impressas com o código para pedir" telas={telas} irPara={irPara}
      acoes={onIrCardapioExterno && <Botao variante="ghost" className="op-branco" onClick={onIrCardapioExterno}>Link do cardápio</Botao>}>
      <Faixas valor={faixa === "manual" ? "todas" : faixa} mudar={setFaixa} itens={[
        { id: "gerar", nome: "Gerar novas", valor: proximo === "nenhum" ? "—" : inteiro(Number(proximo.split("-")[1])), nota: proximo === "nenhum" ? "numeração completa" : "é o próximo número" },
        { id: "todas", nome: "Registradas", valor: inteiro(total), nota: "no total" }, { id: "uso", nome: "Em uso agora", valor: inteiro(usadas.length), nota: "com pedido aberto" }, { id: "inativas", nome: "Inativas", valor: inteiro(inativas), nota: "não aceitam pedido" },
      ]} />
      {faixa === "gerar" && <Gerar key={lojaId} prefixoLoja={prefixoLoja} empresa={empresa} onGerar={onGerar} lojaId={lojaId} logoSalvo={logoSalvo} onSalvarLogo={onSalvarLogo} comandasRegistradas={comandasRegistradas} />}
      {faixa === "manual" && <><CadastroComandasManual prefixoLoja={prefixoLoja} comandasRegistradas={comandasRegistradas} onCadastrar={onGerar} /><div className="op-abaixo"><Botao variante="ghost" className="op-branco" onClick={() => setFaixa("todas")}>Voltar para as registradas</Botao></div></>}
      {!["gerar", "manual"].includes(faixa) && <Registradas key={faixa} comandas={lista} todas={comandasRegistradas} orders={orders} empresa={empresa} prefixoLoja={prefixoLoja} emUso={emUso} onExcluir={onExcluirComanda} onRenomear={onRenomearComanda} onToggle={onToggleComanda} cadastrar={() => setFaixa("manual")} />}
    </Tela>
  );
}
