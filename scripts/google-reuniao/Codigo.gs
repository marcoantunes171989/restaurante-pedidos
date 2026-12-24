/**
 * Pedido Prime — cria a reunião no Google Agenda, com link do Google Meet, quando o funil marca uma apresentação.
 * Fica na conta Google de quem apresenta. Só atende quem manda a chave certa.
 * Precisa do serviço "Google Calendar API" adicionado em Serviços (+), com o nome Calendar.
 *
 * 1) Rode "instalar" e autorize.  2) Implantar > Nova implantação > App da Web:
 *    Executar como: Eu. Quem pode acessar: Qualquer pessoa.  3) Copie a URL terminada em /exec.
 */
function instalar() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('CHAVE')) p.setProperty('CHAVE', Utilities.getUuid() + Utilities.getUuid());
  Calendar.Events.list('primary', { maxResults: 1 }); // confere a permissão e o serviço da agenda
  Logger.log('Tudo certo. Sua chave (não compartilhe):\n' + p.getProperty('CHAVE'));
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const chave = PropertiesService.getScriptProperties().getProperty('CHAVE');
    if (!chave || d.chave !== chave) return responder({ ok: false, erro: 'chave' });
    if (d.acao === 'criar') return responder(criar(d));
    if (d.acao === 'cancelar') return responder(cancelar(d));
    return responder({ ok: false, erro: 'acao' });
  } catch (err) {
    return responder({ ok: false, erro: String(err && err.message || err).slice(0, 200) });
  }
}

function criar(d) {
  const inicio = new Date(d.inicio);
  const minutos = Math.min(240, Math.max(10, Number(d.minutos) || 50));
  if (isNaN(inicio.getTime()) || inicio < new Date()) return { ok: false, erro: 'horario' };
  let ev = Calendar.Events.insert({
    summary: String(d.titulo || 'Apresentação Pedido Prime').slice(0, 200),
    description: String(d.descricao || '').slice(0, 2000),
    start: { dateTime: inicio.toISOString(), timeZone: 'America/Sao_Paulo' },
    end: { dateTime: new Date(inicio.getTime() + minutos * 60000).toISOString(), timeZone: 'America/Sao_Paulo' },
    conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
  }, 'primary', { conferenceDataVersion: 1 });
  // O link pode levar um instante para ficar pronto.
  for (let i = 0; i < 4 && !ev.hangoutLink; i++) { Utilities.sleep(700); ev = Calendar.Events.get('primary', ev.id); }
  if (!ev.hangoutLink) { Calendar.Events.remove('primary', ev.id); return { ok: false, erro: 'sem link' }; }
  return { ok: true, link: ev.hangoutLink, evento: ev.id };
}

function cancelar(d) {
  try { Calendar.Events.remove('primary', String(d.evento)); } catch (err) { /* já tinha sido apagado */ }
  return { ok: true };
}

function responder(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
