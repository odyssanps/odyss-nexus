/* Busca global / Command Palette (Ctrl+K) */
import { state, esc, icon, Sound, modalStack, clientName, colName, fmtBytes, VIEW_LABELS, partner, ideaStatus, IDEA_STATUS } from './core.js';
import { openProject } from './views/kanban.js';
import { previewFile } from './views/transfer.js';
import { openIdea } from './views/lab.js';
import { openClient } from './views/crm.js';
import { toggleChat } from './comms.js';
import { changePasswordDialog } from './views/audit.js';

let ctx;
export function initPalette(c) { ctx = c; }

export function openPalette() {
  if (document.querySelector('.palette-wrap')) return;
  const wrap = document.createElement('div');
  wrap.className = 'palette-wrap';
  wrap.innerHTML = `<div class="palette glass" role="dialog" aria-label="Busca global">
    <div class="pal-input">${icon('search')}<input placeholder="Buscar projetos, clientes, arquivos, ideias… ou digite > para comandos" spellcheck="false"><kbd>Esc</kbd></div>
    <div class="pal-results"></div>
    <footer class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>&gt;</kbd> só comandos</span></footer></div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  Sound.play('click');
  const entry = { close };
  modalStack.push(entry);
  function close() { wrap.remove(); const i = modalStack.indexOf(entry); if (i > -1) modalStack.splice(i, 1); }

  const input = wrap.querySelector('input'), res = wrap.querySelector('.pal-results');
  const all = buildIndex();
  let items = [], sel = 0;

  function search() {
    const raw = input.value.trim().toLowerCase();
    const cmdOnly = raw.startsWith('>');
    const terms = (cmdOnly ? raw.slice(1) : raw).split(/\s+/).filter(Boolean);
    if (!raw) items = all.filter(i => i.group === 'Comandos').slice(0, 8).concat(all.filter(i => i.group === 'Projetos').slice(0, 6));
    else items = all.filter(it => (!cmdOnly || it.group === 'Comandos') && terms.every(t => it.hay.includes(t))).slice(0, 50);
    sel = 0; draw();
  }
  function draw() {
    let g = '', html = '';
    items.forEach((it, i) => {
      if (it.group !== g) { g = it.group; html += `<div class="pal-group">${g}</div>`; }
      html += `<div class="pal-item ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="pal-ico">${icon(it.icon)}</span><div><b>${esc(it.title)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>${it.hint ? `<kbd>${esc(it.hint)}</kbd>` : ''}</div>`;
    });
    res.innerHTML = html || `<div class="pal-empty">Nenhum resultado para “${esc(input.value)}”.</div>`;
    res.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }
  function run(it) { if (!it) return; close(); Sound.play('click'); setTimeout(() => it.run(), 10); }
  input.addEventListener('input', search);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(items[sel]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  });
  res.addEventListener('mousemove', e => { const el = e.target.closest('.pal-item'); if (el && +el.dataset.i !== sel) { sel = +el.dataset.i; draw(); } });
  res.addEventListener('click', e => { const el = e.target.closest('.pal-item'); if (el) run(items[+el.dataset.i]); });
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  search(); input.focus();
}

function buildIndex() {
  const out = [];
  const push = (group, title, ic, run, sub = '', extra = '', hint = '') => out.push({ group, title, icon: ic, run, sub, hint, hay: [title, sub, extra].join(' ').toLowerCase() });
  push('Comandos', 'Novo projeto', 'plus', () => openProject(null), 'Kanban', 'criar card');
  push('Comandos', 'Nova ideia', 'lab', () => openIdea(null), 'Lab R&D', 'incubar');
  push('Comandos', 'Nova empresa / cliente', 'crm', () => openClient(null), 'CRM', 'cadastrar parceiro');
  push('Comandos', 'Enviar arquivo', 'upload', () => { ctx.go('transfer'); setTimeout(() => document.getElementById('tf-input')?.click(), 120); }, 'Transfer P2P', 'upload');
  push('Comandos', 'Abrir Comms Link', 'chat', () => toggleChat(true), 'Chat com o sócio', 'mensagem', 'Ctrl J');
  push('Comandos', 'Ligar / desligar som', 'sound', () => ctx.toggleSound(), '', 'mute', 'M');
  push('Comandos', 'Alterar minha senha', 'key', () => changePasswordDialog(), 'Segurança', 'senha password trocar');
  push('Comandos', 'Atalhos de teclado', 'kbd', () => ctx.showHelp(), '', 'ajuda', '?');
  Object.entries(VIEW_LABELS).forEach(([v, l], i) => push('Comandos', `Ir para ${l}`, v, () => ctx.go(v), '', 'navegar', `Alt ${i + 1}`));
  state.data.projects.forEach(p => push('Projetos', p.name, 'kanban', () => openProject(p.id), `${colName(p.column)} · ${clientName(p.clientId) || 'sem cliente'} · ${partner(p.owner).name}`, [(p.stack || []).join(' '), p.description].join(' ')));
  state.data.clients.forEach(c => push('Clientes', c.razao, 'crm', () => openClient(c.id), [c.segmento, c.contato].filter(Boolean).join(' · '), [c.fantasia, c.cnpj, c.email].join(' ')));
  [...state.data.files].sort((a, b) => b.ts - a.ts).forEach(f => push('Arquivos', f.name, 'file', () => previewFile(f.id), `${fmtBytes(f.size)} · ${partner(f.by).name}`));
  state.data.ideas.forEach(i => push('Ideias', i.title, 'lab', () => openIdea(i.id), IDEA_STATUS[ideaStatus(i)].label, [i.problem, i.monetization].join(' ')));
  return out;
}
