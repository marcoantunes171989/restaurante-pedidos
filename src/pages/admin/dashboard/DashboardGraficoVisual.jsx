import { createPortal } from "react-dom";
import { LogoPP } from "../../../components/BrandLogo.jsx";
import "./dashboardGrafico.css";

// Camada visual do Dashboard. Só desenha: recebe em "v" os valores já prontos.
export default function DashboardGraficoVisual({ v, abaixoDoTopo = null }) {
  return (
    <div style={{ minHeight: "100%", boxSizing: "border-box", background: "#F6F8FA", fontFamily: "var(--pp-fonte)", color: "#012E46" }}>
      <header className="dg-topo" style={{ background: "#012E46", color: "#fff", padding: "14px 32px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "14px" }}>
        <div className="dg-marca" style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <LogoPP size={42} />
          <span style={{ fontSize: "var(--pp-fs-secao)", fontWeight: "var(--pp-fw-titulo)" }}>
            PEDIDO{" "}
            <span className="pp-marca" style={{ color: "#F38525" }}>PRIME</span>
          </span>
        </div>
        <nav className="dg-secoes" aria-label="Seções" style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
          <a href="#dg-geral" onClick={v.irPara} style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 14px", whiteSpace: "nowrap", fontSize: "var(--pp-fs-botao)", fontWeight: "var(--pp-fw-botao)", color: "#fff", textDecoration: "none" }}>Visão geral</a>
          <a href="#dg-gerencial" onClick={v.irPara} style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 14px", whiteSpace: "nowrap", fontSize: "var(--pp-fs-botao)", fontWeight: "var(--pp-fw-botao)", color: "#fff", textDecoration: "none" }}>Gerencial</a>
          <a href="#dg-financeiro" onClick={v.irPara} style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 14px", whiteSpace: "nowrap", fontSize: "var(--pp-fs-botao)", fontWeight: "var(--pp-fw-botao)", color: "#fff", textDecoration: "none" }}>Financeiro</a>
          <a href="#dg-fiscal" onClick={v.irPara} style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 14px", whiteSpace: "nowrap", fontSize: "var(--pp-fs-botao)", fontWeight: "var(--pp-fw-botao)", color: "#fff", textDecoration: "none" }}>Fiscal</a>
        </nav>
        <div className="dg-periodos" role="group" aria-label="Período" style={{ display: "flex", gap: "4px", background: "#0B3D58", borderRadius: "12px", padding: "4px" }}>
          {v.periodos.map((p, i) => (
            <button key={i} onClick={p.pick} aria-pressed={p.on} style={{ font: "inherit", fontSize: "var(--pp-fs-botao)", fontWeight: "var(--pp-fw-botao)", whiteSpace: "nowrap", minHeight: "44px", padding: "0 16px", border: "0", borderRadius: "9px", cursor: "pointer", background: p.bg, color: p.fg }}>{p.l}</button>
          ))}
        </div>
      </header>
      {abaixoDoTopo}
      <main className="dg-raiz" style={{ maxWidth: "1600px", margin: "0 auto", padding: "24px 32px 28px", boxSizing: "border-box" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: "8px", marginBottom: "18px" }}>
          <h1 id="dg-geral" style={{ margin: "0", fontSize: "var(--pp-fs-titulo)", fontWeight: "var(--pp-fw-titulo)", letterSpacing: "-.015em" }}>Dashboard</h1>
          <span className="dg-apoio">{v.subtitulo}</span>
        </div>
        <div className="dg-grade">
          <section className="dg-cartao dg-8">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <h3 className="dg-titulo">{v.tituloSerie}</h3>
                <p style={{ margin: "6px 0 0", fontSize: "var(--pp-fs-metrica)", fontWeight: "var(--pp-fw-metrica)", letterSpacing: "-.02em" }}>
                  {v.total}{" "}
                  <span style={{ fontSize: "var(--pp-fs-texto)", letterSpacing: "0", color: v.crescCor }}>{v.cresc}</span>
                </p>
              </div>
              <div style={{ display: "flex", gap: "16px", alignSelf: "flex-start" }}>
                <span className="dg-legenda">
                  <span style={{ width: "16px", height: "3px", borderRadius: "2px", background: "#012E46" }} />
                  Atual
                </span>
                <span className="dg-legenda">
                  <span style={{ width: "16px", borderTop: "2px dashed #8494A1" }} />
                  Período anterior
                </span>
              </div>
            </div>
            {v.vazio.serie ? <p className="dg-vazio">{v.vazio.serie}</p> : (
              <>
            <div style={{ display: "flex", gap: "10px", marginTop: "18px" }}>
              <div style={{ position: "relative", width: "44px", height: "248px", flex: "none" }}>
                {v.yt.map((t, i) => (
                  <span key={i} className="dg-apoio" style={{ position: "absolute", right: "0", top: t.y, transform: "translateY(-50%)" }}>{t.l}</span>
                ))}
              </div>
              <div style={{ flex: "1", minWidth: "0" }}>
                <div style={{ position: "relative", height: "248px" }}>
                  {v.yt.map((t, i) => (
                    <span key={i} style={{ position: "absolute", left: "0", right: "0", top: t.y, height: "1px", background: "#E8ECF0" }} />
                  ))}
                  <svg viewBox="0 0 1000 248" preserveAspectRatio="none" role="img" aria-label="Linha do faturamento diário comparada ao período anterior" style={{ position: "absolute", inset: "0", width: "100%", height: "100%" }}>
                    <defs>
                      <linearGradient id="fa" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#012E46" stopOpacity=".18" />
                        <stop offset="1" stopColor="#012E46" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d={v.area} fill="url(#fa)" />
                    <path d={v.linhaAnt} fill="none" stroke="#8494A1" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
                    <path d={v.linha} fill="none" stroke="#012E46" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  </svg>
                  <span style={{ position: "absolute", left: v.pico.x, top: v.pico.y, width: "11px", height: "11px", margin: "-7.5px 0 0 -7.5px", border: "2px solid #fff", borderRadius: "50%", background: "#F38525" }} />
                  <span className="dg-valor" style={{ position: "absolute", left: v.pico.x, top: v.pico.y, transform: `translate(${v.pico.dx}, -30px)`, whiteSpace: "nowrap" }}>{v.pico.l}</span>
                  <div style={{ position: "absolute", inset: "0" }}>
                    {v.faixas.map((f, i) => (
                      <span key={i} onMouseEnter={f.over} onMouseMove={f.over} onMouseLeave={v.sair} style={{ position: "absolute", top: "0", bottom: "0", left: f.x, width: f.w }}>
                        <span style={{ position: "absolute", left: "50%", top: "0", bottom: "0", width: "1px", background: f.cor }} />
                      </span>
                    ))}
                  </div>
                </div>
                <div style={{ position: "relative", height: "18px", marginTop: "8px" }}>
                  {v.xt.map((t, i) => (
                    <span key={i} className="dg-apoio dg-data" style={{ position: "absolute", left: t.x, transform: "translateX(-50%)" }}>{t.l}</span>
                  ))}
                </div>
              </div>
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-4" style={{ background: "#012E46", borderColor: "#012E46", color: "#fff" }}>
            <h3 className="dg-titulo">Meta do período</h3>
            {v.vazio.meta ? <p className="dg-vazio">{v.vazio.meta}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "18px", padding: "12px 0" }}>
              <div style={{ position: "relative", width: "100%", maxWidth: "240px" }}>
                <svg viewBox="0 0 200 112" role="img" aria-label={v.metaAria} style={{ display: "block", width: "100%" }}>
                  <path d="M14 100 A86 86 0 0 1 186 100" fill="none" stroke="#1D4C66" strokeWidth="16" strokeLinecap="round" />
                  <path d="M14 100 A86 86 0 0 1 186 100" fill="none" stroke="#F38525" strokeWidth="16" strokeLinecap="round" pathLength="100" strokeDasharray={v.metaDash} />
                </svg>
                <div style={{ position: "absolute", left: "0", right: "0", bottom: "4px", textAlign: "center" }}>
                  <span style={{ fontSize: "var(--pp-fs-metrica)", lineHeight: "1", fontWeight: "var(--pp-fw-metrica)", letterSpacing: "-.03em" }}>{v.metaPct}</span>
                </div>
              </div>
              <div style={{ width: "100%", maxWidth: "240px", display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "var(--pp-fs-label)", color: "#C9D6DE" }}>
                <span>
                  Realizado
                  <br />
                  <b style={{ fontSize: "var(--pp-fs-item)", fontWeight: "var(--pp-fw-item)", color: "#fff" }}>{v.totalCurto}</b>
                </span>
                <span style={{ textAlign: "right" }}>
                  Meta
                  <br />
                  <b style={{ fontSize: "var(--pp-fs-item)", fontWeight: "var(--pp-fw-item)", color: "#fff" }}>{v.meta}</b>
                </span>
              </div>
            </div>
              </>
            )}
          </section>
        </div>
        <h2 id="dg-gerencial" style={{ margin: "36px 0 14px", fontSize: "var(--pp-fs-subtitulo)", fontWeight: "var(--pp-fw-subtitulo)", letterSpacing: "-.01em" }}>Gerencial</h2>
        <div className="dg-grade">
          <section className="dg-cartao dg-5">
            <h3 className="dg-titulo">Vendas por horário</h3>
            {v.vazio.horas ? <p className="dg-vazio">{v.vazio.horas}</p> : (
              <>
            <div role="img" aria-label="Colunas com a média de faturamento por hora do dia" style={{ flex: "1", minHeight: "210px", display: "flex", gap: "6px", marginTop: "18px" }}>
              {v.horas.map((b, i) => (
                <div key={i} onMouseEnter={b.over} onMouseMove={b.over} onMouseLeave={v.sair} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" }}>
                  <div style={{ flex: "1", position: "relative", borderBottom: "1px solid #CBD5DF" }}>
                    <span style={{ position: "absolute", left: "0", right: "0", bottom: "0", height: b.h, background: b.cor, borderRadius: "4px 4px 0 0" }} />
                    <span className="dg-valor" style={{ position: "absolute", left: "50%", bottom: b.h, transform: "translate(-50%, -5px)", whiteSpace: "nowrap" }}>{b.topo}</span>
                  </div>
                  <span className={v.horas.length > 9 && v.horas.length <= 16 ? "dg-apoio dg-hora" : "dg-apoio"} style={{ textAlign: "center", marginTop: "8px" }}>{b.l}</span>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-4">
            <h3 className="dg-titulo">Canais de venda</h3>
            {v.vazio.canais ? <p className="dg-vazio">{v.vazio.canais}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "24px", marginTop: "14px" }}>
              <div style={{ position: "relative", width: "176px", height: "176px", flex: "none" }}>
                <svg viewBox="0 0 176 176" role="img" aria-label="Rosca com a participação de cada canal" style={{ width: "100%", height: "100%", transform: "rotate(-90deg)" }}>
                  {v.arcosCanais.map((a, i) => (
                    <circle key={i} cx="88" cy="88" r="74" fill="none" stroke={a.cor} strokeWidth="24" pathLength="100" strokeDasharray={a.traco} strokeDashoffset={a.desl} />
                  ))}
                </svg>
                <div style={{ position: "absolute", inset: "0", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ fontSize: "var(--pp-fs-metrica)", fontWeight: "var(--pp-fw-metrica)", letterSpacing: "-.02em" }}>{v.pedidos}</span>
                  <span className="dg-apoio">pedidos</span>
                </div>
              </div>
              <div style={{ flex: "1", minWidth: "130px", display: "grid", gap: "14px" }}>
                {v.canais.map((k, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                    <span className="dg-legenda dg-item">
                      <span className="dg-cor" style={{ background: k.cor }} />
                      {k.l}
                    </span>
                    <span className="dg-valor">{k.p}</span>
                  </div>
                ))}
              </div>
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-3">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">Tempo de preparo</h3>
              <span className="dg-legenda">
                <span style={{ width: "3px", height: "14px", borderRadius: "2px", background: "#C81E4A" }} />
                Meta
              </span>
            </div>
            {v.vazio.preparo ? <p className="dg-vazio">{v.vazio.preparo}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "14px", marginTop: "18px" }}>
              {v.kds.map((k, i) => (
                <div key={i}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span className="dg-legenda dg-item">{k.l}</span>
                    <span className="dg-valor">{k.v}</span>
                  </div>
                  <div style={{ position: "relative", height: "12px", marginTop: "8px", background: "#EEF2F5", borderRadius: "4px" }}>
                    <div style={{ height: "12px", width: k.w, background: k.cor, borderRadius: "4px" }} />
                    <span style={{ position: "absolute", top: "-4px", left: k.m, width: "3px", height: "20px", borderRadius: "2px", background: "#C81E4A", boxShadow: "0 0 0 2px #fff" }} />
                  </div>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-7">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">Movimento por dia e hora</h3>
              <span className="dg-legenda">
                Menos
                <span style={{ display: "inline-flex", gap: "2px" }}>
                  <span className="dg-cor" style={{ background: "#E9F0F4" }} />
                  <span className="dg-cor" style={{ background: "#B5CEDB" }} />
                  <span className="dg-cor" style={{ background: "#6E9FB8" }} />
                  <span className="dg-cor" style={{ background: "#2A6F92" }} />
                  <span className="dg-cor" style={{ background: "#012E46" }} />
                </span>
                Mais
              </span>
            </div>
            {v.vazio.calor ? <p className="dg-vazio">{v.vazio.calor}</p> : (
              <>
            <div style={{ overflowX: "auto", marginTop: "16px" }}>
              <div role="img" aria-label="Mapa de calor da média de pedidos por dia da semana e hora" style={{ minWidth: "560px", display: "grid", gap: "3px" }}>
                {v.heat.map((r, i) => (
                  <div key={i} style={{ display: "grid", gridTemplateColumns: v.colunasCalor, gap: "3px", alignItems: "center" }}>
                    <span className="dg-apoio">{r.d}</span>
                    {r.cells.map((q, i) => (
                      <span key={i} onMouseEnter={q.over} onMouseMove={q.over} onMouseLeave={v.sair} style={{ height: "30px", borderRadius: "5px", background: q.cor }} />
                    ))}
                  </div>
                ))}
                <div style={{ display: "grid", gridTemplateColumns: v.colunasCalor, gap: "3px", marginTop: "4px" }}>
                  <span />
                  {v.calorHoras.map((b, i) => (
                    <span key={i} className="dg-apoio" style={{ textAlign: "center" }}>{b.l}</span>
                  ))}
                </div>
              </div>
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-5">
            <h3 className="dg-titulo">Produtos mais vendidos</h3>
            {v.vazio.produtos ? <p className="dg-vazio">{v.vazio.produtos}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "10px", marginTop: "18px" }}>
              {v.top.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair} style={{ display: "grid", gridTemplateColumns: "minmax(0, 36%) minmax(0, 1fr)", gap: "12px", alignItems: "center" }}>
                  <span className="dg-legenda dg-item">{k.l}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", paddingRight: "48px" }}>
                    <div style={{ height: "20px", width: k.w, flex: "none", background: k.cor, borderRadius: "0 4px 4px 0" }} />
                    <span className="dg-valor">{k.q}</span>
                  </div>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-5">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">Vendas × margem por produto</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "14px" }}>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#F38525" }} />
                  Vende bem e dá margem
                </span>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#012E46" }} />
                  Revisar
                </span>
              </div>
            </div>
            {v.vazio.matriz ? <p className="dg-vazio">{v.vazio.matriz}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", marginTop: "14px" }}>
              <span className="dg-apoio">↑ Margem</span>
              <div role="img" aria-label="Dispersão dos produtos por vendas e margem" style={{ position: "relative", flex: "1", minHeight: "210px", marginTop: "6px", borderLeft: "1px solid #CBD5DF", borderBottom: "1px solid #CBD5DF" }}>
                <span style={{ position: "absolute", left: v.corteX, top: "0", bottom: "0", borderLeft: "1px dashed #CBD5DF" }} />
                <span style={{ position: "absolute", left: "0", right: "0", bottom: v.corteY, borderTop: "1px dashed #CBD5DF" }} />
                {v.matriz.map((k, i) => (
                  <span key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair} style={{ position: "absolute", left: k.x, bottom: k.y, transform: "translate(-50%, 50%)", padding: "4px" }}>
                    <span className="dg-ponto" style={{ background: k.cor }}>{k.n}</span>
                  </span>
                ))}
              </div>
              <span className="dg-apoio" style={{ alignSelf: "flex-end", marginTop: "8px" }}>Vendas →</span>
              <ol className="dg-nomes">
                {v.matriz.map((k, i) => (
                  <li key={i} className="dg-legenda"><span className="dg-ponto" style={{ background: k.cor }}>{k.n}</span>{k.l}</li>
                ))}
              </ol>
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-4">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">Clientes</h3>
              <div style={{ display: "flex", gap: "14px" }}>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#F38525" }} />
                  Novos
                </span>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#012E46" }} />
                  Recorrentes
                </span>
              </div>
            </div>
            {v.vazio.clientes ? <p className="dg-vazio">{v.vazio.clientes}</p> : (
              <>
            <div className="dg-escada" role="img" aria-label="Colunas empilhadas de clientes novos e recorrentes" style={{ flex: "1", minHeight: "220px", display: "flex", gap: "12px", marginTop: "18px" }}>
              {v.cli.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" }}>
                  <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: "2px", borderBottom: "1px solid #CBD5DF" }}>
                    <span className="dg-valor" style={{ textAlign: "center", marginBottom: "3px" }}>{k.t}</span>
                    <span style={{ height: k.n, background: "#F38525", borderRadius: "4px 4px 0 0" }} />
                    <span style={{ height: k.r, background: "#012E46" }} />
                  </div>
                  <span className="dg-apoio" style={{ textAlign: "center", marginTop: "8px" }}>{k.l}</span>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-3">
            <h3 className="dg-titulo">Cancelamentos por motivo</h3>
            {v.vazio.cancelamentos ? <p className="dg-vazio">{v.vazio.cancelamentos}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "12px", marginTop: "18px" }}>
              {v.cancel.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                    <span className="dg-legenda dg-item">{k.l}</span>
                    <span className="dg-valor">{k.p}</span>
                  </div>
                  <div style={{ height: "10px", marginTop: "6px", background: "#EEF2F5", borderRadius: "4px" }}>
                    <div style={{ height: "10px", width: k.w, background: "#C81E4A", borderRadius: "4px" }} />
                  </div>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
        </div>
        <h2 id="dg-financeiro" style={{ margin: "36px 0 14px", fontSize: "var(--pp-fs-subtitulo)", fontWeight: "var(--pp-fw-subtitulo)", letterSpacing: "-.01em" }}>Financeiro</h2>
        <div className="dg-grade">
          <section className="dg-cartao dg-7">
            <h3 className="dg-titulo">Da receita ao lucro</h3>
            {v.vazio.resultado ? <p className="dg-vazio">{v.vazio.resultado}</p> : (
              <>
            <div className="dg-cascata dg-escada" role="img" aria-label="Cascata da receita ao lucro" style={{ flex: "1", minHeight: "220px", display: "flex", gap: "10px", marginTop: "18px" }}>
              {v.dre.map((w, i) => (
                <div key={i} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" }}>
                  <div style={{ flex: "1", position: "relative", borderBottom: "1px solid #CBD5DF" }}>
                    <span style={{ position: "absolute", left: "0", right: "0", bottom: w.b, height: w.h, background: w.cor, borderRadius: "4px" }} />
                    <span className="dg-valor" style={{ position: "absolute", left: "50%", bottom: w.t, transform: "translate(-50%, -5px)", whiteSpace: "nowrap" }}>{w.v}</span>
                  </div>
                  <span className="dg-apoio" style={{ textAlign: "center", marginTop: "8px" }}>{w.l}</span>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-5">
            <h3 className="dg-titulo">Despesas por categoria</h3>
            {v.vazio.despesas ? <p className="dg-vazio">{v.vazio.despesas}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "12px", marginTop: "18px" }}>
              {v.desp.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                    <span className="dg-legenda dg-item">{k.l}</span>
                    <span className="dg-valor">{k.p}</span>
                  </div>
                  <div style={{ height: "10px", marginTop: "6px", background: "#EEF2F5", borderRadius: "4px" }}>
                    <div style={{ height: "10px", width: k.w, background: "#012E46", borderRadius: "4px" }} />
                  </div>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-5">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">Fluxo de caixa</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "14px" }}>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#012E46" }} />
                  Entradas
                </span>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#E8A0B0" }} />
                  Saídas
                </span>
              </div>
            </div>
            {v.vazio.fluxo ? <p className="dg-vazio">{v.vazio.fluxo}</p> : (
              <>
            <div className="dg-escada" role="img" aria-label="Colunas de entradas e saídas de caixa" style={{ flex: "1", minHeight: "220px", display: "flex", gap: "10px", marginTop: "22px" }}>
              <div style={{ width: "42px", flex: "none", position: "relative", marginBottom: "23px" }}>
                {v.fluxoY.map((t, i) => (
                  <span key={i} className="dg-apoio" style={{ position: "absolute", right: "0", top: t.y, transform: "translateY(-50%)", whiteSpace: "nowrap" }}>{t.l}</span>
                ))}
              </div>
              {v.fluxo.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" }}>
                  <div style={{ flex: "1", display: "flex", alignItems: "flex-end", justifyContent: "center", gap: "3px", borderBottom: "1px solid #CBD5DF" }}>
                    <span style={{ flex: "1", maxWidth: "26px", height: k.a, background: "#012E46", borderRadius: "4px 4px 0 0" }} />
                    <span style={{ flex: "1", maxWidth: "26px", height: k.b, background: "#E8A0B0", borderRadius: "4px 4px 0 0" }} />
                  </div>
                  <span className="dg-apoio" style={{ textAlign: "center", marginTop: "8px", whiteSpace: "nowrap" }}>{k.l}</span>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-4">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">Contas por vencimento</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "14px" }}>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#012E46" }} />
                  A receber
                </span>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#F38525" }} />
                  A pagar
                </span>
              </div>
            </div>
            {v.vazio.contas ? <p className="dg-vazio">{v.vazio.contas}</p> : (
              <>
            <div className="dg-escada" role="img" aria-label="Colunas de contas a receber e a pagar por vencimento" style={{ flex: "1", minHeight: "220px", display: "flex", gap: "10px", marginTop: "22px" }}>
              <div style={{ width: "42px", flex: "none", position: "relative", marginBottom: "23px" }}>
                {v.contasY.map((t, i) => (
                  <span key={i} className="dg-apoio" style={{ position: "absolute", right: "0", top: t.y, transform: "translateY(-50%)", whiteSpace: "nowrap" }}>{t.l}</span>
                ))}
              </div>
              {v.contas.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" }}>
                  <div style={{ flex: "1", display: "flex", alignItems: "flex-end", justifyContent: "center", gap: "3px", borderBottom: "1px solid #CBD5DF" }}>
                    <span style={{ flex: "1", maxWidth: "26px", height: k.a, background: "#012E46", borderRadius: "4px 4px 0 0" }} />
                    <span style={{ flex: "1", maxWidth: "26px", height: k.b, background: "#F38525", borderRadius: "4px 4px 0 0" }} />
                  </div>
                  <span className="dg-apoio" style={{ textAlign: "center", marginTop: "8px", whiteSpace: "nowrap" }}>{k.l}</span>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-3">
            <h3 className="dg-titulo">Formas de pagamento</h3>
            {v.vazio.pagamentos ? <p className="dg-vazio">{v.vazio.pagamentos}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "12px", marginTop: "18px" }}>
              {v.pagos.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span className="dg-legenda dg-item">{k.l}</span>
                    <span className="dg-valor">{k.p}</span>
                  </div>
                  <div style={{ height: "10px", marginTop: "6px", background: "#EEF2F5", borderRadius: "4px" }}>
                    <div style={{ height: "10px", width: k.w, background: "#012E46", borderRadius: "4px" }} />
                  </div>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
        </div>
        <h2 id="dg-fiscal" style={{ margin: "36px 0 14px", fontSize: "var(--pp-fs-subtitulo)", fontWeight: "var(--pp-fw-subtitulo)", letterSpacing: "-.01em" }}>Fiscal</h2>
        <div className="dg-grade">
          <section className="dg-cartao dg-8">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">{v.tituloNotas}</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "14px" }}>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#012E46" }} />
                  NFC-e
                </span>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#F38525" }} />
                  NF-e
                </span>
              </div>
            </div>
            {v.vazio.notasDia ? <p className="dg-vazio">{v.vazio.notasDia}</p> : (
              <>
            <div role="img" aria-label="Colunas de notas emitidas por dia" style={{ flex: "1", minHeight: "220px", display: "flex", gap: v.docGap, marginTop: "18px", borderBottom: "1px solid #CBD5DF" }}>
              {v.docs.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: "2px" }}>
                  <span className="dg-valor" style={{ whiteSpace: "nowrap" }}>{k.t}</span>
                  <span style={{ width: "100%", height: k.n, background: "#F38525", borderRadius: "3px 3px 0 0" }} />
                  <span style={{ width: "100%", height: k.r, background: "#012E46" }} />
                </div>
              ))}
            </div>
            <div style={{ position: "relative", height: "18px", marginTop: "8px" }}>
              {v.xt.map((t, i) => (
                <span key={i} className="dg-apoio dg-data" style={{ position: "absolute", left: t.x, transform: "translateX(-50%)" }}>{t.l}</span>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-4" style={{ background: "#012E46", borderColor: "#012E46", color: "#fff" }}>
            <h3 className="dg-titulo">Notas autorizadas</h3>
            {v.vazio.notas ? <p className="dg-vazio">{v.vazio.notas}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "18px", padding: "12px 0" }}>
              <div style={{ position: "relative", width: "100%", maxWidth: "240px" }}>
                <svg viewBox="0 0 200 112" role="img" aria-label={v.autAria} style={{ display: "block", width: "100%" }}>
                  <path d="M14 100 A86 86 0 0 1 186 100" fill="none" stroke="#1D4C66" strokeWidth="16" strokeLinecap="round" />
                  <path d="M14 100 A86 86 0 0 1 186 100" fill="none" stroke="#F38525" strokeWidth="16" strokeLinecap="round" pathLength="100" strokeDasharray={v.autDash} />
                </svg>
                <div style={{ position: "absolute", left: "0", right: "0", bottom: "4px", textAlign: "center" }}>
                  <span style={{ fontSize: "var(--pp-fs-metrica)", lineHeight: "1", fontWeight: "var(--pp-fw-metrica)", letterSpacing: "-.03em" }}>{v.autPct}</span>
                </div>
              </div>
              <div style={{ width: "100%", maxWidth: "240px", display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "var(--pp-fs-label)", color: "#C9D6DE" }}>
                <span>
                  Autorizadas
                  <br />
                  <b style={{ fontSize: "var(--pp-fs-item)", fontWeight: "var(--pp-fw-item)", color: "#fff" }}>{v.autN}</b>
                </span>
                <span style={{ textAlign: "right" }}>
                  Emitidas
                  <br />
                  <b style={{ fontSize: "var(--pp-fs-item)", fontWeight: "var(--pp-fw-item)", color: "#fff" }}>{v.emiN}</b>
                </span>
              </div>
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-4">
            <h3 className="dg-titulo">Faturamento com nota</h3>
            {v.vazio.cobertura ? <p className="dg-vazio">{v.vazio.cobertura}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "24px", marginTop: "14px" }}>
              <div style={{ position: "relative", width: "176px", height: "176px", flex: "none" }}>
                <svg viewBox="0 0 176 176" role="img" aria-label="Rosca do faturamento por documento fiscal" style={{ width: "100%", height: "100%", transform: "rotate(-90deg)" }}>
                  {v.arcosNotas.map((a, i) => (
                    <circle key={i} cx="88" cy="88" r="74" fill="none" stroke={a.cor} strokeWidth="24" pathLength="100" strokeDasharray={a.traco} strokeDashoffset={a.desl} />
                  ))}
                </svg>
                <div style={{ position: "absolute", inset: "0", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ fontSize: "var(--pp-fs-metrica)", fontWeight: "var(--pp-fw-metrica)", letterSpacing: "-.02em" }}>{v.comNota}</span>
                  <span className="dg-apoio">com nota</span>
                </div>
              </div>
              <div style={{ flex: "1", minWidth: "130px", display: "grid", gap: "14px" }}>
                {v.cobertura.map((k, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                    <span className="dg-legenda dg-item">
                      <span className="dg-cor" style={{ background: k.cor }} />
                      {k.l}
                    </span>
                    <span className="dg-valor">{k.p}</span>
                  </div>
                ))}
              </div>
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-5">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
              <h3 className="dg-titulo">Tributos aproximados nas notas</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "14px" }}>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#89B4CA" }} />
                  Estaduais
                </span>
                <span className="dg-legenda">
                  <span className="dg-cor" style={{ background: "#012E46" }} />
                  Federais
                </span>
              </div>
            </div>
            {v.vazio.tributos ? <p className="dg-vazio">{v.vazio.tributos}</p> : (
              <>
            <div className="dg-escada" role="img" aria-label="Colunas empilhadas de tributos aproximados" style={{ flex: "1", minHeight: "220px", display: "flex", gap: "12px", marginTop: "18px" }}>
              {v.trib.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair} style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" }}>
                  <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: "2px", borderBottom: "1px solid #CBD5DF" }}>
                    <span className="dg-valor" style={{ textAlign: "center", marginBottom: "3px", whiteSpace: "nowrap" }}>{k.t}</span>
                    <span style={{ height: k.n, background: "#89B4CA", borderRadius: "4px 4px 0 0" }} />
                    <span style={{ height: k.r, background: "#012E46" }} />
                  </div>
                  <span className="dg-apoio" style={{ textAlign: "center", marginTop: "8px" }}>{k.l}</span>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
          <section className="dg-cartao dg-3">
            <h3 className="dg-titulo">Notas a resolver</h3>
            {v.vazio.pendencias ? <p className="dg-vazio">{v.vazio.pendencias}</p> : (
              <>
            <div style={{ flex: "1", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "12px", marginTop: "18px" }}>
              {v.resolver.map((k, i) => (
                <div key={i} onMouseEnter={k.over} onMouseMove={k.over} onMouseLeave={v.sair}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                    <span className="dg-legenda dg-item">{k.l}</span>
                    <span className="dg-valor">{k.p}</span>
                  </div>
                  <div style={{ height: "10px", marginTop: "6px", background: "#EEF2F5", borderRadius: "4px" }}>
                    <div style={{ height: "10px", width: k.w, background: "#C81E4A", borderRadius: "4px" }} />
                  </div>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
        </div>
        <p className="dg-apoio" style={{ margin: "20px 0 0", textAlign: "center" }}>{v.rodape}</p>
      </main>
      {v.temTip && createPortal(
        <div style={{ position: "fixed", fontFamily: "var(--pp-fonte)", left: v.tx, top: v.ty, transform: `translate(${v.tdx}, -100%)`, pointerEvents: "none", zIndex: 60, background: "#012E46", color: "#fff", border: "1px solid #2B5268", borderRadius: "10px", padding: "8px 12px", fontSize: "var(--pp-fs-secundario)", fontWeight: "var(--pp-fw-secundario)", whiteSpace: "nowrap", boxShadow: "0 6px 18px rgba(1,46,70,.22)" }}>
          <span style={{ color: "#C9D6DE" }}>{v.tt}</span>
          <br />
          <b style={{ fontSize: "var(--pp-fs-texto)", fontWeight: "600" }}>{v.tv}</b>
        </div>,
      document.body,
    )}
    </div>
  );
}
