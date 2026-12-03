/* Camada de dados unificada: Firebase (produção) ou modo local (localStorage + IndexedDB).
   Interface: onAuth, login(nome, senha), needsSetup, changePassword, resetPassword, logout,
              subscribe, add, set, update, remove, upload, fileURL, deleteFile */
import { FIREBASE_CONFIG, PARTNERS, LOCAL_MODE } from './config.js';
import { hashPassword, newSalt } from './crypto.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

const norm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Encontra o sócio pelo nome, usuário, e-mail ou id. */
export function findPartner(login) {
  const n = norm(login);
  if (!n) return null;
  return Object.values(PARTNERS).find(p => [p.username, p.name, p.email, p.id, p.name.split(' ')[0]].some(v => norm(v) === n)) || null;
}
const notFound = () => new Error(`Usuário não encontrado. Use ${Object.values(PARTNERS).map(p => `“${p.name}”`).join(' ou ')}.`);

export async function initBackend() {
  return LOCAL_MODE ? createLocal() : createFirebase();
}

/* ------------------------------------------------------------------ FIREBASE */
async function createFirebase() {
  const V = '10.12.2';
  const base = `https://www.gstatic.com/firebasejs/${V}`;
  const [appM, authM, fsM, stM] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`),
    import(`${base}/firebase-storage.js`)
  ]);
  const app = appM.initializeApp(FIREBASE_CONFIG);
  const auth = authM.getAuth(app);
  const fs = fsM.getFirestore(app);
  const st = stM.getStorage(app);
  const byEmail = email => Object.values(PARTNERS).find(p => p.email.toLowerCase() === String(email || '').toLowerCase());
  const friendly = e => {
    const c = e?.code || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/.test(c)) return new Error('Usuário ou senha incorretos.');
    if (/too-many-requests/.test(c)) return new Error('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
    if (/network/.test(c)) return new Error('Sem conexão com o servidor.');
    if (/weak-password/.test(c)) return new Error('Senha fraca: use pelo menos 6 caracteres.');
    if (/requires-recent-login/.test(c)) return new Error('Por segurança, saia e entre de novo antes de trocar a senha.');
    return e instanceof Error ? e : new Error(String(e));
  };

  return {
    mode: 'firebase',
    onAuth(cb) {
      authM.onAuthStateChanged(auth, u => {
        if (!u) return cb(null);
        const p = byEmail(u.email);
        if (!p) { authM.signOut(auth); return cb(null, 'Este usuário não está autorizado.'); }
        cb(p);
      });
    },
    async needsSetup() { return false; },
    async login(login, pass) {
      const p = findPartner(login); if (!p) throw notFound();
      try { await authM.signInWithEmailAndPassword(auth, p.email, pass); } catch (e) { throw friendly(e); }
    },
    async resetPassword(login) {
      const p = findPartner(login); if (!p) throw notFound();
      await authM.sendPasswordResetEmail(auth, p.email);
      return p.email;
    },
    async changePassword(current, next) {
      const u = auth.currentUser; if (!u) throw new Error('Sessão expirada.');
      try {
        await authM.reauthenticateWithCredential(u, authM.EmailAuthProvider.credential(u.email, current));
        await authM.updatePassword(u, next);
      } catch (e) { throw friendly(e); }
    },
    logout: () => authM.signOut(auth),
    subscribe(col, cb, opts = {}) {
      let q = fsM.collection(fs, col);
      if (opts.orderBy) q = fsM.query(q, fsM.orderBy(opts.orderBy, 'desc'), fsM.limit(opts.limit || 500));
      return fsM.onSnapshot(q, s => cb(s.docs.map(d => ({ ...d.data(), id: d.id }))), e => console.error('[nexus]', col, e));
    },
    async add(col, data) { const id = data.id || uid(); await fsM.setDoc(fsM.doc(fs, col, id), { ...data, id }); return id; },
    set: (col, id, data) => fsM.setDoc(fsM.doc(fs, col, id), { ...data, id }, { merge: true }),
    update: (col, id, patch) => fsM.updateDoc(fsM.doc(fs, col, id), patch),
    remove: (col, id) => fsM.deleteDoc(fsM.doc(fs, col, id)),
    upload(path, file, onProgress) {
      return new Promise((res, rej) => {
        const task = stM.uploadBytesResumable(stM.ref(st, path), file, { contentType: file.type || 'application/octet-stream' });
        task.on('state_changed',
          s => onProgress?.(s.bytesTransferred / (s.totalBytes || 1)),
          rej,
          async () => res({ path, url: await stM.getDownloadURL(task.snapshot.ref) }));
      });
    },
    async fileURL(f) { return f.url || stM.getDownloadURL(stM.ref(st, f.path)); },
    async deleteFile(path) { try { await stM.deleteObject(stM.ref(st, path)); } catch (e) { console.warn(e); } }
  };
}

/* ------------------------------------------------------------------ LOCAL */
export const LOCAL_PREFIX = 'odyssnexus3:';
function createLocal() {
  const mem = {};
  const PREFIX = LOCAL_PREFIX;
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } }
  };
  const sess = {
    get() { try { return sessionStorage.getItem(PREFIX + 'me'); } catch { return mem.me || null; } },
    set(v) { try { v == null ? sessionStorage.removeItem(PREFIX + 'me') : sessionStorage.setItem(PREFIX + 'me', v); } catch { mem.me = v; } }
  };
  const subs = {};
  const read = c => { try { return JSON.parse(ls.get(PREFIX + c) || '{}'); } catch { return {}; } };
  const applyOpts = (l, o) => !o?.orderBy ? l : l.sort((a, b) => (b[o.orderBy] || 0) - (a[o.orderBy] || 0)).slice(0, o.limit || 500);
  const emit = c => (subs[c] || []).forEach(s => s.cb(applyOpts(Object.values(read(c)), s.opts)));
  const write = (c, data) => { ls.set(PREFIX + c, JSON.stringify(data)); queueMicrotask(() => emit(c)); };
  window.addEventListener('storage', e => { if (e.key && e.key.startsWith(PREFIX)) emit(e.key.slice(PREFIX.length)); });

  // senhas do modo local (hash PBKDF2, nunca em texto puro)
  const AUTH_KEY = PREFIX + '__auth';
  const authStore = () => { try { return JSON.parse(ls.get(AUTH_KEY) || '{}'); } catch { return {}; } };
  const saveAuth = (id, salt, hash) => { const a = authStore(); a[id] = { salt, hash, at: Date.now() }; ls.set(AUTH_KEY, JSON.stringify(a)); };

  let idbP = null;
  const idb = () => idbP ||= new Promise((res, rej) => {
    const r = indexedDB.open('odyssnexus-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('blobs');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => {
    const d = await idb();
    return new Promise((res, rej) => {
      const t = d.transaction('blobs', mode); const rq = fn(t.objectStore('blobs'));
      t.oncomplete = () => res(rq?.result); t.onerror = () => rej(t.error);
    });
  };
  const urlCache = {};
  let authCb = null;

  return {
    mode: 'local',
    onAuth(cb) { authCb = cb; const id = sess.get(); cb(id && PARTNERS[id] ? PARTNERS[id] : null); },
    async needsSetup(login) { const p = findPartner(login); return !!p && !authStore()[p.id]; },
    async login(login, pass, { confirm } = {}) {
      const p = findPartner(login); if (!p) throw notFound();
      const rec = authStore()[p.id];
      if (!rec) {
        if (String(pass).length < 6) throw new Error('Crie uma senha com pelo menos 6 caracteres.');
        if (confirm !== pass) throw new Error('As senhas não conferem.');
        const salt = newSalt(); saveAuth(p.id, salt, await hashPassword(pass, salt));
      } else if (await hashPassword(pass, rec.salt) !== rec.hash) throw new Error('Usuário ou senha incorretos.');
      sess.set(p.id); authCb?.(p);
    },
    async resetPassword() { throw new Error('Sem servidor configurado não há e-mail de recuperação.'); },
    async changePassword(current, next) {
      const id = sess.get(); const rec = authStore()[id];
      if (!rec || await hashPassword(current, rec.salt) !== rec.hash) throw new Error('Senha atual incorreta.');
      const salt = newSalt(); saveAuth(id, salt, await hashPassword(next, salt));
    },
    async logout() { sess.set(null); },
    subscribe(c, cb, opts) {
      const s = { cb, opts }; (subs[c] ||= []).push(s);
      setTimeout(() => cb(applyOpts(Object.values(read(c)), opts)), 0);
      return () => { subs[c] = subs[c].filter(x => x !== s); };
    },
    async add(c, data) { const id = data.id || uid(); const all = read(c); all[id] = { ...data, id }; write(c, all); return id; },
    async set(c, id, data) { const all = read(c); all[id] = { ...(all[id] || {}), ...data, id }; write(c, all); },
    async update(c, id, patch) { const all = read(c); if (!all[id]) return; all[id] = { ...all[id], ...patch }; write(c, all); },
    async remove(c, id) { const all = read(c); delete all[id]; write(c, all); },
    async upload(path, file, onProgress) {
      for (let p = 0; p < 1; p += 0.2) { onProgress?.(p); await new Promise(r => setTimeout(r, 90)); }
      await tx('readwrite', s => s.put(file, path));
      onProgress?.(1);
      return { path, url: '' };
    },
    async fileURL(f) {
      if (urlCache[f.path]) return urlCache[f.path];
      const b = await tx('readonly', s => s.get(f.path));
      if (!b) throw new Error('Arquivo não encontrado neste navegador .');
      return (urlCache[f.path] = URL.createObjectURL(b));
    },
    async deleteFile(path) { try { await tx('readwrite', s => s.delete(path)); } catch {} }
  };
}
