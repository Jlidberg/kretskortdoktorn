{
  // Mobilmeny
  const btn = document.querySelector('.menu-btn');
  const nav = document.getElementById('nav');
  if (btn && nav) {
    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', e => {
      if (e.target.closest('a')) { nav.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    });
  }
  // Etiketter för tabellceller på mobil
  for (const t of document.querySelectorAll('table.stack')) {
    const heads = [...t.rows[0].cells].map(c => c.textContent);
    for (const r of t.tBodies[0].rows) [...r.cells].forEach((c, i) => c.dataset.l = heads[i] || '');
  }
  // Besöksstatistik (Umami, utan cookies) – laddas bara om besökaren har sagt ja i bannern.
  const UMAMI_ID = 'be64ceb8-f72e-4deb-a7a6-42425f04517b';
  const SAMTYCKE = 'kretskortsdoktorn-samtycke';
  const lasVal = () => { try { return localStorage.getItem(SAMTYCKE); } catch (e) { return null; } };
  const sparaVal = v => { try { localStorage.setItem(SAMTYCKE, v); } catch (e) {} };
  let statistikLaddad = false;
  const laddaStatistik = () => {
    if (!UMAMI_ID || statistikLaddad) return;
    statistikLaddad = true;
    const s = document.createElement('script');
    s.defer = true;
    s.src = '/stats/script.js';
    s.dataset.websiteId = UMAMI_ID;
    s.dataset.domains = 'www.kretskortsdoktorn.se,kretskortsdoktorn.se';
    document.head.appendChild(s);
  };
  const visaBanner = () => {
    if (document.getElementById('kakor')) return;
    const b = document.createElement('div');
    b.id = 'kakor';
    b.className = 'kakor';
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-live', 'polite');
    b.setAttribute('aria-labelledby', 'kakor-h');
    b.setAttribute('aria-describedby', 'kakor-t');
    b.innerHTML = `
      <svg class="kakor-ikon" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="28" fill="#D9822B"/>
        <circle cx="32" cy="32" r="28" fill="none" stroke="#A85F16" stroke-width="3"/>
        <path d="M14 26h10l4 6h12M30 46v-8h14l6-6" fill="none" stroke="#F3C08A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="14" cy="26" r="2.6" fill="#F3C08A"/><circle cx="50" cy="32" r="2.6" fill="#F3C08A"/><circle cx="30" cy="46" r="2.6" fill="#F3C08A"/>
        <rect x="34" y="16" width="9" height="6" rx="1" fill="#0B2545"/><rect x="18" y="36" width="6" height="9" rx="1" fill="#0B2545"/><rect x="40" y="40" width="7" height="5" rx="1" fill="#0B2545"/>
      </svg>
      <div class="kakor-text">
        <h2 id="kakor-h">Kakor? Här bakas det inte – här lödas det.</h2>
        <p id="kakor-t">Vi använder inga kakor. Men vi vill gärna räkna besökarna anonymt, så att vi vet vilka sidor som hjälper er att hitta rätt. Inga personuppgifter, inget som säljs vidare. Får vi löda ihop lite statistik? <a href="villkor.html#personuppgifter">Läs mer</a></p>
      </div>
      <div class="kakor-knappar">
        <button type="button" class="btn kakor-ja" data-val="ja">Ja, löd på</button>
        <button type="button" class="btn kakor-nej" data-val="nej">Nej, koppla ur</button>
      </div>`;
    b.addEventListener('click', e => {
      const k = e.target.closest('button[data-val]');
      if (!k) return;
      sparaVal(k.dataset.val);
      if (k.dataset.val === 'ja') laddaStatistik();
      b.classList.add('ut');
      setTimeout(() => b.remove(), 250);
    });
    document.body.appendChild(b);
    requestAnimationFrame(() => b.classList.add('in'));
  };
  const val = lasVal();
  if (val === 'ja') laddaStatistik();
  else if (val !== 'nej') visaBanner();
  // Länk i sidfoten för att ändra valet
  const legal = document.querySelector('.foot .legal');
  if (legal) {
    const l = document.createElement('button');
    l.type = 'button';
    l.className = 'kakor-andra';
    l.textContent = 'Ändra statistikval';
    l.addEventListener('click', visaBanner);
    legal.appendChild(l);
  }
  for (const a of document.querySelectorAll('a[href^="tel:"]')) a.dataset.umamiEvent = 'Ringer';
  for (const a of document.querySelectorAll('a[href^="mailto:"]')) a.dataset.umamiEvent = 'Mejlar';
  for (const a of document.querySelectorAll('a[href^="lamna-in"],a[href^="/lamna-in"]')) a.dataset.umamiEvent = 'Till inlämning';
  const track = (name, data) => { try { window.umami && window.umami.track(name, data); } catch (e) {} };

  const yr = document.getElementById('yr');
  if (yr) yr.textContent = new Date().getFullYear();

  // Inlämningsformulär
  const form = document.getElementById('inlamning');
  if (form) {
    // Sätt adressen till er formulärtjänst/server här (t.ex. ett PHP-skript eller en formulärtjänst
    // som mejlar till verkstadens e-post). Tomt värde = visningsläge utan utskick.
    const ENDPOINT = form.dataset.endpoint || '';
    const MAX_FILES = 6, MAX_MB = 10;
    let files = [];

    const drop = document.getElementById('drop');
    const input = document.getElementById('foton');
    const thumbs = document.getElementById('thumbs');
    const fileErr = document.getElementById('fil-fel');

    const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

    const render = () => {
      thumbs.innerHTML = files.map((f, i) =>
        `<figure><img src="${f.url}" alt="Foto ${i + 1}: ${esc(f.file.name)}"><button type="button" data-i="${i}" aria-label="Ta bort foto ${i + 1}">×</button></figure>`).join('');
    };
    const add = list => {
      fileErr.textContent = '';
      for (const file of list) {
        if (!file.type.startsWith('image/')) { fileErr.textContent = 'Endast bildfiler kan laddas upp.'; continue; }
        if (file.size > MAX_MB * 1048576) { fileErr.textContent = `En bild är större än ${MAX_MB} MB och hoppades över.`; continue; }
        if (files.length >= MAX_FILES) { fileErr.textContent = `Högst ${MAX_FILES} foton.`; break; }
        files.push({ file, url: URL.createObjectURL(file) });
      }
      render();
    };
    input.addEventListener('change', () => { add(input.files); input.value = ''; });
    drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => add(e.dataTransfer.files));
    thumbs.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const [rm] = files.splice(+b.dataset.i, 1); URL.revokeObjectURL(rm.url); render();
    });

    // Visa postinstruktion bara när "skickar med post" är valt
    const postInfo = document.getElementById('post-info');
    const platsInfo = document.getElementById('plats-info');
    const lev = () => {
      const v = form.leverans.value;
      postInfo.classList.toggle('hide', v !== 'post');
      platsInfo.classList.toggle('hide', v !== 'plats');
      form.platsadress.required = v === 'plats';
    };
    form.querySelectorAll('input[name=leverans]').forEach(r => r.addEventListener('change', lev));
    // Länk från "Beställ tekniker på plats" (#pa-plats)
    const fromHash = () => {
      if (location.hash === '#pa-plats') {
        form.querySelector('input[name=leverans][value=plats]').checked = true;
        lev();
        document.getElementById('formular').scrollIntoView();
      }
    };
    window.addEventListener('hashchange', fromHash);
    fromHash();

    // Prioritet: pris och akutinfo följer valet
    const NIVA = { standard: ['Standard', '1 500 kr'], prio: ['Prio', '1 950 kr'], akut: ['Akut', '3 000 kr'] };
    const akutInfo = document.getElementById('akut-info');
    const prio = () => {
      const v = form.prioritet.value || 'standard';
      document.querySelectorAll('.fs-pris').forEach(el => el.textContent = NIVA[v][1]);
      akutInfo.classList.toggle('hide', v !== 'akut');
    };
    form.querySelectorAll('input[name=prioritet]').forEach(r => r.addEventListener('change', prio));
    prio();

    // Spara utkast i webbläsaren (bara för den som fyller i)
    const KEY = 'kd-utkast';
    const fields = ['namn', 'foretag', 'telefon', 'epost', 'enhetstyp', 'omrade', 'spanning', 'fabrikat', 'serienummer', 'felbeskrivning'];
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
      fields.forEach(n => { if (saved[n] && form[n]) form[n].value = saved[n]; });
    } catch (e) {}
    // Statistik: första gången besökaren fyller i något räknas som att formuläret har påbörjats.
    let paborjad = false;
    const borja = () => { if (!paborjad) { paborjad = true; track('Inlämning påbörjad'); } };
    form.addEventListener('change', borja);
    form.addEventListener('input', () => {
      borja();
      try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(fields.map(n => [n, form[n].value])))); } catch (e) {}
    });

    const caseNo = () => {
      const d = new Date(), p = n => String(n).padStart(2, '0');
      return `KD-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${String(Math.floor(Math.random() * 9000) + 1000)}`;
    };

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const errBox = document.getElementById('form-fel');
      errBox.textContent = '';
      if (!form.checkValidity()) {
        const bad = form.querySelector('input:invalid,select:invalid,textarea:invalid');
        errBox.textContent = 'Fyll i de obligatoriska fälten markerade med *.';
        bad && bad.focus();
        track('Inlämning ofullständig', { falt: bad ? bad.name || bad.id : '–' });
        return;
      }
      const nr = caseNo();
      const data = new FormData(form);
      data.set('arendenummer', nr);
      files.forEach((f, i) => data.append('foto' + (i + 1), f.file, f.file.name));

      if (ENDPOINT) {
        const sb = form.querySelector('[type=submit]');
        sb.disabled = true; sb.textContent = 'Skickar…';
        try {
          const r = await fetch(ENDPOINT, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
          // Mottagaren svarar { success: 'true' } när mejlet har gått iväg.
          const svar = await r.json().catch(() => ({}));
          if (!r.ok || String(svar.success) !== 'true') throw Object.assign(new Error(svar.message || ''), { franServern: true });
        } catch (err) {
          errBox.textContent = (err.franServern && err.message ? err.message + ' ' : 'Det gick inte att skicka just nu. ') + 'Försök igen eller ring oss på 026-12 66 66.';
          sb.disabled = false; sb.textContent = 'Skicka in ärendet';
          track('Inlämning misslyckades', { orsak: err.franServern ? 'server' : 'nätverk' });
          return;
        }
      }

      try { localStorage.removeItem(KEY); } catch (e) {}
      if (ENDPOINT) track('Inlämning', {
        prioritet: form.prioritet.value || 'standard',
        leverans: form.leverans.value || '–',
        enhetstyp: form.enhetstyp.value || '–',
        omrade: form.omrade.value || '–',
        foton: files.length,
      });
      const post = form.leverans.value === 'post';
      const niva = form.prioritet.value || 'standard';
      document.getElementById('d-niva').textContent = NIVA[niva][0];
      document.getElementById('d-akut').classList.toggle('hide', niva !== 'akut');
      prio();
      document.getElementById('d-nr').textContent = nr;
      document.querySelectorAll('.d-nr').forEach(el => el.textContent = nr);
      const plats = form.leverans.value === 'plats';
      document.getElementById('d-post').classList.toggle('hide', !post);
      document.getElementById('d-plats').classList.toggle('hide', !plats);
      document.getElementById('d-lamna').classList.toggle('hide', post || plats);
      document.getElementById('d-demo').classList.toggle('hide', !!ENDPOINT);
      // Följesedel
      const val = n => (form[n] && form[n].value) || '–';
      const sel = form.enhetstyp;
      document.getElementById('s-nr').textContent = 'Ärende ' + nr;
      ['namn', 'foretag', 'telefon', 'epost', 'omrade', 'spanning', 'fabrikat', 'serienummer', 'felbeskrivning', 'nar', 'betalning']
        .forEach(n => document.getElementById('s-' + n).textContent = val(n));
      document.getElementById('s-enhetstyp').textContent = sel.options[sel.selectedIndex].text;
      document.getElementById('s-prio').textContent = NIVA[niva][0];
      form.classList.add('hide');
      const done = document.getElementById('klart');
      document.getElementById('skriv-ut').onclick = () => {
        try { window.print(); } catch (err) { document.getElementById('print-fel').classList.remove('hide'); }
      };
      done.classList.remove('hide');
      done.focus();
      done.scrollIntoView({ block: 'start' });
    });
  }
}
