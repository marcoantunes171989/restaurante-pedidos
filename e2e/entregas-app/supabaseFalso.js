// Banco FALSO (só para e2e/entregadores-canais.mjs): responde às funções que a tela
// Entregadores chama, sem rede. Confirmar o código grava em window.__confirmacoes.
const entregadores = [
  { id: 1, lojaId: 9, nome: "Carlos Moto", telefone: "11988887777", ativo: true, usuarioId: 7 },
  { id: 2, lojaId: 9, nome: "Duda Bike", telefone: "11977776666", ativo: true, usuarioId: null },
];
const ha = (m) => new Date(Date.now() - m * 60000).toISOString();
const end = (rua, nro, bairro) => ({ xLgr: rua, nro, xBairro: bairro, xMun: "São Paulo", UF: "SP" });
// Mapa: Carlos com 3 entregas (1 entregue, a próxima e mais uma) e Duda com 1, perto da Av. Paulista.
function mapa() {
  return [
    { entregadorId: 1, nome: "Carlos Moto", telefone: "11988887777", desde: ha(52),
      posicao: { lat: -23.5617, lng: -46.6559, precisao: 8, velocidade: 8.3, direcao: 90, em: ha(0.2) },
      rastro: [[-23.5650, -46.6520], [-23.5640, -46.6535], [-23.5630, -46.6545], [-23.5617, -46.6559]],
      entregas: [
        { id: "HAM-090", numero: 90, cliente: "Paula Lima", endereco: end("Rua Augusta", "1500", "Consolação"), saiuEm: ha(52), entregueEm: ha(30), status: "finalizado" },
        { id: "HAM-102", numero: 102, cliente: "João Pereira", endereco: end("Alameda Santos", "800", "Cerqueira César"), saiuEm: ha(52), entregueEm: null, status: "finalizado" },
        { id: "HAM-101", numero: 101, cliente: "Mariana Alves", endereco: end("Rua Haddock Lobo", "320", "Cerqueira César"), saiuEm: ha(22), entregueEm: null, status: "finalizado" },
      ] },
    { entregadorId: 2, nome: "Duda Bike", telefone: "11977776666", desde: ha(8),
      posicao: { lat: -23.5575, lng: -46.6620, precisao: 12, velocidade: 4.1, direcao: 180, em: ha(0.5) },
      rastro: [[-23.5590, -46.6600], [-23.5575, -46.6620]],
      entregas: [{ id: "HAM-103", numero: 103, cliente: "Ana Souza", endereco: end("Rua Oscar Freire", "900", "Jardins"), saiuEm: ha(8), entregueEm: null, status: "finalizado" }] },
  ];
}
export const supabase = {
  rpc: async (nome, args) => {
    if (nome === "app_listar_entregadores") return { data: entregadores, error: null };
    if (nome === "app_minhas_entregas") return { data: window.__minhasEntregas || [], error: null };
    if (nome === "app_entrega_confirmar") {
      (window.__confirmacoes ||= []).push(args);
      const ok = args.p_codigo === "4321";
      return { data: ok ? { ok: true, codigo: "confirmado" } : { ok: false, codigo: "codigo_incorreto", tentativasRestantes: 4 }, error: null };
    }
    if (nome === "app_entregador_localizacao_registrar") {
      (window.__localizacoes ||= []).push(args);
      return { data: { ok: true, codigo: "registrado", emRota: 1 }, error: null };
    }
    if (nome === "app_entregas_mapa") return { data: mapa(), error: null };
    if (nome === "pub_acompanhar_por_link") {
      if (args.p_token !== "0123456789abcdef01234567") return { data: { ok: false, motivo: "link_invalido" }, error: null };
      return { data: { ok: true, loja: { nome: "Burger Station", prefixo: "HAM" }, pedidoId: args.p_pedido_id, numero: 5, mesa: "Externo · Entrega",
        status: "finalizado", statusPagamento: "aberto", pagamentoForma: "Dinheiro", itens: [{ nome: "Smash Duplo", qtd: 1, preco: 32.9 }], taxaEntrega: 5.99,
        criadoEm: ha(30), prontoEm: ha(12), saiuEm: ha(8), entregueEm: null, entregadorNome: "Teste GPS", codigoEntrega: "4926",
        posicao: { lat: -22.1258, lng: -51.3881, precisao: 7, em: ha(0.1) } }, error: null };
    }
    if (nome === "app_entrega_trajeto") {
      const saiu = Date.now() - 40 * 60000, fim = saiu + 22 * 60000;
      const pontos = Array.from({ length: 12 }, (_, i) => [-23.5650 + i * 0.0003, -46.6520 - i * 0.00035 - (i % 3) * 0.0001, new Date(saiu + i * 120000).toISOString()]);
      return { data: { ok: true, pedidoId: args.p_pedido_id, numero: 109, cliente: "Cliente 0-2", entregadorNome: "Carlos Moto",
        endereco: end("Rua Haddock Lobo", "320", "Cerqueira César"), saiuEm: new Date(saiu).toISOString(), entregueEm: new Date(fim).toISOString(), pontos,
        comprovante: { lat: -23.56175, lng: -46.65595, precisao: 9, em: new Date(fim - 8000).toISOString(), segundosAntes: 8 } }, error: null };
    }
    if (nome === "pub_entrega_localizacao") return { data: { ativo: true, entregadorNome: "Carlos Moto", posicao: { lat: -23.5617, lng: -46.6559, precisao: 8, em: new Date().toISOString() } }, error: null };
    return { data: null, error: { message: `função ${nome} não simulada` } };
  },
};
