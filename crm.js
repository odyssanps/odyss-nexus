/* MÓDULO 5a — CRM de Empresas, Clientes & Parceiros */
import { state, $, esc, icon, modal, confirmDlg, toast, Sound, segBtns, segVal, store, fmtMoney, colName, COLUMNS, lastEdit, fmtDateTime, partner } from '../core.js';
import { postSystem } from '../comms.js';
import { openProject } from './kanban.js';

export const deps = ['clients', 'projects', 'vault'];
export const STATUS = {
  prospect: { l: 'Prospect', c: '#7a8aa8' },
  negociacao: { l: 'Em negociação', c: '#ffb400' },
  ativo: { l: 'Contrato ativo', c: '#00ff9d' },
  pausado: { l: 'Pausado', c: '#bc13fe' },
  encerrado: { l: 'Encerrado', c: '#ff2e63' }
};
let root;
const f = { q: '', type: 'all', status: 'all', mode: store.get('crm.mode', 'table') };
const linked = id => state.data.projects.filter(p => p.clientId === id);
const badge = s => { const S = STATUS[s] || STATUS.prospect; return `<span class="badge" style="--c:${S.c}">${S.l}</span>`; };

export function mount(el) {
  root = el;
  el.innerHTML = `
  <div class="kpi-row" id="crm-kpis"></div>
  <div class="toolbar">
    <div class="search-field">${icon('search')}<input id="crm-q" placeholder="Razão social, segmento, contato, CNPJ…" value="${esc(f.q)}"></div>
    <div class="seg" id="crm-type">${segBtns([['all', 'Todos'], ['cliente', 'Clientes'], ['parceiro', 'Parceiros']], f.type)}</div>
    <select id="crm-status" class="select"><option value="all">Todo status</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v.l}</option>`).join('')}</select>
    <div class="seg icons" id="crm-mode">${segBtns([['table', '▤ Tabela'], ['cards', '▦ Cards']], f.mode)}</div>
    <span class="grow"></span>
    <button class="btn btn-primary" id="crm-new">${icon('plus')} Nova Empresa <kbd>N</kbd></button>
  </div>
  <div id="crm-list"></div>`;
  $('#crm-q', el).addEventListener('input', e => { f.q = e.target.value; refresh(); });
  $('#crm-type', el).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { f.type = b.dataset.v; refresh(); } });
  $('#crm-status', el).addEventListener('change', e => { f.status = e.target.value; refresh(); });
  $('#crm-mode', el).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { f.mode = b.dataset.v; store.set('crm.mode', f.mode); refresh(); } });
  $('#crm-new', el).onclick = () => openClient(null);
  $('#crm-list', el).addEventListener('click', e => {
    const pj = e.target.closest('[data-open-project]'); if (pj) { e.stopPropagation(); return openProject(pj.dataset.openProject); }
    const c = e.target.closest('[data-cid]'); if (c) openClient(c.dataset.cid);
  });
}
export function unmount() { root = null; }
export const onNew = () => openClient(null);

export function refresh() {
  if (!root) return;
  const C = state.data.clients;
  const ativos = C.filter(c => c.status === 'ativo');
  $('#crm-kpis', root).innerHTML = `
    <div class="stat glass"><small>Empresas</small><b>${C.length}</b><em>${C.filter(c => c.type === 'parceiro').length} parceiros</em></div>
    <div class="stat glass" style="--c:#00ff9d"><small>Contratos ativos</small><b>${ativos.length}</b></div>
    <div class="stat glass" style="--c:#00f3ff"><small>Receita recorrente (MRR)</small><b>${fmtMoney(ativos.reduce((s, c) => s + (Number(c.mrr) || 0), 0))}</b></div>
    <div class="stat glass" style="--c:#ffb400"><small>Em negociação</small><b>${C.filter(c => c.status === 'negociacao').length}</b></div>`;
  const q = f.q.trim().toLowerCase();
  const list = C.filter(c => (f.type === 'all' || (c.type || 'cliente') === f.type) && (f.status === 'all' || c.status === f.status) &&
    (!q || [c.razao, c.fantasia, c.segmento, c.contato, c.email, c.cnpj].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (a.razao || '').localeCompare(b.razao || ''));
  const box = $('#crm-list', root);
  if (!list.length) { box.innerHTML = `<div class="empty glass">${icon('crm', 48)}<p>Nenhuma empresa ${C.length ? 'com esse filtro' : 'cadastrada ainda'}.</p><button class="btn btn-primary" data-new-client>${icon('plus')} Cadastrar empresa</button></div>`; box.querySelector('[data-new-client]').onclick = () => openClient(null); return; }
  const projChips = c => { const L = linked(c.id); return L.length ? L.slice(0, 3).map(p => `<button class="tag linkish" data-open-project="${p.id}" title="${esc(colName(p.column))}">${esc(p.name)}</button>`).join('') + (L.length > 3 ? `<span class="tag more">+${L.length - 3}</span>` : '') : '<span class="dim">—</span>'; };
  if (f.mode === 'table') {
    box.innerHTML = `<div class="glass table-wrap"><table class="tbl"><thead><tr><th>Razão social</th><th>Segmento</th><th>Contato principal</th><th>Status do contrato</th><th>Projetos vinculados</th><th>Última modificação</th></tr></thead><tbody>
    ${list.map(c => `<tr data-cid="${c.id}"><td><div class="fname"><span class="fk ${c.type === 'parceiro' ? 'k-doc' : 'k-code'}">${icon(c.type === 'parceiro' ? 'link' : 'crm')}</span><div><b>${esc(c.razao)}</b><small class="dim">${esc(c.fantasia || c.cnpj || (c.type === 'parceiro' ? 'Parceiro' : 'Cliente'))}</small></div></div></td>
      <td>${esc(c.segmento || '—')}</td><td><div>${esc(c.contato || '—')}</div><small class="dim">${esc(c.email || c.telefone || '')}</small></td><td>${badge(c.status)}</td><td><div class="tags">${projChips(c)}</div></td><td>${lastEdit(c)}</td></tr>`).join('')}
    </tbody></table></div>`;
  } else {
    box.innerHTML = `<div class="client-grid">${list.map(c => `<article class="client-card glass" data-cid="${c.id}" style="--c:${(STATUS[c.status] || STATUS.prospect).c}">
      <header><span class="fk">${icon(c.type === 'parceiro' ? 'link' : 'crm')}</span>${badge(c.status)}</header>
      <h3>${esc(c.razao)}</h3><p class="dim">${esc(c.segmento || 'Segmento não informado')}</p>
      <dl><dt>Contato</dt><dd>${esc(c.contato || '—')}</dd><dt>E-mail</dt><dd>${esc(c.email || '—')}</dd><dt>MRR</dt><dd class="mono">${c.mrr ? fmtMoney(c.mrr) : '—'}</dd></dl>
      <div class="tags">${projChips(c)}</div>${lastEdit(c)}</article>`).join('')}</div>`;
  }
}

export function openClient(id) {
  const c0 = id ? state.data.clients.find(c => c.id === id) : null;
  const d = c0 ? { ...c0 } : { razao: '', fantasia: '', cnpj: '', type: 'cliente', segmento: '', status: 'prospect', contato: '', email: '', telefone: '', site: '', mrr: '', notes: '' };
  const L = id ? linked(id) : [];
  const creds = id ? state.data.vault.filter(v => L.some(p => p.id === v.projectId)).length : 0;
  const m = modal({
    title: id ? `<span class="dim">EMPRESA //</span> ${esc(d.razao)}` : `${icon('crm')} Nova Empresa`, wide: true,
    body: `<div class="form-grid">
      <label class="field span-2"><span>Razão social</span><input name="razao" value="${esc(d.razao)}" placeholder="Empresa Exemplo Ltda"></label>
      <label class="field"><span>Nome fantasia</span><input name="fantasia" value="${esc(d.fantasia)}"></label>
      <label class="field"><span>CNPJ</span><input name="cnpj" value="${esc(d.cnpj)}" placeholder="00.000.000/0001-00"></label>
      <div class="field"><span>Tipo</span><div class="seg" data-seg="type">${segBtns([['cliente', 'Cliente'], ['parceiro', 'Parceiro']], d.type || 'cliente')}</div></div>
      <label class="field"><span>Segmento</span><input name="segmento" value="${esc(d.segmento)}" placeholder="Saúde, Varejo, Fintech…"></label>
      <label class="field"><span>Status do contrato</span><select name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === d.status ? 'selected' : ''}>${v.l}</option>`).join('')}</select></label>
      <label class="field"><span>Mensalidade / MRR (R$)</span><input name="mrr" type="number" min="0" step="50" value="${esc(d.mrr)}"></label>
      <label class="field"><span>Contato principal</span><input name="contato" value="${esc(d.contato)}"></label>
      <label class="field"><span>E-mail</span><input name="email" type="email" value="${esc(d.email)}"></label>
      <label class="field"><span>Telefone / WhatsApp</span><input name="telefone" value="${esc(d.telefone)}"></label>
      <label class="field"><span>Site</span><input name="site" value="${esc(d.site)}" placeholder="https://"></label>
      <label class="field span-2"><span>Observações</span><textarea name="notes" rows="3">${esc(d.notes)}</textarea></label>
    </div>
    ${c0 ? `<p class="dim small">Cadastrada por ${esc(partner(c0.createdBy).name)} em ${fmtDateTime(c0.createdAt)} · última modificação: <b>${esc(partner(c0.updatedBy || c0.createdBy).name)}</b> em ${fmtDateTime(c0.updatedAt || c0.createdAt)}</p>` : ''}
    ${id ? `<section class="pm-sec"><h5>${icon('kanban')} Projetos vinculados (${L.length}) · ${creds} credencial(is) no cofre</h5>
      <div class="linked">${L.map(p => `<button class="linked-proj" data-open-project="${p.id}" style="--c:${COLUMNS.find(c => c.id === p.column)?.color}"><b>${esc(p.name)}</b><small>${esc(colName(p.column))}</small></button>`).join('') || '<p class="dim small">Nenhum projeto vinculado.</p>'}</div>
      <button class="btn btn-ghost sm" data-new-proj>${icon('plus')} Novo projeto para esta empresa</button></section>` : ''}`,
    footer: `${id ? `<button class="btn btn-danger" data-del>${icon('trash')} Excluir</button>` : ''}<span class="grow"></span><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-primary" data-save>${icon('check')} ${id ? 'Salvar' : 'Cadastrar'}</button>`
  });
  const el = m.el, val = n => el.querySelector(`[name=${n}]`).value.trim();
  el.addEventListener('click', e => {
    const pj = e.target.closest('[data-open-project]'); if (pj) { m.close(); openProject(pj.dataset.openProject); }
    if (e.target.closest('[data-new-proj]')) { m.close(); openProject(null, { clientId: id }); }
  });
  el.querySelector('[data-save]').onclick = async () => {
    const data = { razao: val('razao'), fantasia: val('fantasia'), cnpj: val('cnpj'), type: segVal(el, 'type') || 'cliente', segmento: val('segmento'), status: val('status'), mrr: Number(val('mrr')) || 0, contato: val('contato'), email: val('email'), telefone: val('telefone'), site: val('site'), notes: val('notes'), updatedAt: Date.now(), updatedBy: state.me.id };
    if (!data.razao) { toast('Informe a razão social', 'err'); return; }
    if (id) await state.api.update('clients', id, data);
    else { await state.api.add('clients', { ...data, createdAt: Date.now(), createdBy: state.me.id }); postSystem(`${state.me.name} cadastrou a empresa ${data.razao}`, { kind: 'client' }); }
    Sound.play('ok'); toast(id ? 'Empresa atualizada' : 'Empresa cadastrada', 'ok'); m.close();
  };
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDlg(`Excluir ${d.razao}? Os projetos vinculados ficarão sem cliente.`, 'Excluir'))) return;
    await state.api.remove('clients', id);
    L.forEach(p => state.api.update('projects', p.id, { clientId: '' }));
    toast('Empresa excluída', 'ok'); m.close();
  });
}
