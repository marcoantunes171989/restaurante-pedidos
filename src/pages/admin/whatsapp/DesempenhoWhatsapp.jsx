import { useEffect, useMemo, useState } from "react";
import { AvisoErro, Carregando } from "../../../components/graficos/Graficos.jsx";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { resumoIa } from "../../../lib/iaIndicadores";
import { intervaloAnterior, intervaloPeriodo } from "../../../lib/relatorios/analiseVendas.js";
import { textoDoIntervalo } from "../../../lib/relatorios/comparativoVendas.js";
import { whatsappAutomaticoApi } from "../../../lib/whatsappAutomatico";
import Painel from "../resultados/Painel.jsx";
import TabelaDaTela from "../resultados/TabelaDaTela.jsx";
import Pagina from "../../../components/painel/Pagina.jsx";
import { montarDesempenho, prepararConversas } from "./desempenho.js";
import { usePeriodo } from "./usePeriodo.js";

const emISO = ([a, z]) => ({ desde: a.toISOString(), ate: z.toISOString() });
const nada = () => null;
const LIMITE_DE_DIAS = 92; // a função do banco lê até 92 dias e 2.000 conversas por vez
const LIMITE_DE_CONVERSAS = 2000;

/** WhatsApp › Desempenho: quanto tempo o cliente espera, o que o robô resolve e quem atendeu. */
export default function DesempenhoWhatsapp({ lojaId, nomeLoja = "", api = whatsappAutomaticoApi, telas, irPara, abrirConversa, agora }) {
  const { periodo, ini, fim, chave, filtro, sobre } = usePeriodo();
  const [lido, setLido] = useState(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [lista, setLista] = useState({ vez: 0 });

  useEffect(() => {
    let vivo = true;
    const hoje = agora || new Date();
    const janela = intervaloPeriodo(periodo, ini, fim, hoje);
    const longo = (janela[1] - janela[0]) / 864e5 > LIMITE_DE_DIAS;
    const anterior = longo ? null : intervaloAnterior(periodo, ini, fim, hoje);
    Promise.all([
      api.crmPassivo(lojaId, emISO(janela)),
      // Comparação, meta e IA completam a tela: sem elas, o período continua aparecendo.
      anterior ? Promise.resolve(api.crmPassivo(lojaId, emISO(anterior))).catch(nada) : null,
      Promise.resolve(api.crmPassivoSla?.(lojaId)).catch(nada),
      Promise.resolve(api.iaIndicadores?.(lojaId, emISO(janela))).catch(nada),
    ]).then(([atuais, antes, meta, ia]) => {
      if (!vivo) return;
      const opcoes = { numero: meta?.numero, horario: meta?.horario, agora: hoje };
      const linhas = prepararConversas(atuais, opcoes);
      const linhasAntes = prepararConversas(antes, opcoes);
      setErro("");
      setLido({ janela, tela: montarDesempenho({ janela, agora: hoje }, linhas, linhasAntes, { meta: meta?.sla || 10, ia: resumoIa(ia), limitada: longo || atuais.length >= LIMITE_DE_CONVERSAS }), antes: linhasAntes.length ? textoDoIntervalo(anterior) : "" });
    }).catch((e) => { if (vivo) setErro(e?.message || "Não foi possível carregar as conversas."); });
    return () => { vivo = false; };
  }, [api, lojaId, periodo, ini, fim, tentativa, agora]);

  const datas = useMemo(() => textoDoIntervalo(lido?.janela), [lido]);
  return (
    <Pagina titulo="Desempenho" tela="whatsapp-desempenho" telas={telas} irPara={irPara} testid="desempenho-whatsapp"
      apoio={`${datas}${lido?.antes ? ` comparado com ${lido.antes}` : ""}`} acoes={<FiltroPeriodo {...filtro} />}>
      {erro ? <AvisoErro mensagem={erro} onTentar={() => { setErro(""); setTentativa((n) => n + 1); }} /> : !lido ? <Carregando rotulo="Carregando o desempenho…" /> : (
        <>
          <Painel dados={lido.tela} semBase="Sem período anterior para comparar" chave={chave} podeAbrir={() => true} abrir={(a) => setLista({ vez: lista.vez + 1, filtro: a.filtro })} />
          <div className="rs-corpo"><TabelaDaTela key={`${chave}:${lista.vez}`} aba="desempenho" tabela={lido.tela.tabela} filtroInicial={lista.filtro} sobre={sobre(datas, nomeLoja)} abrirLinha={(c) => abrirConversa(c.conversa_id)} /></div>
        </>
      )}
    </Pagina>
  );
}
