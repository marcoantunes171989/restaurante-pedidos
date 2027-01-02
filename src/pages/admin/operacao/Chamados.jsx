import { useEffect, useMemo, useState } from "react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { useParametrosCaixa } from "../../../hooks/useParametrosCaixa";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";
import { intervaloPeriodo } from "../../../lib/relatorios/analiseVendas.js";
import { supabase } from "../../../lib/supabase";
import { Cartao } from "../../../components/painel/Cartao.jsx";
import { inteiro, pct, reais } from "../../../components/painel/valores.js";
import { Barras } from "../resultados/Painel.jsx";
import { plural } from "../../../components/painel/formatos.js";
import { Botao, Faixas, Linha, Quadro, Tela, Vazio, VerMais } from "../../../components/painel/Pecas.jsx";
import { useAosPoucos } from "../../../components/painel/lista.js";
import { ATENCAO, CRITICO, PEDIU, TIPOS, emMinutos, prepararChamados, quadrosDosChamados, resumoDosAtendidos } from "./chamados.js";
import { montarComanda, nomeDaMesa } from "./comandas.js";

const UNIDADE = ["chamado", "chamados"];
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
const pediu = (c) => PEDIU[c.tipo] || PEDIU.garcom;
const COLUNAS = [
  { id: "mesa", titulo: "Mesa", de: (c) => nomeDaMesa(c.mesa) }, { id: "motivo", titulo: "Motivo", de: (c) => TIPOS[c.tipo] || TIPOS.garcom }, { id: "situacao", titulo: "Situação", de: (c) => (!c.aberto ? "Atendido" : c.quem ? "Em atendimento" : "Esperando") },
  { id: "quem", titulo: "Quem atendeu", de: (c) => c.quem }, { id: "quando", titulo: "Chamou em", de: (c) => (c.criadoEmISO ? new Date(c.criadoEmISO).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "") },
  { id: "espera", titulo: "Espera", tipo: "minutos", de: (c) => c.espera ?? c.resposta }, { id: "comanda", titulo: "Comanda", de: (c) => c.comanda },
];

/** Operação › Chamados: quem está chamando agora, quem espera mais primeiro, e como a equipe respondeu no período. */
export default function Chamados({ chamados = [], atenderChamado, assumirChamado = async () => {}, usuarios = [], orders = [], lojaId = null, nomeLoja, telas, irPara }) {
  const [faixa, setFaixa] = useState("abertos");
  const [busca, setBusca] = useState("");
  const [periodo, setPeriodo] = useState("hoje");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState !== "hidden") setAgora(new Date()); }, 15000); return () => clearInterval(t); }, []);

  const { parametros } = useParametrosCaixa(supabase, lojaId);
  const emAberto = useMemo(() => {
    const valores = new Map();
    orders.filter((o) => o.table && o.paymentStatus !== "paid" && o.status !== "cancelled").forEach((o) => { const m = nomeDaMesa(o.table); valores.set(m, (valores.get(m) || 0) + montarComanda(o, parametros.taxaServico).total); });
    return valores;
  }, [orders, parametros.taxaServico]);
  const lista = useMemo(() => prepararChamados(chamados, usuarios, agora), [chamados, usuarios, agora]);
  const janela = intervaloPeriodo(periodo, ini, fim);
  const { atendidos, media, noTempo } = resumoDosAtendidos(lista, janela);
  const abertos = lista.filter((c) => c.aberto).sort((a, b) => !!a.quem - !!b.quem || b.espera - a.espera);
  const sozinhos = abertos.filter((c) => !c.quem);
  const filas = { abertos, esperando: sozinhos, curso: abertos.filter((c) => c.quem), atendidos };
  const termo = busca.trim().toLowerCase();
  const fila = filas[faixa].filter((c) => !termo || `${nomeDaMesa(c.mesa)} ${c.mesa} ${pediu(c)} ${TIPOS[c.tipo] || ""} ${c.quem}`.toLowerCase().includes(termo));
  const [visiveis, rodape] = useAosPoucos(fila, `${faixa}:${busca}`, 15);
  const vendoAtendidos = faixa === "atendidos";
  const rotulo = rotuloPeriodoSelecionado(periodo, ini, fim).toLowerCase();

  return (
    <Tela id="chamados" titulo="Chamados" apoio={sozinhos.length ? `${plural(sozinhos.length, ["mesa esperando", "mesas esperando"])} alguém` : "Nenhuma mesa esperando"} telas={telas} irPara={irPara}
      acoes={<FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />}>
      <Faixas valor={faixa} mudar={setFaixa} itens={[
        { id: "abertos", nome: "Abertos agora", valor: inteiro(abertos.length), nota: "na loja" },
        { id: "esperando", nome: "Sem ninguém", valor: inteiro(sozinhos.length), nota: sozinhos.length ? `a maior espera há ${emMinutos(sozinhos[0].espera)}` : "tudo atendido" },
        { id: "curso", nome: "Sendo atendidos", valor: inteiro(filas.curso.length), nota: "com a equipe" },
        { id: "atendidos", nome: "Atendidos", valor: inteiro(atendidos.length), nota: media == null ? rotulo : `em ${emMinutos(media)}, na média` },
      ]} />
      <Quadro className="op-curta" titulo={vendoAtendidos ? "Atendidos" : "Quem está chamando"} busca={busca} buscar={setBusca} dica="Mesa, motivo ou quem atendeu"
        apoio={vendoAtendidos ? [rotulo.charAt(0).toUpperCase() + rotulo.slice(1), noTempo != null && `${pct(noTempo * 100)} em até ${CRITICO} min`].filter(Boolean).join(". ") : "Quem espera mais vem primeiro"}
        exportacao={{ titulo: vendoAtendidos ? "Chamados atendidos" : "Chamados abertos", unidade: UNIDADE, colunas: COLUNAS, linhas: fila, loja: nomeLoja }}>
        {fila.length ? (
          <ul className="op-linhas" aria-label="Chamados">
            {visiveis.map((c) => {
              const min = c.aberto ? c.espera : Math.round(c.resposta);
              const atrasado = c.aberto && !c.quem && c.espera >= CRITICO;
              const valor = c.aberto && emAberto.get(nomeDaMesa(c.mesa));
              const emHoras = min >= 60;
              return (
                <Linha key={c.id} titulo={nomeDaMesa(c.mesa) || "Mesa não informada"} lado={[emHoras ? tempoCurto(min) : inteiro(min), emHoras ? "de espera" : min === 1 ? "minuto" : "minutos", atrasado]} texto={pediu(c)}
                  situacao={!c.aberto ? `Às ${hora(c.atendidoEmISO)}` : c.quem ? `Com ${c.quem}` : "Ninguém assumiu"} tom={!c.aberto ? "" : c.quem ? "bom" : atrasado ? "ruim" : c.espera >= ATENCAO ? "atencao" : ""}
                  extra={c.aberto ? (valor ? `${reais(valor)} em aberto` : "") : c.quem && `Atendido por ${c.quem}`}>
                  {c.aberto && (c.quem ? <Botao variante="ghost" onClick={() => atenderChamado(c.id)}>Concluir</Botao> : <Botao onClick={() => assumirChamado(c.id)}>Atender</Botao>)}
                </Linha>
              );
            })}
          </ul>
        ) : <Vazio titulo={termo ? "" : vendoAtendidos ? "Nenhum chamado atendido no período." : "Nenhuma mesa chamando aqui."}>{termo ? "Nada encontrado. Mude a busca." : vendoAtendidos ? "Mude o período." : "Quando uma mesa chamar, o pedido aparece nesta lista."}</Vazio>}
        <VerMais {...rodape} />
      </Quadro>
      <div className="op-tres">
        {quadrosDosChamados(lista, janela, atendidos).map((q) => <Cartao key={q.titulo} titulo={q.titulo} vazio={!q.itens.length && "Nenhum chamado no período."}><Barras itens={q.itens} texto={inteiro} /></Cartao>)}
      </div>
    </Tela>
  );
}
const tempoCurto = (min) => (min >= 2880 ? `${Math.floor(min / 1440)}d` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`);
