/* Club-Tech — envoi de l'inscription vers Supabase (sans bibliothèque externe) */
(() => {
  const cfg = window.CLUB_CONFIG || {};
  const form = document.getElementById('inscription-form');
  const statusEl = document.getElementById('status');
  const done = document.getElementById('done');
  const btn = form.querySelector('button[type=submit]');
  const MAX_MB = 5;
  const roleField = document.getElementById('role-field');
  const roleInput = document.getElementById('role');
  const isBureau = () => (form.querySelector('input[name=type]:checked') || {}).value === 'bureau';
  const syncType = () => { const b = isBureau(); roleField.hidden = !b; roleInput.required = b; if (!b) roleInput.value = ''; };
  form.querySelectorAll('input[name=type]').forEach(i => i.addEventListener('change', syncType));
  form.addEventListener('reset', () => setTimeout(syncType, 0));

  const configured = cfg.SUPABASE_URL && cfg.SUPABASE_KEY &&
    !cfg.SUPABASE_URL.startsWith('COLLE_') && !cfg.SUPABASE_KEY.startsWith('COLLE_');

  const say = (msg, type) => { statusEl.textContent = msg || ''; statusEl.dataset.type = type || ''; };

  const headers = (extra = {}) => {
    const h = { apikey: cfg.SUPABASE_KEY, ...extra };
    if (cfg.SUPABASE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + cfg.SUPABASE_KEY; // ancienne clé "anon"
    return h;
  };

  // Charge l'image : méthode moderne, sinon méthode compatible (anciens iPhone / Android)
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('img')); };
      img.src = url;
    });
  }

  // Réduit la photo (max 900 px, JPEG) pour économiser la place gratuite
  async function compress(file) {
    try {
      let src;
      try { src = window.createImageBitmap ? await createImageBitmap(file) : await loadImage(file); }
      catch { src = await loadImage(file); }
      const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
      const s = Math.min(1, 900 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
      if (blob) return blob;
    } catch (e) { /* on essaie la photo d'origine ci-dessous */ }
    // dernier recours : photo d'origine si c'est un JPEG assez léger
    return (file.type === 'image/jpeg' && file.size < 2 * 1024 * 1024) ? file : null;
  }

  // fetch avec délai maximum (réseaux lents)
  async function timedFetch(url, opts, ms = 45000) {
    const ctl = window.AbortController ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), ms) : null;
    try { return await fetch(url, ctl ? { ...opts, signal: ctl.signal } : opts); }
    finally { if (timer) clearTimeout(timer); }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.website.value) return;                       // robot détecté
    if (!configured) return say("Le site n'est pas encore connecté à la base de données (voir config.js).", 'err');

    const file = form.photo.files && form.photo.files[0];
    if (!file) return say('Ajoute ta photo.', 'err');
    if (!form.querySelector('input[name=filiere]:checked')) return say('Choisis ton pôle : Management ou Technologie.', 'err');
    if (file.size > MAX_MB * 1024 * 1024) return say(`La photo est trop lourde (max ${MAX_MB} Mo).`, 'err');

    form.classList.add('sending'); btn.disabled = true; say('Envoi en cours…', 'info');
    try {
      const blob = await compress(file);
      if (!blob) throw new Error('photo');
      const path = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '.jpg';

      // 1) la photo
      let r = await timedFetch(`${cfg.SUPABASE_URL}/storage/v1/object/${cfg.BUCKET}/${path}`, {
        method: 'POST', headers: headers({ 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }), body: blob
      });
      if (!r.ok) throw new Error('storage ' + r.status);

      // 2) les informations
      const v = n => (form[n].value || '').trim();
      const row = {
        prenom: v('prenom'), nom: v('nom'), telephone: v('telephone') || null, email: v('email') || null,
        filiere: (form.querySelector('input[name=filiere]:checked') || {}).value || null,
        niveau: (form.querySelector('input[name=niveau]:checked') || {}).value || null,
        poles: [...form.querySelectorAll('input[name=pole]:checked')].map(i => i.value).join(', ') || null,
        photo_path: path
      };
      if (isBureau()) { row.bureau = true; row.role = v('role') || null; }   // ajoutés seulement pour le bureau
      r = await timedFetch(`${cfg.SUPABASE_URL}/rest/v1/${cfg.TABLE}`, {
        method: 'POST', headers: headers({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify(row)
      });
      if (!r.ok) throw new Error('table ' + r.status);

      say('');
      document.getElementById('done-name').textContent = row.prenom;
      document.getElementById('done-msg').textContent = row.bureau
        ? 'Ton inscription comme membre du bureau est bien enregistrée. Elle sera confirmée par le bureau.'
        : 'Ton inscription est bien enregistrée. Le bureau te contactera très bientôt.';
      done.hidden = false; form.classList.add('is-done');
    } catch (err) {
      say(err.message === 'photo'
        ? "Impossible de lire cette photo. Essaie une photo JPG ou PNG."
        : "Oups, l'inscription n'a pas pu être envoyée. Vérifie ta connexion et réessaie.", 'err');
    } finally {
      form.classList.remove('sending'); btn.disabled = false;
    }
  });

  document.getElementById('again').addEventListener('click', () => {
    form.reset(); done.hidden = true; form.classList.remove('is-done'); say('');
  });
})();
