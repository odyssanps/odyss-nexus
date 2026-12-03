/* MÓDULO 5b — Cofre de Acessos por Projeto (criptografado no navegador) */
import { state, $, esc, icon, modal, confirmDlg, toast, Sound, copyText, projectName, clientName, fmtRel, partner, codeBlock, lastEdit, fmtDateTime } from '../core.js';
import { VAULT_AUTOLOCK_MIN } from '../config.js';
import { deriveKey, encrypt, decrypt, newSalt, strongPassword } from '../crypto.js';
import { postSystem } from '../comms.js';

export const deps = ['vault', 'projects', 'meta'];
const ENVS = ['Produção', 'Homologação', 'Desenvolvimento', 'Repositório Git', 'Servidor / SSH', 'Banco de Dados', 'Painel / Admin', 'API / Integração', 'Outro'];
const ENV_COLOR = { 'Produção': '#ff2e63', 'Homologação': '#ffb400', 'Desenvolvimento': '#00f3ff', 'Repositório Git': '#bc13fe', 'Servidor / SSH': '#00ff9d', 'Banco de Dados': '#4d7cff' };
let key = null, root = null, lockMode = '', lockAt = 0, ticker = null, q = '', proj = 'all';
const cache = new Map(); const revealed = new Set();
const meta = () => state.data.meta.find(m => m.id === 'vault');

const bump = () => { lockAt = Date.now() + VAULT_AUTOLOCK_MIN * 60000; };
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { if (key) bump(); }, { passive: true }));
setInterval(() => { if (key && Date.now() > lockAt) lock(true); }, 5000);

function lock(auto = false) {
  key = null; cache.clear(); revealed.clear();
  if (auto) toast('Cofre travado por inatividade', 'info', 'SEGURANÇA');
  if (root) draw();
}

export function mount(el) { root = el; draw(); clearInterval(ticker); ticker = setInterval(tick, 1000); }
export function unmount() { root = null; clearInterval(ticker); }
export const onNew = () => key ? openCred(null) : $('#vault-form input')?.focus();
function tick() { const t = $('#vault-timer'); if (t && key) { const s = Math.max(0, Math.round((lockAt - Date.now()) / 1000)); t.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; } }

function draw() { if (!root) return; key ? drawOpen() : drawLocked(); }

export async function refresh() {
  if (!root) return;
  if (!key) { const mode = meta() ? 'unlock' : 'setup'; if (mode !== lockMode) drawLocked(); return; }
  await decryptAll(); renderList();
}

function drawLocked() {
  const setup = !meta(); lockMode = setup ? 'setup' : 'unlock';
  root.innerHTML = `<div class="vault-lock glass">
    <div class="vault-ring"><i></i><i></i>${icon('vault', 54)}</div>
    <small class="eyebrow">AES-256-GCM · PBKDF2 · ZERO-KNOWLEDGE</small>
    <h2>${setup ? 'Inicializar Cofre de Acessos' : 'Cofre Criptografado'}</h2>
    <p class="dim">${setup
      ? 'Defina uma frase-mestra compartilhada entre os dois sócios. Ela nunca sai deste dispositivo: URLs, usuários, senhas e variáveis de ambiente são cifrados no navegador antes de ir para o banco. Se a frase for perdida, os dados não podem ser recuperados.'
      : 'Digite a frase-mestra para descriptografar as credenciais localmente. O cofre trava sozinho após ' + VAULT_AUTOLOCK_MIN + ' minutos sem uso.'}</p>
    <form id="vault-form" autocomplete="off">
      <input type="password" name="p1" placeholder="Frase-mestra" autocomplete="off" required>
      ${setup ? '<input type="password" name="p2" placeholder="Confirmar frase-mestra" autocomplete="off" required>' : ''}
      <button class="btn btn-primary block">${icon(setup ? 'key' : 'unlock')} ${setup ? 'Criar cofre' : 'Desbloquear'}</button>
    </form></div>`;
  const form = $('#vault-form', root);
  setTimeout(() => form.p1.focus(), 50);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button'); btn.disabled = true; btn.classList.add('loading');
    try {
      const p1 = form.p1.value;
      if (setup) {
        if (p1.length < 10) throw new Error('Use pelo menos 10 caracteres.');
        if (p1 !== form.p2.value) throw new Error('As frases não conferem.');
        const salt = newSalt(); const k = await deriveKey(p1, salt);
        await state.api.set('meta', 'vault', { salt, verifier: await encrypt(k, { ok: 'ODYSS-VAULT' }), createdBy: state.me.id, createdAt: Date.now() });
        key = k; postSystem(`${state.me.name} inicializou o Cofre de Acessos`, { kind: 'vault' });
      } else {
        const mt = meta(); const k = await deriveKey(p1, mt.salt);
        try { await decrypt(k, mt.verifier); } catch { throw new Error('Frase-mestra incorreta.'); }
        key = k;
      }
      bump(); Sound.play('success'); draw(); refresh();
    } catch (err) {
      Sound.play('err'); toast(err.message, 'err');
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      btn.disabled = false; btn.classList.remove('loading');
    }
  });
}

function drawOpen() {
  root.innerHTML = `
  <div class="toolbar">
    <div class="search-field">${icon('search')}<input id="v-q" placeholder="Buscar credencial, URL, projeto…" value="${esc(q)}"></div>
    <select id="v-proj" class="select"></select>
    <span class="grow"></span>
    <span class="lock-timer" title="Trava automática">${icon('lock')} <span id="vault-timer">--:--</span></span>
    <button class="btn btn-ghost" id="v-lock">${icon('lock')} Travar</button>
    <button class="btn btn-primary" id="v-new">${icon('plus')} Nova Credencial <kbd>N</kbd></button>
  </div>
  <div id="v-list" class="vault-groups"></div>`;
  $('#v-q', root).addEventListener('input', e => { q = e.target.value; renderList(); });
  $('#v-proj', root).addEventListener('change', e => { proj = e.target.value; renderList(); });
  $('#v-lock', root).onclick = () => { lock(); Sound.play('click'); };
  $('#v-new', root).onclick = () => openCred(null);
  $('#v-list', root).addEventListener('click', e => {
    const row = e.target.closest('[data-vid]'); if (!row) return;
    const id = row.dataset.vid, s = cache.get(id)?.data || {};
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'reveal') { revealed.has(id) ? revealed.delete(id) : revealed.add(id); renderList(); }
    else if (a === 'copy-secret') copyText(s.secret || '', 'Senha copiada');
    else if (a === 'copy-user') copyText(s.user || '', 'Usuário copiado');
    else if (a === 'env') showEnv(id);
    else if (a === 'edit') openCred(id);
  });
  tick();
}

async function decryptAll() {
  for (const e of state.data.vault) {
    const stamp = `${e.updatedAt}`;
    if (cache.get(e.id)?.stamp === stamp) continue;
    try { cache.set(e.id, { stamp, data: await decrypt(key, e.cipher) }); }
    catch { cache.set(e.id, { stamp, data: null }); }
  }
}

function renderList() {
  const list = $('#v-list', root); if (!list) return;
  const sel = $('#v-proj', root);
  const projIds = [...new Set(state.data.vault.map(v => v.projectId || ''))];
  sel.innerHTML = `<option value="all">Todos os projetos</option>` + projIds.map(id => `<option value="${id}" ${proj === id ? 'selected' : ''}>${esc(id ? projectName(id) || 'Projeto removido' : 'Geral / sem projeto')}</option>`).join('');
  const term = q.trim().toLowerCase();
  const items = state.data.vault.filter(v => (proj === 'all' || (v.projectId || '') === proj) &&
    (!term || [v.label, v.url, v.env, projectName(v.projectId), cache.get(v.id)?.data?.user].join(' ').toLowerCase().includes(term)));
  if (!items.length) { list.innerHTML = `<div class="empty glass">${icon('key', 48)}<p>${state.data.vault.length ? 'Nada encontrado.' : 'Cofre vazio. Guarde aqui URLs de homologação/produção, repositórios, servidores e .env de cada cliente.'}</p></div>`; return; }
  const groups = {};
  items.forEach(v => (groups[v.projectId || ''] ||= []).push(v));
  list.innerHTML = Object.entries(groups).map(([pid, arr]) => `
    <section class="vault-group glass">
      <header><h3>${icon(pid ? 'kanban' : 'grid')} ${esc(pid ? projectName(pid) || 'Projeto removido' : 'Geral / sem projeto')}</h3><small class="dim">${esc(pid ? clientName(state.data.projects.find(p => p.id === pid)?.clientId) : '')}</small><span class="count">${arr.length}</span></header>
      ${arr.sort((a, b) => ENVS.indexOf(a.env) - ENVS.indexOf(b.env)).map(credRow).join('')}
    </section>`).join('');
}

function credRow(v) {
  const s = cache.get(v.id)?.data;
  if (!s) return `<div class="cred" data-vid="${v.id}"><span class="env" style="--c:#ff2e63">ERRO</span><div class="cred-main"><b>${esc(v.label)}</b><small class="dim">Não foi possível descriptografar.</small></div><div class="cred-actions"><button class="icon-btn" data-a="edit">${icon('edit')}</button></div></div>`;
  const show = revealed.has(v.id);
  return `<div class="cred" data-vid="${v.id}">
    <span class="env" style="--c:${ENV_COLOR[v.env] || '#7a8aa8'}">${esc(v.env)}</span>
    <div class="cred-main"><b>${esc(v.label)}</b>${v.url ? `<a href="${esc(/^https?:\/\//.test(v.url) ? v.url : 'https://' + v.url)}" target="_blank" rel="noopener">${esc(v.url)}</a>` : '<small class="dim">sem URL</small>'}${lastEdit(v)}</div>
    <div class="cred-field"><small>Usuário</small><div><code>${esc(s.user || '—')}</code>${s.user ? `<button class="icon-btn xs" data-a="copy-user" title="Copiar">${icon('copy')}</button>` : ''}</div></div>
    <div class="cred-field"><small>Senha / token</small><div><code class="${show ? '' : 'masked'}">${s.secret ? (show ? esc(s.secret) : '••••••••••••') : '—'}</code>${s.secret ? `<button class="icon-btn xs" data-a="reveal" title="Mostrar">${icon(show ? 'eyeoff' : 'eye')}</button><button class="icon-btn xs" data-a="copy-secret" title="Copiar">${icon('copy')}</button>` : ''}</div></div>
    <div class="cred-actions">${s.envVars ? `<button class="btn btn-ghost sm" data-a="env">${icon('code')} .env</button>` : ''}<button class="icon-btn" data-a="edit" title="Editar">${icon('edit')}</button></div>
  </div>`;
}

function showEnv(id) {
  const v = state.data.vault.find(x => x.id === id), s = cache.get(id)?.data;
  if (!v || !s) return;
  modal({ title: `${icon('code')} ${esc(v.label)} · variáveis de ambiente`, wide: true, body: codeBlock(s.envVars, 'bash') + (s.notes ? `<p class="dim">${esc(s.notes)}</p>` : '') });
}

function openCred(id) {
  if (!key) return;
  const v0 = id ? state.data.vault.find(x => x.id === id) : null;
  const s0 = (id && cache.get(id)?.data) || {};
  const projects = [...state.data.projects].sort((a, b) => a.name.localeCompare(b.name));
  const m = modal({
    title: id ? `<span class="dim">ACESSO //</span> ${esc(v0.label)}` : `${icon('key')} Nova Credencial`, wide: true,
    body: `<div class="form-grid">
      <label class="field"><span>Projeto</span><select name="projectId"><option value="">— Geral / sem projeto —</option>${projects.map(p => `<option value="${p.id}" ${p.id === (v0?.projectId || (proj !== 'all' ? proj : '')) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Ambiente / tipo</span><select name="env">${ENVS.map(e => `<option ${e === (v0?.env || 'Produção') ? 'selected' : ''}>${e}</option>`).join('')}</select></label>
      <label class="field span-2"><span>Identificação</span><input name="label" value="${esc(v0?.label || '')}" placeholder="Ex: Painel AWS, GitHub org, VPS principal"></label>
      <label class="field span-2"><span>URL / host</span><input name="url" value="${esc(v0?.url || '')}" placeholder="https://homolog.cliente.com.br · git@github.com:org/repo.git · 10.0.0.12:22"></label>
      <label class="field"><span>Usuário</span><input name="user" value="${esc(s0.user || '')}" autocomplete="off"></label>
      <label class="field"><span>Senha / token</span><div class="pw-row"><input name="secret" type="password" value="${esc(s0.secret || '')}" autocomplete="new-password"><button type="button" class="icon-btn" data-toggle title="Mostrar">${icon('eye')}</button><button type="button" class="icon-btn" data-gen title="Gerar senha forte">${icon('dice')}</button></div></label>
      <label class="field span-2"><span>Variáveis de ambiente (.env)</span><textarea name="envVars" rows="7" class="mono" placeholder="DATABASE_URL=postgres://…&#10;API_KEY=…">${esc(s0.envVars || '')}</textarea></label>
      <label class="field span-2"><span>Notas</span><textarea name="notes" rows="2">${esc(s0.notes || '')}</textarea></label>
      ${v0 ? `<p class="dim small span-2">Última modificação: ${esc(partner(v0.updatedBy).name)} em ${fmtDateTime(v0.updatedAt)} · tudo exceto projeto, ambiente, identificação e URL é cifrado.</p>` : `<p class="dim small span-2">${icon('lock')} Usuário, senha, .env e notas são cifrados com AES-256-GCM antes de sair do navegador.</p>`}
    </div>`,
    footer: `${id ? `<button class="btn btn-danger" data-del>${icon('trash')} Excluir</button>` : ''}<span class="grow"></span><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-primary" data-save>${icon('lock')} Cifrar e salvar</button>`
  });
  const el = m.el, val = n => el.querySelector(`[name=${n}]`).value;
  const sec = el.querySelector('[name=secret]');
  el.querySelector('[data-toggle]').onclick = () => { sec.type = sec.type === 'password' ? 'text' : 'password'; };
  el.querySelector('[data-gen]').onclick = () => { sec.value = strongPassword(); sec.type = 'text'; Sound.play('click'); };
  el.querySelector('[data-save]').onclick = async () => {
    if (!key) { toast('Cofre travado', 'err'); return m.close(); }
    const label = val('label').trim(); if (!label) return toast('Informe a identificação', 'err');
    const cipher = await encrypt(key, { user: val('user'), secret: val('secret'), envVars: val('envVars'), notes: val('notes') });
    const data = { projectId: val('projectId') || null, env: val('env'), label, url: val('url').trim(), cipher, updatedAt: Date.now(), updatedBy: state.me.id };
    if (id) await state.api.update('vault', id, data);
    else { await state.api.add('vault', { ...data, createdAt: Date.now(), createdBy: state.me.id }); postSystem(`${state.me.name} guardou um acesso “${label}” no cofre`, { kind: 'vault' }); }
    Sound.play('ok'); toast('Credencial cifrada e salva', 'ok'); m.close();
  };
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDlg(`Excluir a credencial “${v0.label}”?`, 'Excluir'))) return;
    await state.api.remove('vault', id); toast('Credencial excluída', 'ok'); m.close();
  });
}
