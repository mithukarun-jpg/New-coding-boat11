// HTML/CSS motion-graphics cards, driven frame-by-frame by seek(t) (no CSS animations,
// so every rendered frame is deterministic).
export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const ease = {
  linear: (x) => x,
  out: (x) => 1 - (1 - x) ** 3,
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2),
  back: (x) => { const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; },
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// visibility envelope 0..1 for an element shown from tin to tout
export function envelope(t, tin, tout, dIn = 0.6, dOut = 0.45) {
  if (t < tin) return 0;
  const a = ease.out(clamp01((t - tin) / dIn));
  const b = tout == null ? 0 : ease.inOut(clamp01((t - (tout - dOut)) / dOut));
  return a * (1 - b);
}

function motion(anim, v, base = '') {
  const k = 1 - v;
  switch (anim) {
    case 'left': return { transform: `${base} translateX(${-k * 4}rem)`, opacity: v };
    case 'right': return { transform: `${base} translateX(${k * 4}rem)`, opacity: v };
    case 'down': return { transform: `${base} translateY(${-k * 2.5}rem)`, opacity: v };
    case 'pop': return { transform: `${base} scale(${0.75 + 0.25 * ease.back(v)})`, opacity: clamp01(v * 1.6) };
    case 'wipe': return { transform: base, opacity: v > 0 ? 1 : 0, clipPath: `inset(0 ${k * 100}% 0 0 round var(--radius))` };
    case 'fade': return { transform: base, opacity: v };
    default: return { transform: `${base} translateY(${k * 2.5}rem)`, opacity: v }; // 'up'
  }
}

const BASE_TF = { 'pos-top': 'translateX(-50%)', 'pos-bottom': 'translateX(-50%)', 'pos-center': 'translate(-50%,-50%)', 'pos-left': 'translateY(-50%)', 'pos-right': 'translateY(-50%)' };

const TEMPLATES = {
  title: (c) => `<div class="glass c-title">${c.kicker ? `<div class="kicker">${esc(c.kicker)}</div>` : ''}<h1>${esc(c.text)}</h1>${c.sub ? `<div class="sub">${esc(c.sub)}</div>` : ''}</div>`,
  date: (c) => `<div class="glass c-date"><div class="day"><b>${esc(c.day)}</b><small>${esc(c.month)}</small></div><div class="info"><div class="weekday">${esc(c.weekday || '')}</div>${c.label ? `<div class="label">${esc(c.label)}</div>` : ''}</div></div>`,
  schedule: (c) => `<div class="glass c-schedule"><h3>${esc(c.title || 'Schedule')}</h3>${(c.rows || []).map((r) =>
    `<div class="row${r.highlight ? ' hl' : ''}"><div class="time">${esc(r.time)}</div><div><div class="what">${esc(r.title)}</div>${r.venue ? `<div class="venue">${esc(r.venue)}</div>` : ''}</div></div>`).join('')}</div>`,
  stat: (c) => `<div class="glass c-stat"><div class="num">${esc(c.prefix || '')}<span class="n">0</span>${esc(c.suffix || '')}</div><div class="lbl">${esc(c.label)}</div></div>`,
  note: (c) => `<div class="glass c-note">${c.head ? `<div class="head">${esc(c.head)}</div>` : ''}${c.body ? `<div class="body">${esc(c.body)}</div>` : ''}</div>`,
  source: (c) => `<div class="c-source"><span class="tag">${esc(c.tag || 'SOURCE')}</span><span class="txt">${esc(c.text)}</span></div>`,
  html: (c) => c.html,
};

const DEFAULT_POS = { title: 'center', date: 'tl', schedule: 'right', stat: 'br', note: 'bl', source: 'bottom', html: 'center' };
const DEFAULT_ANIM = { title: 'pop', date: 'left', schedule: 'right', stat: 'up', note: 'up', source: 'up', html: 'fade' };

export class Cards {
  constructor(root, cards = [], duration) {
    this.items = cards.map((c) => {
      const el = document.createElement('div');
      const posClass = typeof c.pos === 'string' || !c.pos ? `pos-${c.pos || DEFAULT_POS[c.type] || 'center'}` : '';
      el.className = `card ${posClass}`;
      if (c.pos && typeof c.pos === 'object') { el.style.left = c.pos.x + '%'; el.style.top = c.pos.y + '%'; }
      const tpl = TEMPLATES[c.type];
      if (!tpl) throw new Error(`unknown card type "${c.type}" (${Object.keys(TEMPLATES).join(', ')})`);
      el.innerHTML = tpl(c);
      if (c.width) { el.style.width = c.width; if (el.firstElementChild) el.firstElementChild.style.width = '100%'; }
      root.appendChild(el);
      return { c, el, base: BASE_TF[posClass] || (c.pos && typeof c.pos === 'object' ? 'translate(-50%,-50%)' : ''),
        rows: [...el.querySelectorAll('.row')], num: el.querySelector('.n'),
        tin: c.in ?? 0, tout: c.out ?? (c.type === 'source' ? null : duration) };
    });
  }

  seek(t) {
    for (const it of this.items) {
      const { c, el } = it;
      const v = envelope(t, it.tin, it.tout, c.dIn, c.dOut);
      el.style.display = v <= 0.001 ? 'none' : '';
      if (v <= 0.001) continue;
      Object.assign(el.style, motion(c.anim || DEFAULT_ANIM[c.type], v, it.base));
      // staggered schedule rows
      it.rows.forEach((row, i) => {
        const rv = envelope(t, it.tin + 0.35 + i * (c.stagger ?? 0.22), it.tout, 0.5, 0.3);
        row.style.opacity = rv; row.style.transform = `translateX(${(1 - rv) * 2}rem)`;
      });
      if (it.num) {
        const p = ease.out(clamp01((t - it.tin) / (c.countDur ?? 1.6)));
        const val = (c.value ?? 0) * p;
        it.num.textContent = val.toLocaleString('en-US', { maximumFractionDigits: c.decimals ?? 0, minimumFractionDigits: c.decimals ?? 0 });
      }
    }
  }
}
