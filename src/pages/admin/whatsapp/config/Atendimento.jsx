// Horário e meta de resposta (migrations 312 e 313) e pesquisa de satisfação (314).
import { useMemo } from "react";
import { SLA_OPCOES } from "../../../../lib/crmPassivo";
import { MENSAGEM_PADRAO, estaAberto, textoForaHorario } from "../../../../lib/horarioAtendimento";
import { ATRASOS, MENSAGEM_PADRAO as PESQUISA_PADRAO, previaPesquisa } from "../../../../lib/pesquisaSatisfacao";
import { Botao } from "../../../../components/painel/Pagina.jsx";
import { Campo, Chave, ComoRecebe, Opcoes, Titulo } from "./Pecas.jsx";
import { linkDaPesquisaInvalido } from "./validacao.js";

const DIAS = [[1, "Segunda"], [2, "Terça"], [3, "Quarta"], [4, "Quinta"], [5, "Sexta"], [6, "Sábado"], [0, "Domingo"]];
const FAIXA_PADRAO = ["11:00", "23:00"];

export function HorarioEMeta({ sla, mudarSla, horario: h, mudarHorario }) {
  const faixa = (d) => h?.semana?.[String(d)]?.[0] || null;
  const definir = (dias, f) => {
    const semana = { ...h.semana };
    dias.forEach((d) => { if (f) semana[String(d)] = [f]; else delete semana[String(d)]; });
    mudarHorario({ ...h, semana });
  };
  // A prévia usa um momento em que a loja está fechada: o próximo, a partir de agora.
  const previa = useMemo(() => {
    if (!h) return "";
    let t = new Date();
    for (let i = 0; i < 7 * 48 && estaAberto(h.semana, t); i += 1) t = new Date(t.getTime() + 30 * 60000);
    return textoForaHorario("Maria", h, t);
  }, [h]);
  return (
    <>
      <Titulo apoio="Em quanto tempo responder e o que dizer com a loja fechada.">Horário e meta</Titulo>
      <div className="wz-linhas">
        <div><Opcoes nome="Meta de resposta" apoio="Quem espera mais do que isso aparece em vermelho no Atendimento." opcoes={SLA_OPCOES.map((m) => [m, `${m} min`])} valor={sla} escolher={mudarSla} testid="meta" /></div>
        {h && <div><Chave ligada={h.ativo} alternar={() => mudarHorario({ ...h, ativo: !h.ativo })} nome="Avisar quando a loja estiver fechada">O cliente recebe um aviso, no máximo um a cada 6 horas, e o robô não responde.</Chave></div>}
        {h?.ativo && (
          <div>
            <ul className="wz-dias">
              {DIAS.map(([d, nome]) => {
                const f = faixa(d);
                return (
                  <li key={d}>
                    <label><input type="checkbox" checked={!!f} onChange={(e) => definir([d], e.target.checked ? FAIXA_PADRAO : null)} aria-label={`${nome} aberto`} />{nome}</label>
                    {f ? <span><input type="time" className="wz-campo pp-controle-livre" value={f[0]} onChange={(e) => e.target.value && definir([d], [e.target.value, f[1]])} aria-label={`${nome}: abre`} />às<input type="time" className="wz-campo pp-controle-livre" value={f[1]} onChange={(e) => e.target.value && definir([d], [f[0], e.target.value])} aria-label={`${nome}: fecha`} /></span> : <span>Fechado</span>}
                  </li>
                );
              })}
            </ul>
            {DIAS.every(([d]) => !faixa(d)) && <p className="dp-detalhe dp-ruim">Nenhum dia aberto: a loja será tratada como sempre aberta.</p>}
            <div className="wz-botoes wz-abaixo"><Botao variante="ghost" disabled={!faixa(1)} onClick={() => definir([2, 3, 4, 5], faixa(1))}>Repetir segunda até sexta</Botao></div>
          </div>
        )}
        {h?.ativo && (
          <div className="wz-dois">
            <Campo nome="Mensagem com a loja fechada" linhas={5} maxLength={1500} value={h.mensagem} placeholder={MENSAGEM_PADRAO} mudar={(v) => mudarHorario({ ...h, mensagem: v })} apoio="Pode usar {nome}, {abre} e {horarios}. Vazio usa o texto padrão." />
            <ComoRecebe texto={previa} testid="previa-fora-horario" />
          </div>
        )}
      </div>
    </>
  );
}

export function PesquisaDeSatisfacao({ pesquisa: p, mudar, loja, avisosLigados }) {
  if (!p) return <Titulo apoio="Ainda não disponível neste ambiente.">Pesquisa de satisfação</Titulo>;
  const set = (campo) => (v) => mudar({ ...p, [campo]: v });
  return (
    <>
      <Titulo apoio="Uma nota de 1 a 5 depois da entrega. As respostas ficam em Resultados.">Pesquisa de satisfação</Titulo>
      <div className="wz-linhas">
        <div><Chave ligada={p.ativa} alternar={() => set("ativa")(!p.ativa)} nome="Perguntar depois da entrega">Uma vez por pedido, e nunca para quem pediu para não ser chamado. Nota baixa chama a equipe.</Chave>{p.ativa && !avisosLigados && <p className="dp-detalhe dp-ruim">Ligue também os avisos do pedido: a pesquisa sai depois do aviso de entregue.</p>}</div>
        <div><Opcoes nome="Quanto tempo depois" opcoes={ATRASOS.map((m) => [m, m < 60 ? `${m} min` : `${m / 60} h`])} valor={p.atraso_min} escolher={set("atraso_min")} /></div>
        <div><Campo nome="Link para avaliar a loja" inputMode="url" maxLength={500} value={p.link} mudar={set("link")} placeholder="https://g.page/r/..." erro={linkDaPesquisaInvalido(p) ? "O link precisa começar com https://" : ""} apoio="Vai para quem der nota 5, como a avaliação no Google. Opcional." /></div>
        <div className="wz-dois">
          <Campo nome="Mensagem da pesquisa" linhas={4} maxLength={1000} value={p.mensagem} placeholder={PESQUISA_PADRAO} mudar={set("mensagem")} apoio="Pode usar {nome}, {pedido} e {loja}. Vazio usa o texto padrão." />
          <ComoRecebe texto={previaPesquisa({ modelo: p.mensagem, loja })} testid="previa-pesquisa" />
        </div>
      </div>
    </>
  );
}
