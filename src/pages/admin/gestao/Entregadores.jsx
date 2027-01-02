import { useCallback, useEffect, useMemo, useState } from "react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { pedidoCombinaBuscaCompleta } from "../../../lib/buscaPedido.js";
import { formatarMinutos, listarEntregadores, mensagemDeErroEntrega, minhasEntregas, salvarEntregador, vincularUsuarioEntregador } from "../../../lib/entregadoresApi";
import { mascaraTelefone } from "../../../lib/masks";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";
import { chaveEntregador, distribuicaoRota, entregasEmRota, entregasNoIntervalo, entregasPorEntregador, pontualidade, resumoEntregas, valorDaEntrega } from "../../../lib/relatorios/analiseEntregas.js";
import { intervaloAnterior, intervaloPeriodo } from "../../../lib/relatorios/analiseVendas.js";
import { AvisoGps, CardEntrega } from "../../operacional/OpEntregas.jsx";
import { useEnvioGps } from "../../operacional/useEnvioGps.js";
import { Cartao } from "../../../components/painel/Cartao.jsx";
import { inteiro, pct, reais } from "../../../components/painel/valores.js";
import AlertasEntregas from "../entregadores/AlertasEntregas.jsx";
import { EntregaNaRua, EntregasDoPeriodo } from "../entregadores/LinhasEntrega.jsx";
import MapaEntregasAoVivo from "../entregadores/MapaEntregasAoVivo.jsx";
import { Barras } from "../resultados/Painel.jsx";
import TabelaDaTela from "../resultados/TabelaDaTela.jsx";
import { plural } from "../../../components/painel/formatos.js";
import { Botao, Campo, Chave, Detalhe, Faixas, Linha, Pares, Quadro, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { AvisoGeral } from "../../../components/painel/PecasDeCadastro.jsx";

const ENTREGAS = ["entrega", "entregas"];
const PRAZO = 45;
const minutos = (v) => (v == null ? "—" : formatarMinutos(v));

/** Relógio que anda a cada 30 s, para o "há X minutos" não congelar. */
function useAgora() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setAgora(new Date()), 30000); return () => clearInterval(id); }, []);
  return agora;
}

/** Só para quem é entregador e está com pedido: confirma com o código do cliente (5 tentativas, migration 292). */
function MinhasEntregas() {
  const [lista, setLista] = useState([]);
  const buscar = useCallback(() => minhasEntregas().then(setLista).catch(() => setLista([])), []);
  useEffect(() => { buscar(); }, [buscar]);
  const naRua = lista.filter((p) => !p.entregueClienteEm);
  const gps = useEnvioGps(naRua.length > 0);
  if (!naRua.length) return null;
  return (
    <Quadro className="ge-aviso" titulo="Confirmar minhas entregas" apoio="Digite o código de 4 números que o cliente informar">
      <div className="grid gap-3 md:grid-cols-2" style={{ marginTop: 14 }} aria-label="Minhas entregas"><div className="md:col-span-2"><AvisoGps status={gps} /></div>{naRua.map((p) => <CardEntrega key={p.id} pedido={p} onConfirmado={buscar} />)}</div>
    </Quadro>
  );
}

function Cadastro({ entregador, lojaId, usuarios, definirAcessos, pronto, fechar }) {
  const [f, setF] = useState({ nome: entregador?.nome || "", telefone: entregador?.telefone || "", usuario: String(entregador?.usuarioId ?? ""), ativo: entregador?.ativo !== false });
  const [estado, setEstado] = useState({ salvando: false, aviso: null });
  const loja = entregador?.lojaId ?? lojaId;
  const daLoja = (usuarios || []).filter((u) => u.active !== false && !u.superAdmin && (loja == null || Number(u.lojaId) === Number(loja)));
  async function gravar(e) {
    e.preventDefault();
    if (f.nome.trim().length < 2) return setEstado({ salvando: false, aviso: { tipo: "erro", texto: "Informe o nome." } });
    setEstado({ salvando: true, aviso: null });
    try {
      const salvo = await salvarEntregador({ id: entregador?.id ?? null, lojaId, nome: f.nome.trim(), telefone: f.telefone.replace(/\D/g, ""), ativo: f.ativo });
      const antes = String(entregador?.usuarioId ?? ""), id = entregador?.id ?? salvo?.id;
      if (usuarios && f.usuario !== antes && id != null) {
        const achar = (u) => usuarios.find((x) => String(x.id) === u), novo = achar(f.usuario), antigo = achar(antes);
        await vincularUsuarioEntregador(id, novo?.id ?? null);
        // O acesso "Entregas" do aplicativo acompanha a ligação.
        if (antigo) await definirAcessos?.(antigo.id, (antigo.accessIds || []).filter((a) => a !== "op_entregas"));
        if (novo && !(novo.accessIds || []).includes("op_entregas")) await definirAcessos?.(novo.id, [...(novo.accessIds || []), "op_entregas"]);
      }
      return pronto(`${f.nome.trim()} ${entregador ? "atualizado" : "cadastrado"}.`);
    } catch (erro) { return setEstado({ salvando: false, aviso: { tipo: "erro", texto: mensagemDeErroEntrega(erro) } }); }
  }
  return (
    <Detalhe titulo={entregador ? entregador.nome : "Novo entregador"} sub="Aparece para o caixa na hora de despachar." fechar={fechar}>
      <form className="op-campos" onSubmit={gravar}>
        <Campo rotulo="Nome" value={f.nome} maxLength={80} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Nome completo" autoFocus={!entregador} />
        <Campo rotulo="Telefone" inputMode="numeric" value={mascaraTelefone(f.telefone)} onChange={(e) => setF({ ...f, telefone: e.target.value.replace(/\D/g, "").slice(0, 11) })} placeholder="(18) 99999-0000" />
        {usuarios && <Campo rotulo="Usuário do aplicativo" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value })} opcoes={[["", "Sem acesso ao aplicativo"], ...daLoja.map((u) => [String(u.id), `${u.name} (${u.email})`])]} ajuda="Com o usuário, o pedido vai para o celular dele e ele confirma a entrega com o código do cliente." />}
        {entregador && <Chave rotulo="Trabalhando" ligada={f.ativo} mudar={(v) => setF({ ...f, ativo: v })} />}
        <Aviso aviso={estado.aviso} />
        <button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar entregador"}</button>
      </form>
    </Detalhe>
  );
}

const COLUNAS = [
  { id: "nome", titulo: "Entregador" }, { id: "entregas", titulo: "Entregas", tipo: "inteiro", de: (g) => g.resumo.entregas, forte: true }, { id: "codigo", titulo: "Com código", tipo: "inteiro", de: (g) => g.resumo.confirmadas },
  { id: "saida", titulo: "Até sair", de: (g) => minutos(g.resumo.mediaSaidaMin), ordem: (g) => g.resumo.mediaSaidaMin }, { id: "rota", titulo: "Na rua", de: (g) => minutos(g.resumo.mediaRotaMin), ordem: (g) => g.resumo.mediaRotaMin }, { id: "total", titulo: "Do pedido à entrega", de: (g) => minutos(g.resumo.mediaTotalMin), ordem: (g) => g.resumo.mediaTotalMin },
  { id: "valor", titulo: "Valor", tipo: "reais", de: (g) => g.resumo.valor }, { id: "taxas", titulo: "Taxas", tipo: "reais", de: (g) => g.resumo.taxas },
];

/** Gestão › Entregadores: quem está na rua, quem está livre, a equipe e o desempenho no período. */
export default function Entregadores({ lojaInfo, orders = [], usuarios = null, definirAcessos = null, telas, irPara }) {
  const lojaId = lojaInfo?.id ?? null;
  const agora = useAgora();
  const [faixa, setFaixa] = useState("rua");
  const [vista, setVista] = useState(null); // { novo } | { id } | { grupo }
  const [busca, setBusca] = useState("");
  const [equipe, setEquipe] = useState({ lista: [], carregando: true, erro: "" });
  const [aviso, setAviso] = useState(null);
  const [periodo, setPeriodo] = useState("30");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const carregar = useCallback(() => listarEntregadores(lojaId).then((lista) => setEquipe({ lista, carregando: false, erro: "" })).catch((e) => setEquipe((x) => ({ ...x, carregando: false, erro: mensagemDeErroEntrega(e) }))), [lojaId]);
  useEffect(() => { carregar(); }, [carregar]);

  const naRua = useMemo(() => entregasEmRota(orders, agora), [orders, agora]);
  const chaves = new Set(naRua.map(chaveEntregador));
  const ocupado = (e) => chaves.has(`id:${e.id}`), ativos = equipe.lista.filter((e) => e.ativo), livres = ativos.filter((e) => !ocupado(e));
  const d = useMemo(() => {
    const atuais = periodo === "tudo" ? orders.filter((o) => o.saiuEntregaEmISO && o.status !== "cancelled") : entregasNoIntervalo(orders, intervaloPeriodo(periodo, ini, fim)), antes = intervaloAnterior(periodo, ini, fim);
    const grupos = entregasPorEntregador(atuais).map((g) => ({ ...g, id: g.chave, prazo: pontualidade(g.entregas, PRAZO) })), horas = {};
    for (const o of atuais) { const h = new Date(o.saiuEntregaEmISO).getHours(); horas[h] = (horas[h] || 0) + 1; }
    return { grupos, resumo: resumoEntregas(atuais), antes: antes ? entregasNoIntervalo(orders, antes).length : null, faixas: distribuicaoRota(atuais), horas: Object.entries(horas).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([h, valor]) => ({ nome: `${h}h às ${(Number(h) + 1) % 24}h`, valor })) };
  }, [orders, periodo, ini, fim]);
  const deCada = new Map(d.grupos.map((g) => [g.chave, g]));
  const rotulo = rotuloPeriodoSelecionado(periodo, ini, fim), r = d.resumo;
  const termo = busca.trim().toLowerCase();
  const ruaVista = naRua.filter((o) => pedidoCombinaBuscaCompleta(o, busca)), pessoas = (faixa === "livres" ? livres : equipe.lista).filter((e) => !termo || e.nome.toLowerCase().includes(termo));
  const editando = vista?.id != null && equipe.lista.find((e) => e.id === vista.id), grupo = vista?.grupo && deCada.get(vista.grupo);
  const tabela = useMemo(() => ({
    titulo: "Desempenho de cada um", unidade: ["entregador", "entregadores"], busca: "Entregador, pedido ou cliente", abre: "entregador", linhas: d.grupos, colunas: COLUNAS, combina: (g, b) => g.entregas.some((o) => pedidoCombinaBuscaCompleta(o, b)), vazio: "Nenhuma entrega neste período.",
    noCelular: (g) => ({ detalhe: `${minutos(g.resumo.mediaRotaMin)} na rua. ${reais(g.resumo.valor)}` }),
  }), [d.grupos]);
  const mudarFaixa = (f) => { setFaixa(f); setVista(null); setBusca(""); };
  const aberto = !!(vista?.novo || editando || grupo);

  return (
    <Tela id="entregadores" titulo="Entregadores" apoio="Quem está na rua e quem está livre" telas={telas} irPara={irPara} aberto={aberto}
      acoes={<>{faixa === "periodo" && <FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />}<Botao onClick={() => { mudarFaixa("equipe"); setVista({ novo: true }); setAviso(null); }}>Novo entregador</Botao></>}>
      <Faixas valor={faixa} mudar={mudarFaixa} itens={[
        { id: "rua", nome: "Na rua agora", valor: inteiro(naRua.length), nota: naRua.length ? reais(naRua.reduce((s, o) => s + valorDaEntrega(o), 0)) : "ninguém saiu" }, { id: "livres", nome: "Livres", valor: inteiro(livres.length), nota: "prontos para sair" },
        { id: "equipe", nome: "Equipe", valor: inteiro(ativos.length), nota: "trabalhando" }, { id: "periodo", nome: "Desempenho", valor: inteiro(r.entregas), nota: `${r.entregas === 1 ? "entrega" : "entregas"}, ${rotulo.toLowerCase()}` },
      ]} />
      <AvisoGeral aviso={aviso || (equipe.erro && { tipo: "erro", texto: equipe.erro })} />
      <MinhasEntregas />
      {faixa === "rua" && (
        <>
          <AlertasEntregas lojaId={lojaId} orders={orders} />
          <Quadro titulo="Na rua agora" apoio="Quem saiu primeiro vem antes" busca={busca} buscar={naRua.length > 1 ? setBusca : undefined} dica="Pedido, cliente ou entregador">
            <ul className="op-linhas" aria-label="Entregas na rua">{ruaVista.map((o) => <EntregaNaRua key={o.id} pedido={o} agora={agora} />)}</ul>
            {!ruaVista.length && (naRua.length ? <Vazio>Nenhuma entrega com essa busca.</Vazio> : <Vazio titulo="Nenhuma entrega na rua.">Quando o caixa despachar um pedido, ele aparece aqui até o entregador confirmar.</Vazio>)}
          </Quadro>
          <div className="op-abaixo"><MapaEntregasAoVivo lojaId={lojaId} /></div>
        </>
      )}
      {(faixa === "livres" || faixa === "equipe") && (
        <div className="rs-corpo">
          <Quadro className="rs-pesquisa" titulo={faixa === "livres" ? "Livres" : "Equipe"} apoio={plural(pessoas.length, ["entregador", "entregadores"])} busca={busca} buscar={equipe.lista.length > 1 ? setBusca : undefined} dica="Nome do entregador">
            <ul className="op-linhas" aria-label="Entregadores">
              {pessoas.map((e) => {
                const g = deCada.get(`id:${e.id}`), usuario = (usuarios || []).find((u) => String(u.id) === String(e.usuarioId));
                return <Linha key={e.id} titulo={e.nome} situacao={!e.ativo ? "Parado" : ocupado(e) ? "Na rua" : "Livre"} tom={!e.ativo ? "" : ocupado(e) ? "atencao" : "bom"} texto={g ? `${plural(g.resumo.entregas, ENTREGAS)}, ${minutos(g.resumo.mediaRotaMin)} na rua (${rotulo})` : `Sem entregas (${rotulo})`} extra={[e.telefone && mascaraTelefone(e.telefone), usuarios && (usuario ? `Aplicativo: ${usuario.name}` : "Sem acesso ao aplicativo")].filter(Boolean).join(". ")}><Botao variante="ghost" aria-label={`Editar ${e.nome}`} onClick={() => { setAviso(null); setVista({ id: e.id }); }}>Editar</Botao></Linha>;
              })}
            </ul>
            {!pessoas.length && (equipe.carregando ? <Vazio>Carregando</Vazio> : equipe.lista.length ? <Vazio>{faixa === "livres" && !busca ? "Todos estão na rua." : "Ninguém com essa busca."}</Vazio> : <Vazio titulo="Nenhum entregador cadastrado.">Cadastre para o caixa poder escolher ao despachar.</Vazio>)}
          </Quadro>
          {(vista?.novo || editando) && <Cadastro key={editando ? editando.id : "novo"} entregador={editando || null} lojaId={lojaId} usuarios={usuarios} definirAcessos={definirAcessos} fechar={() => setVista(null)} pronto={(texto) => { setVista(null); setAviso({ tipo: "ok", texto }); carregar(); }} />}
        </div>
      )}
      {faixa === "periodo" && (
        <>
          <div className="rs-corpo">
            <TabelaDaTela tabela={tabela} sobre={() => [["Empresa", lojaInfo?.nome || "Restaurante"], ["Período", rotulo]]} abrirLinha={(g) => setVista({ grupo: g.chave })} aberta={grupo ? grupo.id : undefined} />
            {grupo && <Detalhe key={grupo.chave} titulo={grupo.nome} sub={rotulo} fechar={() => setVista(null)}><Pares itens={[["Entregas", inteiro(grupo.resumo.entregas), true], ["Com o código do cliente", inteiro(grupo.resumo.confirmadas)], ["Tempo na rua", minutos(grupo.resumo.mediaRotaMin)], ["Do pedido à entrega", minutos(grupo.resumo.mediaTotalMin)], [`Em até ${PRAZO} min`, grupo.prazo ? pct(grupo.prazo.pct) : "—"], ["Valor entregue", reais(grupo.resumo.valor)], ["Taxas", reais(grupo.resumo.taxas)]]} /><EntregasDoPeriodo entregas={grupo.entregas} /></Detalhe>}
          </div>
          <div className="op-tres">
            <Cartao titulo="No período"><Pares itens={[["Entregas", inteiro(r.entregas), true], ...(d.antes ? [["No período anterior", inteiro(d.antes)]] : []), ["Com o código do cliente", inteiro(r.confirmadas)], ["Do pedido até sair", minutos(r.mediaSaidaMin)], ["Na rua", minutos(r.mediaRotaMin)], ["Do pedido à entrega", minutos(r.mediaTotalMin)]]} /></Cartao>
            <Cartao titulo={`Chegaram em até ${PRAZO} min`} vazio={!d.grupos.some((g) => g.prazo) && "Nenhuma entrega confirmada com o código."}><Barras itens={d.grupos.filter((g) => g.prazo).map((g) => ({ nome: g.nome, valor: g.prazo.pct, nota: `${g.prazo.noPrazo} de ${g.prazo.total}` })).sort((a, b) => b.valor - a.valor).slice(0, 6)} texto={pct} /></Cartao>
            <Cartao titulo="Horário em que mais saem" vazio={!d.horas.length}><Barras itens={d.horas} texto={inteiro} /></Cartao>
          </div>
          {r.confirmadas > 0 && <div className="op-tres"><Cartao titulo="Minutos na rua"><Barras itens={d.faixas.map((f) => ({ nome: f.rotulo.replace("–", " a ").replace("60+", "mais de 60"), valor: f.valor }))} texto={inteiro} /></Cartao></div>}
        </>
      )}
    </Tela>
  );
}
