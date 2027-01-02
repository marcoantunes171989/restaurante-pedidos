import { useState } from "react";
import ConexaoIfood, { PORTAL_PARCEIRO } from "../../../components/ifood/ConexaoIfood.jsx";
import useIfoodPedidos from "../../../components/ifood/useIfoodPedidos.jsx";
import { buscarConfigFiscalVenda, salvarConfigFiscalVenda } from "../../../lib/fiscal/fiscalApi";
import { chamarIfood, ehFormaIfood, hora, prazoDeAceite, rotuloEntrega, rotuloPagamento } from "../../../lib/ifood";
import { inserirFormaPagamento } from "../../../lib/supabase";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { Alerta, Botao, Faixas, Linha, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { AvisoGeral } from "../../../components/painel/PecasDeCadastro.jsx";

const SITUACAO = { novos: ["Esperando aceite", "atencao"], preparo: ["Na cozinha", ""], prontos: ["Pronto", "bom"], finalizados: ["Finalizado", ""] };
const TITULOS = { andamento: "Pedidos do iFood", novos: "Esperando aceite", preparo: "Na cozinha", prontos: "Prontos", finalizados: "Finalizados nas últimas 24 horas" };
const itemEmTexto = (i) => `${i.quantity} ${i.name}${i.selectedOptions?.length ? ` com ${i.selectedOptions.map((o) => o.nome).join(", ")}` : ""}${i.observation ? ` (${i.observation})` : ""}`;

function Pedido({ coluna, pedido: p, agora, produtos, ocupado, temNota, podeReceber, emissaoLigada, onAceitar, onRecusar, onPronto, onDespachar, onVincular, onNota, onEstornoResolvido }) {
  const numero = p.numero_ifood || p.id, cancelado = p.status === "cancelado";
  const prazo = coluna === "novos" ? prazoDeAceite(p.confirmar_ate, agora) : null;
  const min = Math.max(0, Math.round((agora - new Date(p.criado_em).getTime()) / 60000));
  const saida = p.tipo !== "DELIVERY" ? "Entregue ao cliente" : p.entregue_por === "MERCHANT" ? "Saiu para entrega" : "Entregue ao motoboy";
  const [nome, tom] = cancelado ? ["Cancelado", "ruim"] : SITUACAO[coluna];
  const cancelar = <Botao variante="ghost" disabled={ocupado} aria-label={`${coluna === "novos" ? "Recusar" : "Cancelar"} pedido ${numero}`} onClick={() => onRecusar(p)}>{coluna === "novos" ? "Recusar" : "Cancelar"}</Botao>;
  const semVinculo = cancelado ? [] : (p.itens || []).map((it, i) => [it, i]).filter(([it]) => it.semVinculo);
  const lado = prazo ? (prazo.texto.includes(":") ? [prazo.texto, "para aceitar", prazo.urgente] : ["0:00", "prazo vencido", true]) : coluna === "finalizados" ? [hora(p.criado_em), "pedido"] : [inteiro(min), min === 1 ? "minuto" : "minutos"];
  return (
    <>
      <Linha data-testid="cartao-ifood" lado={lado} titulo={`Pedido ${numero}, ${p.cliente}${p.teste ? " (teste)" : ""}`} situacao={nome} tom={tom} texto={(p.itens || []).map(itemEmTexto).join(", ")} valor={reais(Number(p.total) || 0)}
        extra={[rotuloEntrega(p), rotuloPagamento(p).replace(" · ", ", "), p.codigo_retirada && `Código ${p.codigo_retirada}`, p.agendado_para && `Agendado para ${hora(p.agendado_para)}`].filter(Boolean).join(". ")}>
        {coluna === "novos" && <><Botao disabled={ocupado} aria-label={`Aceitar pedido ${numero}`} onClick={() => onAceitar(p)}>Aceitar</Botao>{cancelar}</>}
        {coluna === "preparo" && <>{p.pedido_id && onPronto && <Botao disabled={ocupado} aria-label={`Pedido ${numero} ficou pronto`} onClick={() => onPronto(p)}>Ficou pronto</Botao>}{cancelar}</>}
        {coluna === "prontos" && <><Botao disabled={ocupado || !podeReceber} aria-label={`${saida}: pedido ${numero}`} onClick={() => onDespachar(p)}>{saida}</Botao>{cancelar}</>}
        {coluna === "finalizados" && !cancelado && p.pago_em && (temNota ? <span className="dp-detalhe op-bom">Nota emitida</span> : emissaoLigada && <Botao variante="ghost" disabled={ocupado} aria-label={`Emitir nota do pedido ${numero}`} onClick={() => onNota(p)}>Emitir nota</Botao>)}
      </Linha>
      {(p.observacao || p.aviso || p.estorno_pendente || semVinculo.length > 0 || (coluna === "preparo" && !p.pedido_id)) && (
        <li className="ge-aberta">
          {p.observacao && <p><b>Observação:</b> {p.observacao}</p>}
          {coluna === "preparo" && !p.pedido_id && <p>Entra na cozinha {p.preparar_em ? `às ${hora(p.preparar_em)}` : "em instantes"}.</p>}
          {p.aviso && <p role="status" className="dp-ruim">{p.aviso}</p>}
          {p.estorno_pendente && <div className="ge-linha"><p className="dp-ruim">A venda já estava fechada. Faça o estorno em Vendas e cancele a nota, se houver.</p><Botao variante="ghost" disabled={ocupado || !podeReceber} onClick={() => onEstornoResolvido(p)}>Já estornei</Botao></div>}
          {semVinculo.map(([it, i]) => (
            <label key={i} className="ge-vinculo">{it.name} não está ligado a um produto da loja, então a nota e o estoque não funcionam.
              <select className="wz-campo pp-controle-livre" aria-label={`Ligar ${it.name} a um produto`} disabled={ocupado} value="" onChange={(e) => e.target.value && onVincular(p, i, Number(e.target.value))}><option value="">Escolher produto</option>{produtos.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </label>
          ))}
        </li>
      )}
    </>
  );
}

function situacaoDaLigacao(c, dados) {
  if (!c?.merchantId || !c?.ativo) return "Desligado";
  if (!c.confirmado) return "Esperando confirmação da loja";
  return c.ultimoErro || !dados.credenciaisNoServidor ? "Conectado, mas com problema" : "Conectado";
}

/** Gestão › iFood: aceitar, acompanhar a cozinha e despachar. */
export default function Ifood({ supabase, lojaInfo, orders = [], produtos = [], formasPagamento = [], ctxFiscal = {}, impressoras = [], onMarcarPronto, telas, irPara }) {
  const lojaId = lojaInfo?.id ?? null;
  const [faixa, setFaixa] = useState("andamento");
  const [busca, setBusca] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [configurando, setConfigurando] = useState(false);
  const [erroConfig, setErroConfig] = useState("");
  const { dados, colunas, formas, marketplaces, carregar, ocupado, msg, setMsg, avisoNota, modais, propsDoCartao } = useIfoodPedidos({ supabase, lojaId, orders, produtos, formasPagamento, ctxFiscal, impressoras, onMarcarPronto });
  const config = dados.config;

  const salvarConfig = async (nova) => {
    setSalvando(true); setErroConfig("");
    // Finalizadora "iFood": criada na primeira vez, para separar no caixa o que veio pelo iFood.
    let forma = formas.find(ehFormaIfood);
    try {
      forma = forma || await inserirFormaPagamento({ nome: "iFood", tipo: "ifood", permiteTroco: false, active: true, lojaId });
    } catch {
      setSalvando(false);
      setErroConfig('Não foi possível criar a finalizadora "iFood". Peça a um administrador para criá-la em Formas de Pagamento.');
      return;
    }
    const r = await chamarIfood(supabase, "config_salvar", lojaId, { config: { ...nova, formaOnlineId: forma.id } });
    setSalvando(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setConfigurando(false);
    carregar(true);
    // Código da finalizadora na nota: 99 (Outros, descrição "iFood"), até o contador indicar outro.
    try {
      const fiscal = await buscarConfigFiscalVenda(supabase, lojaId), chave = `id:${forma.id}`;
      if (!fiscal.mapaMeios[chave] && Object.keys(fiscal.mapaMeios).length) {
        await salvarConfigFiscalVenda(supabase, lojaId, { mapaMeios: { ...fiscal.mapaMeios, [chave]: "99" }, taxaServicoTratamento: fiscal.taxaServicoTratamento });
        setMsg('Finalizadora "iFood" pronta. Na nota ela sai como 99 (Outros). Confirme o código com o contador em Parâmetros fiscais.');
      }
    } catch {
      setMsg('Salvo. Informe o código fiscal da finalizadora "iFood" nas Configurações fiscais antes de emitir a nota.');
    }
  };
  const simular = async () => {
    setSalvando(true); setErroConfig("");
    const r = await chamarIfood(supabase, "simular", lojaId);
    setSalvando(false);
    if (!r.ok) { setErroConfig(r.erro); return; }
    setMsg("Pedido de teste criado."); setConfigurando(false);
    carregar();
  };
  const confirmarLoja = async () => {
    setSalvando(true); setMsg("");
    const r = await chamarIfood(supabase, "confirmar_loja", lojaId, { merchantId: config.merchantId });
    setSalvando(false);
    if (!r.ok) setMsg(r.erro);
    carregar(true);
  };

  const todos = colunas.flatMap((c) => c.pedidos.map((p) => ({ p, coluna: c.id })));
  const emAndamento = todos.filter((x) => x.coluna !== "finalizados"), quantos = (id) => inteiro(todos.filter((x) => x.coluna === id).length);
  const termo = busca.trim().toLowerCase().replace(/^#/, "");
  const daFaixa = faixa === "andamento" ? emAndamento : todos.filter((x) => x.coluna === faixa);
  const lista = daFaixa.filter(({ p }) => !termo || `${p.numero_ifood || p.id} ${p.cliente || ""} ${(p.itens || []).map((i) => i.name).join(" ")}`.toLowerCase().includes(termo));
  const vendido = todos.filter(({ p }) => p.status !== "cancelado").reduce((s, { p }) => s + (Number(p.total) || 0), 0);
  const semLigacao = !dados.carregando && config && !config.merchantId, semChave = config?.merchantId && !dados.credenciaisNoServidor && !dados.superAdmin;
  const erro = dados.erro || (semChave ? "A ligação com o iFood ainda não foi liberada. Fale com o suporte do Pedido Prime." : config?.ultimoErro ? `Última busca no iFood: ${config.ultimoErro}` : "");

  return (
    <Tela id="ifood" titulo="iFood" apoio={dados.carregando ? "Buscando os pedidos" : `${situacaoDaLigacao(config, dados)}${config?.ultimaSincronizacao ? `. Última busca às ${hora(config.ultimaSincronizacao)}` : ""}`} telas={telas} irPara={irPara}
      acoes={<><Botao variante="ghost" disabled={ocupado} onClick={() => carregar(true)}>Atualizar</Botao>{dados.podeConfigurar && <Botao onClick={() => { setErroConfig(""); setConfigurando(true); }}>Configurar</Botao>}</>}>
      <Faixas valor={faixa} mudar={setFaixa} itens={[
        { id: "andamento", nome: "Em andamento", valor: inteiro(emAndamento.length), nota: `${reais(vendido)} em 24 horas` }, { id: "novos", nome: "Esperando aceite", valor: quantos("novos"), nota: emAndamento.some((x) => x.coluna === "novos") ? "aceite logo" : "tudo aceito" },
        { id: "preparo", nome: "Na cozinha", valor: quantos("preparo"), nota: "em preparo" }, { id: "prontos", nome: "Prontos", valor: quantos("prontos"), nota: "esperando sair" }, { id: "finalizados", nome: "Finalizados", valor: quantos("finalizados"), nota: "últimas 24 horas" },
      ]} />
      {erro && <AvisoGeral aviso={{ tipo: "erro", texto: erro }} />}
      {msg && <AvisoGeral aviso={{ tipo: "ok", texto: msg }} />}
      {avisoNota && <div className="dp-cartao ge-aviso">{avisoNota}</div>}
      {config?.merchantId && !config.confirmado && <Alerta titulo={`A loja ${config.merchantId} espera confirmação`} acao={dados.superAdmin && "Confirmar esta loja"} ocupado={ocupado || salvando} ir={confirmarLoja}>{dados.superAdmin ? "Confirme só depois de conferir que o ID é mesmo desta empresa." : "O suporte do Pedido Prime precisa confirmar. Até lá os pedidos do iFood não chegam."}</Alerta>}
      <Quadro titulo={TITULOS[faixa]} apoio="Entram na cozinha junto com os da loja" busca={busca} buscar={daFaixa.length > 1 || busca ? setBusca : undefined} dica="Pedido, cliente ou item">
        <ul className="op-linhas" aria-label="Pedidos do iFood">{lista.map(({ p, coluna }) => <Pedido key={p.id} {...propsDoCartao(p)} coluna={coluna} />)}</ul>
        {!lista.length && (dados.carregando ? <Vazio>Carregando</Vazio> : semLigacao ? <Vazio titulo="Ligue sua loja ao iFood.">Toque em Configurar e siga os 4 passos. O ID da loja está no <a className="rs-link" href={PORTAL_PARCEIRO} target="_blank" rel="noreferrer">Portal do Parceiro</a>.</Vazio> : <Vazio>{termo ? "Nenhum pedido com essa busca." : faixa === "andamento" ? "Nenhum pedido em andamento." : colunas.find((c) => c.id === faixa)?.vazio}</Vazio>)}
      </Quadro>
      {configurando && config && <ConexaoIfood supabase={supabase} lojaId={lojaId} config={config} formas={formas} marketplaces={marketplaces} credenciais={dados.credenciaisNoServidor} permiteTeste={dados.permiteTeste} ocupado={ocupado || salvando} erro={erroConfig} onFechar={() => setConfigurando(false)} onSalvar={salvarConfig} onSimular={simular} />}
      {modais}
    </Tela>
  );
}
