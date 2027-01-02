import { useEffect, useMemo, useState } from "react";
import { useParametrosCaixa } from "../../../hooks/useParametrosCaixa";
import { supabase } from "../../../lib/supabase";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Botao, Campo, Chave, Detalhe, Faixas, Itens, Pares, Passos, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { esperaDoChamado, estaAberto, PEDIU } from "./chamados.js";
import { SITUACOES, montarComanda, situacaoDosPedidos, tempo } from "./comandas.js";

const UNIDADE = ["mesa", "mesas"];
const SEM_LOCAL = "Sem local informado";
const numeroDe = (texto) => { const m = /(\d+)/.exec(texto || ""); return m ? Number(m[1]) : null; };
const ehMesa = (texto) => /^Mesa\b/i.test(texto || "");
const soDigitos = (texto, limite) => texto.replace(/\D/g, "").slice(0, limite);

/** Junta a mesa com as comandas em aberto e o chamado dela. */
function montarMesas(mesas, orders, chamados, taxaServico, agora) {
  const porMesa = new Map();
  orders.filter((o) => ehMesa(o.table) && o.paymentStatus !== "paid" && o.status !== "cancelled").forEach((o) => { const n = numeroDe(o.table); porMesa.set(n, [...(porMesa.get(n) || []), montarComanda(o, taxaServico, agora)]); });
  return [...mesas].sort((a, b) => a.numero - b.numero).map((m) => {
    const abertas = (porMesa.get(m.numero) || []).sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
    const chamado = chamados.filter((c) => estaAberto(c) && ehMesa(c.mesa) && numeroDe(c.mesa) === m.numero).sort((a, b) => String(a.criadoEmISO).localeCompare(String(b.criadoEmISO)))[0];
    return { ...m, inativa: m.active === false, abertas, chamado, sit: abertas.length ? situacaoDosPedidos(abertas.map((c) => c.pedido)) : null, total: abertas.reduce((t, c) => t + c.total, 0), minutos: abertas[0]?.minutos };
  });
}
const FILTRAR = { todas: () => true, chamando: (m) => !!m.chamado, ocupadas: (m) => m.abertas.length > 0, livres: (m) => !m.abertas.length && !m.inativa };
const estadoDe = (m) => (m.chamado ? PEDIU[m.chamado.tipo] || PEDIU.garcom : m.sit ? SITUACOES[m.sit][0] : m.inativa ? "Inativa" : "Livre");
const lugares = (m) => (m.capacidade ? plural(m.capacidade, ["lugar", "lugares"]) : "");

function Cartao({ m, aberta, abrir }) {
  const classe = m.chamado ? " op-chamando" : m.abertas.length ? " op-ocupada" : m.inativa ? " op-inativa" : "";
  return (
    <button type="button" className={`op-mesa${classe}`} aria-pressed={aberta} onClick={abrir} aria-label={`Mesa ${m.numero}: ${estadoDe(m)}${m.abertas.length ? `, ${reais(m.total)}, há ${tempo(m.minutos)}` : ""}`}>
      <span><b>{m.numero}</b>{tempo(m.minutos)}</span>
      <span>{estadoDe(m)}</span>
      <span>{m.abertas.length ? reais(m.total) : m.nome && !/^mesa\s*\d+$/i.test(m.nome) ? m.nome : lugares(m)}</span>
    </button>
  );
}

const rascunhoDe = (m) => ({ numero: m ? String(m.numero) : "", nome: m?.nome || "", capacidade: m?.capacidade ? String(m.capacidade) : "", localizacao: m?.localizacao || "" });

function Cadastro({ mesa, locais, salvar, alternar, fechar }) {
  const [f, setF] = useState(() => rascunhoDe(mesa));
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo, limite) => (e) => setF({ ...f, [campo]: limite ? soDigitos(e.target.value, limite) : e.target.value });
  const valido = parseInt(f.numero, 10) > 0;
  const gravar = async (e) => { e.preventDefault(); if (!valido || salvando) return; setSalvando(true); await salvar(f); setSalvando(false); };
  return (
    <Detalhe titulo={mesa ? `Editar mesa ${mesa.numero}` : "Nova mesa"} sub={mesa ? "Vale na hora para o tablet e o QR Code." : "Fica disponível na hora para o tablet e o QR Code."} fechar={fechar}>
      <form className="op-campos" onSubmit={gravar}>
        <Campo rotulo="Número" value={f.numero} onChange={mudar("numero", 3)} type="tel" inputMode="numeric" placeholder="21" autoFocus={!mesa} />
        <Campo rotulo="Nome, se tiver" value={f.nome} onChange={mudar("nome")} placeholder="Mesa da janela" />
        <Campo rotulo="Lugares" value={f.capacidade} onChange={mudar("capacidade", 2)} type="tel" inputMode="numeric" placeholder="4" />
        <Campo rotulo="Onde fica" value={f.localizacao} onChange={mudar("localizacao")} placeholder="Salão, varanda, balcão" list="op-locais" />
        <datalist id="op-locais">{locais.map((l) => <option key={l} value={l} />)}</datalist>
        <button type="submit" className="rs-bt rs-principal" disabled={!valido || salvando}>{salvando ? "Salvando" : "Salvar mesa"}</button>
      </form>
      {mesa && <Chave rotulo={mesa.inativa ? "Inativa, não recebe pedidos" : "Ativa, recebendo pedidos"} ligada={!mesa.inativa} mudar={alternar} />}
    </Detalhe>
  );
}

function DetalheDaMesa({ m, fechar, editar, alternar, verComanda, atender, assumir, responsavel }) {
  const c = m.abertas[0];
  const varias = m.abertas.length > 1;
  return (
    <Detalhe titulo={`Mesa ${m.numero}`} sub={[m.nome && !/^mesa\s*\d+$/i.test(m.nome) ? m.nome : "", m.localizacao, lugares(m)].filter(Boolean).join(", ")} fechar={fechar}>
      {m.chamado && (
        <div className="op-chamada"><span>{estadoDe(m)}, {esperaDoChamado(m.chamado)}{responsavel && `. Com ${responsavel}`}</span>
          {m.chamado.atendidoPor == null ? <Botao variante="ghost" onClick={() => assumir(m.chamado.id)}>Atender</Botao> : <Botao variante="ghost" onClick={() => atender(m.chamado.id)}>Concluir</Botao>}</div>
      )}
      {c ? (
        <>
          <Passos etapa={SITUACOES[m.sit][1]} texto={`${SITUACOES[m.sit][0]}, aberta há ${tempo(m.minutos)}`} />
          <Itens itens={m.abertas.flatMap((x) => x.itens).map((i) => [`${i.qtd} ${i.nome}`, reais(i.valor), i.obs])} />
          <Pares itens={[[varias ? "Comandas" : "Comanda", m.abertas.map((x) => x.nome.replace(/^Comanda /, "")).join(", ")], ["Cliente", [...new Set(m.abertas.map((x) => x.cliente).filter(Boolean))].join(", ") || "Sem nome"],
            ["Taxa de serviço", reais(m.abertas.reduce((t, x) => t + x.taxa, 0))], ["Total", reais(m.total), true]]} />
        </>
      ) : <Pares itens={[["Situação", estadoDe(m)]]} />}
      <div className="op-botoes">
        {verComanda && m.abertas.map((x) => <Botao key={x.id} onClick={() => verComanda(x.id)}>{varias ? `Ver ${x.nome.toLowerCase()}` : "Ver comanda"}</Botao>)}
        <Botao variante="ghost" onClick={editar}>Editar mesa</Botao>
        {!c && <Botao variante="ghost" onClick={alternar}>{m.inativa ? "Ativar" : "Inativar"}</Botao>}
      </div>
    </Detalhe>
  );
}

const COLUNAS = [
  { id: "numero", titulo: "Mesa", de: (m) => `Mesa ${m.numero}` }, { id: "nome", titulo: "Nome", de: (m) => m.nome }, { id: "local", titulo: "Onde fica", de: (m) => m.localizacao }, { id: "lugares", titulo: "Lugares", tipo: "inteiro", de: (m) => m.capacidade },
  { id: "situacao", titulo: "Situação", de: estadoDe }, { id: "cliente", titulo: "Cliente", de: (m) => m.abertas.map((c) => c.cliente).filter(Boolean).join(", ") }, { id: "tempo", titulo: "Aberta há", tipo: "minutos", de: (m) => m.minutos },
  { id: "total", titulo: "Em aberto", tipo: "reais", de: (m) => (m.abertas.length ? m.total : null) },
];

/** Operação › Mesas: o mapa do salão. Mesa não é excluída (migration 122): só ativa e inativa, para preservar o histórico. */
export default function Mesas({ mesas = [], mesasErro = "", addMesa, editarMesa, toggleMesa, orders = [], chamados = [], usuarios = [], atenderChamado = async () => {}, assumirChamado = async () => {}, verComanda, lojaId = null, nomeLoja, telas, irPara }) {
  const [faixa, setFaixa] = useState("todas");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState(null); // { id } | { id, editar } | { nova }
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState !== "hidden") setAgora(new Date()); }, 30000); return () => clearInterval(t); }, []);
  const { parametros } = useParametrosCaixa(supabase, lojaId);
  const todas = useMemo(() => montarMesas(mesas, orders, chamados, parametros.taxaServico, agora), [mesas, orders, chamados, parametros.taxaServico, agora]);

  const termo = busca.trim().toLowerCase().replace(/^mesa\s*/, "");
  const combina = (m) => !termo || String(m.numero) === String(Number(termo)) || [m.nome, m.localizacao, ...m.abertas.flatMap((c) => [c.cliente, c.nome, c.codigo])].some((x) => String(x || "").toLowerCase().includes(termo));
  const visiveis = todas.filter((m) => FILTRAR[faixa](m) && combina(m));
  const quantas = (f) => todas.filter(FILTRAR[f]);
  const locais = [...new Set(todas.map((m) => m.localizacao?.trim()).filter(Boolean))];
  const grupos = [...locais, SEM_LOCAL].map((nome) => { const de = (l) => l.filter((m) => (m.localizacao?.trim() || SEM_LOCAL) === nome); return { nome, lista: de(visiveis), total: de(todas) }; }).filter((g) => g.lista.length);
  const esperando = quantas("chamando").filter((m) => m.chamado.atendidoPor == null);
  const maisAntigo = esperando.sort((a, b) => String(a.chamado.criadoEmISO).localeCompare(String(b.chamado.criadoEmISO)))[0];
  const mesa = vista?.id != null && todas.find((m) => m.id === vista.id);
  const fechar = () => setVista(null);
  const nome = (id) => (id == null ? "" : usuarios.find((u) => String(u.id) === String(id))?.name || "a equipe");

  const detalhe = vista?.nova
    ? <Cadastro key="nova" locais={locais} fechar={fechar} salvar={async (f) => { if (await addMesa(f)) fechar(); }} />
    : mesa && (vista.editar
      ? <Cadastro key={`e${mesa.id}`} mesa={mesa} locais={locais} fechar={() => setVista({ id: mesa.id })} alternar={() => toggleMesa(mesa.id)} salvar={async (f) => { await editarMesa(mesa.id, f); setVista({ id: mesa.id }); }} />
      : <DetalheDaMesa key={mesa.id} m={mesa} fechar={fechar} editar={() => setVista({ id: mesa.id, editar: true })} alternar={() => toggleMesa(mesa.id)} verComanda={verComanda} atender={atenderChamado} assumir={assumirChamado} responsavel={mesa.chamado && nome(mesa.chamado.atendidoPor)} />);

  return (
    <Tela id="mesas" titulo="Mesas" apoio={esperando.length ? `${plural(esperando.length, ["mesa esperando", "mesas esperando"])} alguém` : "Nenhuma mesa chamando"} telas={telas} irPara={irPara} aberto={!!detalhe}
      acoes={<Botao onClick={() => setVista({ nova: true })}>Nova mesa</Botao>}>
      {mesas.length > 0 && !mesasErro && <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todas", nome: "Todas as mesas", valor: inteiro(todas.length), nota: plural(todas.reduce((t, m) => t + (m.capacidade || 0), 0), ["lugar", "lugares"]) },
        { id: "chamando", nome: "Chamando", valor: inteiro(quantas("chamando").length), nota: maisAntigo ? `a maior espera ${esperaDoChamado(maisAntigo.chamado, agora)}` : "ninguém esperando" },
        { id: "ocupadas", nome: "Ocupadas", valor: inteiro(quantas("ocupadas").length), nota: `${reais(todas.reduce((t, m) => t + m.total, 0))} em aberto` },
        { id: "livres", nome: "Livres", valor: inteiro(quantas("livres").length), nota: "prontas para receber" },
      ]} />}
      <div className="rs-corpo">
        {mesasErro ? <section className="dp-cartao op-quadro" role="alert"><Vazio titulo="Falha ao carregar as mesas.">{mesasErro}</Vazio></section> : (
          <Quadro className="rs-pesquisa" titulo="Mapa das mesas" apoio={plural(visiveis.length, UNIDADE)} busca={busca} buscar={mesas.length > 1 ? setBusca : undefined} dica="Mesa, cliente ou comanda"
            exportacao={mesas.length ? { titulo: "Mesas", unidade: UNIDADE, colunas: COLUNAS, linhas: visiveis, loja: nomeLoja } : undefined}>
            {grupos.map((g) => (
              <div key={g.nome}>
                <p className="op-local"><b>{g.nome === SEM_LOCAL && !locais.length ? "Salão" : g.nome}</b><span className="dp-detalhe">{g.total.filter((m) => m.abertas.length).length} de {g.total.length} ocupadas</span></p>
                <ul className="op-mapa">{g.lista.map((m) => <li key={m.id}><Cartao m={m} aberta={mesa ? mesa.id === m.id : false} abrir={() => setVista({ id: m.id })} /></li>)}</ul>
              </div>
            ))}
            {!visiveis.length && (mesas.length ? <Vazio>Nenhuma mesa aqui. Mude a busca ou o filtro.</Vazio> : <Vazio titulo="Nenhuma mesa cadastrada.">Cadastre a primeira em Nova mesa.</Vazio>)}
          </Quadro>
        )}
        {detalhe}
      </div>
    </Tela>
  );
}
