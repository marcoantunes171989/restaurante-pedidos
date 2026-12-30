// Foto que o cadastro grava quando o produto é salvo sem imagem. É uma foto de
// salada: serve para o painel reconhecer "Sem foto", mas não pode aparecer para o
// cliente, que veria uma salada no lugar da bebida que está pedindo.
export const fallbackImage = "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80";

// Desenho neutro (talheres sobre cinza claro) mostrado ao cliente no lugar.
const DESENHO_SEM_FOTO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#EEF2F5"/><g transform="translate(36 36) scale(2)" fill="none" stroke="#8A9BA8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></g></svg>`;
export const imagemSemFoto = `data:image/svg+xml,${encodeURIComponent(DESENHO_SEM_FOTO)}`;

/** O produto tem foto própria? */
export const temFoto = (url) => Boolean(url) && url !== fallbackImage;

/** Foto a mostrar ao cliente: a do produto ou o desenho neutro. */
export const fotoDoProduto = (url) => (temFoto(url) ? url : imagemSemFoto);
