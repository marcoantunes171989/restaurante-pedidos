// O que precisa estar certo antes de salvar as Configurações do WhatsApp.
import { normalizarChavePix } from "../../../../../supabase/functions/whatsapp-evolution/pix.js";
import { numeroWhatsAppValido } from "../../../../lib/whatsappPedido";

export const pixValido = (r) => Boolean(normalizarChavePix(r?.pix_chave, r?.pix_tipo));
export const asaasLigado = (cfg) => cfg?.pix_provedor === "asaas" && Boolean(cfg?.asaas_chave_pix);
export const linkDoCardapioInvalido = (link) => link.pedidoViaWhatsapp && !numeroWhatsAppValido(link.whatsappNumero);
export const linkDaPesquisaInvalido = (p) => !!p?.link?.trim() && !/^https:\/\/\S+$/i.test(p.link.trim());
