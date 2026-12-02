// Tar emot inlämningsformuläret (POST /api/inlamning) och mejlar det via SMTP.
// Inställningar i miljön: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, MAIL_TO.
// MEJL=av stänger av mejlet när inlämningarna går till MGX (MGX_*); då måste MGX ta emot inlämningen.
import http from 'node:http';
import nodemailer from 'nodemailer';
import { byggMejl, MAX_FILER, MAX_BYTE } from './mejl.mjs';
import { mgxInstallning, skickaTillMgx } from './mgx.mjs';

const env = k => { const v = process.env[k]; if (!v) { console.error(`Saknar ${k} i miljön`); process.exit(1); } return v; };
const PORT = Number(process.env.PORT || 3000);
const MAX_KROPP = MAX_FILER * MAX_BYTE + 2 * 1024 * 1024;
const MGX = mgxInstallning();
const MEJL = String(process.env.MEJL || 'pa').trim().toLowerCase() !== 'av';
// Utan både mejl och MGX skulle inlämningarna inte hamna någonstans.
if (!MEJL && !MGX) { console.error('MEJL=av kräver att MGX_ERP_URL, MGX_WIDGET_KEY och MGX_TYPE_ID är satta'); process.exit(1); }
const MAIL_FROM = MEJL ? env('MAIL_FROM') : null, MAIL_TO = MEJL ? env('MAIL_TO') : null;
const smtp = MEJL ? nodemailer.createTransport({
  host: env('SMTP_HOST'), port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT || 587) === 465, requireTLS: true,
  auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
}) : null;
const logga = r => console.log(new Date().toISOString(), r.ok ? `mgx ${r.id} ${r.bilder} foton` : `mgx fel: ${r.fel}`);

// Enkel spärr: högst 5 inlämningar per IP och 10 minuter.
const senaste = new Map();
const forManga = ip => {
  const nu = Date.now(), lista = (senaste.get(ip) || []).filter(t => nu - t < 600_000);
  lista.push(nu); senaste.set(ip, lista);
  if (senaste.size > 5000) senaste.clear();
  return lista.length > 5;
};

const svara = (res, kod, obj) => { res.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };

http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/api/inlamning/halsa') return svara(res, 200, { ok: true });
  if (req.url !== '/api/inlamning' || req.method !== 'POST') return svara(res, 404, { success: 'false', message: 'Finns inte' });
  const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || req.socket.remoteAddress);
  if (forManga(ip)) return svara(res, 429, { success: 'false', message: 'För många inlämningar – ring oss i stället.' });
  if (Number(req.headers['content-length'] || 0) > MAX_KROPP) return svara(res, 413, { success: 'false', message: 'För stora bilder.' });
  try {
    const delar = []; let storlek = 0;
    for await (const d of req) { storlek += d.length; if (storlek > MAX_KROPP) return svara(res, 413, { success: 'false', message: 'För stora bilder.' }); delar.push(d); }
    const fd = await new Request('http://x/', { method: 'POST', headers: { 'content-type': req.headers['content-type'] || '' }, body: Buffer.concat(delar) }).formData();
    const r = await byggMejl(fd);
    if (r.spam) return svara(res, 200, { success: 'true' });
    if (r.fel) return svara(res, 400, { success: 'false', message: r.fel });
    if (!MEJL) {
      // Utan mejl är MGX enda mottagaren: besökaren får svar först när MGX tagit emot, annars ett fel att försöka igen.
      const m = await skickaTillMgx(fd, ip, { cfg: MGX });
      logga(m);
      return m.ok ? svara(res, 200, { success: 'true' }) : svara(res, 502, { success: 'false', message: 'Det gick inte att skicka – försök igen eller ring oss.' });
    }
    await smtp.sendMail({ from: MAIL_FROM, to: MAIL_TO, ...r.mejl });
    console.log(new Date().toISOString(), 'skickad', r.mejl.subject, `${r.mejl.attachments.length} foton`);
    svara(res, 200, { success: 'true' });
    // Till MGX efter svaret: mejlet är redan skickat, så ett fel här tappar ingen inlämning.
    if (MGX) skickaTillMgx(fd, ip, { cfg: MGX }).then(logga);
  } catch (e) {
    console.error(new Date().toISOString(), 'fel', e?.message);
    svara(res, 500, { success: 'false', message: 'Det gick inte att skicka.' });
  }
}).listen(PORT, () => console.log(`Mottagaren lyssnar på ${PORT}${MEJL ? `, mejlar till ${MAIL_TO}` : ', mejlet avstängt'}${MGX ? ` och skickar till MGX (${MGX.url})` : ''}`));
