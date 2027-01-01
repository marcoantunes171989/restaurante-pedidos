import { useEffect, useMemo, useState } from "react";
import { AvisoErro, Carregando } from "../../../components/graficos/Graficos.jsx";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { whatsappAutomaticoApi } from "../../../lib/whatsappAutomatico";
import Painel from "../resultados/Painel.jsx";
import TabelaDaTela from "../resultados/TabelaDaTela.jsx";
import FichaDoContato from "./FichaDoContato.jsx";
import Pagina from "./Pagina.jsx";
import { baseDoWhatsapp, montarClientes, prepararContatos } from "./clientes.js";
import { usePeriodo } from "./usePeriodo.js";

const SEM_PEDIDOS = [];

/** WhatsApp › Clientes: quanto o WhatsApp vendeu e quem chamar de volta. Nada sai em massa: cada mensagem é revisada e enviada uma a uma. */
export default function ClientesWhatsapp({ lojaId, nomeLoja = "", pedidos = SEM_PEDIDOS, api = whatsappAutomaticoApi, funilApi, telas, irPara, abrirConversa, criarOportunidade, agora }) {
  const { periodo, ini, fim, chave, filtro, sobre } = usePeriodo();
  const [brutos, setBrutos] = useState(null);
  const [numero, setNumero] = useState("");
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [aberto, setAberto] = useState(null); // telefone
  const [lista, setLista] = useState({ vez: 0 }); // veio de um aviso: a tabela reabre já filtrada

  useEffect(() => {
    let vivo = true;
    Promise.resolve(api.crmContatos(lojaId)).then((l) => { if (vivo) setBrutos(l); }).catch((e) => { if (vivo) setErro(e?.message || "Não foi possível carregar os clientes."); });
    Promise.resolve(api.crmPassivoSla?.(lojaId)).then((r) => { if (vivo) setNumero(r?.numero || ""); }).catch(() => {});
    return () => { vivo = false; };
  }, [api, lojaId, tentativa]);

  const contatos = useMemo(() => prepararContatos(brutos, numero, agora || new Date()), [brutos, numero, agora]);
  const base = useMemo(() => baseDoWhatsapp({ orders: pedidos, periodo, ini, fim, ...(agora && { agora }) }), [pedidos, periodo, ini, fim, agora]);
  const tela = useMemo(() => montarClientes(base, contatos), [base, contatos]);
  const contato = contatos.find((c) => c.telefone === aberto);

  return (
    <Pagina titulo="Clientes" tela="whatsapp-crm" telas={telas} irPara={irPara} testid="clientes-whatsapp" aberto={!!contato}
      apoio={`${base.datas}${base.datasDeAntes ? ` comparado com ${base.datasDeAntes}` : ""}`} acoes={<FiltroPeriodo {...filtro} />}>
      {erro ? <AvisoErro mensagem={erro} onTentar={() => { setErro(""); setTentativa((n) => n + 1); }} /> : !brutos ? <Carregando rotulo="Carregando os clientes…" /> : (
        <>
          <Painel dados={tela} semBase={base.semBase} chave={chave} podeAbrir={() => true} abrir={(a) => { setAberto(null); setLista({ vez: lista.vez + 1, filtro: a.filtro }); }} />
          <div className="rs-corpo">
            <TabelaDaTela key={lista.vez} aba="clientes" tabela={tela.tabela} filtroInicial={lista.filtro} sobre={sobre(base.datas, nomeLoja)} abrirLinha={(c) => setAberto(c.telefone)} aberta={contato?.telefone} />
            {contato && <FichaDoContato key={contato.telefone} c={contato} nomeLoja={nomeLoja} lojaId={lojaId} api={api} funilApi={funilApi} abrirConversa={abrirConversa} criarOportunidade={criarOportunidade} fechar={() => setAberto(null)}
              salvo={(novo) => setBrutos((bs) => bs.map((b) => (b.telefone === novo.telefone ? { ...b, ...novo } : b)))} />}
          </div>
        </>
      )}
    </Pagina>
  );
}
