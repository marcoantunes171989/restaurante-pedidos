import { useState } from "react";
import NotasInternas from "../../../components/admin/NotasInternas";
import { haQuanto } from "../../../lib/crmWhatsapp";
import { MOTIVOS } from "../../../lib/crmPassivo";
import { rotuloNumeroPedido } from "../../../lib/numeroPedido";
import { ehPago, totalPedido } from "../../../lib/relatorios/analiseVendas.js";
import { formatarNumeroWhats } from "../../../lib/whatsappAutomatico";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { Botao } from "../../../components/painel/Pagina.jsx";
import { costumaPedir, etapaDoPedido, nomeDe, pedidoEncerrado, situacaoDoCardapio, totalDoPedido } from "./conversas.js";

/** "De onde fala" (migration 251): só chega aqui se o administrador geral liberou a loja. */
function Origem({ origem: { aparelho, regiao, localizacao } }) {
  const linhas = [
    ["Aparelho", aparelho?.rotulo || "Sem mensagem ainda"],
    ["Região do DDD", regiao ? `${regiao.regiao}, ${regiao.uf}` : "Não identificada"],
    ...(localizacao ? [["Enviou a localização", <a key="mapa" href={localizacao.mapa} target="_blank" rel="noopener noreferrer">{localizacao.nome || localizacao.endereco || "Abrir no mapa"}</a>]] : []),
  ];
  return <div data-testid="origem-cliente"><h3>De onde fala</h3><dl className="wz-pares">{linhas.map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd>{valor}</dd></div>)}</dl></div>;
}

/** O pedido, a etapa em que está e os itens. Aviso só enquanto ele anda: pedido entregue ou cancelado não tem o que avisar. */
function Pedido({ p, ocupado, enviarStatus, verPedido }) {
  const [nome, etapa] = etapaDoPedido(p);
  const local = String(p.table || p.mesa || "").replace(/^Externo\s*·\s*/i, "").toLowerCase();
  const itens = (p.items || p.itens || []).map((i) => `${i.quantity ?? i.qtd ?? 1} ${i.name || i.nome}`).join(", ");
  const anda = !pedidoEncerrado(p);
  return (
    <div className="wz-pedido">
      <p className="dp-linha"><b>{rotuloNumeroPedido(p)}</b><b>{reais(totalDoPedido(p))}</b></p>
      {itens && <p className="dp-detalhe">{itens}</p>}
      {etapa > 0 && <div className="wz-etapas" aria-hidden="true">{[1, 2, 3, 4].map((n) => <span key={n} className={n <= etapa ? "wz-feita" : undefined} />)}</div>}
      <p>{[nome, anda ? local : haQuanto(p.createdAtISO)].filter(Boolean).join(", ")}</p>
      {(anda || verPedido) && (
        <div className="wz-botoes">
          {anda && <Botao variante="ghost" disabled={!!ocupado} onClick={() => enviarStatus(p)}>Avisar cliente</Botao>}
          {verPedido && <Botao variante="ghost" onClick={() => verPedido(p)}>Ver pedido</Botao>}
        </div>
      )}
    </div>
  );
}

function Compras({ pedidos }) {
  const pagos = pedidos.filter(ehPago);
  const gastou = pagos.reduce((s, p) => s + totalPedido(p), 0);
  const ultima = pagos.reduce((m, p) => (!m || p.createdAtISO > m ? p.createdAtISO : m), "");
  const gosta = costumaPedir(pagos);
  const linhas = pagos.length ? [["Pedidos", inteiro(pagos.length)], ["Gastou", reais(gastou)], ["Por pedido", reais(gastou / pagos.length)], ["Última compra", haQuanto(ultima)]] : [];
  return (
    <div>
      <h3>Compras</h3>
      {linhas.length ? <dl className="wz-compras">{linhas.concat(gosta ? [["Costuma pedir", gosta]] : []).map(([nome, valor]) => <div key={nome}><dt className="dp-detalhe">{nome}</dt><dd>{valor}</dd></div>)}</dl> : <p className="dp-apoio">Ainda não comprou com este telefone.</p>}
    </div>
  );
}

/** Quem é o cliente da conversa. `pedidos`: todos os dele, do mais novo para o mais antigo. */
export default function DadosDoCliente({ c, pedidos, origem, equipe, lojaId, api, nomeUsuario, ocupado, enviarStatus, verPedido, controlar, fechar }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = () => { navigator.clipboard?.writeText(String(c.telefone || "")).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }).catch(() => {}); };
  const nomes = [...new Set([nomeUsuario, ...equipe, c.responsavel_nome].filter(Boolean))];
  return (
    <aside className="wz-quadro wz-cliente" aria-label="Dados do cliente">
      <div className="wz-cliente-topo">
        <div>
          <h2 className="pp-titulo-item">{nomeDe(c)}</h2>
          <button type="button" className="wz-telefone" onClick={copiar} title="Copiar o telefone">{formatarNumeroWhats(c.telefone)}{copiado && ", copiado"}</button>
        </div>
        <Botao variante="ghost" className="wz-fechar-cliente" onClick={fechar}>Fechar</Botao>
      </div>
      {c.nome_preferido && c.nome && c.nome !== c.nome_preferido && <p className="dp-detalhe wz-colado">No WhatsApp: {c.nome}</p>}
      <p className="dp-detalhe wz-colado" data-testid="situacao-cardapio">{situacaoDoCardapio(c)}</p>
      {pedidos.length > 0 && (
        <div>
          {pedidos.slice(0, 3).filter((p, i) => !i || !pedidoEncerrado(p)).map((p) => <Pedido key={p.id} p={p} ocupado={ocupado} enviarStatus={enviarStatus} verPedido={verPedido} />)}
        </div>
      )}
      <NotasInternas key={c.id} lojaId={lojaId} conversaId={c.id} api={api} nomeUsuario={nomeUsuario} />
      <Compras pedidos={pedidos} />
      {"responsavel_nome" in c && (
        <div>
          <h3>Esta conversa</h3>
          <div className="wz-campos">
            <select className="wz-campo pp-controle-livre" aria-label="Quem cuida" value={c.responsavel_nome || ""} disabled={!!ocupado} onChange={(e) => controlar({ responsavel_nome: e.target.value })}>
              <option value="">Quem cuida: ninguém</option>
              {nomes.map((n) => <option key={n} value={n}>Quem cuida: {n === nomeUsuario ? "você" : n}</option>)}
            </select>
            <select className="wz-campo pp-controle-livre" aria-label="Motivo do contato" value={c.motivo || ""} disabled={!!ocupado} onChange={(e) => controlar({ motivo: e.target.value || null })}>
              <option value="">Motivo: não marcado</option>
              {MOTIVOS.map((m) => <option key={m.id} value={m.id}>Motivo: {m.rotulo.toLowerCase()}</option>)}
            </select>
          </div>
        </div>
      )}
      {origem && <Origem origem={origem} />}
    </aside>
  );
}
