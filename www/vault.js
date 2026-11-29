// Bóveda de DOMI: bloqueo con PIN y cifrado de lo guardado en este dispositivo.
// Sin bloqueo, DOMIStore es localStorage. Con bloqueo, las llaves protegidas viven en memoria y
// en disco solo existe un bloque cifrado (AES-GCM, llave derivada del PIN con PBKDF2).
// Este archivo arranca la app: la carga directamente o después de desbloquear.
(() => {
  'use strict';
  const VAULT = 'domi.vault.v1', BOOT = 'domi.boot', ITER = 600000, MIN = 6, AWAY = 60000;
  const PROTECTED = ['domi.v1', 'fosforo.v1', 'domi.sync.v1', 'domi.home.v1', 'domi.join', 'domi.notif.shown', 'domi-auth'];
  const isProtected = k => PROTECTED.includes(k) || /^domi([.-])/.test(k) && k !== VAULT && k !== BOOT;
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  const derive = async (secret, salt, iter) => {
    const base = await crypto.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  };
  const seal = async (key, text) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(text))) };
  };
  const open = async (key, box) => td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data)));

  // Texto protegido con contraseña (también lo usan los respaldos)
  const protect = async (text, password) => {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return { salt: b64(salt), iter: ITER, ...(await seal(await derive(password, salt, ITER), text)) };
  };
  const reveal = async (box, password) => {
    const iter = Number(box.iter);
    if (!(iter >= 100000 && iter <= 5000000)) throw new Error('formato');
    return open(await derive(password, unb64(box.salt), iter), box);
  };

  const readVault = () => { try { return JSON.parse(localStorage.getItem(VAULT)); } catch (e) { return null; } };
  let cache = null, key = null, head = null;   // cache !== null: bloqueo activo y abierto
  let queue = Promise.resolve(), dirty = false, onError = () => {};

  const write = async () => {
    if (!dirty || !cache) return;
    dirty = false;
    const box = await seal(key, JSON.stringify(cache));
    if (!cache) return;
    localStorage.setItem(VAULT, JSON.stringify({ ...head, ...box }));
  };
  const flush = () => { dirty = true; queue = queue.then(write).catch(e => { console.warn('bóveda', e); onError(e); }); return queue; };

  const store = {
    getItem: k => cache && isProtected(k) ? (Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : null) : localStorage.getItem(k),
    setItem: (k, v) => { if (cache && isProtected(k)) { cache[k] = String(v); flush(); } else localStorage.setItem(k, v); },
    removeItem: k => { if (cache && isProtected(k)) { delete cache[k]; flush(); } else localStorage.removeItem(k); }
  };
  const protectedKeys = () => Object.keys(localStorage).filter(isProtected);

  // Activa el bloqueo: cifra, comprueba que se puede abrir y solo entonces borra las copias legibles
  const enable = async pin => {
    if (cache) throw new Error('El bloqueo ya está activo.');
    if (String(pin).length < MIN) throw new Error(`Usa al menos ${MIN} caracteres.`);
    const plain = {};
    protectedKeys().forEach(k => { plain[k] = localStorage.getItem(k); });
    const salt = crypto.getRandomValues(new Uint8Array(16)), k2 = await derive(String(pin), salt, ITER);
    const h = { v: 1, salt: b64(salt), iter: ITER };
    // Lo pudo cambiar la sincronización mientras se derivaba la llave
    protectedKeys().forEach(k => { plain[k] = localStorage.getItem(k); });
    const text = JSON.stringify(plain), box = await seal(k2, text);
    if (await open(k2, box) !== text) throw new Error('No se pudo comprobar el cifrado.');
    protectedKeys().forEach(k => { plain[k] = localStorage.getItem(k); });
    try { localStorage.setItem(VAULT, JSON.stringify({ ...h, ...box })); }
    catch (e) { throw new Error('No hay espacio para cifrar. Elimina algunos recibos e inténtalo de nuevo.'); }
    cache = plain; key = k2; head = h;
    protectedKeys().forEach(k => localStorage.removeItem(k));
    await flush();
  };
  const check = async pin => { const v = readVault(); if (!v) return false; try { await reveal(v, String(pin)); return true; } catch (e) { return false; } };
  // Quita el bloqueo: vuelve a guardar legible y solo entonces borra el bloque cifrado
  const disable = async pin => {
    if (!cache || !(await check(pin))) throw new Error('PIN incorrecto.');
    await queue;
    const plain = cache; cache = null; dirty = false;
    try {
      Object.entries(plain).forEach(([k, v]) => { if (v != null) localStorage.setItem(k, v); });
    } catch (e) { cache = plain; protectedKeys().forEach(k => localStorage.removeItem(k)); throw new Error('No hay espacio para quitar el bloqueo.'); }
    localStorage.removeItem(VAULT); key = head = null;
  };
  const erase = () => { cache = null; dirty = false; protectedKeys().forEach(k => localStorage.removeItem(k)); localStorage.removeItem(VAULT); localStorage.removeItem(BOOT); };

  window.DOMIStore = store;
  window.DOMIVault = {
    MIN, protect, reveal, enable, disable, erase,
    get enabled() { return !!readVault(); },
    set onError(fn) { onError = fn; },
    lockNow: () => queue.then(() => location.reload())
  };

  // ---------- Arranque y pantalla de bloqueo ----------
  const startApp = () => { const s = document.createElement('script'); s.src = 'app.js'; document.body.appendChild(s); };

  // Si la app estuvo en segundo plano, al volver pide el PIN otra vez
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (!cache) return;
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > AWAY) window.DOMIVault.lockNow();
  });
  // Otra pestaña activó o quitó el bloqueo: recargar para no escribir datos en el formato anterior
  window.addEventListener('storage', e => { if (e.key === VAULT && (!e.oldValue || !e.newValue)) location.reload(); });

  const showLock = () => {
    document.documentElement.classList.remove('onb-pending');
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<form class="lock-box" autocomplete="off">
      <img src="icons/icon-192.png" alt="" width="76" height="76">
      <h1>DOMI está bloqueada</h1>
      <p>Escribe tu PIN para ver tus datos.</p>
      <input class="input" type="password" id="lockPin" aria-label="PIN" autocomplete="current-password" required>
      <p class="lock-err" role="alert"></p>
      <button class="btn green" type="submit">Desbloquear</button>
      <button class="lock-forgot" type="button">Olvidé mi PIN</button>
    </form>`;
    document.body.appendChild(el);
    document.querySelectorAll('.app, #tabbar').forEach(x => { x.inert = true; });
    const form = el.querySelector('form'), input = el.querySelector('#lockPin'), err = el.querySelector('.lock-err'), btn = form.querySelector('[type=submit]');
    let fails = 0;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true; err.textContent = ''; btn.textContent = 'Abriendo…';
      try {
        const v = readVault(), salt = unb64(v.salt), k2 = await derive(input.value, salt, v.iter);
        const plain = JSON.parse(await open(k2, v));
        cache = plain; key = k2; head = { v: 1, salt: v.salt, iter: v.iter };
        document.querySelectorAll('.app, #tabbar').forEach(x => { x.inert = false; });
        el.remove(); startApp();
      } catch (e2) {
        fails++; input.value = ''; err.textContent = 'PIN incorrecto.';
        // Espera creciente para frenar intentos a mano
        setTimeout(() => { btn.disabled = false; btn.textContent = 'Desbloquear'; input.focus(); }, Math.min(30000, fails < 3 ? 0 : (fails - 2) * 2000));
      }
    });
    el.querySelector('.lock-forgot').addEventListener('click', () => {
      if (!confirm('Sin el PIN nadie puede abrir tus datos. Si continúas se BORRARÁN de este dispositivo. Podrás recuperarlos desde un respaldo o tu cuenta DOMI. ¿Borrar?')) return;
      if (!confirm('Última confirmación: ¿borrar los datos de DOMI en este dispositivo?')) return;
      erase(); location.reload();
    });
    setTimeout(() => input.focus(), 100);
  };

  if (readVault()) showLock(); else startApp();
})();
