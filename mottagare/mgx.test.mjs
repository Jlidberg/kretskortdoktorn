import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byggSvar, delaForetag, mgxInstallning, skickaTillMgx } from './mgx.mjs';

const grund = () => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ namn: 'Anna Berg', telefon: '070-123 45 67', epost: 'anna@exempel.se', felbeskrivning: 'Död', arendenummer: 'KD-261126-1234', prioritet: 'akut', enhetstyp: 'Styrenhet', fabrikat: 'Volvo Penta EVC', serienummer: 'A123', spanning: '12 V', villkor: 'on' })) f.set(k, v);
  return f;
};

test('org.nr plockas ur företagsfältet bara när kontrollsiffran stämmer', () => {
  assert.deepEqual(delaForetag('Båtfixarna AB, 556677-8899'), { company: 'Båtfixarna AB', orgNumber: '556677-8899' });
  assert.deepEqual(delaForetag('Båtfixarna AB 5566778890'), { company: 'Båtfixarna AB 5566778890', orgNumber: null });
  assert.deepEqual(delaForetag(''), { company: null, orgNumber: null });
});

test('svaren: privatperson utan företag, enheten som objekt, resten i beskrivningen', () => {
  const { nr, answers } = byggSvar(grund());
  assert.equal(nr, 'KD-261126-1234');
  assert.equal(answers.customer.type, 'PRIVATE');
  assert.equal(answers.customer.email, 'anna@exempel.se');
  assert.deepEqual(answers.object, { assetType: 'Elektronikenhet', name: 'Styrenhet', model: 'Volvo Penta EVC' });
  assert.match(answers.job.description, /^Ärendenummer: KD-261126-1234\nPrioritet: AKUT\nFelbeskrivning: Död/);
  assert.match(answers.job.description, /Serienummer: A123\nMatningsspänning: 12 V/);
  assert.equal(answers.other.acceptTerms, true);
});

test('av utan url, nyckel och bokningstyp', () => {
  assert.equal(mgxInstallning({}), null);
  assert.equal(mgxInstallning({ MGX_ERP_URL: 'https://erp', MGX_WIDGET_KEY: 'mgxw_x' }), null);
  assert.equal(mgxInstallning({ MGX_ERP_URL: 'https://erp/', MGX_WIDGET_KEY: 'mgxw_x', MGX_TYPE_ID: 't1' }).url, 'https://erp');
});

test('skickar biljett, inlämning med KD-numret som nyckel och fotona', async () => {
  const anrop = [];
  const fetchImpl = async (url, init = {}) => {
    anrop.push({ url, init });
    if (url.endsWith('/bokningstyper')) return Response.json({ formToken: 'biljett' });
    if (url.endsWith('/bokningar')) return Response.json({ booking: { id: 'b1', upload: { token: 'up', maxFiles: 6 } } }, { status: 201 });
    return Response.json({ ok: true }, { status: 201 });
  };
  const f = grund();
  f.append('foto1', new File([new Uint8Array(10)], 'kört.jpg', { type: 'image/jpeg' }));
  f.append('foto2', new File([new Uint8Array(10)], 'a.gif', { type: 'image/gif' }));
  const cfg = { url: 'https://erp', key: 'mgxw_x', typeId: 't1', origin: 'https://kretskortsdoktorn.se', enhetsslag: 'Elektronikenhet' };
  const r = await skickaTillMgx(f, '1.2.3.4', { cfg, fetchImpl, paus: 0 });
  assert.deepEqual(r, { ok: true, id: 'b1', bilder: 1 }, 'gif tas inte emot av MGX');
  const bokning = JSON.parse(anrop[1].init.body);
  assert.equal(bokning.typeId, 't1');
  assert.equal(bokning.formToken, 'biljett');
  assert.equal(bokning.idempotencyKey, 'kretskortsdoktorn:KD-261126-1234');
  assert.equal(bokning.startsAt, undefined, 'en inlämning har ingen tid');
  assert.equal(anrop[1].init.headers['x-forwarded-for'], '1.2.3.4');
  assert.equal(anrop[2].init.body.get('file').name, 'kört.jpg');
});

test('fel från MGX kastar inte', async () => {
  const cfg = { url: 'https://erp', key: 'k', typeId: 't', origin: 'https://x', enhetsslag: 'E' };
  const r = await skickaTillMgx(grund(), '', { cfg, fetchImpl: async () => Response.json({ error: 'Widgetnyckeln saknas eller gäller inte.' }, { status: 401 }), paus: 0 });
  assert.equal(r.ok, false);
  assert.match(r.fel, /401/);
});
