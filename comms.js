/* MÓDULO 3 — Comms Link: chat privado em tempo real */
import { state, on, $, esc, TZ, rich, partner, other, avatar, fmtTime, fmtRel, Sound, toast, icon, presenceOf, VIEW_LABELS } from './core.js';
import { openProject } from './views/kanban.js';
import { previewFile, uploadFiles } from './views/transfer.js';

let lastTs = 0, first = true, unread = 0, lastTypingSent = 0, askedNotif = false;
const QUICK = ['👍 Fechado', '🚀 Deploy feito', '👀 Revisa meu PR?', '📞 Call em 5 min?', '✅ Homologado', '🔥 Bug em produção!'];

export async function postSystem(text, meta = {}) {
  try { await state.api.add('messages', { type: 'system', text, by: state.me.id, ts: Date.now(), kind: meta.kind || 'info', projectId: meta.projectId || null, fileId: meta.fileId || null }); }
  catch (e) { console.warn(e); }
}

export function initComms() {
  const el = $('#chat'); const o = other();
  el.innerHTML = `
  <header class="chat-head">
    <div class="chat-peer">${avatar(o.id)}<div><b>${esc(o.name)}</b><small id="peer-status">—</small></div></div>
    <span class="chat-tag">COMMS LINK</span>
    <button class="icon-btn" data-act="chat-close" aria-label="Fechar">${icon('close')}</button>
  </header>
  <div class="chat-log" id="chat-log"></div>
  <div class="typing" id="typing" hidden><i></i><i></i><i></i><em>${esc(o.name)} está digitando…</em></div>
  <div class="quick">${QUICK.map(q => `<button type="button" data-quick="${esc(q)}">${esc(q)}</button>`).join('')}</div>
  <form class="composer" id="composer">
    <button type="button" class="icon-btn" data-act="code" title="Bloco de código">${icon('code')}</button>
    <button type="button" class="icon-btn" data-act="attach" title="Transmitir arquivo">${icon('clip')}</button>
    <input type="file" id="chat-file" multiple hidden>
    <textarea id="chat-input" rows="1" placeholder="Mensagem… (Enter envia · Shift+Enter nova linha)"></textarea>
    <button class="btn btn-primary send" aria-label="Enviar">${icon('send')}</button>
  </form>`;
  const ta = $('#chat-input'), form = $('#composer');
  const autosize = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'; };
  ta.addEventListener('input', () => {
    autosize();
    const now = Date.now();
    if (now - lastTypingSent > 2000 && ta.value.trim()) { lastTypingSent = now; state.api.set('presence', state.me.id, { typingUntil: now + 4500 }); }
  });
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      const inCode = (ta.value.slice(0, ta.selectionStart).match(/```/g) || []).length % 2 === 1;
      if (!inCode) { e.preventDefault(); form.requestSubmit(); }
    }
  });
  form.addEventListener('submit', e => { e.preventDefault(); send(ta.value); ta.value = ''; autosize(); });
  el.addEventListener('click', e => {
    const q = e.target.closest('[data-quick]'); if (q) return send(q.dataset.quick);
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'chat-close') toggleChat(false);
    if (a === 'code') {
      const s = ta.selectionStart, sel = ta.value.slice(s, ta.selectionEnd);
      const ins = '```js\n' + (sel || '') + '\n```';
      ta.setRangeText(ins, s, ta.selectionEnd, 'end');
      ta.selectionStart = ta.selectionEnd = s + 6 + sel.length; ta.focus(); autosize();
    }
    if (a === 'attach') $('#chat-file').click();
    const pj = e.target.closest('[data-open-project]'); if (pj) openProject(pj.dataset.openProject);
    const fl = e.target.closest('[data-open-file]'); if (fl) previewFile(fl.dataset.openFile);
  });
  $('#chat-file').addEventListener('change', e => { uploadFiles(e.target.files); e.target.value = ''; });
  on(c => { if (c === 'messages') renderMessages(); if (c === 'presence') renderPresence(); });
  setInterval(renderPresence, 1500);
  renderPresence();
}

async function send(text) {
  text = String(text || '').trim(); if (!text) return;
  try {
    await state.api.add('messages', { type: 'msg', text, by: state.me.id, ts: Date.now() });
    state.api.set('presence', state.me.id, { typingUntil: 0 }); lastTypingSent = 0;
    Sound.play('send');
  } catch (e) { toast('Falha ao enviar: ' + e.message, 'err'); }
}

export function toggleChat(force) {
  const open = force ?? !document.body.classList.contains('chat-open');
  document.body.classList.toggle('chat-open', open);
  if (open) {
    unread = 0; updateBadge();
    setTimeout(() => { $('#chat-input')?.focus(); const l = $('#chat-log'); if (l) l.scrollTop = l.scrollHeight; }, 60);
    if (!askedNotif && 'Notification' in window && Notification.permission === 'default') { askedNotif = true; Notification.requestPermission().catch(() => {}); }
  }
}

function updateBadge() {
  document.querySelectorAll('.chat-badge').forEach(b => { b.hidden = !unread; b.textContent = unread > 9 ? '9+' : unread; });
  document.title = (unread ? `(${unread}) ` : '') + 'ODYSS NEXUS · Neural Command Center';
}

const SYS_ICON = { file: 'transfer', idea: 'lab', move: 'kanban', create: 'plus', comment: 'chat', vault: 'vault', delete: 'trash', client: 'crm', login: 'audit' };

function renderMessages() {
  const log = $('#chat-log'); if (!log) return;
  const msgs = state.data.messages;
  const near = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  let html = '', lastDay = '';
  for (const m of msgs) {
    const day = new Date(m.ts).toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: 'short' });
    if (day !== lastDay) { html += `<div class="day-sep"><span>${day}</span></div>`; lastDay = day; }
    if (m.type === 'system') {
      html += `<div class="sys-msg ${m.projectId || m.fileId ? 'clickable' : ''}" ${m.fileId ? `data-open-file="${m.fileId}"` : m.projectId ? `data-open-project="${m.projectId}"` : ''}>
        <span class="sys-ico">${icon(SYS_ICON[m.kind] || 'pulse')}</span><span>${esc(m.text)}</span><time>${fmtTime(m.ts)}</time></div>`;
      continue;
    }
    const mine = m.by === state.me.id;
    html += `<div class="msg ${mine ? 'mine' : ''}" style="--c:${partner(m.by).color}"><div class="bubble rich">${rich(m.text)}</div><time>${mine ? '' : esc(partner(m.by).name) + ' · '}${fmtTime(m.ts)}</time></div>`;
  }
  log.innerHTML = html || `<div class="chat-empty">${icon('chat', 42)}<p>Canal estabelecido.<br><span class="dim">Envie a primeira mensagem para ${esc(other().name)}.</span></p></div>`;
  if (near || first) log.scrollTop = log.scrollHeight;

  const maxTs = msgs.length ? msgs[msgs.length - 1].ts : 0;
  if (first) { lastTs = maxTs; first = false; return; }
  const fresh = msgs.filter(m => m.ts > lastTs && m.by !== state.me.id);
  lastTs = Math.max(lastTs, maxTs);
  if (!fresh.length) return;
  const open = document.body.classList.contains('chat-open');
  const chats = fresh.filter(m => m.type !== 'system');
  fresh.filter(m => m.type === 'system').forEach(m => toast(m.text, 'info', 'SINAL DO SÓCIO'));
  Sound.play(chats.length ? 'msg' : 'notify');
  if (chats.length && !open) {
    unread += chats.length; updateBadge();
    const last = chats.at(-1); toast(last.text.replace(/```[\w+#.-]*\n?/g, '').slice(0, 140), 'msg', partner(last.by).name);
  }
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    const m = fresh.at(-1);
    try { new Notification(m.type === 'system' ? 'ODYSS NEXUS' : partner(m.by).name, { body: m.text.slice(0, 180), icon: 'assets/odyss-icon-192.png', tag: 'nexus' }); } catch {}
  }
}

function renderPresence() {
  const o = other(); const p = presenceOf(o.id);
  const status = p.typing ? 'digitando…' : p.online ? (p.away ? 'ausente · aba em segundo plano' : `online · em ${VIEW_LABELS[p.view] || '—'}`) : (p.lastSeen ? `offline · visto ${fmtRel(p.lastSeen)}` : 'offline');
  const ps = $('#peer-status'); if (ps) { ps.textContent = status; ps.className = p.online ? 'on' : ''; }
  const ty = $('#typing'); if (ty) ty.hidden = !p.typing;
  const chip = $('#sync-chip');
  if (chip) chip.innerHTML = `${avatar(o.id, 'sm')}<span class="dot ${p.online ? (p.away ? 'away' : 'on') : ''}"></span><span class="sync-txt"><b>${esc(o.name)}</b><small>${esc(status)}</small></span>`;
  document.querySelectorAll('[data-peer-dot]').forEach(d => d.className = 'dot ' + (p.online ? 'on' : ''));
}
