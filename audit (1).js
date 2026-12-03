/* Trilha de auditoria: envolve a API de dados e registra automaticamente
   QUEM fez O QUÊ, EM QUAL item, QUANDO e DE QUAL dispositivo. Visível para os dois sócios. */
import { state, colName, deviceLabel } from './core.js';

export const MODULES = { projects: 'Kanban', clients: 'CRM', ideas: 'Lab R&D', files: 'Transfer P2P', vault: 'Acessos', meta: 'Nexus', auth: 'Acesso' };
export const ACTIONS = {
  create: { l: 'criou', c: '#00ff9d' }, update: { l: 'editou', c: '#00f3ff' }, delete: { l: 'excluiu', c: '#ff2e63' },
  move: { l: 'moveu', c: '#bc13fe' }, vote: { l: 'votou na ideia', c: '#ffb400' }, promote: { l: 'promoveu', c: '#bc13fe' },
  login: { l: 'entrou no sistema', c: '#00ff9d' }, logout: { l: 'saiu do sistema', c: '#8394b6' }, password: { l: 'alterou a própria senha', c: '#ffb400' }
};
export const FIELD = {
  name: 'nome', title: 'título', razao: 'razão social', fantasia: 'nome fantasia', column: 'coluna', checklist: 'checklist', comments: 'comentários',
  priority: 'prioridade', owner: 'responsável', deadline: 'prazo', value: 'valor', description: 'descrição', stack: 'stack', clientId: 'cliente',
  votes: 'votos', promoted: 'promoção', problem: 'problema', solution: 'solução', monetization: 'monetização', impact: 'impacto', effort: 'esforço',
  category: 'categoria', status: 'status do contrato', segmento: 'segmento', contato: 'contato', email: 'e-mail', telefone: 'telefone', mrr: 'MRR',
  cnpj: 'CNPJ', site: 'site', notes: 'observações', type: 'tipo', cipher: 'credenciais (cifradas)', label: 'identificação', url: 'URL', env: 'ambiente',
  projectId: 'projeto', text: 'texto', deliveredAt: 'data de entrega', salt: 'chave', verifier: 'chave'
};
const TRACKED = new Set(['projects', 'clients', 'ideas', 'files', 'vault', 'meta']);
const SKIP = new Set(['id', 'updatedAt', 'updatedBy', 'order', 'createdAt', 'createdBy', 'promotedAt']);
const META_NAMES = { directive: 'Diretiva da Semana', vault: 'Cofre de Acessos' };
const nameOf = (col, d) => d?.name || d?.title || d?.razao || d?.label || (col === 'meta' ? META_NAMES[d?.id] : '') || '—';
const find = (col, id) => state.data[col]?.find(x => x.id === id);
const blank = v => (v == null || v === '' || v === 0 || (Array.isArray(v) && !v.length)) ? null : v;
const same = (a, b) => JSON.stringify(blank(a)) === JSON.stringify(blank(b));

let raw = null, last = null;

async function log(entry) {
  if (!state.me || !raw) return;
  const now = Date.now();
  const key = [entry.action, entry.col, entry.docId, state.me.id].join('|');
  // agrupa várias edições seguidas no mesmo item (ex.: digitar na diretiva, marcar checklist) em uma linha
  if (last && last.key === key && now - last.ts < 120000 && ['update', 'vote'].includes(entry.action)) {
    last.ts = now; last.count++;
    last.fields = [...new Set([...(last.fields || []), ...(entry.fields || [])])];
    return raw.update('audit', last.id, { ts: now, fields: last.fields, label: entry.label, count: last.count }).catch(() => {});
  }
  const doc = { action: entry.action, col: entry.col, docId: entry.docId || null, label: entry.label || '', fields: entry.fields || [], detail: entry.detail || '', by: state.me.id, ts: now, device: deviceLabel(), count: 1 };
  const id = await raw.add('audit', doc).catch(() => null);
  if (id) last = { key, id, ts: now, fields: doc.fields, count: 1 };
}

export const logEvent = (action, label = '', detail = '') => log({ action, col: 'auth', label, detail });

export function instrument(api) {
  raw = api;
  const me = () => state.me?.id;
  return {
    ...api,
    async add(col, data) {
      if (!TRACKED.has(col)) return api.add(col, data);
      const now = Date.now();
      const id = await api.add(col, { ...data, createdAt: data.createdAt || now, createdBy: data.createdBy || me(), updatedAt: now, updatedBy: me() });
      log({ action: 'create', col, docId: id, label: nameOf(col, data) });
      return id;
    },
    async update(col, id, patch) {
      if (!TRACKED.has(col)) return api.update(col, id, patch);
      const cur = find(col, id);
      const fields = Object.keys(patch).filter(k => !SKIP.has(k) && !same(cur?.[k], patch[k]));
      if (!fields.length) return api.update(col, id, patch);           // só reordenação: não polui o log
      const label = nameOf(col, { ...cur, ...patch });
      let action = 'update', detail = '';
      if (col === 'projects' && fields.includes('column')) { action = 'move'; detail = `${colName(cur?.column)} → ${colName(patch.column)}`; }
      else if (col === 'ideas' && fields.includes('promoted')) action = 'promote';
      else if (col === 'ideas' && fields.every(f => f === 'votes')) { action = 'vote'; const v = patch.votes?.[me()]; detail = v === 'approve' ? 'aprovou' : v === 'reject' ? 'rejeitou' : 'retirou o voto'; }
      await api.update(col, id, { ...patch, updatedAt: Date.now(), updatedBy: me() });
      log({ action, col, docId: id, label, fields, detail });
    },
    async set(col, id, data) {
      if (!TRACKED.has(col)) return api.set(col, id, data);
      const cur = find(col, id);
      const fields = Object.keys(data).filter(k => !SKIP.has(k) && !['by', 'ts'].includes(k) && !same(cur?.[k], data[k]));
      await api.set(col, id, { ...data, updatedAt: Date.now(), updatedBy: me() });
      if (fields.length) log({ action: cur ? 'update' : 'create', col, docId: id, label: nameOf(col, { ...cur, ...data, id }), fields: cur ? fields : [] });
    },
    async remove(col, id) {
      if (!TRACKED.has(col)) return api.remove(col, id);
      const cur = find(col, id);
      await api.remove(col, id);
      log({ action: 'delete', col, docId: id, label: nameOf(col, cur) });
    }
  };
}
