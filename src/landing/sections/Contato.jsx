import { linkDoWhatsapp, linkParaLogin, linkParaSecao } from "../acoes.js";
import { LeadForm } from "../components/LeadForm.jsx";
import { MENU, NOME_SISTEMA } from "../content.js";

const NO_RODAPE = ["recursos", "novidades", "nota-fiscal", "planos"];

/** Chamada final, com o formulário aberto na página. */
export function Contato() {
  return (
    <section id="contato" className="lp-secao lp-contato">
      <div className="lp-faixa">
        <div>
          <h2>Veja o Pedido Prime funcionando com a sua rotina</h2>
          <p>Conte como é o seu atendimento. Um consultor monta a apresentação para o seu negócio.</p>
          <a {...linkDoWhatsapp()} className="lp-bt lp-contorno">Falar no WhatsApp</a>
          <small>Segunda a sexta, das 9h às 18h</small>
        </div>
        <LeadForm />
      </div>
    </section>
  );
}

export function Rodape({ navigate }) {
  return (
    <footer className="lp-rodape">
      <div className="lp-faixa">
        <div>
          <span>© {new Date().getFullYear()} {NOME_SISTEMA}</span>
          <nav aria-label="Rodapé">
            {MENU.filter(({ id }) => NO_RODAPE.includes(id)).map(({ id, label }) => <a key={id} {...linkParaSecao(id)}>{label}</a>)}
            <a href="/ajuda/">Central de ajuda</a>
            <a {...linkParaLogin(navigate)}>Entrar no sistema</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}

/** Barra fixa no pé da tela, só no celular. */
export function BarraDoCelular() {
  return (
    <div className="lp-barra-celular">
      <a {...linkParaSecao("agendar")} className="lp-bt lp-petroleo">Agendar apresentação</a>
      <a {...linkDoWhatsapp()} className="lp-bt lp-claro" aria-label="Falar no WhatsApp">WhatsApp</a>
    </div>
  );
}
