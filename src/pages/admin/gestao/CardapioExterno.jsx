import { useEffect, useState } from "react";
import LojaCadastroModal from "../../../components/admin/loja/LojaCadastroModal";
import { normalizaMoedaReais } from "../../../app/moedaDigitada.js";
import { externalOrderingEnabled, qrMesaEnabled } from "../../../app/modoDeUsoEmpresa.js";
import { avaliarFuncionamentoLoja, gradeDoCanal, normalizarFuncionamento } from "../../../lib/horarioFuncionamentoService";
import { mascaraTelefone } from "../../../lib/masks";
import { numeroDeTexto } from "../../../lib/valorEmReais.js";
import { numeroWhatsAppValido } from "../../../lib/whatsappPedido";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { plural } from "../../../components/painel/formatos.js";
import { Alerta, Botao, Campo, Chave, Escolhas, Faixas, Pares, Tela, Vazio } from "../../../components/painel/Pecas.jsx";
import { Aviso } from "../../../components/painel/Pagina.jsx";
import { CampoReais } from "../../../components/painel/PecasDeCadastro.jsx";
import { gerarQr, imprimirQrDasMesas } from "./qrDasMesas.js";

const DIAS = [["seg", "Segunda"], ["ter", "Terça"], ["qua", "Quarta"], ["qui", "Quinta"], ["sex", "Sexta"], ["sab", "Sábado"], ["dom", "Domingo"]];
const TEMPOS = ["20", "30", "40", "45", "60", "30-45", "45-60"];
const FORMAS = [["pagPix", "Pix"], ["pagCartao", "Cartão"], ["pagDinheiro", "Dinheiro"]];
const MODOS = { externo: "Externo", ambos: "Interno e externo" };
// Configuração inicial (migration 033, config_externo).
const PADRAO = {
  aceitaPedidoExterno: true, consumoLocal: true, entrega: false, retirada: true, pedidoMinimo: "",
  pedidoViaWhatsapp: false, whatsappNumero: "", whatsappMensagem: "Olá! Fiz um pedido pelo cardápio digital.",
  pagOnline: false, pagEntrega: true, pagRetirada: true, pagPix: true, pagCartao: true, pagDinheiro: true,
  taxaEntrega: "", tempoEntregaMin: "", areaAtendimento: "", areasAtendimento: [], obsEntrega: "", enderecoLoja: "", telefoneLoja: "",
  horarios: { seg: "", ter: "", qua: "", qui: "", sex: "", sab: "", dom: "" }, bloquearForaHorario: false,
};

// Áreas de atendimento: a lista nova, ou o texto antigo separado por vírgulas.
const areasDe = (x) => (Array.isArray(x.areasAtendimento) ? x.areasAtendimento : String(x.areaAtendimento || "").split(",").map((s) => s.trim()).filter(Boolean));
function configDaLoja(loja) {
  const x = loja?.configExterno || {};
  return { ...PADRAO, ...x, pedidoMinimo: normalizaMoedaReais(x.pedidoMinimo), taxaEntrega: normalizaMoedaReais(x.taxaEntrega), areasAtendimento: areasDe(x), horarios: { ...PADRAO.horarios, ...(x.horarios || {}) } };
}
const dinheiro = (texto) => numeroDeTexto(texto) || 0;

function Areas({ areas, mudar }) {
  const [nova, setNova] = useState("");
  const adicionar = () => { const nome = nova.trim(); if (!nome) return; if (!areas.includes(nome)) mudar([...areas, nome]); setNova(""); };
  return (
    <div className="ge-inteiro">
      <label htmlFor="ge-area" className="wz-rotulo">Bairros ou regiões atendidas</label>
      <div className="ge-linha"><input id="ge-area" className="wz-campo pp-controle-livre" value={nova} placeholder="Centro" onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } }} /><Botao variante="ghost" disabled={!nova.trim()} onClick={adicionar}>Adicionar</Botao></div>
      {areas.length > 0 && <ul className="ge-chips">{areas.map((a, i) => <li key={`${a}-${i}`}>{a}<button type="button" aria-label={`Tirar ${a}`} onClick={() => mudar(areas.filter((_, n) => n !== i))}>×</button></li>)}</ul>}
    </div>
  );
}

function Mesas({ podeMesa, mesas, linkDa, nomeLoja }) {
  const [escolhidas, setEscolhidas] = useState([]);
  const [qrs, setQrs] = useState({});
  const [aviso, setAviso] = useState(null);
  const livres = mesas.filter((m) => !escolhidas.includes(m.numero));
  const chave = escolhidas.map((n) => `${n}:${linkDa(n)}`).join("|");
  useEffect(() => {
    let vivo = true;
    (async () => {
      const novos = {};
      try { for (const n of escolhidas) novos[n] = await gerarQr(linkDa(n)); } catch { /* sem a imagem, a mesa continua na lista */ }
      if (vivo) setQrs(novos);
    })();
    return () => { vivo = false; };
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!podeMesa) return <Vazio titulo="O QR Code por mesa está desligado.">Ele funciona nos modos Interno ou Interno e externo.</Vazio>;
  if (!mesas.length) return <Vazio titulo="Nenhuma mesa cadastrada.">Cadastre as mesas para gerar o QR Code de cada uma.</Vazio>;
  const prontas = escolhidas.length > 0 && escolhidas.every((n) => qrs[n]);
  return (
    <>
      <div className="op-botoes" style={{ marginTop: 14 }}>
        <select className="rs-filtro pp-controle-livre" aria-label="Escolher mesa" value="" disabled={!livres.length} onChange={(e) => setEscolhidas([...escolhidas, Number(e.target.value)].sort((a, b) => a - b))}>
          <option value="">{livres.length ? "Escolher mesa" : "Todas escolhidas"}</option>{livres.map((m) => <option key={m.numero} value={m.numero}>Mesa {m.numero}{m.nome ? `, ${m.nome}` : ""}</option>)}
        </select>
        <Botao variante="ghost" disabled={!livres.length} onClick={() => setEscolhidas(mesas.map((m) => m.numero))}>Escolher todas</Botao>
        <Botao disabled={!prontas} onClick={() => setAviso(imprimirQrDasMesas({ mesas: escolhidas, qrPorMesa: qrs, nomeLoja }) ? null : { tipo: "erro", texto: "O navegador bloqueou a janela de impressão. Libere os pop-ups e tente de novo." })}>Imprimir{escolhidas.length ? ` ${plural(escolhidas.length, ["mesa", "mesas"])}` : ""}</Botao>
      </div>
      <Aviso aviso={aviso} />
      {escolhidas.length ? <ul className="ge-mesas">{escolhidas.map((n) => <li key={n}><b>Mesa {n}</b>{qrs[n] ? <img src={qrs[n]} alt={`QR Code da mesa ${n}`} /> : <span className="ge-semqr" />}<button type="button" className="rs-limpar" aria-label={`Tirar mesa ${n}`} onClick={() => setEscolhidas(escolhidas.filter((x) => x !== n))}>Tirar</button></li>)}</ul> : <Vazio>Escolha as mesas que você quer imprimir.</Vazio>}
    </>
  );
}

function situacaoDoHorario(a) {
  if (a.aberto) return `Aberto agora${a.intervaloAtual ? `, fecha às ${a.intervaloAtual.fecha}` : ""}.`;
  if (!a.proximaAbertura) return "Sem horário configurado.";
  return `Fechado para novos pedidos. Abre ${a.proximaAbertura.emDias === 0 ? "hoje" : a.proximaAbertura.diaRotulo} às ${a.proximaAbertura.hora}.`;
}

/** Gestão › Cardápio Externo: link, pedido, pagamento, entrega, horários e QR das mesas. */
export default function CardapioExterno({ lojaInfo, editarLoja = async () => {}, emitenteFiscalApi = null, salvarConfigExterno = async () => {}, mesas = [], telas, irPara }) {
  const [parte, setParte] = useState("link");
  const [cfg, setCfg] = useState(() => configDaLoja(lojaInfo));
  const [estado, setEstado] = useState({ salvando: false, mudou: false, aviso: null });
  const [empresa, setEmpresa] = useState(false); // abre o cadastro na aba Operação
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const modo = lojaInfo?.modoUso || "interno", noAr = externalOrderingEnabled(modo);
  const base = `${typeof window === "undefined" ? "" : window.location.origin}/cardapio?e=${lojaInfo?.prefixo || ""}`;
  const ativas = mesas.filter((m) => m.ativo !== false).sort((a, b) => a.numero - b.numero);
  // O `mid` (id da mesa, migration 066) deixa o QR novo imune a renumeração; o já impresso, sem ele, segue pelo número.
  const linkDa = (n) => { const id = ativas.find((m) => m.numero === n)?.id; return `${base}&mesa=${n}${id != null ? `&mid=${id}` : ""}`; };
  const funcionamento = normalizarFuncionamento(lojaInfo?.funcionamento, cfg.horarios);
  const grade = gradeDoCanal(funcionamento, "externo"), agora = avaliarFuncionamentoLoja(funcionamento, "externo", new Date());

  useEffect(() => {
    if (!noAr) return undefined;
    let vivo = true;
    gerarQr(base).then((i) => { if (vivo) setQr(i); }).catch(() => {});
    return () => { vivo = false; };
  }, [base, noAr]);

  const mudar = (campo, valor) => { setCfg((c) => ({ ...c, [campo]: valor })); setEstado({ salvando: false, mudou: true, aviso: null }); };
  const chave = (campo, rotulo) => <Chave key={campo} rotulo={rotulo} ligada={cfg[campo]} mudar={(v) => mudar(campo, v)} />;
  const texto = (campo, tratar = (v) => v) => ({ value: cfg[campo] || "", onChange: (e) => mudar(campo, tratar(e.target.value)) });
  const copiar = () => Promise.resolve(navigator.clipboard?.writeText(base)).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }).catch(() => {});

  async function salvar(e) {
    e.preventDefault();
    if (cfg.pedidoViaWhatsapp && !numeroWhatsAppValido(cfg.whatsappNumero)) return setEstado({ salvando: false, mudou: true, aviso: { tipo: "erro", texto: "Informe um WhatsApp válido, com DDI, DDD e número." } });
    setEstado({ salvando: true, mudou: true, aviso: null });
    let ok = false;
    // O texto antigo das áreas é gravado junto com a lista, para quem ainda lê por ele.
    try { ok = (await salvarConfigExterno(lojaInfo?.id, { ...cfg, areaAtendimento: cfg.areasAtendimento.join(", ") })) === true; } catch { /* o aviso abaixo explica */ }
    return setEstado({ salvando: false, mudou: !ok, aviso: ok ? { tipo: "ok", texto: "Cardápio externo atualizado." } : { tipo: "erro", texto: "Não foi possível salvar. Confira sua permissão e tente de novo." } });
  }

  const PARTES = {
    link: ["Link do cardápio", "Mande no WhatsApp, no Instagram ou imprima o QR Code", noAr ? (
      <>
        <div className="ge-linha" style={{ marginTop: 14 }}><input className="wz-campo pp-controle-livre" readOnly aria-label="Link do cardápio" value={base} onClick={(e) => e.target.select()} /><Botao onClick={copiar}>{copiado ? "Copiado" : "Copiar link"}</Botao><a className="rs-bt" href={base} target="_blank" rel="noreferrer">Abrir</a></div>
        <div style={{ marginTop: 14 }}><Pares itens={[["Modo de uso", MODOS[modo]], ["Aceitando pedidos", cfg.aceitaPedidoExterno ? "Sim" : "Não, só mostra o cardápio"], ["Agora", situacaoDoHorario(agora)]]} /></div>
      </>
    ) : <Vazio titulo="O link está desligado.">Mude o modo de uso da empresa para Externo ou Interno e externo.</Vazio>],
    pedido: ["Pedido", "O que o cliente pode escolher", (
      <><div className="ge-chaves">{chave("aceitaPedidoExterno", "Receber pedidos pelo link")}{chave("consumoLocal", "Consumo no local")}{chave("retirada", "Retirada no balcão")}{chave("entrega", "Entrega")}</div>
        <div className="ge-campos"><CampoReais id="cardapio-externo-pedido-minimo" rotulo="Pedido mínimo" valor={numeroDeTexto(cfg.pedidoMinimo)} mudar={(v) => mudar("pedidoMinimo", normalizaMoedaReais(v))} /></div></>
    )],
    pagar: ["Pagamento", "Quando e como o cliente paga", (
      <><div className="ge-chaves">{chave("pagOnline", "Na hora do pedido")}{chave("pagEntrega", "Na entrega")}{chave("pagRetirada", "Na retirada")}</div>
        <div style={{ marginTop: 14 }}><p className="wz-rotulo">Formas aceitas</p><Escolhas rotulo="Formas aceitas" opcoes={FORMAS} valor={FORMAS.map(([c]) => c).filter((c) => cfg[c])} mudar={(c) => mudar(c, !cfg[c])} /></div></>
    )],
    entrega: ["Entrega", "O cliente vê estes dados no cardápio. A taxa é só um aviso e não entra no valor do pedido", (
      <div className="ge-campos">
        <CampoReais id="cardapio-externo-taxa-de-entrega" rotulo="Taxa de entrega" valor={numeroDeTexto(cfg.taxaEntrega)} mudar={(v) => mudar("taxaEntrega", normalizaMoedaReais(v))} />
        <Campo id="cardapio-externo-tempo" rotulo="Tempo médio em minutos" inputMode="numeric" placeholder="30-45" {...texto("tempoEntregaMin", (v) => v.replace(/[^\d-]/g, "").slice(0, 7))}><Escolhas rotulo="Tempos sugeridos" opcoes={TEMPOS.map((t) => [t, t])} valor={cfg.tempoEntregaMin} mudar={(t) => mudar("tempoEntregaMin", t)} /></Campo>
        <Areas areas={cfg.areasAtendimento} mudar={(l) => mudar("areasAtendimento", l)} />
        <Campo id="cardapio-externo-endereco-da-loja" rotulo="Endereço da loja" maxLength={120} placeholder="Rua das Flores, 123" {...texto("enderecoLoja")} />
        <Campo id="cardapio-externo-telefone-da-loja" rotulo="Telefone da loja" inputMode="numeric" placeholder="(18) 99999-0000" value={mascaraTelefone(cfg.telefoneLoja || "")} onChange={(e) => mudar("telefoneLoja", e.target.value.replace(/\D/g, "").slice(0, 11))} />
        <div className="ge-inteiro"><Campo id="cardapio-externo-observacoes" rotulo="Observações" linhas={3} maxLength={500} placeholder="Não entregamos em condomínios depois das 22h" {...texto("obsEntrega")} ajuda={`${(cfg.obsEntrega || "").length} de 500`} /></div>
      </div>
    )],
    hora: ["Horários", situacaoDoHorario(agora), <div key="hora" style={{ marginTop: 14 }}><Pares itens={[...DIAS.map(([d, nome]) => [nome, (grade[d] || []).map((i) => `das ${i.abre} às ${i.fecha}`).join(" e ") || "Fechado"]), ["Fora do horário", funcionamento.bloquearForaHorario ? "Não recebe pedidos" : "Continua recebendo"], ["Fuso", funcionamento.timezone]]} /><div className="op-botoes" style={{ marginTop: 14 }}><Botao variante="ghost" onClick={() => setEmpresa(true)}>Mudar horários</Botao></div></div>],
    mesas: ["QR Code das mesas", "O cliente aponta a câmera e o cardápio já abre na mesa dele", <Mesas key="mesas" podeMesa={qrMesaEnabled(modo)} mesas={ativas} linkDa={linkDa} nomeLoja={lojaInfo?.nome} />],
  };
  const [titulo, apoio, conteudo] = PARTES[parte], temSalvar = ["pedido", "pagar", "entrega"].includes(parte);
  const formas = FORMAS.filter(([c]) => cfg[c]), minimo = dinheiro(cfg.pedidoMinimo), taxa = dinheiro(cfg.taxaEntrega);

  return (
    <Tela id="cardapioext" titulo="Cardápio Externo" apoio="O link para pedir de qualquer lugar" telas={telas} irPara={irPara}
      acoes={noAr && <a className="rs-bt rs-principal" href={base} target="_blank" rel="noreferrer">Abrir cardápio</a>}>
      <Faixas rotulo="Partes do cardápio externo" valor={parte} mudar={setParte} itens={[
        { id: "link", nome: "Link", valor: noAr ? "No ar" : "Desligado", nota: noAr ? "o cliente já pode abrir" : "só dentro da loja" }, { id: "pedido", nome: "Pedido", valor: minimo ? reais(minimo) : "Livre", nota: minimo ? "pedido mínimo" : "sem pedido mínimo" },
        { id: "pagar", nome: "Pagamento", valor: inteiro(formas.length), nota: formas.length === 1 ? "forma aceita" : "formas aceitas" }, { id: "entrega", nome: "Entrega", valor: cfg.entrega ? (taxa ? reais(taxa) : "Sem taxa") : "Não faz", nota: cfg.entrega ? plural(cfg.areasAtendimento.length, ["região atendida", "regiões atendidas"]) : "ligue em Pedido" },
        { id: "hora", nome: "Horários", valor: agora.aberto ? "Aberto" : agora.proximaAbertura ? "Fechado" : "Sem horário", nota: agora.aberto || agora.proximaAbertura ? "agora" : "defina os dias" }, { id: "mesas", nome: "Mesas", valor: inteiro(ativas.length), nota: "com QR Code próprio" },
      ]} />
      {!noAr && <Alerta titulo="O cardápio externo está desligado" acao="Mudar modo de uso" ir={() => setEmpresa(true)}>A empresa está no modo Interno. O link e o QR Code do cliente não abrem.</Alerta>}
      {parte === "entrega" && !cfg.entrega && <Alerta titulo="A entrega está desligada" acao="Ir para Pedido" ir={() => setParte("pedido")}>Ligue em Pedido para o cliente poder escolher.</Alerta>}
      <div className={parte === "link" && noAr ? "ge-duas" : undefined}>
        <form className="dp-cartao op-quadro" aria-label={titulo} onSubmit={salvar}>
          <h2 className="pp-titulo-item">{titulo}</h2><p className="dp-detalhe">{apoio}</p>
          {conteudo}
          {temSalvar && <><div style={{ marginTop: 14 }}><Aviso aviso={estado.aviso} /></div><div className="op-botoes" style={{ marginTop: 14 }}><button type="submit" className="rs-bt rs-principal" disabled={estado.salvando}>{estado.salvando ? "Salvando" : "Salvar"}</button>{estado.mudou && !estado.aviso && <span className="dp-detalhe">Há mudanças sem salvar</span>}</div></>}
        </form>
        {parte === "link" && noAr && <section className="dp-cartao" aria-label="QR Code do cardápio"><h2 className="pp-titulo-item">QR Code para divulgar</h2><p className="dp-detalhe">Para o balcão, a sacola e a vitrine</p><div className="ge-qr" style={{ margin: "10px auto 0" }}>{qr ? <img src={qr} alt="QR Code do cardápio" /> : <span className="ge-semqr" />}<b>{lojaInfo?.nome}</b></div>{qr && <div className="op-botoes" style={{ justifyContent: "center", marginTop: 14 }}><a className="rs-bt" href={qr} download="qr-cardapio.png">Baixar imagem</a></div>}</section>}
      </div>
      {empresa && <LojaCadastroModal mode="edit" loja={lojaInfo} emitenteApi={emitenteFiscalApi} initialTab="operacao" onSalvarOperacional={(id, dados) => editarLoja(id, dados)} onFechar={() => setEmpresa(false)} />}
    </Tela>
  );
}
