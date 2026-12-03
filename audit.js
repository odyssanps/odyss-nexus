/* MÓDULO 7 — Auditoria: quem está acessando agora, histórico de acessos e registro de todas as modificações.
   Os dois sócios veem exatamente a mesma coisa. */
import { state, $, esc, icon, TZ, avatar, partner, fmtDateTime, fmtShort, fmtRel, fmtDuration, presenceOf, VIEW_LABELS, segBtns, modal, toast, Sound } from '../core.js';
import { PARTNERS, LOCAL_MODE } from '../config.js';
import { MODULES, ACTIONS, FIELD, logEvent } from '../audit.js';
import { openProject } from './kanban.js';
import { openIdea } from './lab.js';
import { openClient } from './crm.js';
import { previewFile } from './transfer.js';

export const deps = ['audit', 'sessions', 'presence'];
let root, tick;
const f = { q: '', by: 'all', mod: 'all', act: 'all', limit: 120 };
const LIVE_MS = 65000;

export const isLive = s => !s.end && Date.now() - (s.lastSeen || 0) < LIVE_MS;

export function mount(el) {
  root = el;
  el.innerHTML = `
  <div class="au-head glass">
    <div><small class="eyebrow">CONTROLE DE ACESSO · TRILHA DE AUDITORIA</small><h2>Quem está no sistema e quem mexeu em quê</h2>
    <p class="dim">Cada login, cada sessão aberta e cada modificação (criar, editar, mover, excluir) ficam registrados com sócio, data, hora e dispositivo. Os dois sócios veem este mesmo painel, e o registro não pode ser apagado pelo app.</p></div>
    <div class="au-actions"><button class="btn btn-ghost" id="au-pass">${icon('key')} Alterar minha senha</button><button class="btn btn-ghost" id="au-csv">${icon('download')} Exportar CSV</button></div>
  </div>
  <div class="au-live" id="au-live"></div>
  <section class="glass panel">
    <header class="panel-head"><h3>${icon('pulse')} Registro de modificações</h3><small class="dim" id="au-count"></small></header>
    <div class="toolbar">
      <div class="search-field">${icon('search')}<input id="au-q" placeholder="Buscar item, campo, dispositivo…" value="${esc(f.q)}"></div>
      <div class="seg" id="au-by">${segBtns([['all', 'Ambos'], ...Object.values(PARTNERS).map(p => [p.id, p.name])], f.by)}</div>
      <select class="select" id="au-mod"><option value="all">Todos os módulos</option>${Object.entries(MODULES).map(([k, v]) => `<option value="${k}" ${f.mod === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select class="select" id="au-act"><option value="all">Todas as ações</option>${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}" ${f.act === k ? 'selected' : ''}>${v.l}</option>`).join('')}</select>
    </div>
    <div class="au-log" id="au-log"></div>
  </section>
  <section class="glass panel">
    <header class="panel-head"><h3>${icon('device')} Histórico de acessos</h3><small class="dim">sessões por dispositivo</small></header>
    <div class="table-wrap"><table class="tbl au-sess"><thead><tr><th>Sócio</th><th>Dispositivo</th><th>Entrada</th><th>Saída / última atividade</th><th>Duração</th><th>Status</th></tr></thead><tbody id="au-sess"></tbody></table></div>
  </section>`;
  $('#au-q', el).addEventListener('input', e => { f.q = e.target.value; renderLog(); });
  $('#au-by', el).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { f.by = b.dataset.v; renderLog(); } });
  $('#au-mod', el).addEventListener('change', e => { f.mod = e.target.value; renderLog(); });
  $('#au-act', el).addEventListener('change', e => { f.act = e.target.value; renderLog(); });
  $('#au-pass', el).onclick = changePasswordDialog;
  $('#au-csv', el).onclick = exportCSV;
  $('#au-log', el).addEventListener('click', e => {
    if (e.target.closest('[data-more]')) { f.limit += 150; return renderLog(); }
    const r = e.target.closest('[data-col]'); if (r) openItem(r.dataset.col, r.dataset.doc);
  });
  tick = setInterval(() => { renderLive(); renderSessions(); }, 5000);
}
export function unmount() { clearInterval(tick); root = null; }

export function refresh() { if (!root) return; renderLive(); renderLog(); renderSessions(); }

function renderLive() {
  const box = $('#au-live', root); if (!box) return;
  const audit = state.data.audit;
  box.innerHTML = Object.values(PARTNERS).map(p => {
    const pr = presenceOf(p.id);
    const all = state.data.sessions.filter(s => s.by === p.id).sort((a, b) => b.start - a.start);
    const live = all.filter(isLive);
    const lastSeen = Math.max(0, ...all.map(s => s.lastSeen || 0), pr.lastSeen || 0);
    const lastAct = audit.filter(a => a.by === p.id && !['login', 'logout'].includes(a.action)).sort((a, b) => b.ts - a.ts)[0];
    const lastLogin = audit.filter(a => a.by === p.id && a.action === 'login').sort((a, b) => b.ts - a.ts)[0];
    const today = new Date().toDateString();
    const todayCount = audit.filter(a => a.by === p.id && new Date(a.ts).toDateString() === today && !['login', 'logout'].includes(a.action)).reduce((s, a) => s + (a.count || 1), 0);
    const online = live.length > 0;
    return `<article class="au-person glass ${online ? 'on' : ''}" style="--c:${p.color}">
      <header>${avatar(p.id, 'lg')}<div><h3>${esc(p.name)}${p.id === state.me.id ? ' <small class="dim">(você)</small>' : ''}</h3>
        <span class="au-status"><i class="dot ${online ? (pr.away ? 'away' : 'on') : ''}"></i>${online ? (pr.away ? 'Conectado · aba em segundo plano' : `Online agora · em ${esc(VIEW_LABELS[pr.view] || '—')}`) : `Offline · visto ${lastSeen ? fmtRel(lastSeen) : 'nunca'}`}</span></div></header>
      <div class="au-sessions">${online ? live.map(s => `<div class="au-sesh">${icon(s.mobile ? 'phone' : 'device')}<div><b>${esc(s.device || 'Dispositivo')}</b><small>conectado desde ${fmtShort(s.start)} · ${fmtDuration(Date.now() - s.start)}${s.id === state.sid ? ' · <em>esta aba</em>' : ''}</small></div></div>`).join('')
        : `<p class="dim small">Nenhuma sessão ativa.${lastSeen ? ` Último acesso em <b>${fmtDateTime(lastSeen)}</b>.` : ''}</p>`}</div>
      <dl class="au-facts">
        <dt>Último login</dt><dd>${lastLogin ? `${fmtDateTime(lastLogin.ts)} · ${esc(lastLogin.device || '')}` : '—'}</dd>
        <dt>Última modificação</dt><dd>${lastAct ? `${ACTIONS[lastAct.action]?.l || lastAct.action} <b>${esc(lastAct.label)}</b> · ${fmtDateTime(lastAct.ts)}` : '—'}</dd>
        <dt>Modificações hoje</dt><dd class="mono">${todayCount}</dd>
      </dl>
    </article>`;
  }).join('');
}

function filtered() {
  const q = f.q.trim().toLowerCase();
  return [...state.data.audit].sort((a, b) => b.ts - a.ts).filter(a =>
    (f.by === 'all' || a.by === f.by) && (f.mod === 'all' || a.col === f.mod) && (f.act === 'all' || a.action === f.act) &&
    (!q || [a.label, a.detail, a.device, (a.fields || []).map(x => FIELD[x] || x).join(' '), MODULES[a.col], ACTIONS[a.action]?.l, partner(a.by).name].join(' ').toLowerCase().includes(q)));
}

function renderLog() {
  const box = $('#au-log', root); if (!box) return;
  const list = filtered();
  $('#au-count', root).textContent = `${list.length} registro(s)`;
  if (!list.length) { box.innerHTML = `<p class="dim pad">Nenhum registro ${state.data.audit.length ? 'com esses filtros' : 'ainda'}.</p>`; return; }
  const dayName = ts => { const d = new Date(ts), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1); return d.toDateString() === t.toDateString() ? 'Hoje' : d.toDateString() === y.toDateString() ? 'Ontem' : d.toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }); };
  let html = '', lastDay = '';
  for (const a of list.slice(0, f.limit)) {
    const day = dayName(a.ts);
    if (day !== lastDay) { html += `<div class="au-day">${day}</div>`; lastDay = day; }
    const A = ACTIONS[a.action] || { l: a.action, c: '#8394b6' };
    const exists = a.col !== 'auth' && a.action !== 'delete' && a.docId && state.data[a.col]?.some(x => x.id === a.docId);
    const fields = (a.fields || []).map(x => FIELD[x] || x);
    html += `<div class="au-row ${exists ? 'clickable' : ''}" ${exists ? `data-col="${a.col}" data-doc="${esc(a.docId)}"` : ''} style="--c:${partner(a.by).color};--a:${A.c}">
      <time class="mono" title="${fmtDateTime(a.ts)} (Brasília)">${new Date(a.ts).toLocaleTimeString('pt-BR', { timeZone: TZ })}</time>
      ${avatar(a.by, 'xs')}
      <div class="au-text"><b>${esc(partner(a.by).name)}</b> <span class="au-act">${A.l}</span>${a.col !== 'auth' ? ` <span class="au-mod">${MODULES[a.col] || a.col}</span>` : ''} ${a.label && a.col !== 'auth' ? `<q>${esc(a.label)}</q>` : ''}
        ${a.detail ? `<span class="au-detail">${esc(a.detail)}</span>` : ''}
        ${fields.length && a.action === 'update' ? `<small class="dim">· ${esc(fields.join(', '))}</small>` : ''}
        ${a.count > 1 ? `<small class="au-x">×${a.count}</small>` : ''}</div>
      <small class="au-dev dim">${esc(a.device || '')}</small>
    </div>`;
  }
  if (list.length > f.limit) html += `<button class="btn btn-ghost sm au-more" data-more>Carregar mais (${list.length - f.limit})</button>`;
  box.innerHTML = html;
}

function renderSessions() {
  const body = $('#au-sess', root); if (!body) return;
  const list = [...state.data.sessions].sort((a, b) => b.start - a.start).slice(0, 40);
  body.innerHTML = list.map(s => {
    const live = isLive(s);
    const endTs = s.end || s.lastSeen;
    return `<tr class="${live ? 'live' : ''}"><td><span class="who">${avatar(s.by, 'xs')} ${esc(partner(s.by).name)}</span></td>
      <td><span class="who">${icon(s.mobile ? 'phone' : 'device')} ${esc(s.device || '—')}</span></td>
      <td class="mono small">${fmtDateTime(s.start)}</td>
      <td class="mono small">${live ? '—' : fmtDateTime(endTs)}</td>
      <td class="mono small">${fmtDuration((live ? Date.now() : endTs) - s.start)}</td>
      <td>${live ? '<span class="badge" style="--c:#00ff9d">Ativa</span>' : s.end ? '<span class="badge" style="--c:#8394b6">Encerrada</span>' : '<span class="badge" style="--c:#ffb400">Expirou</span>'}</td></tr>`;
  }).join('') || `<tr><td colspan="6" class="empty-row">Sem sessões registradas.</td></tr>`;
}

function openItem(col, id) {
  if (col === 'projects') openProject(id);
  else if (col === 'ideas') openIdea(id);
  else if (col === 'clients') openClient(id);
  else if (col === 'files') previewFile(id);
  else if (col === 'vault') state.go('vault');
  else if (col === 'meta') state.go('nexus');
}

function exportCSV() {
  const rows = [['data_hora_brasilia', 'socio', 'acao', 'modulo', 'item', 'detalhe', 'campos', 'dispositivo', 'repeticoes']]
    .concat(filtered().map(a => [fmtDateTime(a.ts), partner(a.by).name, ACTIONS[a.action]?.l || a.action, MODULES[a.col] || a.col, a.label, a.detail, (a.fields || []).map(x => FIELD[x] || x).join(' | '), a.device, a.count || 1]));
  const csv = '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `auditoria-odyss-${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  toast('CSV gerado com os registros filtrados', 'ok');
}

export function changePasswordDialog() {
  const m = modal({
    title: `${icon('key')} Alterar minha senha`, cls: 'small',
    body: `<form id="pw-form" class="form-grid one">
      <label class="field"><span>Senha atual</span><input type="password" name="cur" autocomplete="current-password" required></label>
      <label class="field"><span>Nova senha</span><input type="password" name="n1" autocomplete="new-password" minlength="6" required></label>
      <label class="field"><span>Confirmar nova senha</span><input type="password" name="n2" autocomplete="new-password" required></label>
      <p class="dim small">${LOCAL_MODE ? 'A senha fica guardada com hash (nunca em texto puro).' : 'A troca é feita no Firebase Authentication. O outro sócio verá no registro que você alterou a senha (a senha em si nunca é registrada).'}</p>
    </form>`,
    footer: `<span class="grow"></span><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-primary" data-ok>${icon('check')} Salvar nova senha</button>`
  });
  const fm = m.el.querySelector('#pw-form');
  const submit = async () => {
    const cur = fm.cur.value, n1 = fm.n1.value, n2 = fm.n2.value;
    if (n1.length < 6) return toast('A nova senha precisa ter pelo menos 6 caracteres.', 'err');
    if (n1 !== n2) return toast('A confirmação não confere.', 'err');
    try { await state.api.changePassword(cur, n1); logEvent('password'); Sound.play('success'); toast('Senha alterada com sucesso', 'ok'); m.close(); }
    catch (e) { Sound.play('err'); toast(e.message, 'err'); }
  };
  fm.addEventListener('submit', e => { e.preventDefault(); submit(); });
  m.el.querySelector('[data-ok]').onclick = submit;
}
