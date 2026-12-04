/* Club-Tech — envoi de l'inscription vers Supabase (sans bibliothèque externe) */
(() => {
  const cfg = window.CLUB_CONFIG || {};
  const form = document.getElementById('inscription-form');
  const statusEl = document.getElementById('status');
  const done = document.getElementById('done');
  const btn = form.querySelector('button[type=submit]');
  const MAX_MB = 5;

  const configured = cfg.SUPABASE_URL && cfg.SUPABASE_KEY &&
    !cfg.SUPABASE_URL.startsWith('COLLE_') && !cfg.SUPABASE_KEY.startsWith('COLLE_');

  const say = (msg, type) => { statusEl.textContent = msg || ''; statusEl.dataset.type = type || ''; };

  const headers = (extra = {}) => {
    const h = { apikey: cfg.SUPABASE_KEY, ...extra };
    if (cfg.SUPABASE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + cfg.SUPABASE_KEY; // ancienne clé "anon"
    return h;
  };

  // Réduit la photo (max 900 px, JPEG) pour économiser la place gratuite
  async function compress(file) {
    try {
      const bmp = await createImageBitmap(file);
      const s = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    } catch { return null; }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.website.value) return;                       // robot détecté
    if (!configured) return say("Le site n'est pas encore connecté à la base de données (voir config.js).", 'err');

    const file = form.photo.files[0];
    if (!file) return say('Ajoute ta photo.', 'err');
    if (file.size > MAX_MB * 1024 * 1024) return say(`La photo est trop lourde (max ${MAX_MB} Mo).`, 'err');

    form.classList.add('sending'); btn.disabled = true; say('Envoi en cours…', 'info');
    try {
      const blob = await compress(file);
      if (!blob) throw new Error('photo');
      const path = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '.jpg';

      // 1) la photo
      let r = await fetch(`${cfg.SUPABASE_URL}/storage/v1/object/${cfg.BUCKET}/${path}`, {
        method: 'POST', headers: headers({ 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }), body: blob
      });
      if (!r.ok) throw new Error('storage ' + r.status);

      // 2) les informations
      const v = n => (form[n].value || '').trim();
      const row = {
        prenom: v('prenom'), nom: v('nom'), telephone: v('telephone') || null, email: v('email') || null,
        filiere: v('filiere') || null,
        niveau: (form.querySelector('input[name=niveau]:checked') || {}).value || null,
        poles: [...form.querySelectorAll('input[name=pole]:checked')].map(i => i.value).join(', ') || null,
        photo_path: path
      };
      r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/${cfg.TABLE}`, {
        method: 'POST', headers: headers({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify(row)
      });
      if (!r.ok) throw new Error('table ' + r.status);

      say('');
      document.getElementById('done-name').textContent = row.prenom;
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
