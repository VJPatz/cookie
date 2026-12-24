// Heads-up display: needs bars, status line, sheets, toasts and speech bubble.
import * as THREE from '../../vendor/three.module.js';
import { TRICKS } from '../behaviour/defaults.js';
import { TREASURES } from '../behaviour/treasures.js';

export const $ = (s) => document.querySelector(s);
const rnd = (a, b) => a + Math.random() * (b - a);

export function createHud({ save, camera, audio, getDog, getBrain }) {
  const level = () => 1 + Math.floor(Math.sqrt(save.bond / 12));
  const TITLES = ['new friend', 'buddy', 'pal', 'best friend', 'soulmate', 'legend'];
  let bubbleText = '', bubbleT = 0;
  const headV = new THREE.Vector3();
  function think(s, d = 2.2) { bubbleText = s; bubbleT = d; }
  function bubble(dt) {
    const bub = $('#bubble');
    if (bubbleT <= 0) { bub.style.opacity = 0; return; }
    bubbleT -= dt;
    const p = toScreen(getDog().headWorld(headV).add(new THREE.Vector3(0, 0.22, 0)));
    bub.textContent = bubbleText; bub.style.left = p.x + 'px'; bub.style.top = p.y + 'px'; bub.style.opacity = Math.min(1, bubbleT * 3);
  }
  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2800); }
  function hint(m, d = 2600) { const h = $('#hint'); h.textContent = m; h.classList.add('show'); clearTimeout(hint._t); hint._t = setTimeout(() => h.classList.remove('show'), d); }
  function fx(x, y, ch) { const e = document.createElement('div'); e.className = 'fx'; e.textContent = ch; e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.setProperty('--dx', rnd(-30, 30) + 'px'); document.body.appendChild(e); setTimeout(() => e.remove(), 1450); }
  const toScreen = (v) => { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight, vis: p.z < 1 }; };
  function hearts(n = 3) { const h = toScreen(getDog().headWorld(new THREE.Vector3())); for (let i = 0; i < n; i++) setTimeout(() => fx(h.x + rnd(-30, 30), h.y - 20, ['💛', '🧡', '✨', '💕'][i % 4]), i * 100); }
  const col = (v) => (v > 0.55 ? 'var(--good)' : v > 0.28 ? 'var(--warn)' : 'var(--bad)');
  const STATUS = { idle: 'chilling', wander: 'exploring the yard', sniff: 'sniffing something interesting', sit: 'sitting pretty', lie: 'lounging', sleep: 'asleep', greet: 'happy to see you', beg: 'hungry and staring at you', zoomies: 'doing zoomies!', chase: 'chasing a butterfly', eat: 'eating', fetch: 'fetching', bring: 'bringing you the ball', come: 'coming over', trick: 'doing a trick', pet: 'loving the pets', move: 'trotting around', dig: 'digging for treasure!', invite: 'asking you to play' };
  function moodOf() { const m = (1 - save.hunger) * 0.3 + save.fun * 0.25 + save.social * 0.3 + save.energy * 0.15; return m > 0.75 ? '🤩 overjoyed' : m > 0.58 ? '😊 happy' : m > 0.4 ? '🙂 content' : m > 0.25 ? '😕 needs you' : '🥺 lonely'; }
  function refreshHUD() {
    $('#nm').textContent = save.name; const lv = level(); $('#lvl').textContent = `Lv ${lv} · ${TITLES[Math.min(lv - 1, TITLES.length - 1)]}`;
    $('#mood').textContent = moodOf();
    const set = (id, v) => { const e = $(id); e.style.width = Math.round(v * 100) + '%'; e.style.background = col(v); };
    set('#nFood', 1 - save.hunger); set('#nEnergy', save.energy); set('#nFun', save.fun); set('#nLove', save.social);
    $('#bFeed').classList.toggle('alert', save.hunger > 0.7); $('#bBall').classList.toggle('alert', save.fun < 0.3);
    $('#bBed').classList.toggle('alert', save.energy < 0.22);
    $('#bBed').querySelector('.t').textContent = getBrain().isSleeping() ? 'Wake' : 'Bed';
    $('#bBed').querySelector('.e').textContent = getBrain().isSleeping() ? '☀️' : '🌙';
    $('#status').textContent = `${save.name} is ${STATUS[getBrain().activity()] || 'hanging out'}`;
  }
  function refreshTricks() {
    const g = $('#trickGrid'); g.innerHTML = '';
    for (const [k, t] of Object.entries(TRICKS)) {
      const m = save.tricks[k] || 0;
      const b = document.createElement('button'); b.className = 'trk';
      b.innerHTML = `<span class="e">${t.icon}</span><b>${t.label}</b><div class="m"><i style="width:${Math.round(m * 100)}%"></i></div><small>${m >= 0.9 ? 'Mastered' : m >= 0.5 ? 'Knows it' : m > 0.15 ? 'Learning' : 'New'}</small>`;
      b.onclick = () => { closeSheets(); audio.unlock(); think(`“${t.label}!”`, 1.6); getBrain().trick(k); };
      g.appendChild(b);
    }
  }
  function fmtAgo(t) { const s = (Date.now() - t) / 1000; return s < 60 ? 'now' : s < 3600 ? `${s / 60 | 0}m ago` : s < 86400 ? `${s / 3600 | 0}h ago` : `${s / 86400 | 0}d ago`; }
  function refreshHub() {
    $('#hubTitle').textContent = `${save.name}'s hub`;
    const days = Math.max(1, Math.ceil((Date.now() - save.born) / 864e5));
    $('#hubSub').textContent = `Day ${days} together · ${moodOf()}`;
    const known = Object.values(save.tricks).filter((m) => m >= 0.5).length;
    const S = [[`Lv ${level()}`, 'bond'], [`🔥 ${save.streak}`, 'day streak'], [`${known}/6`, 'tricks'], [save.fetches, 'fetches'], [save.meals, 'meals'], [save.pets, 'belly rubs']];
    $('#stats').innerHTML = S.map(([a, b]) => `<div class="st"><b>${a}</b><small>${b}</small></div>`).join('');
    const tr = save.treasures || [];
    $('#treasures').innerHTML = TREASURES.map((t) => { const n = tr.filter((x) => x === t.id).length; return `<div class="tr ${n ? '' : 'locked'}" title="${t.name}"><span>${n ? t.icon : '❔'}</span><small>${n ? t.name : t.rarity}</small>${n > 1 ? `<b>×${n}</b>` : ''}</div>`; }).join('');
    $('#trCount').textContent = `${new Set(tr).size}/${TREASURES.length}`;
    $('#journal').innerHTML = save.journal.length ? save.journal.slice(0, 25).map((j) => `<li><time>${fmtAgo(j.t)}</time><span>${j.msg.replace(/</g, '&lt;')}</span></li>`).join('') : '<li><span style="color:var(--muted)">Memories will show up here.</span></li>';
    $('#inName').value = save.name; $('#swSound').classList.toggle('on', save.sound); $('#selQ').value = save.quality;
  }
  function openSheet(id) { $(id).classList.add('show'); }
  function closeSheets() { document.querySelectorAll('.sheet').forEach((s) => s.classList.remove('show')); }
  document.querySelectorAll('.sheet').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s) closeSheets(); }));

  return { level, think, bubble, toast, hint, fx, hearts, refreshHUD, refreshTricks, refreshHub, openSheet, closeSheets };
}
