import React, { useMemo, useState } from "react";
import { regraDigitadaAoVivo } from "../../../app/fidelidadeAoVivo.js";
import { fidelidadeHabilitada } from "../../../lib/fidelidade.js";
import { rotuloDoLancamento } from "../../../lib/relatorios/pontos.js";
import { Cartao } from "../../../components/painel/Cartao.jsx";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { Barras } from "../resultados/Painel.jsx";
import { BotoesDeExportar } from "../../../components/painel/Pesquisa.jsx";
import { plural } from "../../../components/painel/formatos.js";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { Botao, Campo, Chave, Detalhe, Faixas, Linha, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { exportarLista } from "../../../components/painel/lista.js";
import { AvisoGeral, CampoReais, Excluir } from "../../../components/painel/PecasDeCadastro.jsx";
import { numeroDeTexto } from "../../../lib/valorEmReais.js";

const PontosUsadosVencidos = React.lazy(() => import("../fidelidade/PontosUsadosVencidos.jsx"));
const HistoricoDoCliente = React.lazy(() => import("../fidelidade/HistoricoDoCliente.jsx"));
const PONTOS = ["ponto", "pontos"];
const ativa = (r) => r.ativo !== false;

function Recompensa({ recompensa, salvar, fechar }) {
  const [f, setF] = useState({ nome: recompensa?.nome || "", descricao: recompensa?.descricao || "", pontos: recompensa?.pontosNecessarios != null ? String(recompensa.pontosNecessarios) : "" });
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  async function gravar(e) {
    e.preventDefault();
    const falta = !f.nome.trim() ? "Informe o que o cliente ganha." : !(Number(f.pontos) > 0) ? "Informe quantos pontos custa." : "";
    if (falta) { setEstado({ salvando: false, aviso: { tipo: "erro", texto: falta } }); return; }
    setEstado({ salvando: true, aviso: null });
    await salvar({ nome: f.nome.trim(), descricao: f.descricao.trim(), pontosNecessarios: Number(f.pontos) });
  }
  return (
    <Detalhe titulo={recompensa ? recompensa.nome : "Nova recompensa"} sub="O caixa confirma a troca na hora." fechar={fechar}>
      <form className="op-campos" onSubmit={gravar}>
        <Campo rotulo="O que o cliente ganha" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Sobremesa da casa" autoFocus={!recompensa} />
        <Campo rotulo="Descrição" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Opcional" />
        <Campo rotulo="Quantos pontos" inputMode="numeric" value={f.pontos} onChange={(e) => setF({ ...f, pontos: e.target.value.replace(/\D/g, "").slice(0, 7) })} placeholder="100" />
        <Aviso aviso={estado.aviso} />
        <button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar recompensa"}</button>
      </form>
    </Detalhe>
  );
}

function Regra({ regra, ligada, api }) {
  const [f, setF] = useState({ valor: regra?.valorPorPonto ?? 1, resgate: String(regra?.pontosPorReal ?? 100), validade: String(regra?.validadeDias ?? "") });
  const { vppLive, pprLive, regraLiveAtiva, ptsEmCem, creditoCem } = regraDigitadaAoVivo(f.valor, f.resgate);
  const gravar = (ativo) => api?.salvarRegra({ valorPorPonto: vppLive, pontosPorReal: pprLive, ativo, ...(regra?.temValidade ? { validadeDias: f.validade } : {}) });
  return (
    <section className="dp-cartao op-quadro op-abaixo" aria-label="Regra de pontos">
      <h2 className="pp-titulo-item">Regra de pontos</h2>
      <p className="dp-detalhe">{regraLiveAtiva ? `Uma compra de ${reais(100)} gera ${plural(ptsEmCem, PONTOS)}, que valem ${reais(creditoCem)} de desconto.` : "Com zero, o cliente não junta nem troca pontos. O saldo de cada um fica guardado."}</p>
      <div className="ge-chaves"><Chave rotulo={ligada ? "Programa ligado" : "Programa desligado, as compras não geram pontos"} ligada={ligada} mudar={(v) => gravar(v && regraLiveAtiva)} /></div>
      <div className="ge-campos">
        <CampoReais id="ge-fid-ganho" rotulo="Gastando quanto ganha 1 ponto" valor={numeroDeTexto(String(f.valor).replace(".", ","))} mudar={(v) => setF((a) => ({ ...a, valor: v ?? 0 }))} />
        <Campo rotulo="Quantos pontos descontam R$ 1,00" inputMode="numeric" value={f.resgate} onChange={(e) => setF({ ...f, resgate: e.target.value.replace(/\D/g, "").slice(0, 6) })} />
        {regra?.temValidade && <Campo rotulo="Validade em dias" inputMode="numeric" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="Não vencem" ajuda="Vale para os pontos novos." />}
      </div>
      <div className="op-botoes" style={{ marginTop: 14 }}><Botao onClick={() => gravar(regraLiveAtiva && (ligada || !regra))}>Salvar regra</Botao></div>
    </section>
  );
}

const noMes = (iso, agora) => { const d = new Date(iso); return d.getMonth() === agora.getMonth() && d.getFullYear() === agora.getFullYear(); };
const somar = (l) => l.reduce((s, t) => s + (Number(t.pontos) || 0), 0);
const COLUNAS_CLIENTES = [{ id: "nome", titulo: "Cliente" }, { id: "telefone", titulo: "Telefone", de: (c) => c.telefone || "" }, { id: "pontos", titulo: "Pontos", tipo: "inteiro" }];

/** Gestão › Fidelidade: recompensas, regra de pontos e quem tem mais pontos. */
export default function Fidelidade({ supabase, lojaId = null, regra, recompensas = [], transacoes = [], clientes = [], api, nomeLoja, telas, irPara }) {
  const [faixa, setFaixa] = useState("todas");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState(null); // { nova } | { id }
  const [excluir, setExcluir] = useState(null);
  const [historico, setHistorico] = useState(null);
  const ligada = fidelidadeHabilitada(regra);
  const d = useMemo(() => {
    const agora = new Date(), doMes = transacoes.filter((t) => noMes(t.criadoEmISO, agora)), saldo = new Map();
    for (const t of transacoes) if (t.clienteId != null) saldo.set(t.clienteId, (saldo.get(t.clienteId) || 0) + t.pontos);
    return {
      saldo: clientes.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, pontos: saldo.get(c.id) || 0 })).filter((c) => c.pontos > 0).sort((a, b) => b.pontos - a.pontos),
      ganhos: somar(doMes.filter((t) => t.tipo === "earn")), usados: Math.abs(somar(doMes.filter((t) => t.tipo === "redeem"))), emitidos: somar(transacoes.filter((t) => t.tipo === "earn")), resgatados: Math.abs(somar(transacoes.filter((t) => t.tipo === "redeem"))),
    };
  }, [transacoes, clientes]);
  const passa = { todas: () => true, noAr: ativa, paradas: (r) => !ativa(r) };
  const termo = busca.trim().toLowerCase();
  const lista = faixa === "pontos" ? [] : recompensas.filter(passa[faixa]).filter((r) => !termo || `${r.nome} ${r.descricao || ""}`.toLowerCase().includes(termo));
  const editando = vista?.id != null && recompensas.find((r) => r.id === vista.id);
  const nomeDo = useMemo(() => new Map(clientes.map((c) => [c.id, c.nome])), [clientes]);
  const movimentos = { titulo: "Movimentações de pontos", unidade: ["movimentação", "movimentações"], loja: nomeLoja, linhas: transacoes, colunas: [{ id: "data", titulo: "Data", de: (t) => (t.criadoEmISO ? new Date(t.criadoEmISO).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "") }, { id: "cliente", titulo: "Cliente", de: (t) => nomeDo.get(t.clienteId) || "" }, { id: "tipo", titulo: "Tipo", de: rotuloDoLancamento }, { id: "pontos", titulo: "Pontos", tipo: "inteiro" }, { id: "descricao", titulo: "Descrição", de: (t) => t.descricao || "" }] };
  async function salvar(dados) {
    if (editando) await api?.editarRecompensa?.(editando.id, dados); else await api?.addRecompensa?.(dados);
    setVista(null);
  }
  return (
    <Tela id="fidelidade" titulo="Fidelidade" apoio={ligada ? "Programa ligado. O cliente junta pontos a cada compra" : "Programa desligado. As compras não geram pontos"} telas={telas} irPara={irPara} aberto={!!(vista?.nova || editando)} acoes={<Botao onClick={() => { setFaixa("todas"); setVista({ nova: true }); }}>Nova recompensa</Botao>}>
      <Faixas valor={faixa} mudar={(f) => { setFaixa(f); setVista(null); }} itens={[
        { id: "todas", nome: "Recompensas", valor: inteiro(recompensas.length), nota: "para trocar por pontos" }, { id: "noAr", nome: "No ar", valor: inteiro(recompensas.filter(ativa).length), nota: "o cliente já pode trocar" },
        { id: "paradas", nome: "Pausadas", valor: inteiro(recompensas.filter((r) => !ativa(r)).length), nota: "fora do programa" }, { id: "pontos", nome: "Usados neste mês", valor: inteiro(d.usados), nota: "ver usados e vencidos" },
      ]} />
      {!regra && <AvisoGeral aviso={{ tipo: "ok", texto: "Salve a regra de pontos abaixo para começar o programa." }} />}
      {faixa === "pontos" ? <React.Suspense fallback={<p className="dp-vazio">Carregando</p>}><PontosUsadosVencidos supabase={supabase} lojaId={lojaId} nomeLoja={nomeLoja} /></React.Suspense> : (
        <>
          <div className="rs-corpo">
            <Quadro className="rs-pesquisa" titulo="Recompensas" apoio="O que o cliente troca com os pontos" busca={busca} buscar={recompensas.length > 1 ? setBusca : undefined} dica="Nome da recompensa">
              <ul className="op-linhas" aria-label="Recompensas">
                {lista.map((r) => (
                  <Linha key={r.id} lado={[inteiro(r.pontosNecessarios), r.pontosNecessarios === 1 ? "ponto" : "pontos"]} titulo={r.nome} situacao={ativa(r) ? "No ar" : "Pausada"} tom={ativa(r) ? "bom" : ""} texto={r.descricao}>
                    <Botao variante="ghost" aria-label={`Editar ${r.nome}`} onClick={() => setVista({ id: r.id })}>Editar</Botao>
                    <Botao variante="ghost" aria-label={`${ativa(r) ? "Pausar" : "Ligar"} ${r.nome}`} onClick={() => api?.editarRecompensa?.(r.id, { ativo: !ativa(r) })}>{ativa(r) ? "Pausar" : "Ligar"}</Botao>
                    <Botao variante="danger" aria-label={`Excluir ${r.nome}`} onClick={() => setExcluir(r)}>Excluir</Botao>
                  </Linha>
                ))}
              </ul>
              {!lista.length && (recompensas.length ? <Vazio>Nenhuma recompensa aqui. Mude a busca ou o filtro.</Vazio> : <Vazio titulo="Nenhuma recompensa cadastrada.">Crie a primeira para o cliente ter o que trocar.</Vazio>)}
            </Quadro>
            {(vista?.nova || editando) && <Recompensa key={editando ? editando.id : "nova"} recompensa={editando || null} salvar={salvar} fechar={() => setVista(null)} />}
          </div>
          <Regra key={`${regra?.id}:${regra?.valorPorPonto}:${regra?.pontosPorReal}:${regra?.validadeDias}`} regra={regra} ligada={ligada} api={api} />
          <div className="op-tres">
            <Cartao titulo="Mais pontos guardados" vazio={!d.saldo.length && "Os pontos aparecem depois da primeira compra."}>
              <ul className="op-itens">{d.saldo.slice(0, 5).map((c) => <li key={c.id} style={{ alignItems: "center" }}><button type="button" className="rs-link" aria-label={`Histórico de ${c.nome}`} onClick={() => setHistorico(c.id)}>{c.nome}</button><span>{inteiro(c.pontos)}</span></li>)}</ul>
              <div style={{ marginTop: 14 }}><BotoesDeExportar exportar={(f) => exportarLista(f, { titulo: "Pontos por cliente", unidade: ["cliente", "clientes"], colunas: COLUNAS_CLIENTES, linhas: d.saldo, loja: nomeLoja })} /></div>
            </Cartao>
            <Cartao titulo="Pontos deste mês" vazio={!d.ganhos && !d.usados && "Nenhum ponto neste mês."}><Barras itens={[{ nome: "Ganhos", valor: d.ganhos }, { nome: "Usados", valor: d.usados }]} texto={inteiro} /></Cartao>
            <Cartao titulo="Desde o começo" vazio={!d.emitidos && "Nenhum ponto ainda."}><Barras itens={[{ nome: "Ganhos", valor: d.emitidos }, { nome: "Usados", valor: d.resgatados }]} texto={inteiro} /><div style={{ marginTop: 14 }}><BotoesDeExportar exportar={(f) => exportarLista(f, movimentos)} desativado={!transacoes.length} /></div></Cartao>
          </div>
        </>
      )}
      {historico != null && <React.Suspense fallback={null}><HistoricoDoCliente supabase={supabase} lojaId={lojaId} clienteId={historico} onFechar={() => setHistorico(null)} /></React.Suspense>}
      {excluir && <Excluir titulo="Excluir recompensa?" nome={excluir.nome} texto="Ela sai do programa." excluir={async () => { await api?.removerRecompensa?.(excluir.id); }} fechar={() => setExcluir(null)} />}
    </Tela>
  );
}
