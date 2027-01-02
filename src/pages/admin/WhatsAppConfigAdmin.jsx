import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Carregando } from "../../components/graficos/Graficos.jsx";
import { whatsappAutomaticoApi, formatarNumeroWhats } from "../../lib/whatsappAutomatico";
import { HorarioEMeta, PesquisaDeSatisfacao } from "./whatsapp/config/Atendimento.jsx";
import { AvisosDoPedido, RITMO_PADRAO, RespostasProntas, RoboEIa } from "./whatsapp/config/Automatico.jsx";
import { PedidoPeloCardapio, Privacidade } from "./whatsapp/config/Cardapio.jsx";
import Conexao from "./whatsapp/config/Conexao.jsx";
import Pix from "./whatsapp/config/Pix.jsx";
import { asaasLigado, linkDaPesquisaInvalido, linkDoCardapioInvalido, pixValido } from "./whatsapp/config/validacao.js";
import Pagina, { Aviso, Botao } from "../../components/painel/Pagina.jsx";
import { plural } from "../../components/painel/formatos.js";

// ════════════════════════════════════════════════════════════
//  WhatsApp › Configurações (docs/dev/whatsapp-telas.md): lista de seções e, ao lado, a escolhida.
//  "Salvar alterações" grava tudo o que mudou, cada parte no seu lugar: robô, mensagens e Pix (api.salvar),
//  meta e horário (passivoSalvar), pesquisa (pesquisaSalvar) e pedido pelo cardápio (salvarConfigExterno).
//  Conexão, Pix integrado e privacidade valem na hora. `api` é injetável (prévia e testes).
// ════════════════════════════════════════════════════════════

const SECOES = [
  ["conexao", "Conexão"], ["robo", "Robô e IA"], ["horario", "Horário e meta"], ["avisos", "Avisos do pedido"], ["respostas", "Respostas prontas"],
  ["pesquisa", "Pesquisa de satisfação"], ["pix", "Pix"], ["link", "Pedido pelo cardápio"], ["privacidade", "Privacidade"],
];
const CAMPOS = ["robo_ativo", "ia_ativa", "pedido_pelo_chat", "avisos_ativos", "mensagem_boas_vindas", "ritmo", "lembrete_inatividade_min", "pix_tipo", "pix_chave", "pix_nome", "pix_cidade"];
const MENSAGEM_DO_LINK = "Olá! Fiz um pedido pelo cardápio digital.";
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function estadoDasSecoes({ cfg, atendimento: a, link, origemLiberada }) {
  const ligado = (v, sim = "Ligado", nao = "Desligado") => (v ? sim : nao);
  const prontas = cfg?.respostas_rapidas?.length || 0;
  return {
    conexao: cfg?.status === "conectado" ? formatarNumeroWhats(cfg.numero_conectado) : cfg?.status === "aguardando_qr" ? "Aguardando o QR Code" : "Desconectado",
    robo: !cfg?.robo_ativo ? "Desligado" : cfg.ia_ativa ? "IA atendendo" : "Robô atendendo",
    horario: a ? `Responder em até ${a.sla} min` : "",
    avisos: ligado(cfg?.avisos_ativos, "Ligados", "Desligados"),
    respostas: prontas ? plural(prontas, ["resposta", "respostas"]) : "Nenhuma",
    pesquisa: a?.pesquisa ? ligado(a.pesquisa.ativa, "Ligada", "Desligada") : "",
    pix: asaasLigado(cfg) ? "Confirmação automática" : cfg?.pix_chave ? "Chave da loja" : "Não configurado",
    link: ligado(link.pedidoViaWhatsapp),
    privacidade: ligado(origemLiberada, "Mostrando de onde fala", "Protegida"),
  };
}

export default function WhatsAppConfigAdmin({ lojaInfo, api = whatsappAutomaticoApi, salvarConfigExterno = async () => false, onAbrirAtendimento, intervaloMs = 4000, abaInicial = "conexao", superAdmin = false, telas, irPara }) {
  const lojaId = lojaInfo?.id ?? null;
  const [aba, setAba] = useState(abaInicial);
  const [dentro, setDentro] = useState(abaInicial !== "conexao"); // no celular: false = lista de seções
  const [carregando, setCarregando] = useState(true);
  const [cfg, setCfg] = useState(null);
  const [rascunho, setRascunho] = useState(null);
  const [qr, setQr] = useState(null);
  const [iaDisponivel, setIaDisponivel] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState(null);
  const [erroServidor, setErroServidor] = useState("");
  const [origemLiberada, setOrigemLiberada] = useState(false); // migration 251: só o super admin libera
  const [atendimento, setAtendimento] = useState({ salvo: null, novo: null }); // { sla, horario, pesquisa }; null = sem as migrations 312 a 314
  const linkSalvo = useMemo(() => {
    const e = lojaInfo?.configExterno || {};
    return { pedidoViaWhatsapp: !!e.pedidoViaWhatsapp, whatsappNumero: e.whatsappNumero || "", whatsappMensagem: e.whatsappMensagem || MENSAGEM_DO_LINK };
  }, [lojaInfo?.configExterno]);
  const [link, setLink] = useState(linkSalvo);
  const vivo = useRef(true);

  const aplicar = useCallback((r) => {
    if (!vivo.current || !r) return;
    if ("config" in r) {
      setCfg(r.config);
      setRascunho((atual) => (atual && r.config ? atual : r.config ? { ...r.config } : null));
      if (r.config?.ia_disponivel != null) setIaDisponivel(r.config.ia_disponivel);
    }
    if (r.ia_disponivel != null) setIaDisponivel(r.ia_disponivel);
    if ("qr" in r) setQr(r.qr || null);
    setErroServidor(r.erro_servidor || "");
  }, []);

  useEffect(() => {
    vivo.current = true;
    if (!lojaId) return undefined;
    Promise.resolve(api.exibirOrigem?.(lojaId)).then((v) => { if (vivo.current) setOrigemLiberada(v === true); }).catch(() => {});
    Promise.resolve(api.crmPassivoSla?.(lojaId)).then((r) => {
      if (!vivo.current || !r) return;
      const lido = { sla: r.sla || 10, horario: r.horario || null, pesquisa: r.pesquisa || null };
      setAtendimento({ salvo: lido, novo: lido });
    }).catch(() => {});
    api.status(lojaId)
      .then(aplicar)
      .catch((e) => { if (vivo.current) setErroServidor(e.message); })
      .finally(() => { if (vivo.current) setCarregando(false); });
    return () => { vivo.current = false; };
  }, [api, lojaId, aplicar]);

  // Enquanto espera o QR ser lido, consulta o status sozinho (só lê; não recria a sessão).
  useEffect(() => {
    if (cfg?.status !== "aguardando_qr" || !lojaId) return undefined;
    const t = setInterval(() => { api.status(lojaId).then(aplicar).catch(() => {}); }, intervaloMs);
    return () => clearInterval(t);
  }, [cfg?.status, api, lojaId, aplicar, intervaloMs]);

  async function executar(nome, fn, sucesso) {
    setOcupado(nome); setAviso(null);
    try { const r = await fn(); if (r && typeof r === "object") aplicar(r); if (sucesso) setAviso({ tipo: "ok", texto: sucesso }); }
    catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível concluir." }); }
    finally { if (vivo.current) setOcupado(""); }
  }

  const set = (campo, v) => setRascunho((r) => ({ ...r, [campo]: v }));
  const { salvo, novo } = atendimento;
  const mudarAtendimento = (campo) => (v) => setAtendimento((a) => ({ ...a, novo: { ...a.novo, [campo]: v } }));
  const mudou = {
    config: Boolean(rascunho && cfg && (CAMPOS.some((k) => (rascunho[k] ?? "") !== (cfg[k] ?? "")) || !igual(rascunho.modelos || {}, cfg.modelos || {}) || !igual(rascunho.respostas_rapidas || [], cfg.respostas_rapidas || []))),
    sla: novo?.sla !== salvo?.sla, horario: !igual(novo?.horario, salvo?.horario), pesquisa: !igual(novo?.pesquisa, salvo?.pesquisa), link: !igual(link, linkSalvo),
  };

  /** O que impede de salvar: [seção, aviso]. */
  function problema() {
    if (mudou.config && String(rascunho.pix_chave || "").trim() && !pixValido(rascunho)) return ["pix", "Confira a chave Pix: ela não confere com o tipo escolhido."];
    if (mudou.pesquisa && linkDaPesquisaInvalido(novo.pesquisa)) return ["pesquisa", "Confira o link da pesquisa: ele precisa começar com https://"];
    if (mudou.link && linkDoCardapioInvalido(link)) return ["link", "Informe um WhatsApp comercial válido com 55, DDD e número."];
    return null;
  }

  function salvar() {
    const falta = problema();
    if (falta) { setAba(falta[0]); setDentro(true); setAviso({ tipo: "erro", texto: falta[1] }); return undefined; }
    return executar("salvar", async () => {
      const guardar = (campo) => setAtendimento((a) => ({ ...a, salvo: { ...a.salvo, [campo]: novo[campo] } }));
      if (mudou.sla) { await api.passivoSalvar(lojaId, { sla_resposta_min: novo.sla }); guardar("sla"); }
      if (mudou.horario) { await api.passivoSalvar(lojaId, { horario: novo.horario }); guardar("horario"); }
      if (mudou.pesquisa) { await api.pesquisaSalvar(lojaId, { ...novo.pesquisa, link: novo.pesquisa.link.trim() }); guardar("pesquisa"); }
      // Só estes três campos mudam; o resto da configuração do cardápio externo é preservado.
      if (mudou.link && (await salvarConfigExterno(lojaId, { ...(lojaInfo?.configExterno || {}), ...link })) === false) throw new Error("Não foi possível salvar o pedido pelo cardápio.");
      if (!mudou.config) return null;
      const r = await api.salvar(lojaId, {
        ...Object.fromEntries(CAMPOS.map((k) => [k, rascunho[k]])),
        mensagem_boas_vindas: rascunho.mensagem_boas_vindas || "", ritmo: rascunho.ritmo || RITMO_PADRAO, lembrete_inatividade_min: rascunho.lembrete_inatividade_min ?? 5,
        modelos: rascunho.modelos || {}, respostas_rapidas: rascunho.respostas_rapidas || [],
        pix_tipo: rascunho.pix_tipo || "", pix_chave: String(rascunho.pix_chave || "").trim(), pix_nome: rascunho.pix_nome || "", pix_cidade: rascunho.pix_cidade || "",
      });
      if (r?.config) setRascunho({ ...r.config });
      return r;
    }, "Alterações salvas.");
  }
  const descartar = () => { setRascunho(cfg ? { ...cfg } : null); setAtendimento({ salvo, novo: salvo }); setLink(linkSalvo); setAviso(null); };
  const alternarOrigem = () => executar("origem", async () => { const v = await api.definirExibirOrigem(lojaId, !origemLiberada); if (vivo.current) setOrigemLiberada(v); },
    !origemLiberada ? "Exibição liberada para esta loja." : "Exibição bloqueada. As localizações guardadas desta loja foram apagadas.");

  const pagina = { titulo: "Configurações", apoio: "Conexão, robô e mensagens da loja", tela: "whatsapp-config", telas, irPara, testid: "whatsapp-config" };
  if (!lojaId) return <Pagina {...pagina}><p className="dp-cartao">Selecione uma empresa em foco para configurar o WhatsApp.</p></Pagina>;

  const estados = estadoDasSecoes({ cfg, atendimento: salvo, link: linkSalvo, origemLiberada });
  const comum = { ocupado, executar, api, lojaId };
  const semConexao = !rascunho && ["robo", "avisos", "respostas", "pix"].includes(aba);
  return (
    <Pagina {...pagina} acoes={onAbrirAtendimento && cfg?.status === "conectado" && <Botao variante="ghost" className="wz-abrir" onClick={onAbrirAtendimento}>Abrir atendimento</Botao>}>
      {erroServidor && <p role="alert" className="wz-aviso dp-ruim wz-aviso-servidor">Servidor do WhatsApp indisponível no momento: {erroServidor}</p>}
      {carregando ? <Carregando rotulo="Carregando as configurações…" /> : (
        <div className={`wz-config${dentro ? " wz-dentro" : ""}`}>
          <div role="tablist" aria-orientation="vertical" aria-label="Seções" className="wz-secoes">
            {SECOES.map(([id, nome]) => <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => { setAba(id); setDentro(true); setAviso(null); }}><b>{nome}</b><span className="dp-detalhe">{estados[id]}</span></button>)}
          </div>
          <div>
            <section role="tabpanel" aria-label={SECOES.find(([id]) => id === aba)[1]} className="wz-secao">
              <Botao variante="ghost" className="wz-voltar" onClick={() => setDentro(false)}>Todas as configurações</Botao>
              {aba === "conexao" && <Conexao cfg={cfg} qr={qr} {...comum} />}
              {semConexao && <p className="wz-vazio"><b>Conecte o WhatsApp primeiro</b>Depois de ler o QR Code, esta parte pode ser configurada.</p>}
              {rascunho && aba === "robo" && <RoboEIa r={rascunho} set={set} cfg={cfg} iaDisponivel={iaDisponivel} />}
              {rascunho && aba === "avisos" && <AvisosDoPedido r={rascunho} set={set} loja={{ nome: lojaInfo?.nome || "sua loja" }} />}
              {rascunho && aba === "respostas" && <RespostasProntas r={rascunho} set={set} />}
              {rascunho && aba === "pix" && <Pix r={rascunho} set={set} cfg={cfg} mesclar={(c) => setRascunho((x) => ({ ...x, ...c }))} loja={lojaInfo?.nome} {...comum} />}
              {aba === "horario" && (novo ? <HorarioEMeta sla={novo.sla} mudarSla={mudarAtendimento("sla")} horario={novo.horario} mudarHorario={mudarAtendimento("horario")} /> : <p className="wz-vazio">Ainda não disponível neste ambiente.</p>)}
              {aba === "pesquisa" && <PesquisaDeSatisfacao pesquisa={novo?.pesquisa} mudar={mudarAtendimento("pesquisa")} loja={lojaInfo?.nome || "sua loja"} avisosLigados={!!rascunho?.avisos_ativos} />}
              {aba === "link" && <PedidoPeloCardapio link={link} mudar={setLink} cfg={cfg} />}
              {aba === "privacidade" && <Privacidade liberada={origemLiberada} alternar={alternarOrigem} superAdmin={superAdmin} disponivel={!!cfg} ocupado={!!ocupado} />}
              <Aviso aviso={aviso} />
            </section>
            {Object.values(mudou).some(Boolean) && (
              <div className="wz-salvar">
                <span>Alterações não salvas</span>
                <div className="wz-botoes"><Botao variante="ghost" disabled={!!ocupado} onClick={descartar}>Descartar</Botao><Botao disabled={!!ocupado} onClick={salvar}>{ocupado === "salvar" ? "Salvando" : "Salvar alterações"}</Botao></div>
              </div>
            )}
          </div>
        </div>
      )}
    </Pagina>
  );
}
