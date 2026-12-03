/* Efeitos visuais: fundo neural animado + explosão de partículas */
export function initBackground(cv) {
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, dpr;
  const pts = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), c: Math.random() < .5 ? '0,243,255' : (Math.random() < .5 ? '188,19,254' : '0,255,157') }));
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = cv.width = innerWidth * dpr; h = cv.height = innerHeight * dpr;
    cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px';
  }
  resize(); addEventListener('resize', resize);
  let t = 0, last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (document.hidden || ts - last < 40) return;
    last = ts; if (!reduce) t += 0.0035;
    ctx.clearRect(0, 0, w, h);
    const hz = h * 0.64;
    ctx.lineWidth = dpr;
    // linhas horizontais do "chão" em perspectiva
    for (let i = 0; i < 16; i++) {
      const p = ((i / 16) + t) % 1, y = hz + (h - hz) * p * p;
      ctx.strokeStyle = `rgba(0,243,255,${0.015 + p * 0.09})`;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    // linhas de fuga
    ctx.strokeStyle = 'rgba(188,19,254,0.07)';
    for (let i = -22; i <= 22; i++) { ctx.beginPath(); ctx.moveTo(w / 2 + i * w * 0.008, hz); ctx.lineTo(w / 2 + i * w * 0.11, h); ctx.stroke(); }
    // brilho do horizonte
    const g = ctx.createLinearGradient(0, hz - 90 * dpr, 0, hz + 2 * dpr);
    g.addColorStop(0, 'rgba(188,19,254,0)'); g.addColorStop(1, 'rgba(188,19,254,0.10)');
    ctx.fillStyle = g; ctx.fillRect(0, hz - 90 * dpr, w, 92 * dpr);
    // partículas + conexões
    const P = pts.map(p => { if (!reduce) p.y -= 0.0005 * (0.3 + p.z); if (p.y < 0) { p.y = 1; p.x = Math.random(); } return [p.x * w, p.y * hz, p]; });
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], d = dx * dx + dy * dy, max = (120 * dpr) ** 2;
      if (d < max) { ctx.strokeStyle = `rgba(0,243,255,${0.06 * (1 - d / max)})`; ctx.beginPath(); ctx.moveTo(P[i][0], P[i][1]); ctx.lineTo(P[j][0], P[j][1]); ctx.stroke(); }
    }
    P.forEach(([x, y, p]) => { ctx.fillStyle = `rgba(${p.c},${0.2 + p.z * 0.5})`; ctx.beginPath(); ctx.arc(x, y, (0.6 + p.z * 1.5) * dpr, 0, 7); ctx.fill(); });
  }
  requestAnimationFrame(frame);
}

export function burst(x, y, colors = ['#00ff9d', '#00f3ff', '#bc13fe']) {
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('i'); s.className = 'spark';
    const c = colors[i % colors.length];
    s.style.cssText = `left:${x}px;top:${y}px;background:${c};box-shadow:0 0 10px ${c}`;
    document.body.appendChild(s);
    const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 130;
    const an = s.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(0)`, opacity: 0 }
    ], { duration: 650 + Math.random() * 550, easing: 'cubic-bezier(.2,.8,.2,1)' });
    an.onfinish = () => s.remove();
  }
}
