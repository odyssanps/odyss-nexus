/* MÓDULO 2 — Cofre de Transferência P2P */
import {
  state, $, esc, icon, uid, toast, Sound, modal, confirmDlg, partner, avatar, fmtBytes, fmtDateTime,
  fileKind, KIND_LABEL, kindIcon, canTextPreview, langOf, hl, projectName, segBtns
} from '../core.js';
import { PARTNERS } from '../config.js';
import { postSystem } from '../comms.js';

export const deps = ['files', 'projects'];
let root;
const f = { q: '', kind: 'all', by: 'all' };
const queue = new Map();

export function mount(el) {
  root = el;
  el.innerHTML = `
  <div class="tf-top">
    <label class="dropzone glass" id="tf-drop" data-dropzone>
      <div class="dz-rings"><i></i><i></i><i></i></div>
      <div class="dz-core">${icon('upload', 40)}</div>
      <h2>ARRASTE ARQUIVOS PARA TRANSMITIR</h2>
      <p class="dim">Builds, .zip, scripts, contratos PDF, imagens, dumps de banco · ou <u>clique para escolher</u></p>
      <input type="file" id="tf-input" multiple hidden>
    </label>
    <div class="tf-stats" id="tf-stats"></div>
  </div>
  <div class="toolbar">
    <div class="search-field">${icon('search')}<input id="tf-q" placeholder="Buscar arquivo…" value="${esc(f.q)}"></div>
    <select id="tf-kind" class="select"><option value="all">Todos os tipos</option>${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <div class="seg" id="tf-by">${segBtns([['all', 'Todos'], ['s1', PARTNERS.s1.name], ['s2', PARTNERS.s2.name]], f.by)}</div>
  </div>
  <div class="glass table-wrap"><table class="tbl files-tbl">
    <thead><tr><th>Arquivo</th><th>Tamanho</th><th>Enviado por</th><th class="hide-sm">Projeto</th><th>Data / hora</th><th></th></tr></thead>
    <tbody id="tf-body"></tbody></table></div>`;
  const input = $('#tf-input', el), drop = $('#tf-drop', el);
  input.addEventListener('change', () => { uploadFiles(input.files); input.value = ''; });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); e._handled = true; drop.classList.remove('over'); uploadFiles(e.dataTransfer.files); });
  $('#tf-q', el).addEventListener('input', e => { f.q = e.target.value; refresh(); });
  $('#tf-kind', el).addEventListener('change', e => { f.kind = e.target.value; refresh(); });
  $('#tf-by', el).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { f.by = b.dataset.v; refresh(); } });
  $('#tf-body', el).addEventListener('click', async e => {
    const row = e.target.closest('tr[data-fid]'); if (!row) return;
    const id = row.dataset.fid;
    if (e.target.closest('[data-dl]')) return downloadFile(id);
    if (e.target.closest('[data-del]')) return deleteFile(id);
    previewFile(id);
  });
}
export function unmount() { root = null; }
export const onNew = () => $('#tf-input')?.click();

export function refresh() {
  if (!root) return;
  const q = f.q.trim().toLowerCase();
  const files = state.data.files
    .filter(x => (f.kind === 'all' || fileKind(x) === f.kind) && (f.by === 'all' || x.by === f.by) && (!q || x.name.toLowerCase().includes(q)))
    .sort((a, b) => b.ts - a.ts);
  $('#tf-body', root).innerHTML = files.map(x => {
    const k = fileKind(x);
    return `<tr data-fid="${x.id}">
      <td><div class="fname"><span class="fk k-${k}">${icon(kindIcon(k))}</span><div><b>${esc(x.name)}</b><small class="dim">${KIND_LABEL[k]}</small></div></div></td>
      <td class="mono">${fmtBytes(x.size)}</td>
      <td><span class="who">${avatar(x.by, 'xs')} ${esc(partner(x.by).name)}</span></td>
      <td class="hide-sm">${x.projectId ? `<span class="tag">${esc(projectName(x.projectId) || '—')}</span>` : '<span class="dim">—</span>'}</td>
      <td class="mono small">${fmtDateTime(x.ts)}</td>
      <td class="actions"><button class="icon-btn" title="Pré-visualizar">${icon('eye')}</button><button class="icon-btn" data-dl title="Download">${icon('download')}</button><button class="icon-btn danger" data-del title="Excluir">${icon('trash')}</button></td>
    </tr>`;
  }).join('') || `<tr><td colspan="6" class="empty-row">Nenhum arquivo transmitido ${q || f.kind !== 'all' ? 'com esse filtro' : 'ainda — solte algo na zona acima'}.</td></tr>`;

  const all = state.data.files;
  const by = id => all.filter(x => x.by === id);
  $('#tf-stats', root).innerHTML = `
    <div class="stat glass"><small>Arquivos</small><b>${all.length}</b></div>
    <div class="stat glass"><small>Volume total</small><b>${fmtBytes(all.reduce((s, x) => s + (x.size || 0), 0))}</b></div>
    ${Object.values(PARTNERS).map(p => `<div class="stat glass" style="--c:${p.color}"><small>${esc(p.name)} enviou</small><b>${by(p.id).length}</b><em>${fmtBytes(by(p.id).reduce((s, x) => s + (x.size || 0), 0))}</em></div>`).join('')}`;
}

/* ---------------- upload (usado por todo o app) */
function renderQueue() {
  const box = document.getElementById('uplink'); if (!box) return;
  box.hidden = !queue.size;
  box.innerHTML = `<header>${icon('upload')} UPLINK · ${queue.size} em transmissão</header>` + [...queue.values()].map(j =>
    `<div class="up-job"><span>${esc(j.name)}</span><small>${Math.round(j.p * 100)}% · ${fmtBytes(j.size)}</small><div class="progress"><span style="width:${j.p * 100}%"></span></div></div>`).join('');
}

export async function uploadFiles(list, extra = {}) {
  const files = [...(list || [])];
  if (!files.length) return;
  await Promise.all(files.map(async file => {
    const id = uid();
    const path = `transfer/${id}/${file.name}`;
    const job = { name: file.name, size: file.size, p: 0 };
    queue.set(id, job); renderQueue();
    try {
      const res = await state.api.upload(path, file, p => { job.p = p; renderQueue(); });
      await state.api.add('files', { id, name: file.name, size: file.size, type: file.type || '', path, url: res.url || '', by: state.me.id, ts: Date.now(), projectId: extra.projectId || null });
      const pn = extra.projectId ? projectName(extra.projectId) : '';
      postSystem(`${state.me.name} transmitiu ${file.name} (${fmtBytes(file.size)})${pn ? ` no projeto “${pn}”` : ''}`, { kind: 'file', fileId: id, projectId: extra.projectId || null });
      Sound.play('ok');
    } catch (e) {
      console.error(e); toast(`Falha ao enviar ${file.name}: ${e.message}`, 'err'); Sound.play('err');
    } finally { queue.delete(id); renderQueue(); }
  }));
  toast(`${files.length} arquivo(s) transmitido(s)`, 'ok', 'UPLINK CONCLUÍDO');
}

const findFile = x => typeof x === 'string' ? state.data.files.find(f => f.id === x) : x;

export async function downloadFile(x) {
  const file = findFile(x); if (!file) return;
  try {
    const url = await state.api.fileURL(file);
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove(); Sound.play('click');
  } catch (e) { toast(e.message, 'err'); }
}

async function deleteFile(id) {
  const file = findFile(id); if (!file) return;
  if (!(await confirmDlg(`Excluir “${file.name}” para os dois sócios? Esta ação não pode ser desfeita.`, 'Excluir arquivo'))) return;
  await state.api.deleteFile(file.path);
  await state.api.remove('files', file.id);
  postSystem(`${state.me.name} excluiu o arquivo ${file.name}`, { kind: 'delete' });
  toast('Arquivo excluído', 'ok');
}

export async function previewFile(x) {
  const file = findFile(x); if (!file) return toast('Arquivo não encontrado', 'err');
  const k = fileKind(file);
  const m = modal({
    title: `${icon(kindIcon(k))} ${esc(file.name)}`, wide: true, cls: 'preview',
    body: `<div class="pv-meta"><span>${KIND_LABEL[k]}</span><span>${fmtBytes(file.size)}</span><span>${avatar(file.by, 'xs')} ${esc(partner(file.by).name)}</span><span>${fmtDateTime(file.ts)}</span>${file.projectId ? `<span class="tag">${esc(projectName(file.projectId))}</span>` : ''}</div><div class="pv-stage"><div class="loader"></div></div>`,
    footer: `<span class="grow"></span><button class="btn btn-ghost" data-close>Fechar</button><button class="btn btn-primary" data-dl>${icon('download')} Download</button>`
  });
  m.el.querySelector('[data-dl]').onclick = () => downloadFile(file);
  const stage = m.el.querySelector('.pv-stage');
  try {
    const url = await state.api.fileURL(file);
    const u = esc(url);
    if (k === 'image') stage.innerHTML = `<img src="${u}" alt="${esc(file.name)}">`;
    else if (k === 'pdf') stage.innerHTML = `<iframe src="${u}" title="${esc(file.name)}"></iframe>`;
    else if (k === 'video') stage.innerHTML = `<video src="${u}" controls></video>`;
    else if (k === 'audio') stage.innerHTML = `<audio src="${u}" controls></audio>`;
    else if (canTextPreview(file)) {
      const txt = await (await fetch(url)).text();
      const LIM = 200000;
      stage.innerHTML = `<div class="codeblock big"><div class="cb-head"><span>${esc(langOf(file.name) || 'texto')}</span><button type="button" data-copy-code>copiar</button></div><pre><code class="hljs">${hl(txt.slice(0, LIM), langOf(file.name))}</code></pre></div>${txt.length > LIM ? '<p class="dim small">Pré-visualização limitada a 200 KB.</p>' : ''}`;
    } else stage.innerHTML = `<div class="pv-none">${icon(kindIcon(k), 64)}<p>Sem pré-visualização para este tipo.<br>Use o download.</p></div>`;
  } catch (e) {
    stage.innerHTML = `<div class="pv-none">${icon('file', 64)}<p>Não foi possível carregar a pré-visualização.<br><small class="dim">${esc(e.message)}</small></p></div>`;
  }
}
