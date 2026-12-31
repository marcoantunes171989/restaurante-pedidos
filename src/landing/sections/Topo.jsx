import { linkParaLogin, linkParaSecao } from "../acoes.js";
import { FOTO_DO_TOPO, MENU, TOPO } from "../content.js";

function Marca() {
  return (
    <a {...linkParaSecao("topo")} className="lp-marca" aria-label="Pedido Prime, voltar ao início">
      <img src="/img/landing/selo.webp" alt="" width="40" height="40" />
      <span>PEDIDO <span>PRIME</span></span>
    </a>
  );
}

export default function Topo({ navigate, onAgendar }) {
  return (
    <header id="topo" className="lp-topo" style={{ backgroundImage: `url(${FOTO_DO_TOPO})` }}>
      <div className="lp-faixa">
        <div className="lp-barra">
          <Marca />
          <nav aria-label="Principal">
            {MENU.map(({ id, label }) => <a key={id} {...linkParaSecao(id)}>{label}</a>)}
          </nav>
          <a {...linkParaLogin(navigate)} className="lp-entrar">Entrar</a>
        </div>
        <div className="lp-chamada">
          <h1>{TOPO.titulo}</h1>
          <p>{TOPO.desc}</p>
          <div className="lp-botoes">
            <button type="button" className="lp-bt lp-laranja" onClick={onAgendar}>Agendar apresentação</button>
            <a {...linkParaSecao("sistema")} className="lp-bt lp-contorno">Ver como funciona</a>
          </div>
          <small>{TOPO.apoio}</small>
        </div>
      </div>
    </header>
  );
}
