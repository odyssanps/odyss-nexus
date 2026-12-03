/* MÓDULO 4 — Laboratório de Ideias (R&D Incubator) */
import { state, $, esc, icon, modal, confirmDlg, toast, Sound, avatar, ideaStatus, IDEA_STATUS, segBtns, segVal, fmtRel, partner, lastEdit } from '../core.js';
import { PARTNERS } from '../config.js';
import { postSystem } from '../comms.js';
import { burst } from '../fx.js';
import { openProject } from './kanban.js';

export const deps = ['ideas'];
let root, filter = 'all';
const MONET = ['Assinatura SaaS (MRR)', 'Setup + mensalidade', 'Pay-per-use / transação', 'Freemium + premium', 'Licença perpétua', 'Marketplace / comissão', 'Economia interna (redução de custo)', 'Ainda indefinido'];
const CATS = ['Produto SaaS', 'Automação', 'Melhoria interna', 'Integração / API', 'IA / Dados'];
export const score = i => Math.round((i.impact || 3) * 20 * (6 - (i.effort || 3)) / 5);
const meter = (n, cls) => `<span class="meter ${cls}">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= n ? 'on' : ''}"></i>`).join('')}</span>`;

export function mount(el) {
  root = el;
  el.innerHTML = `
  <div class="lab-hero glass">
    <div><small class="eyebrow">R&D INCUBATOR</small><h2>Laboratório de Ideias</h2>
    <p class="dim">Registre insights de SaaS, automações e melhorias. Quando os dois sócios aprovam, a ideia pode ser promovida a projeto no Kanban com um clique.</p></div>
    <button class="btn btn-primary" id="lab-new">${icon('plus')} Nova Ideia <kbd>N</kbd></button>
  </div>
  <div class="toolbar"><div class="seg" id="lab-filter"></div><span class="grow"></span><span class="dim small">Viabilidade = impacto × (6 − esforço)</span></div>
  <div class="ideas-grid" id="lab-grid"></div>`;
  $('#lab-new', el).onclick = () => openIdea(null);
  $('#lab-filter', el).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { filter = b.dataset.v; refresh(); } });
  $('#lab-grid', el).addEventListener('click', async e => {
    const card = e.target.closest('[data-iid]'); if (!card) return;
    const idea = state.data.ideas.find(i => i.id === card.dataset.iid); if (!idea) return;
    const v = e.target.closest('[data-vote]'); if (v) return vote(idea, v.dataset.vote);
    if (e.target.closest('[data-promote]')) return promote(idea, e.target.closest('[data-promote]'));
    const op = e.target.closest('[data-open-project]'); if (op) return openProject(op.dataset.openProject);
    if (e.target.closest('[data-edit]') || !e.target.closest('button')) openIdea(idea.id);
  });
}
export function unmount() { root = null; }
export const onNew = () => openIdea(null);

export function refresh() {
  if (!root) return;
  const all = state.data.ideas;
  const count = s => all.filter(i => ideaStatus(i) === s).length;
  $('#lab-filter', root).innerHTML = segBtns([['all', `Todas (${all.length})`], ...Object.entries(IDEA_STATUS).map(([k, v]) => [k, `${v.label} (${count(k)})`])], filter);
  const list = all.filter(i => filter === 'all' || ideaStatus(i) === filter)
    .sort((a, b) => (a.promoted - b.promoted) || score(b) - score(a));
  $('#lab-grid', root).innerHTML = list.map(cardHTML).join('') ||
    `<div class="empty glass">${icon('lab', 48)}<p>Nenhuma ideia ${filter === 'all' ? 'incubada ainda' : 'neste status'}.</p><button class="btn btn-primary" onclick="document.getElementById('lab-new').click()">${icon('plus')} Registrar primeira ideia</button></div>`;
}

function cardHTML(i) {
  const st = ideaStatus(i), S = IDEA_STATUS[st];
  const my = i.votes?.[state.me.id];
  return `<article class="idea glass" data-iid="${i.id}" style="--st:${S.color}">
    <header><span class="cat">${esc(i.category || 'Ideia')}</span><span class="badge" style="--c:${S.color}">${S.label}</span></header>
    <h3>${esc(i.title)}</h3>
    <p class="problem"><b>Problema:</b> ${esc(i.problem || '—')}</p>
    <div class="idea-meta">${icon('coin')} ${esc(i.monetization || 'Monetização indefinida')}</div>
    <div class="meters">
      <div><small>Impacto</small>${meter(i.impact || 3, 'm-green')}</div>
      <div><small>Esforço</small>${meter(i.effort || 3, 'm-purple')}</div>
      <div class="score"><b>${score(i)}</b><small>VIABILIDADE</small></div>
    </div>
    <div class="votes">${Object.values(PARTNERS).map(p => { const v = i.votes?.[p.id]; return `<span class="vote v-${v || 'none'}">${avatar(p.id, 'xs')} ${v === 'approve' ? 'aprovou' : v === 'reject' ? 'rejeitou' : 'pendente'}</span>`; }).join('')}</div>
    ${lastEdit(i)}
    <footer>
      ${!i.promoted ? `<button class="btn sm ${my === 'approve' ? 'btn-success' : 'btn-ghost'}" data-vote="approve">${icon('check')} Aprovar</button>
      <button class="btn sm ${my === 'reject' ? 'btn-danger' : 'btn-ghost'}" data-vote="reject">${icon('close')} Rejeitar</button>` : ''}
      <span class="grow"></span>
      ${st === 'aprovada' ? `<button class="btn btn-primary sm glow" data-promote>${icon('rocket')} Promover para Projeto</button>` : ''}
      ${i.promoted ? `<button class="btn btn-ghost sm" data-open-project="${i.projectId}">Ver projeto →</button>` : ''}
      <button class="icon-btn" data-edit title="Editar">${icon('edit')}</button>
    </footer>
  </article>`;
}

async function vote(i, v) {
  const votes = { ...(i.votes || {}) };
  votes[state.me.id] = votes[state.me.id] === v ? null : v;
  await state.api.update('ideas', i.id, { votes, updatedAt: Date.now() });
  Sound.play(v === 'approve' ? 'ok' : 'click');
  if (votes[state.me.id]) postSystem(`${state.me.name} ${v === 'approve' ? 'aprovou' : 'rejeitou'} a ideia “${i.title}”`, { kind: 'idea' });
  if (ideaStatus({ ...i, votes }) === 'aprovada') toast('Aprovada pelos dois sócios — pronta para virar projeto.', 'ok', 'IDEIA APROVADA');
}

async function promote(i, btn) {
  const cat = i.category || 'Ideia';
  const description = [
    `Origem: Laboratório de Ideias (${cat})`, '',
    `PROBLEMA\n${i.problem || '—'}`, '',
    `SOLUÇÃO PROPOSTA\n${i.solution || '—'}`, '',
    `MONETIZAÇÃO: ${i.monetization || '—'}`,
    `IMPACTO ${i.impact}/5 · ESFORÇO ${i.effort}/5 · VIABILIDADE ${score(i)}`
  ].join('\n');
  const min = Math.min(0, ...state.data.projects.filter(p => p.column === 'backlog').map(p => p.order ?? 0));
  const pid = await state.api.add('projects', {
    name: i.title, clientId: '', description, stack: ['R&D'], column: 'backlog', order: min - 1,
    priority: (i.impact || 3) >= 4 ? 'alta' : (i.impact || 3) === 3 ? 'media' : 'baixa',
    owner: state.me.id, checklist: [{ id: 'v1', text: 'Validar problema com 3 clientes potenciais', done: false }, { id: 'v2', text: 'Definir MVP e escopo', done: false }],
    comments: [], deadline: '', value: 0, createdAt: Date.now(), createdBy: state.me.id, updatedAt: Date.now(), updatedBy: state.me.id, ideaId: i.id
  });
  await state.api.update('ideas', i.id, { promoted: true, projectId: pid, promotedAt: Date.now() });
  const r = btn.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, ['#bc13fe', '#00f3ff', '#00ff9d']);
  Sound.play('success');
  postSystem(`${state.me.name} promoveu a ideia “${i.title}” para o Backlog`, { kind: 'idea', projectId: pid });
  toast('Card criado em “Entrando / Backlog”.', 'ok', 'IDEIA PROMOVIDA');
}

export function openIdea(id) {
  const i0 = id ? state.data.ideas.find(i => i.id === id) : null;
  const d = i0 ? { ...i0 } : { title: '', problem: '', solution: '', monetization: MONET[0], category: CATS[0], impact: 3, effort: 3 };
  const m = modal({
    title: id ? `<span class="dim">IDEIA //</span> ${esc(d.title)}` : `${icon('lab')} Nova Ideia`,
    body: `<div class="form-grid">
      <label class="field span-2"><span>Título</span><input name="title" value="${esc(d.title)}" placeholder="Ex: SaaS de agendamento para clínicas"></label>
      <label class="field"><span>Categoria</span><select name="category">${CATS.map(c => `<option ${c === d.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="field"><span>Modelo de monetização</span><select name="monetization">${MONET.map(c => `<option ${c === d.monetization ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="field span-2"><span>Problema que resolve</span><textarea name="problem" rows="3" placeholder="Quem sofre com isso, e quanto custa hoje?">${esc(d.problem)}</textarea></label>
      <label class="field span-2"><span>Solução / visão do produto</span><textarea name="solution" rows="4" placeholder="Como resolvemos, diferencial, primeira versão…">${esc(d.solution || '')}</textarea></label>
      <div class="field"><span>Nível de impacto</span><div class="seg" data-seg="impact">${segBtns([1, 2, 3, 4, 5].map(n => [String(n), String(n)]), String(d.impact))}</div></div>
      <div class="field"><span>Esforço estimado</span><div class="seg" data-seg="effort">${segBtns([1, 2, 3, 4, 5].map(n => [String(n), String(n)]), String(d.effort))}</div></div>
      ${i0 ? `<p class="dim small span-2">Criada ${fmtRel(i0.createdAt)} por ${esc(partner(i0.createdBy).name)} · status: ${IDEA_STATUS[ideaStatus(i0)].label}</p>` : ''}
    </div>`,
    footer: `${id ? `<button class="btn btn-danger" data-del>${icon('trash')} Excluir</button>` : ''}<span class="grow"></span><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-primary" data-save>${icon('check')} ${id ? 'Salvar' : 'Incubar ideia'}</button>`
  });
  const el = m.el, val = n => el.querySelector(`[name=${n}]`).value;
  el.querySelector('[data-save]').onclick = async () => {
    const data = { title: val('title').trim(), category: val('category'), monetization: val('monetization'), problem: val('problem').trim(), solution: val('solution').trim(), impact: +segVal(el, 'impact') || 3, effort: +segVal(el, 'effort') || 3, updatedAt: Date.now() };
    if (!data.title) { toast('Dê um título para a ideia', 'err'); return; }
    if (id) await state.api.update('ideas', id, data);
    else {
      await state.api.add('ideas', { ...data, votes: { [state.me.id]: 'approve' }, promoted: false, createdAt: Date.now(), createdBy: state.me.id });
      postSystem(`${state.me.name} incubou uma nova ideia: “${data.title}”`, { kind: 'idea' });
    }
    Sound.play('ok'); toast(id ? 'Ideia atualizada' : 'Ideia incubada (seu voto: aprovar)', 'ok'); m.close();
  };
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDlg(`Excluir a ideia “${d.title}”?`, 'Excluir'))) return;
    await state.api.remove('ideas', id); toast('Ideia excluída', 'ok'); m.close();
  });
}
