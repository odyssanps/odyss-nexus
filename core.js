/* Núcleo compartilhado: estado, helpers, ícones, som, toasts, modais, rich text */
import { PARTNERS, BRAND } from './config.js';
import { uid } from './backend.js';
export { uid };

/* ---------------- estado + pub/sub */
export const state = {
  me: null, view: 'nexus', api: null, go: null,
  data: { projects: [], clients: [], ideas: [], files: [], messages: [], vault: [], presence: [], meta: [], audit: [], sessions: [] }
};
const listeners = new Set();
export const on = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const emit = col => listeners.forEach(fn => { try { fn(col); } catch (e) { console.error(e); } });

/* ---------------- DOM + util */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const store = {
  get(k, d) { try { const v = localStorage.getItem('nexus.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('nexus.' + k, JSON.stringify(v)); } catch {} }
};

/* ---------------- domínio */
export const COLUMNS = [
  { id: 'backlog', name: 'Entrando / Backlog', color: '#00f3ff' },
  { id: 'dev', name: 'Em Desenvolvimento', color: '#bc13fe' },
  { id: 'qa', name: 'Homologação / QA', color: '#ffb400' },
  { id: 'done', name: 'Finalizados', color: '#00ff9d' }
];
export const colName = id => COLUMNS.find(c => c.id === id)?.name || id;
export const PRIORITY = {
  alta: { label: 'Alta', color: '#ff2e63' },
  media: { label: 'Média', color: '#ffb400' },
  baixa: { label: 'Baixa', color: '#00ff9d' }
};
export const VIEW_LABELS = { nexus: 'Nexus', kanban: 'Kanban', transfer: 'Transfer P2P', lab: 'Lab R&D', crm: 'CRM', vault: 'Acessos', audit: 'Auditoria' };

export const partner = id => PARTNERS[id] || { id, name: '—', color: '#7a8aa8' };
export const other = () => state.me?.id === 's1' ? PARTNERS.s2 : PARTNERS.s1;
export const initials = n => String(n || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export const avatar = (id, size = '') => { const p = partner(id); return `<span class="avatar ${size}" style="--c:${p.color}" title="${esc(p.name)}">${esc(initials(p.name))}</span>`; };
export const clientName = id => state.data.clients.find(c => c.id === id)?.razao || '';
export const projectName = id => state.data.projects.find(p => p.id === id)?.name || '';

export function ideaStatus(i) {
  if (i.promoted) return 'promovida';
  const v = Object.values(PARTNERS).map(p => i.votes?.[p.id]);
  if (v.includes('reject')) return 'rejeitada';
  if (v.every(x => x === 'approve')) return 'aprovada';
  return 'analise';
}
export const IDEA_STATUS = {
  analise: { label: 'Em análise', color: '#00f3ff' },
  aprovada: { label: 'Aprovada', color: '#00ff9d' },
  rejeitada: { label: 'Rejeitada', color: '#ff2e63' },
  promovida: { label: 'Promovida', color: '#bc13fe' }
};

export function kpis() {
  const P = state.data.projects, now = new Date();
  const sameMonth = ts => { if (!ts) return false; const d = new Date(ts); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); };
  const active = P.filter(p => p.column !== 'done');
  return {
    ativos: active.length,
    dev: P.filter(p => p.column === 'dev').length,
    qa: P.filter(p => p.column === 'qa').length,
    entregues: P.filter(p => p.column === 'done' && sameMonth(p.deliveredAt)).length,
    ideias: state.data.ideas.filter(i => ['analise', 'aprovada'].includes(ideaStatus(i))).length,
    pipeline: active.reduce((s, p) => s + (Number(p.value) || 0), 0),
    faturadoMes: P.filter(p => p.column === 'done' && sameMonth(p.deliveredAt)).reduce((s, p) => s + (Number(p.value) || 0), 0),
    clientesAtivos: state.data.clients.filter(c => c.status === 'ativo').length,
    mrr: state.data.clients.filter(c => c.status === 'ativo').reduce((s, c) => s + (Number(c.mrr) || 0), 0),
    storage: state.data.files.reduce((s, f) => s + (f.size || 0), 0)
  };
}

export function presenceOf(id) {
  const p = state.data.presence.find(x => x.id === id) || {};
  const now = Date.now();
  const online = !!p.online && now - (p.lastSeen || 0) < 65000;
  return { online, away: online && !!p.away, typing: online && (p.typingUntil || 0) > now, view: p.view, lastSeen: p.lastSeen };
}

/* ---------------- formatação */
export const fmtBytes = b => { if (b == null) return '—'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; } return `${b.toFixed(b < 10 && i ? 1 : 0)} ${u[i]}`; };
/** Todo horário do sistema é exibido no horário de Brasília, em qualquer dispositivo */
export const TZ = 'America/Sao_Paulo';
export const fmtDate = v => v ? new Date(v).toLocaleDateString('pt-BR', { timeZone: TZ }) : '—';
export const fmtDateTime = ts => ts ? new Date(ts).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtShort = ts => ts ? new Date(ts).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '—';
export const fmtDuration = ms => { const m = Math.max(0, Math.round(ms / 60000)); if (m < 1) return 'menos de 1 min'; if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return h < 24 ? `${h} h ${m % 60} min` : `${Math.floor(h / 24)} d ${h % 24} h`; };
export const fmtTime = ts => new Date(ts).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export const fmtRel = ts => { if (!ts) return '—'; const s = (Date.now() - ts) / 1000; if (s < 45) return 'agora'; if (s < 3600) return `há ${Math.round(s / 60)} min`; if (s < 86400) return `há ${Math.round(s / 3600)} h`; return `há ${Math.round(s / 86400)} d`; };
export const fmtMoney = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export function daysLeft(d) {
  if (!d) return null;
  const a = new Date(d + 'T00:00:00'); const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((a - t) / 86400000);
}
export function deadlineChip(d) {
  const n = daysLeft(d);
  if (n == null) return `<span class="chip">sem prazo</span>`;
  const cls = n < 0 ? 'bad' : n <= 3 ? 'warn' : 'ok';
  const txt = n < 0 ? `${-n}d atrasado` : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `${n} dias`;
  return `<span class="chip ${cls}" title="Prazo: ${fmtDate(d + 'T12:00')}">${icon('clock')} ${txt}</span>`;
}
export const segBtns = (opts, active) => opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" class="${v === active ? 'on' : ''}">${esc(l)}</button>`).join('');
export const segVal = (root, key) => root.querySelector(`[data-seg="${key}"] .on`)?.dataset.v;

/* ---------------- arquivos */
const EXT = {
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'ico'],
  pdf: ['pdf'],
  video: ['mp4', 'webm', 'mov', 'm4v'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'flac'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'apk', 'aab', 'ipa', 'exe', 'msi', 'dmg', 'jar', 'war'],
  db: ['sql', 'sqlite', 'db', 'dump', 'bak', 'mdb', 'bson'],
  code: ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'rb', 'php', 'java', 'kt', 'go', 'rs', 'c', 'h', 'cpp', 'cs', 'swift', 'dart', 'vue', 'svelte', 'html', 'css', 'scss', 'json', 'yml', 'yaml', 'toml', 'ini', 'xml', 'sh', 'bash', 'ps1', 'bat', 'dockerfile', 'env', 'md', 'txt', 'log', 'csv', 'graphql', 'prisma', 'tf', 'lua', 'r', 'pl'],
  doc: ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'rtf', 'key', 'pages', 'fig', 'psd', 'ai', 'sketch']
};
export const KIND_LABEL = { image: 'Imagem', pdf: 'PDF', video: 'Vídeo', audio: 'Áudio', archive: 'Pacote / Build', db: 'Banco de dados', code: 'Código / Texto', doc: 'Documento', other: 'Arquivo' };
export function extOf(name) {
  const b = String(name || '').toLowerCase();
  if (b === 'dockerfile') return 'dockerfile';
  if (b.startsWith('.env')) return 'env';
  const m = /\.([^.]+)$/.exec(b); return m ? m[1] : '';
}
export function fileKind(f) {
  const e = extOf(f.name);
  for (const [k, l] of Object.entries(EXT)) if (l.includes(e)) return k;
  const t = f.type || '';
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('text/')) return 'code';
  return 'other';
}
export const canTextPreview = f => fileKind(f) === 'code' || extOf(f.name) === 'sql';
const LANG = { js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', rb: 'ruby', yml: 'yaml', yaml: 'yaml', sh: 'bash', bash: 'bash', env: 'bash', md: 'markdown', html: 'xml', vue: 'xml', svelte: 'xml', xml: 'xml', cs: 'csharp', kt: 'kotlin', rs: 'rust', dockerfile: 'dockerfile', sql: 'sql', json: 'json', css: 'css', scss: 'scss', go: 'go', php: 'php', java: 'java', c: 'c', h: 'c', cpp: 'cpp', swift: 'swift', dart: 'dart', toml: 'ini', ini: 'ini', ps1: 'powershell', graphql: 'graphql', lua: 'lua', r: 'r', pl: 'perl', tf: 'ini', prisma: 'typescript' };
export const langOf = name => LANG[extOf(name)] || '';

/* ---------------- ícones (SVG inline) */
const ICONS = {
  nexus: '<path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z"/><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v6.3M12 15.2v6.3M3.8 7.25l5.4 3.1M14.8 13.6l5.4 3.15"/>',
  kanban: '<rect x="3" y="3.5" width="5" height="17" rx="1.2"/><rect x="10" y="3.5" width="5" height="11" rx="1.2"/><rect x="17" y="3.5" width="4" height="7" rx="1.2"/>',
  transfer: '<path d="M7 4v13m0 0l-3.5-3.5M7 17l3.5-3.5"/><path d="M17 20V7m0 0l-3.5 3.5M17 7l3.5 3.5"/>',
  lab: '<path d="M9 3h6M10 3v6.2L4.3 18.6A1.6 1.6 0 0 0 5.7 21h12.6a1.6 1.6 0 0 0 1.4-2.4L14 9.2V3"/><path d="M7.2 15h9.6"/>',
  crm: '<path d="M3 21h18M5 21V7.5L12 3l7 4.5V21"/><path d="M9 10h1.5M13.5 10H15M9 14h1.5M13.5 14H15M10.5 21v-3h3v3"/>',
  vault: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><circle cx="12" cy="12" r="3.6"/><path d="M12 8.4V6.5M12 17.5v-1.9M15.6 12h1.9M6.5 12h1.9"/>',
  chat: '<path d="M4 5.5h16v10.5H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  sound: '<path d="M4 9.5h4l5-4v13l-5-4H4z"/><path d="M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h4l5-4v13l-5-4H4z"/><path d="M17 9.5l4.5 5M21.5 9.5l-4.5 5"/>',
  logout: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  download: '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5"/><path d="M4.5 19.5h15"/>',
  upload: '<path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5"/><path d="M4.5 19.5h15"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.6 7.4A15 15 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.2-1"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5"/>',
  edit: '<path d="M4 20h4L19.5 8.5l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
  check: '<path d="M4.5 12.5l4.5 4.5L19.5 6.5"/>',
  rocket: '<path d="M12 15.5l-3.5-3.5C10 7 13.5 4 20 4c0 6.5-3 10-8 11.5z"/><path d="M8.5 12H5l2.5-3.5h4M12 15.5V19l3.5-2.5v-4"/><path d="M6.5 16c-1.5.5-2 2.5-2 3.5 1 0 3-.5 3.5-2"/>',
  send: '<path d="M4 12L20 4l-6 16-3-6.5z"/><path d="M11 13.5L20 4"/>',
  code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>',
  clip: '<path d="M20 11.5l-8.2 8.2a5.2 5.2 0 0 1-7.4-7.4l8.6-8.6a3.5 3.5 0 0 1 5 5L9.6 17.1a1.8 1.8 0 0 1-2.5-2.5l7.6-7.6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pulse: '<path d="M2.5 12h4l2.5-6.5 4.5 13 2.5-6.5h5.5"/>',
  radar: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-6"/>',
  users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5"/><circle cx="17" cy="9" r="2.7"/><path d="M17.5 14.5c2.2.3 3.6 2 4 4.5"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  kbd: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7.5 14h9"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5"/>',
  coin: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8.5-8.5M16 7l2.5 2.5M14 9l2 2"/>',
  bolt: '<path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12z"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  audit: '<path d="M12 2.8l7.5 3v5.6c0 4.6-3.1 8.3-7.5 9.8-4.4-1.5-7.5-5.2-7.5-9.8V5.8z"/><path d="M8.7 12l2.3 2.3 4.4-4.6"/>',
  device: '<rect x="3" y="4.5" width="18" height="12" rx="1.8"/><path d="M8.5 20h7M12 16.5V20"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.2"/><path d="M11 18.5h2"/>'
};
export const icon = (n, s) => `<svg class="i" ${s ? `style="width:${s}px;height:${s}px"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ICONS.file}</svg>`;
export const kindIcon = k => ({ image: 'eye', pdf: 'file', video: 'eye', audio: 'sound', archive: 'grid', db: 'coin', code: 'code', doc: 'file' }[k] || 'file');

/* ---------------- logo ODYSS — idêntica à do site (texto + glitch em CSS) */
/** Logo completa: ODYSS + "// FERRAMENTAS DIGITAIS". size = tamanho da palavra em px */
export const logoText = (size = 28, sub = false) =>
  `<span class="logo" style="--lt:${size}px" role="img" aria-label="${esc(BRAND.company)} · ${esc(BRAND.sub)}">`
  + `<span class="logo__palavra" data-texto="ODYSS">ODYS<span class="logo__s">S</span></span>`
  + (sub ? `<span class="logo__sub"><i>//</i>${esc(BRAND.sub)}</span>` : '') + `</span>`;
/** Selo quadrado com o S (mesmo estilo do favicon do site) */
export const logoMark = (size = 52) =>
  `<span class="logo logo-mark" style="--lm:${size}px" role="img" aria-label="${esc(BRAND.company)}"><span class="logo__palavra" data-texto="S"><span class="logo__s">S</span></span></span>`;
export const logoFull = logoText;
export const logoPanel = size => logoText(size);
export const logoSVG = logoMark;

/** Dispara uma rajada de glitch num logo ou texto (.glitch / .gtext) */
export function glitchBurst(el) {
  if (!el) return;
  el.classList.remove('burst'); void el.offsetWidth; el.classList.add('burst');
  clearTimeout(el._gb); el._gb = setTimeout(() => el.classList.remove('burst'), 700);
}

/* ---------------- som (WebAudio, sem arquivos) */
export const Sound = {
  muted: store.get('muted', false), ctx: null,
  toggle() { this.muted = !this.muted; store.set('muted', this.muted); if (!this.muted) this.play('ok'); return this.muted; },
  play(type) {
    if (this.muted) return;
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      const c = this.ctx; if (c.state === 'suspended') c.resume();
      const now = c.currentTime;
      const S = {
        click: [[1500, 0, .03, 'square', .015]],
        move: [[420, 0, .07], [630, .06, .07], [840, .12, .1]],
        success: [[523, 0, .08], [659, .08, .08], [784, .16, .08], [1047, .24, .22]],
        msg: [[988, 0, .08], [1319, .09, .14]],
        notify: [[660, 0, .06], [880, .07, .1]],
        send: [[700, 0, .05], [1050, .045, .07]],
        ok: [[740, 0, .05], [1110, .05, .09]],
        err: [[220, 0, .12, 'sawtooth', .03], [160, .12, .18, 'sawtooth', .03]],
        boot: [[110, 0, .35, 'sawtooth', .02], [220, .18, .25], [440, .36, .25], [880, .54, .4]]
      }[type] || [];
      S.forEach(([f, t, d, w = 'triangle', v = .05]) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = w; o.frequency.setValueAtTime(f, now + t);
        g.gain.setValueAtTime(.0001, now + t);
        g.gain.exponentialRampToValueAtTime(v, now + t + .012);
        g.gain.exponentialRampToValueAtTime(.0001, now + t + d);
        o.connect(g); g.connect(c.destination); o.start(now + t); o.stop(now + t + d + .03);
      });
    } catch {}
  }
};

/* ---------------- toasts */
export function toast(msg, type = 'info', title = '') {
  const box = document.getElementById('toasts'); if (!box) return;
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `${title ? `<b>${esc(title)}</b>` : ''}<span>${esc(msg)}</span><i class="toast-bar"></i>`;
  box.appendChild(t);
  while (box.children.length > 5) box.firstChild.remove();
  requestAnimationFrame(() => t.classList.add('show'));
  const kill = () => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); };
  setTimeout(kill, type === 'err' ? 6500 : 4000);
  t.onclick = kill;
}

/* ---------------- modais */
export const modalStack = [];
export function modal({ title, body, footer = '', wide = false, cls = '' }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal glass ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true">
    <header class="modal-head"><h3>${title}</h3><button class="icon-btn" data-close aria-label="Fechar">${icon('close')}</button></header>
    <div class="modal-body">${body}</div>
    ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}</div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  const m = {
    el: wrap.querySelector('.modal'), onClose: null, closed: false,
    close() {
      if (m.closed) return; m.closed = true;
      wrap.classList.remove('show'); setTimeout(() => wrap.remove(), 220);
      const i = modalStack.indexOf(m); if (i > -1) modalStack.splice(i, 1);
      m.onClose?.();
    }
  };
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) m.close(); });
  wrap.addEventListener('click', e => { if (e.target.closest('[data-close]')) m.close(); });
  modalStack.push(m);
  setTimeout(() => m.el.querySelector('input:not([type=hidden]):not([type=file]),textarea')?.focus(), 60);
  return m;
}
export function confirmDlg(text, okText = 'Confirmar') {
  return new Promise(res => {
    let ok = false;
    const m = modal({ title: 'Confirmação', cls: 'small', body: `<p class="confirm-text">${esc(text)}</p>`,
      footer: `<span class="grow"></span><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-danger" data-ok>${esc(okText)}</button>` });
    m.onClose = () => res(ok);
    m.el.querySelector('[data-ok]').onclick = () => { ok = true; m.close(); };
  });
}

/* ---------------- texto rico (chat / comentários) */
export function hl(code, lang) {
  const H = window.hljs;
  if (!H) return esc(code);
  try {
    if (lang && H.getLanguage(lang)) return H.highlight(code, { language: lang, ignoreIllegals: true }).value;
    return H.highlightAuto(code).value;
  } catch { return esc(code); }
}
const inline = s => esc(s)
  .replace(/`([^`\n]+)`/g, '<code class="ic">$1</code>')
  .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
  .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
  .replace(/\n/g, '<br>');
export function codeBlock(code, lang) {
  return `<div class="codeblock"><div class="cb-head"><span>${esc(lang || 'code')}</span><button type="button" data-copy-code>copiar</button></div><pre><code class="hljs">${hl(code, lang)}</code></pre></div>`;
}
export function rich(text) {
  const parts = String(text ?? '').split(/```([\w+#.-]*)[ \t]*\n?([\s\S]*?)```/g);
  let out = '';
  for (let i = 0; i < parts.length; i += 3) {
    out += inline(parts[i]);
    if (i + 2 < parts.length) out += codeBlock(parts[i + 2].replace(/\n$/, ''), parts[i + 1]);
  }
  return out;
}

export async function copyText(t, label = 'Copiado para a área de transferência') {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast(label, 'ok'); Sound.play('click');
}

/* ---------------- input de tags */
export function tagInput(el, tags) {
  const render = focus => {
    el.innerHTML = tags.map((t, i) => `<span class="tag">${esc(t)}<button type="button" data-i="${i}" aria-label="remover">×</button></span>`).join('')
      + `<input list="stack-sugg" placeholder="${tags.length ? '+ tag' : 'React, Node.js, PostgreSQL… (Enter)'}">`;
    if (focus) el.querySelector('input').focus();
  };
  const add = v => { v.split(',').map(s => s.trim()).filter(Boolean).forEach(s => { if (!tags.some(t => t.toLowerCase() === s.toLowerCase())) tags.push(s); }); render(true); };
  el.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { tags.splice(+b.dataset.i, 1); render(true); } else el.querySelector('input')?.focus(); });
  el.addEventListener('keydown', e => {
    const inp = e.target; if (inp.tagName !== 'INPUT') return;
    if ((e.key === 'Enter' || e.key === ',') && inp.value.trim()) { e.preventDefault(); add(inp.value); }
    else if (e.key === 'Enter') e.preventDefault();
    else if (e.key === 'Backspace' && !inp.value && tags.length) { tags.pop(); render(true); }
  });
  el.addEventListener('change', e => { if (e.target.tagName === 'INPUT' && e.target.value.trim()) add(e.target.value); });
  render();
  return { get() { const v = el.querySelector('input')?.value.trim(); if (v) add(v); return tags; } };
}

/* ---------------- auditoria: "quem mexeu por último" + dispositivo */
export function lastEdit(d, cls = '') {
  const by = d?.updatedBy || d?.createdBy || d?.by; const ts = d?.updatedAt || d?.createdAt || d?.ts;
  if (!by || !ts) return '';
  return `<span class="last-edit ${cls}" title="Última modificação: ${esc(partner(by).name)} em ${fmtDateTime(ts)}">${icon('edit')}<b style="color:${partner(by).color}">${esc(partner(by).name)}</b> · ${fmtShort(ts)}</span>`;
}
export function deviceLabel() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'SO desconhecido';
  return `${browser} · ${os}`;
}
export const isMobileUA = () => /Android|iPhone|iPad|iPod|Mobile/.test(navigator.userAgent);
