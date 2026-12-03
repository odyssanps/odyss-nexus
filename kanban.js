/* MÓDULO 1 — Kanban interativo */
import {
  state, on, $, $$, esc, COLUMNS, PRIORITY, colName, partner, avatar, fmtMoney, fmtDate, fmtRel,
  deadlineChip, clientName, lastEdit, fmtDateTime, modal, confirmDlg, toast, Sound, icon, rich, segBtns, segVal, tagInput, fmtBytes, fileKind, kindIcon
} from '../core.js';
import { PARTNERS } from '../config.js';
import { postSystem } from '../comms.js';
import { burst } from '../fx.js';
import { uploadFiles, previewFile, downloadFile } from './transfer.js';

export const deps = ['projects', 'clients', 'files'];
let root, sortables = [], dragging = false, pending = false;
const filters = { q: '', owner: 'all', prio: 'all' };
const seen = {};

export function mount(el) {
  root = el;
  el.innerHTML = `
  <div class="toolbar">
    <div class="search-field">${icon('search')}<input id="kb-q" placeholder="Filtrar por projeto, stack ou cliente…" value="${esc(filters.q)}"></div>
    <div class="seg" id="kb-owner">${segBtns([['all', 'Todos'], ['s1', PARTNERS.s1.name], ['s2', PARTNERS.s2.name]], filters.owner)}</div>
    <div class="seg" id="kb-prio">${segBtns([['all', 'Toda prioridade'], ['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']], filters.prio)}</div>
    <span class="grow"></span>
    <button class="btn btn-primary" id="kb-new">${icon('plus')} Novo Projeto <kbd>N</kbd></button>
  </div>
  <div class="board">${COLUMNS.map(c => `
    <section class="col glass" style="--c:${c.color}">
      <header class="col-head"><span class="dot"></span><h3>${c.name}</h3><span class="count" data-count="${c.id}">0</span></header>
      <div class="col-meta" data-meta="${c.id}"></div>
      <div class="col-list" data-col="${c.id}"></div>
      <button class="col-add" data-add="${c.id}">${icon('plus')} Adicionar card</button>
    </section>`).join('')}
  </div>`;

  $('#kb-q', el).addEventListener('input', e => { filters.q = e.target.value; refresh(); });
  $('#kb-owner', el).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { filters.owner = b.dataset.v; refresh(); } });
  $('#kb-prio', el).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { filters.prio = b.dataset.v; refresh(); } });
  $('#kb-new', el).onclick = () => openProject(null);
  el.addEventListener('click', e => {
    const add = e.target.closest('[data-add]'); if (add) return openProject(null, { column: add.dataset.add });
    const card = e.target.closest('.card'); if (card) openProject(card.dataset.id);
  });

  if (window.Sortable) {
    $$('.col-list', el).forEach(list => sortables.push(window.Sortable.create(list, {
      group: 'kanban', animation: 180, ghostClass: 'card-ghost', chosenClass: 'card-chosen', dragClass: 'card-drag',
      delay: 140, delayOnTouchOnly: true, fallbackTolerance: 4,
      onStart() { dragging = true; Sound.play('click'); },
      onEnd: onDrop
    })));
  } else {
    el.querySelector('.board').insertAdjacentHTML('beforebegin', `<p class="dim small">⚠ Biblioteca de drag-and-drop não carregou — use o campo "Coluna" dentro do card para mover.</p>`);
  }
}
export function unmount() { sortables.forEach(s => s.destroy()); sortables = []; root = null; }
export const onNew = () => openProject(null);

export function refresh() {
  if (!root) return;
  if (dragging) { pending = true; return; }
  const q = filters.q.trim().toLowerCase();
  const list = state.data.projects.filter(p =>
    (filters.owner === 'all' || p.owner === filters.owner) &&
    (filters.prio === 'all' || p.priority === filters.prio) &&
    (!q || [p.name, clientName(p.clientId), (p.stack || []).join(' '), p.description].join(' ').toLowerCase().includes(q)));
  for (const c of COLUMNS) {
    const items = list.filter(p => (p.column || 'backlog') === c.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const box = root.querySelector(`[data-col="${c.id}"]`);
    box.innerHTML = items.map(p => {
      const pulse = seen[p.id] && p.updatedAt > seen[p.id] && p.updatedBy && p.updatedBy !== state.me.id;
      seen[p.id] = p.updatedAt || 1;
      return cardHTML(p, pulse);
    }).join('') || `<div class="col-empty">${c.id === 'done' ? 'Nenhuma entrega ainda' : 'Arraste cards para cá'}</div>`;
    root.querySelector(`[data-count="${c.id}"]`).textContent = items.length;
    const total = items.reduce((s, p) => s + (Number(p.value) || 0), 0);
    root.querySelector(`[data-meta="${c.id}"]`).innerHTML = total ? `<span>${fmtMoney(total)}</span>` : '';
  }
}

function cardHTML(p, pulse) {
  const pr = PRIORITY[p.priority] || PRIORITY.media;
  const cl = p.checklist || [];
  const done = cl.filter(i => i.done).length;
  const pct = cl.length ? Math.round(done / cl.length * 100) : 0;
  const files = state.data.files.filter(f => f.projectId === p.id).length;
  const cn = clientName(p.clientId);
  return `<article class="card ${pulse ? 'pulse' : ''}" data-id="${p.id}" style="--p:${pr.color}" tabindex="0">
    <div class="card-top"><span class="prio">${pr.label}</span>${p.column !== 'done' ? deadlineChip(p.deadline) : `<span class="chip ok">${icon('check')} ${fmtDate(p.deliveredAt)}</span>`}</div>
    <h4>${esc(p.name || 'Sem nome')}</h4>
    <div class="card-client">${icon('crm')} ${cn ? esc(cn) : '<i class="dim">sem cliente</i>'}</div>
    ${p.stack?.length ? `<div class="tags">${p.stack.slice(0, 5).map(t => `<span class="tag">${esc(t)}</span>`).join('')}${p.stack.length > 5 ? `<span class="tag more">+${p.stack.length - 5}</span>` : ''}</div>` : ''}
    ${cl.length ? `<div class="progress"><span style="width:${pct}%"></span></div><div class="card-sub">${done}/${cl.length} tarefas · ${pct}%</div>` : ''}
    <div class="card-edit">${lastEdit(p)}</div>
    <footer class="card-foot">${avatar(p.owner, 'sm')}<span class="grow"></span>
      ${p.value ? `<span class="mono dim small">${fmtMoney(p.value)}</span>` : ''}
      ${p.comments?.length ? `<span class="mini">${icon('chat')}${p.comments.length}</span>` : ''}
      ${files ? `<span class="mini">${icon('clip')}${files}</span>` : ''}
    </footer>
  </article>`;
}

async function onDrop(evt) {
  dragging = false;
  const id = evt.item.dataset.id;
  const p = state.data.projects.find(x => x.id === id);
  const to = evt.to.dataset.col, from = evt.from.dataset.col;
  if (!p) return;
  const ids = [...evt.to.children].map(c => c.dataset.id).filter(Boolean);
  const now = Date.now();
  const ops = [];
  ids.forEach((pid, i) => {
    const q = state.data.projects.find(x => x.id === pid); if (!q) return;
    const patch = {};
    if (q.order !== i) patch.order = i;
    if (pid === id && from !== to) {
      Object.assign(patch, { column: to, updatedAt: now, updatedBy: state.me.id });
      if (to === 'done') patch.deliveredAt = now; else if (from === 'done') patch.deliveredAt = null;
    }
    if (Object.keys(patch).length) { ops.push(state.api.update('projects', pid, patch)); Object.assign(q, patch); }
  });
  try { await Promise.all(ops); } catch (e) { toast('Falha ao mover: ' + e.message, 'err'); }
  if (from !== to) {
    Sound.play(to === 'done' ? 'success' : 'move');
    if (to === 'done') { const r = evt.item.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2); }
    postSystem(`${state.me.name} moveu “${p.name}” de ${colName(from)} → ${colName(to)}`, { kind: 'move', projectId: id });
  }
  if (pending) { pending = false; }
  refresh();
}

/* ====================== MODAL DO PROJETO ====================== */
export function openProject(id, preset = {}) {
  const live = () => state.data.projects.find(p => p.id === id);
  const p0 = id ? live() : null;
  if (id && !p0) return toast('Projeto não encontrado', 'err');
  const me = state.me.id;
  const d = p0 ? structuredClone(p0) : {
    name: '', clientId: '', description: '', stack: [], priority: 'media', checklist: [], comments: [],
    deadline: '', owner: me, column: 'backlog', value: '', ...preset
  };
  const clients = [...state.data.clients].sort((a, b) => (a.razao || '').localeCompare(b.razao || ''));

  const body = `<div class="pm-grid">
    <div class="pm-main">
      <label class="field"><span>Nome do projeto</span><input name="name" value="${esc(d.name)}" placeholder="Ex: Plataforma B2B Atlas"></label>
      <div class="row2">
        <label class="field"><span>Empresa / Cliente vinculado</span><select name="clientId"><option value="">— Sem vínculo —</option>${clients.map(c => `<option value="${c.id}" ${c.id === d.clientId ? 'selected' : ''}>${esc(c.razao)}</option>`).join('')}</select></label>
        <label class="field"><span>Coluna</span><select name="column">${COLUMNS.map(c => `<option value="${c.id}" ${c.id === d.column ? 'selected' : ''}>${c.name}</option>`).join('')}</select></label>
      </div>
      <label class="field"><span>Descrição técnica detalhada</span><textarea name="description" rows="8" class="mono" placeholder="Arquitetura, integrações, requisitos não funcionais, riscos…">${esc(d.description)}</textarea></label>
      <div class="field"><span>Stack tecnológica</span><div class="tag-input" id="pm-tags"></div></div>
      <div class="row2">
        <div class="field"><span>Prioridade</span><div class="seg" data-seg="priority">${segBtns([['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']], d.priority)}</div></div>
        <div class="field"><span>Responsável</span><div class="seg" data-seg="owner">${segBtns(Object.values(PARTNERS).map(p => [p.id, p.name]), d.owner)}</div></div>
      </div>
      <div class="row2">
        <label class="field"><span>Prazo de entrega</span><input type="date" name="deadline" value="${esc(d.deadline || '')}"></label>
        <label class="field"><span>Valor do contrato (R$)</span><input type="number" name="value" min="0" step="100" value="${esc(d.value || '')}" placeholder="0"></label>
      </div>
    </div>
    <div class="pm-side">
      <section class="pm-sec">
        <h5>${icon('check')} Checklist interno <span class="dim" id="pm-cl-count"></span></h5>
        <div class="progress"><span id="pm-cl-bar"></span></div>
        <ul class="checklist" id="pm-cl"></ul>
        <form class="inline-add" id="pm-cl-form"><input placeholder="Nova tarefa interna…"><button class="btn btn-ghost sm" aria-label="Adicionar">${icon('plus')}</button></form>
      </section>
      <section class="pm-sec">
        <h5>${icon('clip')} Anexos do projeto</h5>
        ${id ? `<label class="mini-drop" id="pm-drop">${icon('upload')} Solte arquivos aqui ou <u>clique</u><input type="file" multiple hidden></label><div id="pm-files" class="file-mini-list"></div>` : `<p class="dim small">Crie o projeto para anexar arquivos.</p>`}
      </section>
      <section class="pm-sec">
        <h5>${icon('chat')} Comentários técnicos</h5>
        <div id="pm-comments" class="comments"></div>
        <form id="pm-cm-form" class="cm-form"><textarea rows="2" placeholder="Comentário… suporta \`código\` e blocos \`\`\`js"></textarea><button class="btn btn-primary sm" aria-label="Enviar">${icon('send')}</button></form>
      </section>
    </div>
  </div>`;
  const footer = `${id ? `<button class="btn btn-danger" data-act="del">${icon('trash')} Excluir</button>` : ''}
    <span class="grow"></span>
    ${p0 ? `<span class="dim small hide-sm">Última modificação: <b>${esc(partner(p0.updatedBy || p0.createdBy).name)}</b> em ${fmtDateTime(p0.updatedAt || p0.createdAt)}</span>` : ''}
    <button class="btn btn-ghost" data-close>Cancelar</button>
    <button class="btn btn-primary" data-act="save">${icon('check')} ${id ? 'Salvar' : 'Criar projeto'}</button>`;

  const m = modal({ title: id ? `<span class="dim">PROJETO //</span> ${esc(d.name)}` : `${icon('plus')} Novo Projeto`, body, footer, wide: true });
  const el = m.el;
  const tags = tagInput($('#pm-tags', el), d.stack || []);
  const src = () => (id ? live() : d) || d;

  const commit = async (key, fn) => {
    if (id) {
      const cur = structuredClone(live()?.[key] || []); fn(cur);
      await state.api.update('projects', id, { [key]: cur, updatedAt: Date.now(), updatedBy: me });
    } else { fn(d[key]); renderSide(); }
  };

  function renderSide() {
    const s = src();
    const cl = s.checklist || [];
    const done = cl.filter(i => i.done).length;
    $('#pm-cl-count', el).textContent = cl.length ? `${done}/${cl.length}` : '';
    $('#pm-cl-bar', el).style.width = (cl.length ? done / cl.length * 100 : 0) + '%';
    $('#pm-cl', el).innerHTML = cl.map(i => `<li class="${i.done ? 'done' : ''}" data-cid="${i.id}">
      <label><input type="checkbox" ${i.done ? 'checked' : ''}><span>${esc(i.text)}</span></label>
      <button type="button" class="icon-btn xs" data-del-cl aria-label="Remover">${icon('close')}</button></li>`).join('') || `<li class="dim small empty">Nenhuma tarefa ainda.</li>`;
    $('#pm-comments', el).innerHTML = (s.comments || []).map(c => `<div class="comment" style="--c:${partner(c.by).color}">
      <header>${avatar(c.by, 'xs')}<b>${esc(partner(c.by).name)}</b><time>${fmtRel(c.ts)}</time>${c.by === me ? `<button type="button" class="icon-btn xs" data-del-cm="${c.id}" aria-label="Apagar">${icon('trash')}</button>` : ''}</header>
      <div class="rich">${rich(c.text)}</div></div>`).join('') || `<p class="dim small">Sem comentários.</p>`;
    if (id) {
      const files = state.data.files.filter(f => f.projectId === id).sort((a, b) => b.ts - a.ts);
      $('#pm-files', el).innerHTML = files.map(f => `<div class="fm-row" data-fid="${f.id}">
        <span class="fk">${icon(kindIcon(fileKind(f)))}</span><button type="button" class="linkish" data-pv>${esc(f.name)}</button>
        <small class="dim">${fmtBytes(f.size)} · ${esc(partner(f.by).name)}</small>
        <button type="button" class="icon-btn xs" data-dl aria-label="Download">${icon('download')}</button></div>`).join('') || `<p class="dim small">Nenhum anexo.</p>`;
    }
  }
  renderSide();
  const off = on(col => { if (col === 'projects' || col === 'files') renderSide(); });
  m.onClose = off;

  $('#pm-cl-form', el).addEventListener('submit', e => {
    e.preventDefault(); const inp = e.target.querySelector('input'); const text = inp.value.trim(); if (!text) return;
    inp.value = ''; commit('checklist', a => a.push({ id: Math.random().toString(36).slice(2, 9), text, done: false })); Sound.play('click');
  });
  $('#pm-cl', el).addEventListener('change', e => {
    const li = e.target.closest('li[data-cid]'); if (!li) return;
    commit('checklist', a => { const it = a.find(x => x.id === li.dataset.cid); if (it) it.done = e.target.checked; }); Sound.play(e.target.checked ? 'ok' : 'click');
  });
  $('#pm-cl', el).addEventListener('click', e => {
    if (!e.target.closest('[data-del-cl]')) return;
    const li = e.target.closest('li[data-cid]'); commit('checklist', a => { const i = a.findIndex(x => x.id === li.dataset.cid); if (i > -1) a.splice(i, 1); });
  });
  const cmForm = $('#pm-cm-form', el);
  const sendComment = () => {
    const ta = cmForm.querySelector('textarea'); const text = ta.value.trim(); if (!text) return;
    ta.value = ''; commit('comments', a => a.push({ id: Math.random().toString(36).slice(2, 9), by: me, text, ts: Date.now() })); Sound.play('send');
    if (id) postSystem(`${state.me.name} comentou em “${d.name}”`, { kind: 'comment', projectId: id });
  };
  cmForm.addEventListener('submit', e => { e.preventDefault(); sendComment(); });
  cmForm.querySelector('textarea').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendComment(); } });
  $('#pm-comments', el).addEventListener('click', e => {
    const b = e.target.closest('[data-del-cm]'); if (b) commit('comments', a => { const i = a.findIndex(x => x.id === b.dataset.delCm); if (i > -1) a.splice(i, 1); });
  });

  if (id) {
    const drop = $('#pm-drop', el), input = drop.querySelector('input');
    input.addEventListener('change', () => { uploadFiles(input.files, { projectId: id }); input.value = ''; });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); e._handled = true; drop.classList.remove('over'); uploadFiles(e.dataTransfer.files, { projectId: id }); });
    $('#pm-files', el).addEventListener('click', e => {
      const row = e.target.closest('[data-fid]'); if (!row) return;
      if (e.target.closest('[data-pv]')) previewFile(row.dataset.fid);
      if (e.target.closest('[data-dl]')) downloadFile(row.dataset.fid);
    });
  }

  el.querySelector('[data-act=save]').onclick = async () => {
    const val = n => el.querySelector(`[name=${n}]`).value;
    const data = {
      name: val('name').trim(), clientId: val('clientId'), column: val('column'), description: val('description'),
      stack: tags.get(), priority: segVal(el, 'priority') || 'media', owner: segVal(el, 'owner') || me,
      deadline: val('deadline'), value: Number(val('value')) || 0, updatedAt: Date.now(), updatedBy: me
    };
    if (!data.name) { toast('Informe o nome do projeto', 'err'); Sound.play('err'); el.querySelector('[name=name]').focus(); return; }
    try {
      if (id) {
        const prev = live();
        const moved = prev && prev.column !== data.column;
        if (moved) { data.deliveredAt = data.column === 'done' ? Date.now() : null; data.order = -1; }
        await state.api.update('projects', id, data);
        if (moved) { Sound.play(data.column === 'done' ? 'success' : 'move'); postSystem(`${state.me.name} moveu “${data.name}” de ${colName(prev.column)} → ${colName(data.column)}`, { kind: 'move', projectId: id }); }
        else Sound.play('ok');
        toast('Projeto atualizado', 'ok');
      } else {
        const min = Math.min(0, ...state.data.projects.filter(p => p.column === data.column).map(p => p.order ?? 0));
        Object.assign(data, { checklist: d.checklist, comments: d.comments, createdAt: Date.now(), createdBy: me, order: min - 1, deliveredAt: data.column === 'done' ? Date.now() : null });
        const nid = await state.api.add('projects', data);
        Sound.play('success');
        postSystem(`${state.me.name} criou o projeto “${data.name}” em ${colName(data.column)}`, { kind: 'create', projectId: nid });
        toast('Projeto criado', 'ok');
      }
      m.close();
    } catch (e) { toast('Erro ao salvar: ' + e.message, 'err'); Sound.play('err'); }
  };

  el.querySelector('[data-act=del]')?.addEventListener('click', async () => {
    if (!(await confirmDlg(`Excluir o projeto “${d.name}”? Os anexos continuam no Cofre P2P.`, 'Excluir projeto'))) return;
    await state.api.remove('projects', id);
    state.data.files.filter(f => f.projectId === id).forEach(f => state.api.update('files', f.id, { projectId: null }));
    postSystem(`${state.me.name} excluiu o projeto “${d.name}”`, { kind: 'delete' });
    toast('Projeto excluído', 'ok'); m.close();
  });
  return m;
}
