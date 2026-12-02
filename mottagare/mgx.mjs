// Skickar en inlämning till MGX ERP (publika API:t, bokningstypen "Inlämning utan tid") så att den hamnar i
// både ERP och CRM. Av tills MGX_ERP_URL, MGX_WIDGET_KEY och MGX_TYPE_ID är satta. Mejlet går alltid först;
// går det här fel loggas det, och inlämningen finns ändå i mejlet.

const ren = (v, max = 4000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

/** Kontrollsiffran i ett svenskt org.nr/personnummer (Luhn på de tio sista siffrorna). */
const luhn = s => [...s].reduce((sum, c, i) => { let n = Number(c) * (i % 2 === 0 ? 2 : 1); if (n > 9) n -= 9; return sum + n; }, 0) % 10 === 0;

/** "Båtfixarna AB 556677-8899" → { company: "Båtfixarna AB", orgNumber: "556677-8899" }. Ogiltigt nummer stannar i namnet. */
export function delaForetag(text) {
  const t = ren(text, 200);
  const m = t.match(/(\d{6})-?(\d{4})/);
  if (!m || !luhn(m[1] + m[2])) return { company: t || null, orgNumber: null };
  const company = t.replace(m[0], '').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '').replace(/\s{2,}/g, ' ').trim();
  return { company: company || null, orgNumber: `${m[1]}-${m[2]}` };
}

/** Formulärets fält som svaren MGX:s boknings-API tar emot (docs/natverk/PUBLIKT-API.md i MGX_MULTI, 1.3). */
export function byggSvar(fd, enhetsslag = 'Elektronikenhet') {
  const v = k => ren(fd.get(k));
  const { company, orgNumber } = delaForetag(v('foretag'));
  const nr = /^KD-\d{6}-\d{4}$/.test(v('arendenummer')) ? v('arendenummer') : '';
  const rad = (etikett, varde) => (varde ? `${etikett}: ${varde}` : null);
  const beskrivning = [
    rad('Ärendenummer', nr),
    v('prioritet') === 'akut' ? 'Prioritet: AKUT' : rad('Prioritet', v('prioritet')),
    rad('Felbeskrivning', v('felbeskrivning')),
    rad('När uppstod felet', v('nar')),
    rad('Serienummer', v('serienummer')),
    rad('Matningsspänning', v('spanning')),
    rad('Var sitter enheten', v('omrade')),
    rad('Leverans', v('leverans')),
    rad('Jobb på plats', v('platsjobb')),
    rad('Adress för jobb på plats', v('platsadress')),
    rad('Betalning', v('betalning')),
  ].filter(Boolean).join('\n').slice(0, 2000);
  return {
    nr,
    answers: {
      customer: { type: company ? 'COMPANY' : 'PRIVATE', name: v('namn').slice(0, 120), company, orgNumber, email: v('epost') || null, phone: v('telefon').slice(0, 40) || null },
      object: { assetType: enhetsslag, name: v('enhetstyp').slice(0, 80) || null, model: v('fabrikat').slice(0, 80) || null },
      job: { description: beskrivning },
      other: { acceptTerms: Boolean(v('villkor')) },
    },
  };
}

const BILDTYPER_MGX = /^image\/(jpeg|png|webp|heic|heif)$/;
const vanta = ms => new Promise(r => setTimeout(r, ms));

/** Inställningarna ur miljön, eller null när kopplingen är av. */
export function mgxInstallning(env = process.env) {
  const url = ren(env.MGX_ERP_URL).replace(/\/+$/, ''), key = ren(env.MGX_WIDGET_KEY), typeId = ren(env.MGX_TYPE_ID);
  if (!url || !key || !typeId) return null;
  return { url, key, typeId, origin: ren(env.MGX_ORIGIN) || 'https://kretskortsdoktorn.se', enhetsslag: ren(env.MGX_ASSET_TYPE) || 'Elektronikenhet' };
}

/**
 * Skickar inlämningen. `ip` är besökarens adress: MGX begränsar per IP, så den skickas vidare i
 * x-forwarded-for. Svarar { ok, id?, bilder?, fel? } och kastar aldrig.
 */
export async function skickaTillMgx(fd, ip, { cfg = mgxInstallning(), fetchImpl = fetch, paus = 3200 } = {}) {
  if (!cfg) return { ok: false, fel: 'av' };
  try {
    const h = { 'X-MGX-Widget-Key': cfg.key, Origin: cfg.origin, 'x-forwarded-for': ip || '' };
    const typer = await fetchImpl(`${cfg.url}/api/public/v1/bokningstyper`, { headers: h, signal: AbortSignal.timeout(15_000) });
    const tj = await typer.json().catch(() => ({}));
    if (!typer.ok || !tj.formToken) return { ok: false, fel: `bokningstyper ${typer.status}: ${tj.error ?? ''}` };
    // Formulärbiljetten måste vara minst tre sekunder gammal (MGX:s skydd mot robotar).
    await vanta(paus);
    const { nr, answers } = byggSvar(fd, cfg.enhetsslag);
    const svar = await fetchImpl(`${cfg.url}/api/public/v1/bokningar`, {
      method: 'POST',
      headers: { ...h, 'content-type': 'application/json' },
      body: JSON.stringify({
        typeId: cfg.typeId,
        answers,
        formToken: tj.formToken,
        // Samma KD-nummer två gånger blir samma inlämning i MGX.
        idempotencyKey: nr ? `kretskortsdoktorn:${nr}` : `kretskortsdoktorn:${crypto.randomUUID()}`,
        source: { referrer: `${cfg.origin}/lamna-in.html` },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const sj = await svar.json().catch(() => ({}));
    if (!svar.ok) return { ok: false, fel: `bokningar ${svar.status}: ${sj.error ?? ''} ${sj.fieldErrors ? JSON.stringify(sj.fieldErrors) : ''}`.trim() };
    const upload = sj.booking?.upload;
    let bilder = 0;
    for (const [k, f] of fd.entries()) {
      if (!upload || bilder >= upload.maxFiles) break;
      if (!/^foto\d+$/.test(k) || typeof f === 'string' || !BILDTYPER_MGX.test(f.type)) continue;
      // Som formulär, så att filnamn med å, ä och ö följer med (en rubrik tar bara ASCII).
      const kropp = new FormData();
      kropp.set('token', upload.token);
      kropp.set('file', f, ren(f.name, 120) || `${k}.jpg`);
      const r = await fetchImpl(`${cfg.url}/api/public/v1/uppladdning`, { method: 'POST', headers: h, body: kropp, signal: AbortSignal.timeout(60_000) });
      if (r.ok) bilder++;
      else console.error(new Date().toISOString(), 'mgx bild', r.status);
    }
    return { ok: true, id: sj.booking?.id, bilder };
  } catch (e) {
    return { ok: false, fel: e?.message ?? String(e) };
  }
}
