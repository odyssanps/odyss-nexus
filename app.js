/* ODYSS NEXUS — orquestrador: boot, login, shell, navegação, HUD, presença, atalhos */
import { BRAND, PARTNERS, LOCAL_MODE } from './config.js';
import { initBackend, uid } from './backend.js';
import { instrument, logEvent } from './audit.js';
import { state, on, emit, $, $$, esc, icon, Sound, toast, avatar, VIEW_LABELS, modalStack, modal, copyText, logoMark, logoText, glitchBurst, kpis, store, deviceLabel, isMobileUA, debounce } from './core.js';
import { initBackground } from './fx.js';
import { initComms, toggleChat } from './comms.js';
import { initPalette, openPalette } from './palette.js';
import { uploadFiles } from './views/transfer.js';
import * as nexus from './views/nexus.js';
import * as kanban from './views/kanban.js';
import * as transfer from './views/transfer.js';
import * as lab from './views/lab.js';
import * as crm from './views/crm.js';
import * as vault from './views/vault.js';
import * as audit from './views/audit.js';
import { postSystem } from './comms.js';

const VIEWS = { nexus, kanban, transfer, lab, crm, vault, audit };
const ORDER = Object.keys(VIEWS);
let current = null;
const unsubs = [];
let lastK = {};

boot();

async function boot() {
  initBackground($('#bg'));
  globalDelegation();
  try { state.raw = await initBackend(); state.api = instrument(state.raw); }
  catch (e) { console.error(e); $('#root').innerHTML = `<div class="fatal glass"><h2>Falha ao conectar ao núcleo</h2><p>${esc(e.message)}</p><p class="dim">Verifique a configuração do Firebase em js/config.js.</p></div>`; return; }
  state.api.onAuth((p, err) => p ? startApp(p) : showLogin(err));
}

/* ---------------------------------------------------------------- LOGIN (nome + senha) */
function showLogin(err) {
  if (state.me) { location.reload(); return; }
  const lastUser = store.get('lastUser', '');
  $('#root').innerHTML = `
  <div class="login">
    <div class="login-card glass">
      <div class="login-logo">${logoText(58)}</div>
      <h1 class="brand gtext" data-text="${esc(BRAND.product)}">${esc(BRAND.product)}</h1>
      <p class="tagline">${esc(BRAND.tagline)}</p>
      <pre class="boot-log" id="boot-log"></pre>
      <form id="login-form" class="login-form" autocomplete="on">
        <div class="login-partners compact">${Object.values(PARTNERS).map(p => `<button type="button" class="partner-btn" data-user="${esc(p.name)}" style="--c:${p.color}">${avatar(p.id)}<span>${esc(p.name)}</span></button>`).join('')}</div>
        <label class="field"><span>Nome de usuário</span><input name="user" autocomplete="username" placeholder="${Object.values(PARTNERS).map(p => esc(p.name)).join(' ou ')}" value="${esc(lastUser)}" required autocapitalize="words" spellcheck="false"></label>
        <label class="field"><span>Senha</span><div class="pw-row"><input name="pass" type="password" autocomplete="current-password" required><button type="button" class="icon-btn" data-eye title="Mostrar senha">${icon('eye')}</button></div></label>
        <label class="field" id="confirm-row" hidden><span>Confirmar nova senha</span><input name="confirm" type="password" autocomplete="new-password"></label>
        <p class="first-hint" id="first-hint" hidden></p>
        <button class="btn btn-primary block" id="login-btn">${icon('bolt')} <span>Entrar</span></button>
        ${LOCAL_MODE ? '' : '<button type="button" class="linkish forgot" data-forgot>Esqueci minha senha</button>'}
        <p class="login-err">${esc(err || '')}</p>
      </form>
      <p class="login-foot">ACESSO RESTRITO · ${Object.values(PARTNERS).map(p => esc(p.name.toUpperCase())).join(' & ')} · ACESSOS AUDITADOS</p>
    </div>
  </div>`;
  typeBoot();
  const f = $('#login-form'), errEl = $('.login-err');
  let firstAccess = false;
  const check = async () => {
    firstAccess = await state.api.needsSetup(f.user.value).catch(() => false);
    $('#confirm-row').hidden = !firstAccess; f.confirm.required = firstAccess;
    const hint = $('#first-hint'); hint.hidden = !firstAccess;
    if (firstAccess) hint.innerHTML = `${icon('key')} Primeiro acesso de <b>${esc(f.user.value.trim())}</b>: crie sua senha (mínimo 6 caracteres).`;
    $('#login-btn span').textContent = firstAccess ? 'Criar senha e entrar' : 'Entrar';
    f.pass.autocomplete = firstAccess ? 'new-password' : 'current-password';
  };
  const checkD = debounce(check, 200);
  f.user.addEventListener('input', checkD);
  $$('[data-user]').forEach(b => b.onclick = () => { f.user.value = b.dataset.user; $$('[data-user]').forEach(x => x.classList.toggle('on', x === b)); check(); f.pass.focus(); Sound.play('click'); });
  $('[data-eye]').onclick = () => { const t = f.pass.type === 'password' ? 'text' : 'password'; f.pass.type = t; f.confirm.type = t; };
  $('[data-forgot]')?.addEventListener('click', async () => {
    try { const email = await state.api.resetPassword(f.user.value); errEl.style.color = 'var(--green)'; errEl.textContent = `Link de redefinição enviado para ${email}.`; }
    catch (e) { errEl.style.color = ''; errEl.textContent = e.message; }
  });
  if (lastUser) { check(); setTimeout(() => f.pass.focus(), 50); } else setTimeout(() => f.user.focus(), 50);
  f.addEventListener('submit', async e => {
    e.preventDefault(); const btn = $('#login-btn');
    btn.disabled = true; btn.classList.add('loading'); errEl.textContent = ''; errEl.style.color = '';
    try {
      try { sessionStorage.setItem('nexus.justLoggedIn', '1'); } catch {}
      store.set('lastUser', f.user.value.trim());
      glitchBurst($('.login-logo .logo'));
      await state.api.login(f.user.value, f.pass.value, { confirm: f.confirm.value });
      Sound.play('boot');
    } catch (er) {
      try { sessionStorage.removeItem('nexus.justLoggedIn'); } catch {}
      Sound.play('err'); errEl.textContent = er.message; glitchBurst($('.login-logo .logo'));
      btn.disabled = false; btn.classList.remove('loading');
      f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    }
  });
}

function typeBoot() {
  const el = $('#boot-log'); if (!el) return;
  const lines = [
    `> ${BRAND.company.toLowerCase()}-nexus boot --secure`,
    '> núcleo de dados ............ ONLINE [OK]',
    '> cofre de arquivos .......... ONLINE [OK]',
    '> canal comms ................ PRONTO',
    '> aguardando identificação do operador_'
  ];
  let i = 0, j = 0;
  (function step() {
    if (!document.body.contains(el) || i >= lines.length) return;
    j++; el.textContent = lines.slice(0, i).join('\n') + (i ? '\n' : '') + lines[i].slice(0, j);
    if (j >= lines[i].length) { i++; j = 0; setTimeout(step, 120); } else setTimeout(step, 12);
  })();
}

/* ---------------------------------------------------------------- APP */
async function startApp(p) {
  if (state.me?.id === p.id) return;
  state.me = p;
  state.go = go;
  state.sid = uid();

  $('#root').innerHTML = `
  <div class="shell">
    <nav class="side glass" aria-label="Módulos">
      <div class="side-logo" title="${esc(BRAND.company)} ${esc(BRAND.product)}">${logoMark(52)}</div>
      ${ORDER.map((v, i) => `<button class="nav-btn" data-go="${v}" title="${VIEW_LABELS[v]} (Alt+${i + 1})">${icon(v)}<span>${VIEW_LABELS[v].split(' ')[0]}</span></button>`).join('')}
      <span class="grow"></span>
      <button class="nav-btn" data-act="chat" title="Comms Link (Ctrl+J)">${icon('chat')}<span>Comms</span><i class="badge chat-badge" hidden></i><i class="dot" data-peer-dot></i></button>
    </nav>
    <header class="top glass">
      <div class="top-logo">${logoText(28)}</div>
      <div class="top-title"><small>${esc(BRAND.product)}</small><h2 id="view-title" class="gtext" data-text="Nexus">Nexus</h2></div>
      <div class="hud" id="hud"></div>
      <div class="top-actions">
        <button class="search-btn" data-act="palette">${icon('search')}<span>Busca global</span><kbd>Ctrl K</kbd></button>
        <div class="sync-chip" id="sync-chip" data-act="chat" title="Status do outro sócio"></div>
        <button class="icon-btn" data-act="sound" title="Som (M)" id="sound-btn">${icon(Sound.muted ? 'mute' : 'sound')}</button>
        <button class="icon-btn hide-sm" data-act="help" title="Atalhos (?)">${icon('kbd')}</button>
        <div class="me-chip">${avatar(p.id)}<div class="hide-sm"><b>${esc(p.name)}</b><small>● conectado</small></div>
          <button class="icon-btn" data-act="logout" title="Encerrar sessão">${icon('logout')}</button></div>
      </div>
    </header>
    <main class="main" id="main"></main>
  </div>
  <aside class="chat glass" id="chat" aria-label="Comms Link"></aside>
  <div class="uplink glass" id="uplink" hidden></div>
  <div class="drop-overlay" id="drop-overlay"><div>${icon('upload', 64)}<b>SOLTE PARA TRANSMITIR</b><small>Upload direto para o Cofre P2P · o outro sócio é notificado na hora</small></div></div>`;

  const cols = ['projects', 'clients', 'ideas', 'files', 'vault', 'presence', 'meta'];
  cols.forEach(c => unsubs.push(state.api.subscribe(c, list => { state.data[c] = list; emit(c); })));
  unsubs.push(state.api.subscribe('audit', list => { state.data.audit = list; emit('audit'); }, { orderBy: 'ts', limit: 600 }));
  unsubs.push(state.api.subscribe('sessions', list => { state.data.sessions = list; emit('sessions'); }, { orderBy: 'start', limit: 120 }));
  unsubs.push(state.api.subscribe('messages', list => { state.data.messages = list.sort((a, b) => a.ts - b.ts); emit('messages'); }, { orderBy: 'ts', limit: 400 }));
  on(col => { updateHUD(); if (current?.deps?.includes(col)) current.refresh(); });

  initComms();
  initPalette({ go, toggleSound, showHelp });
  await state.raw.set('sessions', state.sid, { by: p.id, start: Date.now(), lastSeen: Date.now(), end: null, device: deviceLabel(), mobile: isMobileUA(), view: 'nexus' });
  let justIn = false; try { justIn = !!sessionStorage.getItem('nexus.justLoggedIn'); sessionStorage.removeItem('nexus.justLoggedIn'); } catch {}
  if (justIn) { logEvent('login', '', deviceLabel()); postSystem(`${p.name} entrou no sistema (${deviceLabel()})`, { kind: 'login' }); }
  heartbeat(); setInterval(heartbeat, 20000);
  document.addEventListener('visibilitychange', heartbeat);
  addEventListener('pagehide', () => {
    if (state.loggingOut) return;
    state.raw.set('presence', state.me.id, { online: false, lastSeen: Date.now() });
    state.raw.set('sessions', state.sid, { end: Date.now(), lastSeen: Date.now() });
  });
  setupShortcuts(); setupGlobalDrop();
  const h = location.hash.slice(1);
  go(VIEWS[h] ? h : 'nexus');
  updateHUD();
  toast(`Sessão sincronizada. Bem-vindo, ${p.name}.`, 'ok', 'NÚCLEO ONLINE');
}

function heartbeat() {
  if (!state.me || state.loggingOut) return;
  const now = Date.now();
  Promise.resolve(state.raw.set('presence', state.me.id, { name: state.me.name, online: true, away: document.hidden, lastSeen: now, view: state.view })).catch(() => {});
  if (state.sid) Promise.resolve(state.raw.set('sessions', state.sid, { lastSeen: now, view: state.view, away: document.hidden })).catch(() => {});
}

function go(v) {
  if (!VIEWS[v]) v = 'nexus';
  current?.unmount?.();
  state.view = v; current = VIEWS[v];
  history.replaceState(null, '', '#' + v);
  $$('.nav-btn[data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === v));
  const vt = $('#view-title'); vt.textContent = VIEW_LABELS[v]; vt.dataset.text = VIEW_LABELS[v];
  glitchBurst(vt); glitchBurst($('.top-logo .logo'));
  const old = $('#main');
  const main = document.createElement('main');   // container novo: nenhum listener de outro módulo sobrevive
  main.id = 'main'; main.className = 'main view-' + v;
  old.replaceWith(main);
  current.mount(main); current.refresh();
  main.animate?.([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  heartbeat();
}

function updateHUD() {
  const hud = $('#hud'); if (!hud) return;
  const k = kpis();
  const items = [['ativos', 'Projetos ativos', '#00f3ff'], ['qa', 'Em homologação', '#ffb400'], ['entregues', 'Entregues no mês', '#00ff9d'], ['ideias', 'Ideias incubadas', '#bc13fe']];
  hud.innerHTML = items.map(([key, label, c]) => `<div class="hud-item ${lastK[key] !== undefined && lastK[key] !== k[key] ? 'flash' : ''}" style="--c:${c}"><b>${k[key]}</b><small>${label}</small></div>`).join('');
  lastK = k;
}

function toggleSound() {
  const m = Sound.toggle();
  const b = $('#sound-btn'); if (b) b.innerHTML = icon(m ? 'mute' : 'sound');
  toast(m ? 'Som desativado' : 'Som ativado', 'info');
}

function showHelp() {
  const rows = [['Ctrl / ⌘ + K', 'Busca global e comandos'], ['/', 'Busca global'], ['Ctrl / ⌘ + J', 'Abrir / fechar Comms Link'], ['Alt + 1…7', 'Trocar de módulo'], ['N', 'Novo item no módulo atual'], ['M', 'Ligar / desligar som'], ['Esc', 'Fechar janela / painel'], ['Ctrl + Enter', 'Enviar comentário no card'], ['Enter / Shift+Enter', 'Enviar / quebrar linha no chat'], ['?', 'Esta ajuda']];
  modal({ title: `${icon('kbd')} Atalhos de teclado`, cls: 'small', body: `<table class="kbd-table">${rows.map(([k, d]) => `<tr><td><kbd>${k}</kbd></td><td>${d}</td></tr>`).join('')}</table>` });
}

function setupShortcuts() {
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = e.target.closest?.('input,textarea,select,[contenteditable="true"]');
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (mod && e.key.toLowerCase() === 'j') { e.preventDefault(); toggleChat(); return; }
    if (e.key === 'Escape') {
      if (modalStack.length) { modalStack.at(-1).close(); e.preventDefault(); return; }
      if (document.body.classList.contains('chat-open')) toggleChat(false);
      return;
    }
    if (e.altKey && /^Digit[1-7]$/.test(e.code)) { e.preventDefault(); go(ORDER[+e.code.slice(5) - 1]); return; }
    if (typing || mod || e.altKey || modalStack.length) return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); current?.onNew?.(); }
    else if (e.key === '?') showHelp();
    else if (e.key === 'm' || e.key === 'M') toggleSound();
    else if (e.key === '/') { e.preventDefault(); openPalette(); }
  });
}

function setupGlobalDrop() {
  const ov = $('#drop-overlay'); let depth = 0;
  const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  addEventListener('dragenter', e => { if (!hasFiles(e)) return; depth++; ov.classList.add('show'); });
  addEventListener('dragleave', e => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) ov.classList.remove('show'); });
  addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; ov.classList.remove('show');
    if (!e._handled) uploadFiles(e.dataTransfer.files);
  });
}

function globalDelegation() {
  document.addEventListener('click', e => {
    const segBtn = e.target.closest('.seg button');
    if (segBtn) { segBtn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === segBtn)); }
    const cc = e.target.closest('[data-copy-code]');
    if (cc) { copyText(cc.closest('.codeblock').querySelector('code').textContent, 'Código copiado'); return; }
    const go_ = e.target.closest('[data-go]'); if (go_) { Sound.play('click'); go(go_.dataset.go); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'chat') toggleChat();
    else if (act === 'palette') openPalette();
    else if (act === 'sound') toggleSound();
    else if (act === 'help') showHelp();
    else if (act === 'logout') logout();
  });
}

async function logout() {
  state.loggingOut = true;
  try {
    await logEvent('logout', '', deviceLabel());
    await state.raw.set('presence', state.me.id, { online: false, lastSeen: Date.now() });
    await state.raw.set('sessions', state.sid, { end: Date.now(), lastSeen: Date.now() });
  } catch {}
  unsubs.forEach(u => { try { u(); } catch {} });
  await state.api.logout();
  location.hash = ''; location.reload();
}
