/* NEXUS — painel de comando (visão geral em tempo real) */
import { state, $, esc, icon, TZ, kpis, fmtMoney, fmtBytes, daysLeft, deadlineChip, clientName, avatar, COLUMNS, fmtRel, presenceOf, other, partner, VIEW_LABELS, debounce } from '../core.js';
import { PARTNERS, BRAND } from '../config.js';
import { openProject } from './kanban.js';
import { previewFile } from './transfer.js';
import { toggleChat } from '../comms.js';

export const deps = ['projects', 'ideas', 'messages', 'presence', 'meta', 'files', 'clients'];
let root, clockT;

export function mount(el) {
  root = el;
  el.innerHTML = `
  <div class="nx-grid">
    <section class="nx-hero glass span-2">
      <div class="nx-hello"><small class="eyebrow">${esc(BRAND.company)} // ${esc(BRAND.tagline.toUpperCase())}</small><h1 id="nx-greet"></h1><p class="dim" id="nx-date"></p></div>
      <div class="nx-clock mono" id="nx-clock"></div>
      <div class="nx-sync" id="nx-sync"></div>
    </section>
    <section class="nx-directive glass">
      <header class="panel-head"><h3>${icon('target')} Diretiva da Semana</h3><small class="dim" id="nx-dir-meta"></small></header>
      <textarea id="nx-dir" placeholder="Qual é o foco nº 1 da semana? (sincroniza com o outro sócio em tempo real)"></textarea>
    </section>
    <section class="nx-kpis span-full" id="nx-kpis"></section>
    <section class="glass panel"><header class="panel-head"><h3>${icon('radar')} Radar de Prazos</h3><small class="dim">próximas entregas</small></header><div id="nx-radar" class="radar-list"></div></section>
    <section class="glass panel"><header class="panel-head"><h3>${icon('kanban')} Fluxo do Pipeline</h3></header><div id="nx-flow" class="flow"></div></section>
    <section class="glass panel"><header class="panel-head"><h3>${icon('users')} Carga dos Sócios</h3></header><div id="nx-load" class="load"></div></section>
    <section class="glass panel"><header class="panel-head"><h3>${icon('pulse')} Neural Feed</h3><button class="btn btn-ghost sm" id="nx-chat">${icon('chat')} Comms</button></header><div id="nx-feed" class="feed"></div></section>
  </div>`;
  const dir = $('#nx-dir', el);
  const save = debounce(text => state.api.set('meta', 'directive', { text, by: state.me.id, ts: Date.now() }), 600);
  dir.addEventListener('input', () => save(dir.value));
  $('#nx-chat', el).onclick = () => toggleChat(true);
  el.addEventListener('click', e => {
    const p = e.target.closest('[data-open-project]'); if (p) return openProject(p.dataset.openProject);
    const f = e.target.closest('[data-open-file]'); if (f) previewFile(f.dataset.openFile);
  });
  const tickClock = () => {
    const c = $('#nx-clock'); if (!c) return;
    const n = new Date();
    c.innerHTML = `${n.toLocaleTimeString('pt-BR', { timeZone: TZ })}<small>HORÁRIO DE BRASÍLIA · BRT</small>`;
  };
  tickClock(); clockT = setInterval(tickClock, 1000);
}
export function unmount() { clearInterval(clockT); root = null; }

export function refresh() {
  if (!root) return;
  const h = +new Date().toLocaleString('pt-BR', { timeZone: TZ, hour: '2-digit', hour12: false });
  $('#nx-greet', root).textContent = `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, ${state.me.name}.`;
  $('#nx-date', root).textContent = new Date().toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });

  const o = other(), pr = presenceOf(o.id);
  $('#nx-sync', root).innerHTML = `<div class="sync-node">${avatar(state.me.id)}<small>você</small></div>
    <div class="sync-beam ${pr.online ? 'live' : ''}"><i></i><span>${pr.online ? 'LINK ATIVO' : 'LINK EM ESPERA'}</span></div>
    <div class="sync-node">${avatar(o.id)}<small>${pr.typing ? 'digitando…' : pr.online ? 'em ' + esc(VIEW_LABELS[pr.view] || '—') : 'offline'}</small></div>`;

  const dirDoc = state.data.meta.find(m => m.id === 'directive');
  const dir = $('#nx-dir', root);
  if (document.activeElement !== dir) dir.value = dirDoc?.text || '';
  $('#nx-dir-meta', root).textContent = dirDoc?.ts ? `editado ${fmtRel(dirDoc.ts)} · ${partner(dirDoc.by).name}` : '';

  const k = kpis();
  const tile = (label, value, color, ic, sub = '') => `<div class="kpi glass" style="--c:${color}"><span class="kpi-ico">${icon(ic)}</span><small>${label}</small><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  $('#nx-kpis', root).innerHTML = [
    tile('Projetos ativos', k.ativos, '#00f3ff', 'kanban', `${k.dev} em desenvolvimento`),
    tile('Em homologação', k.qa, '#ffb400', 'eye', 'aguardando QA / cliente'),
    tile('Entregues no mês', k.entregues, '#00ff9d', 'check', fmtMoney(k.faturadoMes) + ' entregues'),
    tile('Ideias incubadas', k.ideias, '#bc13fe', 'lab', 'no Lab R&D'),
    tile('Pipeline ativo', fmtMoney(k.pipeline), '#00f3ff', 'coin', 'valor dos projetos em aberto'),
    tile('MRR de contratos', fmtMoney(k.mrr), '#00ff9d', 'pulse', `${k.clientesAtivos} contratos ativos`),
    tile('Cofre P2P', fmtBytes(k.storage), '#bc13fe', 'transfer', `${state.data.files.length} arquivos`)
  ].join('');

  const open = state.data.projects.filter(p => p.column !== 'done' && p.deadline).sort((a, b) => daysLeft(a.deadline) - daysLeft(b.deadline)).slice(0, 7);
  $('#nx-radar', root).innerHTML = open.map(p => {
    const n = daysLeft(p.deadline); const pct = Math.max(4, Math.min(100, 100 - n * 3.3));
    const c = n < 0 ? '#ff2e63' : n <= 3 ? '#ffb400' : '#00f3ff';
    return `<button class="radar-row" data-open-project="${p.id}" style="--c:${c}">
      <div class="rr-top">${avatar(p.owner, 'xs')}<b>${esc(p.name)}</b><span class="grow"></span>${deadlineChip(p.deadline)}</div>
      <small class="dim">${esc(clientName(p.clientId) || 'sem cliente')} · ${esc(COLUMNS.find(c => c.id === p.column)?.name || '')}</small>
      <div class="rr-bar"><span style="width:${pct}%"></span></div></button>`;
  }).join('') || `<p class="dim small pad">Nenhum projeto ativo com prazo definido.</p>`;

  const P = state.data.projects, max = Math.max(1, ...COLUMNS.map(c => P.filter(p => p.column === c.id).length));
  $('#nx-flow', root).innerHTML = COLUMNS.map(c => {
    const items = P.filter(p => p.column === c.id);
    const tasks = items.flatMap(p => p.checklist || []); const done = tasks.filter(t => t.done).length;
    return `<div class="flow-row" style="--c:${c.color}"><div class="fr-label"><span>${c.name}</span><b>${items.length}</b></div>
      <div class="fr-bar"><span style="width:${items.length / max * 100}%"></span></div>
      <small class="dim">${tasks.length ? `${Math.round(done / tasks.length * 100)}% das tarefas concluídas` : 'sem checklist'} · ${fmtMoney(items.reduce((s, p) => s + (Number(p.value) || 0), 0))}</small></div>`;
  }).join('');

  const active = P.filter(p => p.column !== 'done');
  $('#nx-load', root).innerHTML = Object.values(PARTNERS).map(pt => {
    const mine = active.filter(p => p.owner === pt.id);
    const share = active.length ? mine.length / active.length : 0;
    const tasks = mine.flatMap(p => p.checklist || []); const done = tasks.filter(t => t.done).length;
    const C = 2 * Math.PI * 40;
    return `<div class="load-card" style="--c:${pt.color}">
      <svg viewBox="0 0 100 100" class="ring"><circle cx="50" cy="50" r="40" class="ring-bg"/><circle cx="50" cy="50" r="40" class="ring-fg" stroke-dasharray="${C * share} ${C}" transform="rotate(-90 50 50)"/><text x="50" y="47">${Math.round(share * 100)}%</text><text x="50" y="62" class="ring-sub">da carga</text></svg>
      <div><b>${esc(pt.name)}</b><small>${mine.length} projeto(s) ativo(s)</small><small>${done}/${tasks.length} tarefas · ${mine.filter(p => p.priority === 'alta').length} de prioridade alta</small>
      <small>${mine.filter(p => daysLeft(p.deadline) != null && daysLeft(p.deadline) < 0).length} atrasado(s)</small></div></div>`;
  }).join('');

  const feed = state.data.messages.filter(m => m.type === 'system').slice(-14).reverse();
  $('#nx-feed', root).innerHTML = feed.map(m => `<div class="feed-item ${m.projectId || m.fileId ? 'clickable' : ''}" ${m.fileId ? `data-open-file="${m.fileId}"` : m.projectId ? `data-open-project="${m.projectId}"` : ''} style="--c:${partner(m.by).color}">
      <i class="feed-dot"></i><span>${esc(m.text)}</span><time>${fmtRel(m.ts)}</time></div>`).join('') || `<p class="dim small pad">Sem atividade ainda. Cada movimento no Kanban, arquivo enviado ou ideia aparece aqui.</p>`;
}
