// Robô e IA, avisos do pedido e respostas prontas: o que o sistema escreve pelo WhatsApp.
import { useState } from "react";
import { MARCADORES_AVISO, MODELOS_AVISO, textoAvisoStatus, textoLembretePagamento } from "../../../../../supabase/functions/whatsapp-evolution/robo.js";
import { Botao } from "../../../../components/painel/Pagina.jsx";
import { Campo, Chave, ComoRecebe, Opcoes, Titulo } from "./Pecas.jsx";

const LEMBRETES = [[0, "Desligado"], [3, "3 min"], [5, "5 min"], [10, "10 min"], [15, "15 min"]];
// Ritmo das respostas (migration 250). Os tempos foram medidos em homologação.
const RITMOS = [["rapido", "Rápido"], ["natural", "Natural"], ["calmo", "Calmo"]];
const TEMPO_DO_RITMO = { rapido: "A IA responde em cerca de 9 s e o robô em 2 s.", natural: "A IA responde em cerca de 12 s e o robô em 4 s.", calmo: "A IA responde em cerca de 16 s e o robô em 7 s." };
export const RITMO_PADRAO = "natural";

export function RoboEIa({ r, set, cfg, iaDisponivel }) {
  const ritmo = r.ritmo || RITMO_PADRAO;
  return (
    <>
      <Titulo apoio="Quem mandar mensagem é atendido na hora, pelo nome, e recebe o cardápio.">Robô e IA</Titulo>
      <div className="wz-linhas">
        <div><Chave ligada={r.robo_ativo} alternar={() => set("robo_ativo", !r.robo_ativo)} nome="Responder clientes automaticamente">O robô atende quando ninguém da equipe assumiu a conversa.</Chave></div>
        <div><Chave ligada={r.ia_ativa} disabled={!iaDisponivel || !r.robo_ativo} alternar={() => set("ia_ativa", !r.ia_ativa)} nome="Atendente com IA">{iaDisponivel ? "Tira dúvidas do cardápio e chama a equipe quando não souber." : "A IA não está configurada neste ambiente."}</Chave></div>
        {r.ia_ativa && <div><Chave ligada={r.pedido_pelo_chat} alternar={() => set("pedido_pelo_chat", !r.pedido_pelo_chat)} nome="IA pode registrar o pedido">Depois do sim do cliente, o pedido entra na cozinha com preço e horário conferidos.</Chave></div>}
        <div><Campo id="wa-boas-vindas" nome="Mensagem de boas-vindas" linhas={3} maxLength={500} value={r.mensagem_boas_vindas || ""} mudar={(v) => set("mensagem_boas_vindas", v)} placeholder="Ex.: Aqui é da Burger Station. Como posso ajudar?" apoio="Vazio usa o texto padrão." /></div>
        <div><Opcoes nome="Tempo de resposta" apoio={TEMPO_DO_RITMO[ritmo]} opcoes={RITMOS} valor={ritmo} escolher={(v) => set("ritmo", v)} testid="ritmo" /></div>
        <div><Opcoes nome="Lembrar quem parou de responder" testid="lembrete" opcoes={LEMBRETES} valor={r.lembrete_inatividade_min ?? 5} disabled={cfg?.lembrete_disponivel === false} escolher={(v) => set("lembrete_inatividade_min", v)}
          apoio={cfg?.lembrete_disponivel === false ? "Ainda não disponível neste ambiente." : "Uma única mensagem, e nunca para quem se despediu, já pediu ou está com a equipe."} /></div>
      </div>
    </>
  );
}

// Pedido de exemplo para mostrar como o cliente recebe cada aviso.
const EXEMPLO = {
  id: "PED-1048", cliente: "Maria Souza", mesa: "Externo · Entrega", status_pagamento: "pendente", pagamento_forma: "Pix",
  itens: [{ name: "X-Bacon", quantity: 2, price: 28.9 }, { name: "Coca Cola Lata", quantity: 1, price: 7 }], motivo_cancelamento: "Item indisponível no momento", entregador_nome: "Carlos", codigo_entrega: "4821",
};
const STATUS_DO_MODELO = { pendente: "recebido", preparando: "preparando", saiu_entrega: "saiu_entrega", pronto_entrega: "finalizado", pronto_retirada: "finalizado", pronto_local: "finalizado", entregue: "entregue", cancelado: "cancelado" };
const MESA_DO_MODELO = { pronto_retirada: "Externo · Retirada", pronto_local: "Externo · Consumo no local" };

function previa(chave, modelos, loja) {
  if (chave === "pagamento_pendente") return textoLembretePagamento({ pedido: EXEMPLO, loja, modelos });
  const pedido = { ...EXEMPLO, mesa: MESA_DO_MODELO[chave] || EXEMPLO.mesa, status_pagamento: "pago" };
  const link = chave === "saiu_entrega" ? "https://pedidoprime.com.br/cardapio/acompanhar?p=PED-1048" : "";
  return textoAvisoStatus({ status: STATUS_DO_MODELO[chave], pedido, loja, modelos, link }) || "";
}

export function AvisosDoPedido({ r, set, loja }) {
  const [aberto, setAberto] = useState(null);
  const mudar = (chave, v) => set("modelos", { ...(r.modelos || {}), [chave]: v });
  return (
    <>
      <Titulo apoio="O cliente acompanha o pedido sem precisar perguntar.">Avisos do pedido</Titulo>
      <div className="wz-linhas">
        <div><Chave ligada={r.avisos_ativos} alternar={() => set("avisos_ativos", !r.avisos_ativos)} nome="Avisar o andamento do pedido">Recebido, em preparo, pronto, entregue, cancelado e lembrete de pagamento.</Chave></div>
        {MODELOS_AVISO.map((m) => {
          const proprio = String(r.modelos?.[m.chave] || "").trim();
          const abriu = aberto === m.chave;
          return (
            <div key={m.chave}>
              <div className="dp-linha"><div><b>{m.rotulo}</b><p className="dp-detalhe">{proprio ? "Texto da loja" : "Texto padrão"}</p></div><Botao variante="ghost" aria-expanded={abriu} aria-label={`${abriu ? "Fechar" : "Editar"} aviso: ${m.rotulo}`} onClick={() => setAberto(abriu ? null : m.chave)}>{abriu ? "Fechar" : "Editar"}</Botao></div>
              {abriu && (
                <div className="wz-dois wz-abaixo">
                  <div>
                    <Campo id={`wa-modelo-${m.chave}`} nome="Texto" linhas={6} maxLength={1000} value={r.modelos?.[m.chave] || ""} placeholder={m.padrao} mudar={(v) => mudar(m.chave, v)} apoio={`Pode usar ${MARCADORES_AVISO.join(" ")}. Com *asteriscos*, o texto sai em negrito.`} />
                    {proprio && <button type="button" className="rs-limpar" onClick={() => mudar(m.chave, "")}>Voltar ao texto padrão</button>}
                  </div>
                  <ComoRecebe texto={previa(m.chave, r.modelos, loja)} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

const MAXIMO_DE_RESPOSTAS = 30;
export function RespostasProntas({ r, set }) {
  const lista = Array.isArray(r.respostas_rapidas) ? r.respostas_rapidas : [];
  const gravar = (nova) => set("respostas_rapidas", nova);
  const mudar = (i, campo, v) => gravar(lista.map((x, j) => (j === i ? { ...x, [campo]: v } : x)));
  return (
    <>
      <Titulo apoio="Viram botões na conversa, para responder com um toque: chave Pix, endereço, tempo de entrega.">Respostas prontas</Titulo>
      <div className="wz-linhas">
        {lista.map((x, i) => (
          <div key={i} className="wz-campos">
            <div className="wz-botoes">
              <input className="wz-campo pp-controle-livre" value={x.titulo} maxLength={40} onChange={(e) => mudar(i, "titulo", e.target.value)} placeholder="Nome do botão" aria-label={`Título da resposta ${i + 1}`} />
              <Botao variante="danger" onClick={() => gravar(lista.filter((_, j) => j !== i))} aria-label={`Remover resposta ${i + 1}`}>Remover</Botao>
            </div>
            <textarea className="wz-campo pp-controle-livre" value={x.texto} maxLength={1000} rows={2} onChange={(e) => mudar(i, "texto", e.target.value)} placeholder="Texto que entra na resposta" aria-label={`Texto da resposta ${i + 1}`} />
          </div>
        ))}
        {lista.length < MAXIMO_DE_RESPOSTAS && <div><Botao variante="ghost" onClick={() => gravar([...lista, { titulo: "", texto: "" }])}>Adicionar resposta</Botao></div>}
      </div>
    </>
  );
}
