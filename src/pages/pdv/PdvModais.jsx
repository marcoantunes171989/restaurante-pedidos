// Janelas do caixa: incluir produto, cliente, transferir, juntar e separar mesas, histórico e observações.
// Todas usam a janela central do sistema (components/ModalCentral.jsx): título e ações fixos, só o
// conteúdo rola, tela cheia no celular e Esc fecha a do topo.

// Pacotes externos
import { useState } from "react";
import {
  BadgeCheck,
  Check,
  Search,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import ModalCentral from "../../components/ModalCentral.jsx";
import { rotuloNumeroPedido } from "../../lib/numeroPedido";
import { situacaoComanda } from "../../lib/comandaCadastro";

// Módulos do PDV
import {
  formatCurrency,
  MESA_STATUS_META,
  normalizarComanda,
  numeroMesaDe,
  orderTotal,
  produtoPorPeso,
  rotuloMesa,
} from "./pdvHelpers";

const doisDigitosComZero = (n) => String(n).padStart(2, "0");
const apenasDigitos = (v) => String(v || "").replace(/\D/g, "");
/** Marca ou desmarca uma chave numa lista, sem alterar a original. */
const alternarChave = (lista, chave) => (lista.includes(chave) ? lista.filter((k) => k !== chave) : [...lista, chave]);
const totalDaLinha = (it) => (Number(it.price) || 0) * (Number(it.quantity) || 0);

// ── Peças comuns ─────────────────────────────────────────────

const CLASSE_ENVOLTORIO_COMANDA = "mb-3 space-y-2";
const CLASSE_LUPA = "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]";
const CLASSE_LISTA_DE_ITENS = "mt-3 space-y-1 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2";
const CLASSE_TOPO_DO_PEDIDO = "flex items-center justify-between gap-2";
const CLASSE_CAIXA_OBS = "mb-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2";
const CLASSE_LISTA_OBS = "space-y-1 text-xs font-semibold text-[var(--pp-text-body)]";
const ROTULO = "mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CAMPO = "min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm";
const BOTAO = "min-h-11 rounded-xl text-sm font-semibold disabled:opacity-60";
const ESTILO = {
  principal: `btn-petroleo ${BOTAO}`,
  secundario: `${BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]`,
};

function Botao({ tipo = "secundario", children, ...resto }) {
  return <button type="button" className={ESTILO[tipo]} {...resto}>{children}</button>;
}

/** Botões do rodapé da janela, sempre em duas colunas de mesma largura. */
function AcoesEmDuasColunas({ children }) {
  return <div className="grid grid-cols-2 gap-2">{children}</div>;
}

function Janela({ titulo, subtitulo, onFechar, tamanho = "md", acoes = null, children }) {
  const montagem = (
    <ModalCentral ariaLabel={titulo} titulo={titulo} subtitulo={subtitulo} tamanho={tamanho} camada="z-[120]"
      onFechar={onFechar} rodape={acoes && <AcoesEmDuasColunas>{acoes}</AcoesEmDuasColunas>}>
      <div>{children}</div>
    </ModalCentral>
  );
  return montagem;
}

/** Texto do botão de confirmar: o gerúndio enquanto a ação roda, "Confirmar" no resto do tempo. */
const rotuloDeAcao = (emAndamento, textoEmAndamento, textoNormal = "Confirmar") => (emAndamento ? textoEmAndamento : textoNormal);

const Vazio = ({ children, className = "" }) => (
  <p className={`py-6 text-center text-sm text-[var(--pp-text-muted)] ${className}`}>{children}</p>
);

const Destaque = ({ children }) => (
  <p className="rounded-xl border border-[#F7D9BB] bg-[#FFF7EF] px-3 py-3 text-sm font-semibold text-[var(--pp-text-body)]">{children}</p>
);

// ── Incluir produto ──────────────────────────────────────────

const disponivel = (p) => p.active !== false && p.disponivelHoje !== false;
const precoDe = (p) => (p.precoPromocional != null ? Number(p.precoPromocional) : Number(p.price) || 0);
const contem = (texto, termoNormalizado) => String(texto || "").toLowerCase().includes(termoNormalizado);

/** "2*0401" ou "3*Burger": quantidade direto pelo código do produto ou pelo nomeDigitado. */
function lerAtalhoDeQuantidade(digitado, produtos) {
  const partes = /^(\d+)\s*\*\s*(.+)$/.exec(String(digitado || "").trim());
  if (!partes) return null;
  const alvo = partes[2].trim().toLowerCase();
  if (!alvo) return null;
  const produto = produtos.find((p) => String(p.id) === alvo || String(p.name || "").toLowerCase() === alvo)
    || produtos.find((p) => contem(p.name, alvo));
  return produto ? { produto, quantidade: Math.max(1, parseInt(partes[1], 10) || 1) } : null;
}

function CampoDaComanda({ aviso: avisoDaTela, comanda, onComanda, situacao, codigo, prefixoLoja }) {
  // Só acusa erro depois que o operador saiu do campo ou deu Enter.
  const [conferida, setConferida] = useState(false);
  const digitou = !!comanda;
  const mostrarErro = digitou && !situacao.ok && conferida && situacao.texto;
  const rotuloDoCampo = `Comanda do cliente${prefixoLoja ? ` (${prefixoLoja}-…)` : ""}`;
  const aoDigitar = (evento) => {
    onComanda(evento.target.value.toUpperCase().replace(/\s+/g, ""));
    setConferida(false);
  };
  return (
    <div className={CLASSE_ENVOLTORIO_COMANDA}>
      <p className="rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2.5 text-sm font-semibold text-[#012E46]">{avisoDaTela}</p>
      <label className="block">
        <span className={ROTULO}>{rotuloDoCampo}</span>
        <input
          value={comanda}
          aria-invalid={conferida && digitou && !situacao.ok}
          data-testid="modal-comanda-campo"
          placeholder={`Número ou ${prefixoLoja || "CMD"}-000001`}
          inputMode="text" autoFocus
          className={`${CAMPO} uppercase tabular-nums`}
          onChange={aoDigitar}
          onBlur={() => setConferida(true)}
          onKeyDown={(evento) => { if (evento.key === "Enter") setConferida(true); }}
        />
      </label>
      {mostrarErro && (
        <p className="text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="modal-comanda-erro">{situacao.texto}</p>
      )}
      {digitou && situacao.ok && (
        <p className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pp-success)]" data-testid="modal-comanda-ok">
          <BadgeCheck size={13} aria-hidden="true" /> {codigo}{situacao.cadastrada ? " · Cadastrada" : ""}
        </p>
      )}
    </div>
  );
}

const CLASSE_BOTAO_PRODUTO = "flex min-h-14 w-full items-center justify-between gap-3 bg-white px-3 py-2.5 text-left transition hover:bg-[#FFF7EF] active:bg-[var(--pp-primary-soft)] disabled:cursor-not-allowed";

/** Nome e categoria do produto, empilhados à esquerda do botão. */
function NomeDoProduto({ produto }) {
  const { name: nome, category: categoria } = produto;
  return (
    <span className="min-w-0">
      <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{nome}</span>
      {categoria && <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{categoria}</span>}
    </span>
  );
}

function ProdutoDaLista({ produto, desabilitado, aoEscolher }) {
  return (
    <li>
      <button type="button" disabled={desabilitado} className={CLASSE_BOTAO_PRODUTO} onClick={aoEscolher}>
        <NomeDoProduto produto={produto} />
        <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(precoDe(produto))}</span>
      </button>
    </li>
  );
}

/** Campo de busca do produto (também aceita o atalho QTD*código) dentro de um formulário. */
function BuscaDeProduto({ valor, onMudar, onEnviar, travado, classeDeBloqueio, focoInicial }) {
  return (
    <form onSubmit={onEnviar}>
      <label className={`relative mb-1 block ${classeDeBloqueio}`}>
        <Search size={16} className={CLASSE_LUPA} aria-hidden="true" />
        <input value={valor}
          placeholder="Buscar produto… ou QTD*código (ex.: 2*0401)"
          disabled={travado}
          data-testid="campo-produto-busca"
          className={`${CAMPO} bg-white pl-10 disabled:cursor-not-allowed`}
          autoFocus={focoInicial}
          onChange={(evento) => onMudar(evento.target.value)}
        />
      </label>
    </form>
  );
}

/** Lista rolável dos produtos que passaram no filtro. */
function ListaDeProdutos({ produtos, travada, processando, classeDeBloqueio, onEscolher }) {
  return (
    <ul className={`divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white ${classeDeBloqueio}`}>
      {produtos.map((produto) => (
        <ProdutoDaLista key={produto.id} produto={produto} desabilitado={processando || travada} aoEscolher={() => onEscolher(produto)} />
      ))}
      {produtos.length === 0 && <li><Vazio className="px-3 py-8">Nenhum produto encontrado.</Vazio></li>}
    </ul>
  );
}

// Janelas de segunda etapa: são funções (não componentes) de propósito, para que o
// React reaproveite a mesma Janela da etapa anterior e o foco não seja reiniciado.
function janelaPerguntaDePontos({ nomeDoProduto, processando, onResponder, onFechar }) {
  return (
    <Janela titulo="Pontuar nesta compra?" subtitulo={nomeDoProduto} onFechar={onFechar}
      acoes={(<>
        <Botao tipo="principal" disabled={processando} onClick={() => onResponder(true)}>Sim, identificar</Botao>
        <Botao disabled={processando} onClick={() => onResponder(false)}>Continuar sem pontos</Botao>
      </>)}>
      <p className="rounded-xl border border-[#BFE3CB] bg-[#F2FBF5] px-3 py-3 text-sm font-semibold text-[var(--pp-success-text)]">
        Este produto pontua no programa de fidelidade. Deseja identificar o cliente para acumular pontos?
      </p>
    </Janela>
  );
}

const AVISO_COMANDA_PADRAO = "Comprovante já emitido. Informe a comanda do cliente para vincular esta nova venda.";

/** Título e subtítulo da janela de incluir produto; os textos personalizados, quando vêm, ganham dos padrões. */
function textosDaJanelaIncluir({ exigeComanda, titulo, subtitulo }) {
  const subtituloPadrao = exigeComanda ? "Nova venda vinculada à comanda do cliente" : "Ajuste de conta — sem ticket de cozinha";
  return { titulo: titulo || "Incluir produto", subtitulo: subtitulo || subtituloPadrao };
}

// Lança produtos numa conta que já existe (ajuste de caixa). Com o comprovante emitido, a
// comanda do cliente é obrigatória para amarrar a nova venda. Se a fidelidade está ligada e
// o cliente não foi identificado, a janela pergunta antes se a compra deve pontuar.
export function ModalIncluirProduto({
  products = [],
  processando = false,
  lojaId = null,
  // Cadastro de comandas da loja: "2", "0002" e "000002" valem como a mesma comanda, que precisa existir e estar ativa.
  comandasRegistradas = [],
  prefixoLoja = "",
  comandaInicial = "",
  exigeComanda = false,
  fidelidadeAtiva = false,
  clienteIdentificado = false,
  tituloPersonalizado = "",
  subtituloPersonalizado = "",
  avisoComandaPersonalizado = "",
  onFechar,
  onIncluir,
  // Produto vendido por peso: em vez de lançar 1 unidade, abre a pesagem (o peso vem só da balança).
  onPesarProduto,
}) {
  const [termoBusca, definirTermoBusca] = useState("");
  const [comanda, setComanda] = useState(comandaInicial);
  const [produtoAguardandoPontos, definirProdutoAguardandoPontos] = useState(null); // { produto, quantidade }

  const codigo = normalizarComanda(comanda, prefixoLoja, { comandas: comandasRegistradas, lojaId });
  const situacao = situacaoComanda(codigo, { comandas: comandasRegistradas, lojaId, prefixoLoja });
  const travadoPelaComanda = exigeComanda && !situacao.ok;
  const classeDeBloqueio = travadoPelaComanda ? "pointer-events-none opacity-45" : "";

  const produtosDisponiveis = (products || []).filter(disponivel);
  const termoNormalizado = termoBusca.trim().toLowerCase();
  const batePeloTermo = (p) => !termoNormalizado || contem(p.name, termoNormalizado) || contem(p.category, termoNormalizado);
  const porNome = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
  const produtosListados = produtosDisponiveis.filter(batePeloTermo).sort(porNome);

  const incluir = (produto, quantidade, pontuar) => onIncluir?.(produto, { comanda: codigo, pontuar, quantidade });

  function escolher(produto, quantidade = 1) {
    if (travadoPelaComanda) return;
    if (produtoPorPeso(produto)) onPesarProduto?.(produto, { comanda: codigo });
    else if (fidelidadeAtiva && !clienteIdentificado) definirProdutoAguardandoPontos({ produto, quantidade });
    else incluir(produto, quantidade, false);
  }

  function enviarBusca(evento) {
    evento.preventDefault();
    const atalho = lerAtalhoDeQuantidade(termoBusca, produtosDisponiveis);
    if (!atalho) return;
    escolher(atalho.produto, atalho.quantidade);
    definirTermoBusca("");
  }

  function responderPontos(pontuar) {
    const { produto, quantidade } = produtoAguardandoPontos;
    definirProdutoAguardandoPontos(null);
    incluir(produto, quantidade, pontuar);
  }

  if (produtoAguardandoPontos) {
    return janelaPerguntaDePontos({
      nomeDoProduto: produtoAguardandoPontos.produto.name,
      processando,
      onResponder: responderPontos,
      onFechar,
    });
  }

  const textos = textosDaJanelaIncluir({ exigeComanda, titulo: tituloPersonalizado, subtitulo: subtituloPersonalizado });
  const montagem = (
    <Janela titulo={textos.titulo} subtitulo={textos.subtitulo} onFechar={onFechar}>
      {exigeComanda ? (
        <CampoDaComanda
          aviso={avisoComandaPersonalizado || AVISO_COMANDA_PADRAO}
          comanda={comanda} onComanda={setComanda} situacao={situacao} codigo={codigo} prefixoLoja={prefixoLoja}
        />
      ) : null}
      <BuscaDeProduto
        valor={termoBusca} onMudar={definirTermoBusca} onEnviar={enviarBusca}
        travado={travadoPelaComanda} classeDeBloqueio={classeDeBloqueio} focoInicial={!exigeComanda}
      />
      <p className="mb-3 px-1 text-xs text-[var(--pp-text-muted)]">
        Dica: digite <span className="font-mono font-semibold">QTD*código</span> (ex.: 2*{products[0]?.id ?? "0401"}) e Enter para lançar direto.
      </p>
      <ListaDeProdutos
        produtos={produtosListados} travada={travadoPelaComanda} processando={processando}
        classeDeBloqueio={classeDeBloqueio} onEscolher={(produto) => escolher(produto)}
      />
    </Janela>
  );
  return montagem;
}

// ── Cliente ──────────────────────────────────────────────────

/** (DD) NNNNN-NNNN conforme os dígitos vão entrando. */
function telefoneFormatado(digitos) {
  const d = apenasDigitos(digitos).slice(0, 11);
  if (d.length < 3) return d;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  const corte = d.length > 10 ? 5 : 4;
  const numero = d.length > 7 ? `${resto.slice(0, corte)}-${resto.slice(corte)}` : resto;
  return `(${ddd}) ${numero}`;
}

/** Campo de texto com o rótulo em cima, usado nos formulários das janelas. */
function CampoComRotulo({ rotulo, classeDoRotulo = "block", classeDoCampo = CAMPO, ...atributosDoInput }) {
  return (
    <label className={classeDoRotulo}>
      <span className={ROTULO}>{rotulo}</span>
      <input {...atributosDoInput} className={classeDoCampo} />
    </label>
  );
}

/** O que o caixa devolve ao salvar o cliente: nome sem espaços nas pontas e telefone só com dígitos. */
const dadosDoCliente = (nome, telefone) => ({ customer: nome.trim(), clienteTelefone: apenasDigitos(telefone) });

/** Incluir ou trocar cliente e telefone no momento da compra. */
export function ModalCliente({ onFechar, onSalvar, salvando, cliente = "", telefone = "" }) {
  const [nomeDigitado, definirNomeDigitado] = useState(cliente || "");
  const [telefoneDigitado, definirTelefoneDigitado] = useState(telefone || "");
  const semNada = !nomeDigitado.trim() && !telefoneDigitado;
  const salvar = () => onSalvar?.(dadosDoCliente(nomeDigitado, telefoneDigitado));
  const rotuloDoSalvar = salvando ? "Salvando…" : "Salvar";
  const montagem = (
    <Janela titulo="Cliente da compra" subtitulo="Inclua ou altere nome e telefone" onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao tipo="principal" disabled={salvando || semNada} onClick={salvar}>{rotuloDoSalvar}</Botao>
      </>)}>
      <CampoComRotulo
        rotulo="Nome" classeDoRotulo="mb-3 block"
        value={nomeDigitado} placeholder="Nome do cliente" autoFocus onChange={(evento) => definirNomeDigitado(evento.target.value)}
      />
      <CampoComRotulo
        rotulo="Telefone" classeDoCampo={`${CAMPO} tabular-nums`}
        value={telefoneFormatado(telefoneDigitado)} placeholder="(00) 00000-0000" inputMode="tel"
        onChange={(evento) => definirTelefoneDigitado(apenasDigitos(evento.target.value).slice(0, 11))}
      />
    </Janela>
  );
  return montagem;
}

// ── Mesas ────────────────────────────────────────────────────

/** Mesas ativas que podem receber (todas menos a atual), com a ocupação de agora. */
function mesasDestino(mesas, mesasOcupadas, mesaAtual) {
  const ocupadas = new Set((mesasOcupadas || []).map(Number).filter(Boolean));
  const atual = numeroMesaDe(mesaAtual);
  const numerosValidos = [];
  for (const mesa of mesas || []) {
    if (mesa.active === false) continue;
    const numero = Number(mesa.numero);
    if (Number.isFinite(numero) && numero > 0 && numero !== atual) numerosValidos.push(numero);
  }
  numerosValidos.sort((a, b) => a - b);
  return numerosValidos.map((n) => ({ n, ocupada: ocupadas.has(n), label: rotuloMesa(n) }));
}

const MARCADA = "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)] ring-2 ring-[var(--pp-primary)]/30";
const corDaMesa = (marcada, situacao) => {
  const meta = MESA_STATUS_META[situacao];
  return marcada ? MARCADA : `${meta.border} ${meta.card} ${meta.texto}`;
};

/** Legenda só com o que existe na produtosListados (sem "Ocupada" quando nenhuma mesa está ocupada). */
function LegendaMesas({ temLivre, temOcupada }) {
  const itens = [
    temLivre && ["Disponível", "bg-[var(--pp-success)]", "text-[var(--pp-success)]"],
    temOcupada && ["Ocupada", "bg-[var(--pp-destaque)]", "text-[#012E46]"],
  ].filter(Boolean);
  if (!itens.length) return null;
  const montagem = (
    <div className="mb-2 flex flex-wrap items-center gap-3 text-xs font-semibold">
      {itens.map(([texto, ponto, cor]) => (
        <span key={texto} className={`inline-flex items-center gap-1.5 ${cor}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${ponto}`} /> {texto}
        </span>
      ))}
    </div>
  );
  return montagem;
}

/** Uma mesa da grade de destino: número grande e a situação logo abaixo. */
function BotaoDeMesa({ opcao, escolhida, onEscolher }) {
  const { n, ocupada, label } = opcao;
  const situacaoTexto = ocupada ? "Ocupada" : "Disponível";
  const montagem = (
    <button type="button" aria-pressed={escolhida}
      title={situacaoTexto}
      aria-label={`Mesa ${doisDigitosComZero(n)} — ${situacaoTexto.toLowerCase()}`}
      className={`min-h-12 rounded-lg border px-1 text-[13px] font-semibold transition ${corDaMesa(escolhida, ocupada ? "ocupada" : "livre")}`}
      onClick={() => onEscolher(label)}
    >
      {doisDigitosComZero(n)}
      <span className="mt-0.5 block text-xs font-semibold opacity-90">{situacaoTexto}</span>
    </button>
  );
  return montagem;
}

function GradeDeDestino({ opcoes: mesasOpcoes, destino: mesaDestino, onEscolher, semMesas }) {
  const haLivre = mesasOpcoes.some((o) => !o.ocupada);
  const haOcupada = mesasOpcoes.some((o) => o.ocupada);
  return (
    <>
      <LegendaMesas temLivre={haLivre} temOcupada={haOcupada} />
      <div className="grid grid-cols-3 gap-1.5 min-[400px]:grid-cols-4 sm:grid-cols-6">
        {mesasOpcoes.map((opcao) => (
          <BotaoDeMesa key={opcao.n} opcao={opcao} escolhida={mesaDestino === opcao.label} onEscolher={onEscolher} />
        ))}
        {mesasOpcoes.length === 0 && <Vazio className="col-span-full">{semMesas}</Vazio>}
      </div>
    </>
  );
}

function janelaConfirmarTransferencia({ mesaAtual, mesaDestino, ocupada, processando, onVoltar, onConfirmar, onFechar }) {
  return (
    <Janela titulo="Confirmar transferência" subtitulo={`De ${mesaAtual || "—"} para ${mesaDestino}`} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onVoltar}>Voltar</Botao>
        <Botao disabled={processando} tipo="principal" onClick={onConfirmar}>
          {rotuloDeAcao(processando, "Transferindo…")}
        </Botao>
      </>)}>
      {/* "De X para Y" já está no subtítulo: aqui só o efeito. */}
      <Destaque>{ocupada ? "A mesa já está ocupada: as contas serão unificadas." : "Toda a conta será movida para a mesa livre."}</Destaque>
    </Janela>
  );
}

/** Leva todos os pedidos da conta para outra mesa, com uma tela de confirmação antes. */
export function ModalTransferirMesa({ onFechar, onConfirmar, processando, mesaAtual, mesas = [], mesasOcupadas = [] }) {
  const [mesaDestino, definirMesaDestino] = useState("");
  const [emConfirmacao, definirEmConfirmacao] = useState(false);
  const mesasOpcoes = mesasDestino(mesas, mesasOcupadas, mesaAtual);
  const ocupada = mesasOpcoes.find((o) => o.label === mesaDestino)?.ocupada;

  if (emConfirmacao) {
    return janelaConfirmarTransferencia({
      mesaAtual,
      mesaDestino,
      ocupada,
      processando,
      onVoltar: () => definirEmConfirmacao(false),
      onConfirmar: () => onConfirmar?.(mesaDestino),
      onFechar,
    });
  }

  return (
    <Janela titulo="Transferir mesa" subtitulo={`De ${mesaAtual || "—"} para ${mesaDestino || "…"}`} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao disabled={!mesaDestino || processando} tipo="principal" onClick={() => definirEmConfirmacao(true)}>Transferir</Botao>
      </>)}>
      <GradeDeDestino destino={mesaDestino} opcoes={mesasOpcoes} semMesas="Nenhuma mesa cadastrada para transferir." onEscolher={definirMesaDestino} />
    </Janela>
  );
}

/** "Mesa 05", "Mesa 05 e Mesa 09", "Mesa 05, Mesa 07 e Mesa 09". */
function listaDeMesas(nomesDasMesas) {
  if (nomesDasMesas.length <= 1) return nomesDasMesas[0] || "";
  return `${nomesDasMesas.slice(0, -1).join(", ")} e ${nomesDasMesas.at(-1)}`;
}

function janelaConfirmarJuntada({ subtitulo, processando, onVoltar, onConfirmar, onFechar }) {
  return (
    <Janela titulo="Confirmar" subtitulo={subtitulo} onFechar={onFechar}
      acoes={(<>
        <Botao disabled={processando} onClick={onVoltar}>Voltar</Botao>
        <Botao disabled={processando} tipo="principal" onClick={onConfirmar} data-testid="juntar-confirmar">
          {processando ? "Juntando…" : "Confirmar"}
        </Botao>
      </>)}>
      <Destaque>As contas viram uma só. Não dá para desfazer; para devolver itens, use Separar itens.</Destaque>
    </Janela>
  );
}

function ResumoDaJuntada({ quantidade, soma: somaDasMesas, totalFinal }) {
  return (
    <p className="mt-2 text-[13px] font-semibold text-[var(--pp-text-body)]" data-testid="juntar-resumo">
      {quantidade} {quantidade === 1 ? "mesa" : "mesas"} · + {formatCurrency(somaDasMesas)} → conta fica {formatCurrency(totalFinal)}
    </p>
  );
}

function CartaoParaJuntar({ conta, marcada, onAlternar }) {
  const n = numeroMesaDe(conta.mesa);
  return (
    <button
      type="button"
      onClick={onAlternar}
      disabled={!!conta.bloqueio}
      aria-pressed={marcada}
      title={conta.bloqueio || undefined}
      aria-label={`${conta.mesa} — ${formatCurrency(conta.total)}${conta.bloqueio ? ` — ${conta.bloqueio}` : ""}`}
      className={`min-h-12 rounded-lg border px-1 py-1 text-center transition disabled:cursor-not-allowed disabled:opacity-45 ${corDaMesa(marcada, "ocupada")}`}
    >
      <span className="flex items-center justify-center gap-1 text-[13px] font-semibold">{n != null ? doisDigitosComZero(n) : conta.mesa}{marcada && <Check size={14} aria-hidden="true" />}</span>
      <span className="block text-xs font-semibold tabular-nums opacity-80">{formatCurrency(conta.total)}</span>
    </button>
  );
}

/**
 * Juntar mesas. A conta aberta na tela é a principal e permanece; o operador
 * marca as outras mesas ocupadas que devem vir para ela. Cada pedido conserva
 * seu cliente e sua comanda, e só a mesa muda (mesma escrita da transferência).
 * Mesa com pagamento parcial aparece apagada e não pode ser marcada.
 * Plano: docs/dev/juntar-mesas.md.
 *
 * candidatas: [{ key, mesa, total, comandas, bloqueio }]; `bloqueio` é o motivo (texto) ou null.
 */
export function ModalJuntarMesas({ mesaAtual, comandasAtuais = [], totalAtual = 0, candidatas = [], onConfirmar, onFechar, processando }) {
  const [mesasMarcadas, definirMesasMarcadas] = useState([]);
  const [emConfirmacao, definirEmConfirmacao] = useState(false);
  const mesasEscolhidas = candidatas.filter((c) => mesasMarcadas.includes(c.key));
  const nomesDasMesas = mesasEscolhidas.map((c) => c.mesa);
  const somaDasMesas = mesasEscolhidas.reduce((s, c) => s + (Number(c.total) || 0), 0);
  const mesaComOutraComanda = mesasEscolhidas.find((c) => (c.comandas || []).some((x) => x && !comandasAtuais.includes(x)));
  const mesaBloqueada = candidatas.find((c) => c.bloqueio);

  function alternar(conta) {
    if (conta.bloqueio || processando) return;
    definirMesasMarcadas((atuais) => alternarChave(atuais, conta.key));
  }

  if (emConfirmacao && mesasEscolhidas.length > 0) {
    return (
      janelaConfirmarJuntada({
        subtitulo: `${listaDeMesas(nomesDasMesas)} ${nomesDasMesas.length > 1 ? "passam" : "passa"} para ${mesaAtual || "a mesa"}`,
        processando,
        onVoltar: () => definirEmConfirmacao(false),
        onConfirmar: () => onConfirmar?.(mesasMarcadas),
        onFechar,
      })
    );
  }

  return (
    <Janela titulo="Juntar mesas" subtitulo={`À ${mesaAtual || "mesa"} · traga as ocupadas`} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao disabled={mesasEscolhidas.length === 0 || processando} tipo="principal" onClick={() => definirEmConfirmacao(true)} data-testid="juntar-continuar">
          {mesasEscolhidas.length > 1 ? `Juntar ${mesasEscolhidas.length} mesas` : "Juntar"}
        </Botao>
      </>)}>
      <LegendaMesas temOcupada />
      {candidatas.length === 0 ? <Vazio>Não há outras mesas ocupadas.</Vazio> : (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {candidatas.map((c) => <CartaoParaJuntar key={c.key} conta={c} marcada={mesasMarcadas.includes(c.key)} onAlternar={() => alternar(c)} />)}
        </div>
      )}
      {mesasEscolhidas.length > 0 && <ResumoDaJuntada quantidade={mesasEscolhidas.length} soma={somaDasMesas} totalFinal={(Number(totalAtual) || 0) + somaDasMesas} />}
      {mesaComOutraComanda && <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{mesaComOutraComanda.mesa} tem outra comanda: ela continua no pedido.</p>}
      {mesaBloqueada && <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{mesaBloqueada.mesa}: {mesaBloqueada.bloqueio}</p>}
    </Janela>
  );
}

// ── Separar itens ────────────────────────────────────────────

function oQueFalta(itensEscolhidos, total, mesaDestino) {
  if (!itensEscolhidos) return "Selecione ao menos um produto para separar.";
  if (itensEscolhidos >= total) return "Não é possível separar todos os itens. Use Transferir mesa para mover a conta inteira.";
  if (!mesaDestino) return "Escolha a mesa destino.";
  return "";
}

const NEGRITO = "text-[var(--pp-text)]";

/** Tela de confirmação da separação: resumo do que muda e a lista dos itens que vão. */
function janelaConfirmarSeparacao({ itensEscolhidos, mesaAtual, mesaDestino, ocupada, processando, onVoltar, onConfirmar, onFechar }) {
  const montagem = (
    <Janela titulo="Confirmar separação" subtitulo={`${itensEscolhidos.length} item(ns) → ${mesaDestino}`} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onVoltar}>Voltar</Botao>
        <Botao disabled={processando} tipo="principal" onClick={onConfirmar}>
          {rotuloDeAcao(processando, "Separando…")}
        </Botao>
      </>)}>
      <Destaque>
        Mover <strong className={NEGRITO}>{itensEscolhidos.length}</strong> produto(s) de{" "}
        <strong className={NEGRITO}>{mesaAtual || "—"}</strong> para{" "}
        <strong className={NEGRITO}>{mesaDestino}</strong>
        {ocupada ? " (mesa ocupada — os itens entram na conta aberta)." : " (mesa disponível — abre nova conta)."}
      </Destaque>
      <ul className={CLASSE_LISTA_DE_ITENS}>
        {itensEscolhidos.map((it) => (
          <li key={it.key} className="flex justify-between gap-2 text-xs font-semibold text-[var(--pp-text)]">
            <span className="pp-cabe">{it.quantity}x{" "}{it.name}</span>
            <span className="shrink-0 tabular-nums">{formatCurrency(totalDaLinha(it))}</span>
          </li>
        ))}
      </ul>
    </Janela>
  );
  return montagem;
}

/** Quadradinho com a quantidade do item, que muda de cor quando a linha está marcada. */
function SeloDaQuantidade({ quantidade, marcado }) {
  const cores = marcado ? "bg-[var(--pp-primary)] text-[#012E46]" : "border border-[var(--pp-border)] bg-white text-[var(--pp-text)]";
  return (
    <span className={`grid h-8 w-8 place-items-center rounded-lg text-xs font-semibold ${cores}`}>
      {quantidade}x
    </span>
  );
}

function LinhaDeItem({ item, marcado, onAlternar }) {
  const montagem = (
    <button type="button" onClick={onAlternar} aria-pressed={marcado}
      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${marcado ? "bg-[var(--pp-primary-soft)]" : "bg-white hover:bg-[#FFF7EF]"}`}>
      <SeloDaQuantidade quantidade={item.quantity} marcado={marcado} />
      <span className="min-w-0 flex-1 pp-cabe text-sm font-semibold text-[var(--pp-text)]">{item.name}</span>
      <span className="text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(totalDaLinha(item))}</span>
    </button>
  );
  return montagem;
}

// Separa itens da conta: os marcados vão para outra mesa (já aberta ou nova). É preciso marcar
// pelo menos um item, não se pode separar todos, e a mesa de destino é obrigatória. Antes de
// enviar há uma tela de confirmação.
export function ModalSepararItens({ onFechar, onConfirmar, processando, mesaAtual, itens = [], mesas = [], mesasOcupadas = [] }) {
  const [itensMarcados, definirItensMarcados] = useState([]);
  const [mesaDestino, definirMesaDestino] = useState("");
  const [emConfirmacao, definirEmConfirmacao] = useState(false);
  const [avisoDaTela, definirAvisoDaTela] = useState("");
  const mesasOpcoes = mesasDestino(mesas, mesasOcupadas, mesaAtual);
  const itensEscolhidos = itens.filter((it) => itensMarcados.includes(it.key));

  function alternar(key) {
    definirAvisoDaTela("");
    definirItensMarcados((atuais) => alternarChave(atuais, key));
  }

  function avancar() {
    const falta = oQueFalta(itensEscolhidos.length, itens.length, mesaDestino);
    definirAvisoDaTela(falta);
    if (!falta) definirEmConfirmacao(true);
  }

  if (emConfirmacao) {
    return janelaConfirmarSeparacao({
      itensEscolhidos,
      mesaAtual,
      mesaDestino,
      ocupada: mesasOpcoes.find((o) => o.label === mesaDestino)?.ocupada,
      processando,
      onVoltar: () => definirEmConfirmacao(false),
      onConfirmar: () => onConfirmar?.({ destino: mesaDestino, itens: itensEscolhidos }),
      onFechar,
    });
  }

  const montagem = (
    <Janela titulo="Separar itens" subtitulo="Mova produtos para outra mesa" onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao disabled={processando} tipo="principal" onClick={avancar}>Separar ({itensEscolhidos.length})</Botao>
      </>)}>
      <ul className="mb-3 divide-y divide-[var(--pp-border)] overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
        {itens.map((it) => (
          <li key={it.key}><LinhaDeItem item={it} marcado={itensMarcados.includes(it.key)} onAlternar={() => alternar(it.key)} /></li>
        ))}
        {itens.length === 0 && <li><Vazio>Nenhum item para separar.</Vazio></li>}
      </ul>
      <p className={ROTULO}>Mesa destino</p>
      <GradeDeDestino destino={mesaDestino} opcoes={mesasOpcoes} semMesas="Nenhuma mesa cadastrada." onEscolher={(m) => { definirMesaDestino(m); definirAvisoDaTela(""); }} />
      {avisoDaTela && (
        <p role="alert" className="mt-3 rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-2.5 py-2 text-xs font-semibold text-[#012E46]">{avisoDaTela}</p>
      )}
    </Janela>
  );
  return montagem;
}

// ── Histórico e observações ──────────────────────────────────

const selo = (pago) => (pago
  ? "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]"
  : "bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]");

/** Número do pedido à esquerda e a situação (pago, status ou aberto) à direita. */
function TopoDoPedido({ pedido, pago }) {
  const situacao = pago ? "Pago" : pedido.status || "Aberto";
  const montagem = (
    <div className={CLASSE_TOPO_DO_PEDIDO}>
      <span className="text-xs font-semibold text-[var(--op-nav-accent)]">{rotuloNumeroPedido(pedido)}</span>
      <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold uppercase ${selo(pago)}`}>{situacao}</span>
    </div>
  );
  return montagem;
}

/** Dia e hora do pedido; usa o horário ISO quando existe e, senão, o texto que o pedido trouxe. */
function HorarioDoPedido({ pedido }) {
  const horario = pedido.createdAtISO ? new Date(pedido.createdAtISO).toLocaleString("pt-BR") : pedido.createdAt || "—";
  return <p className="mt-1 text-xs text-[var(--pp-text-muted)]">{horario}</p>;
}

function PedidoDoHistorico({ pedido }) {
  const pago = pedido.paymentStatus === "paid";
  const resumoDosItens = (pedido.items || []).map((it) => `${it.quantity}x ${it.name}`).join(" · ");
  const montagem = (
    <li className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2.5">
      <TopoDoPedido pedido={pedido} pago={pago} />
      <p className="mt-1 text-sm font-semibold text-[var(--pp-text)]">{pedido.customer || "Cliente"} · {formatCurrency(orderTotal(pedido))}</p>
      <p className="text-xs text-[var(--pp-text-muted)]">{resumoDosItens || "Sem itens"}</p>
      <HorarioDoPedido pedido={pedido} />
    </li>
  );
  return montagem;
}

/** Um item de lista com o aviso de que não há nada a mostrar. */
function LinhaVaziaDoHistorico() {
  return (
    <li className="rounded-xl border border-dashed border-[var(--pp-border)]"><Vazio className="px-3 py-8">Nenhum pedido encontrado para esta mesa hoje.</Vazio></li>
  );
}

/** Mostra os pedidos da mesa no dia, tanto os abertos quanto os pagos. */
export function ModalHistoricoMesa({ onFechar, mesa, pedidos = [] }) {
  return (
    <Janela titulo="Histórico da mesa" subtitulo={mesa || "—"} onFechar={onFechar}>
      <ul className="space-y-2">
        {pedidos.map((o) => <PedidoDoHistorico key={o.id} pedido={o} />)}
        {pedidos.length === 0 && <LinhaVaziaDoHistorico />}
      </ul>
    </Janela>
  );
}

/** Caixinha com as observações que cada item da conta já tem, só para consulta. */
function ObservacoesDosItens({ observacoes }) {
  const montagem = (
    <div className={CLASSE_CAIXA_OBS}>
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Obs. dos itens</p>
      <ul className={CLASSE_LISTA_OBS}>
        {observacoes.map((observacao, posicao) => <li key={posicao}>• {observacao}</li>)}
      </ul>
    </div>
  );
  return montagem;
}

/** Caixa de texto da nota interna, sem redimensionar. */
function CampoDaNota({ valor, onMudar }) {
  return (
    <textarea aria-label="Nota interna da operação" value={valor} onChange={(evento) => onMudar(evento.target.value)} rows={4}
      placeholder="Nota interna da operação (visível só no caixa)…" className={`${CAMPO} resize-none py-2.5`} />
  );
}

/** Nota interna da conta (guardada só neste aparelho), com as observações dos itens à vista. */
export function ModalObservacoes({ onFechar, onSalvar, mesa, obsItens = [], valorInicial = "" }) {
  const [texto, setTexto] = useState(() => valorInicial || "");
  const montagem = (
    <Janela titulo="Observações internas" subtitulo={mesa || "—"} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao tipo="principal" onClick={() => onSalvar?.(texto.trim())}>Salvar</Botao>
      </>)}>
      {obsItens.length > 0 && <ObservacoesDosItens observacoes={obsItens} />}
      <CampoDaNota valor={texto} onMudar={setTexto} />
    </Janela>
  );
  return montagem;
}
