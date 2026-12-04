/* استوديو المونتاج — core app (state, media, timeline, preview) */
'use strict';

const $ = (id) => document.getElementById(id);
const ASPECTS = { '9:16': [720, 1280], '16:9': [1280, 720], '1:1': [720, 720] };
const QMULT = { '720': 1, '1080': 1.5, '2160': 3 };
const TRANS_T = 0.5; // transition seconds
const TRANS_TYPES = { fade: 'تلاشي', wipeleft: 'مسح من الشمال', wiperight: 'مسح من اليمين', slideup: 'سحب لفوق', slidedown: 'سحب لتحت', circleopen: 'دائرة' };
function transType(c) { return c.transition === true ? 'fade' : (c.transition || null); }
const CDN_BASE = 'https://barq-ci-agent.github.io/montage-studio';

const state = {
  media: {},        // id -> {id,kind,name,url,dataURL,duration,hasAudio,el,thumb}
  clips: [],        // video track: {id,mediaId,in,out,volume,transition:null|type}
  texts: [],        // {id,content,color,bg,sizePct,xPct,yPct,start,end}
  music: [],        // {id,mediaId,volume,offset}
  voice: [],        // voiceover track: {id,mediaId,volume,offset}
  removals: [],     // AI-lite object removal: {id,xPct,yPct,wPct,hPct,start,end,mode:'fill'|'blur'}
  quality: '1080',
  selected: null,   // {type:'clip'|'text'|'music', id}
  playing: false,
  t: 0,
  pxPerSec: 40,
};
let uidc = 1;
const uid = (p) => p + (uidc++) + '_' + Date.now().toString(36);
window.__state = state; // debug/test hook

function outSize() {
  const a = ASPECTS[state.aspect] || ASPECTS['9:16'];
  const m = QMULT[state.quality] || 1;
  return [Math.round(a[0] * m / 2) * 2, Math.round(a[1] * m / 2) * 2];
}
function clipDur(c) { return c.out - c.in; }
function layout() {
  // returns [{clip, start, end}] honoring transition overlaps
  const res = []; let cur = 0;
  state.clips.forEach((c, i) => {
    const d = clipDur(c);
    const ov = (i > 0 && transType(c)) ? Math.min(TRANS_T, d / 2, clipDur(state.clips[i - 1]) / 2) : 0;
    cur -= ov;
    res.push({ clip: c, start: cur, end: cur + d, ov });
    cur += d;
  });
  return res;
}
function totalDur() {
  const l = layout();
  let v = l.length ? l[l.length - 1].end : 0;
  state.texts.forEach(t => { v = Math.max(v, 0); });
  if (l.length === 0) {
    state.music.forEach(m => { const md = state.media[m.mediaId]; if (md) v = Math.max(v, m.offset + md.duration); });
    state.voice.forEach(m => { const md = state.media[m.mediaId]; if (md) v = Math.max(v, m.offset + md.duration); });
  }
  return v;
}
function fmtT(s) {
  s = Math.max(0, s || 0);
  const m = Math.floor(s / 60), ss = (s % 60).toFixed(1);
  return String(m).padStart(2, '0') + ':' + String(ss).padStart(4, '0');
}
function toast(msg, ms = 2600) {
  const el = $('toast'); el.textContent = msg; el.style.display = 'block';
  clearTimeout(toast._h); toast._h = setTimeout(() => el.style.display = 'none', ms);
}

/* ---------- media import ---------- */
async function addMediaFromBlob(blob, name, forceKind) {
  let kind = forceKind || (blob.type.startsWith('video') ? 'video' : blob.type.startsWith('image') ? 'image' : 'audio');
  const url = URL.createObjectURL(blob);
  const m = { id: uid('m'), kind, name, url, dataURL: null, duration: 3, hasAudio: false, el: null, mime: blob.type };
  if (kind === 'video') {
    const v = document.createElement('video');
    v.src = url; v.muted = true; v.preload = 'auto'; v.playsInline = true; v.crossOrigin = 'anonymous';
    await new Promise((res) => { v.onloadedmetadata = res; v.onerror = res; });
    m.duration = v.duration && isFinite(v.duration) ? v.duration : 5;
    m.el = v;
    m.thumb = await grabThumb(v);
  } else if (kind === 'image') {
    const img = new Image();
    await new Promise((res) => { img.onload = res; img.onerror = res; img.src = url; });
    m.duration = 3; m.img = img; m.thumb = url;
  } else {
    const a = new Audio(); a.src = url; a.preload = 'auto';
    await new Promise((res) => { a.onloadedmetadata = res; a.onerror = res; });
    m.duration = a.duration && isFinite(a.duration) ? a.duration : 5;
  }
  // store dataURL for project save (async, non-blocking)
  const r = new FileReader(); r.onload = () => { m.dataURL = r.result; }; r.readAsDataURL(blob);
  state.media[m.id] = m;
  renderMediaList();
  return m;
}
async function grabThumb(v) {
  try {
    const c = document.createElement('canvas'); c.width = 112; c.height = 80;
    const t = Math.min(0.5, (v.duration || 1) / 2);
    await new Promise((res) => { v.onseeked = res; v.currentTime = t; setTimeout(res, 800); });
    c.getContext('2d').drawImage(v, 0, 0, 112, 80);
    return c.toDataURL('image/jpeg', 0.6);
  } catch (e) { return null; }
}
function renderMediaList() {
  const el = $('medialist'); el.innerHTML = '';
  const items = Object.values(state.media);
  if (!items.length) { el.innerHTML = '<div class="hint" style="color:var(--mut);font-size:12px;padding:4px">لسه مفيش ملفات.</div>'; return; }
  items.forEach(m => {
    const d = document.createElement('div'); d.className = 'mitem';
    const ic = m.kind === 'video' ? '🎬' : m.kind === 'image' ? '🖼️' : '🎵';
    d.innerHTML = (m.thumb ? `<img src="${m.thumb}">` : `<div class="thumb">${ic}</div>`) +
      `<div><div class="nm">${esc(m.name)}</div><div class="du">${ic} ${m.duration.toFixed(1)} ث — دوس للإضافة</div></div>`;
    d.onclick = () => addToTimeline(m);
    el.appendChild(d);
  });
}
function esc(s) { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; }
function addToTimeline(m) {
  if (m.kind === 'audio') {
    state.music.push({ id: uid('mu'), mediaId: m.id, volume: 0.8, offset: 0 });
    toast('اتضافت للمسار الصوتي 🎵');
  } else if (m.kind === 'image') {
    state.clips.push({ id: uid('c'), mediaId: m.id, in: 0, out: m.duration, volume: 1, transition: state.clips.length > 0 ? 'fade' : null });
    toast('اتضافت الصورة للتايم لاين 🖼️');
  } else {
    state.clips.push({ id: uid('c'), mediaId: m.id, in: 0, out: Math.min(m.duration, 600), volume: 1, transition: state.clips.length > 0 ? 'fade' : null });
    toast('اتضاف الفيديو للتايم لاين 🎬');
  }
  renderTimeline(); drawFrame();
}

/* ---------- demo assets ---------- */
async function loadDemo() {
  toast('بنجهّز مقاطع التجربة...');
  const files = [
    ['assets/demo1.mp4', 'مقطع تجريبي 1.mp4', 'video/mp4'],
    ['assets/demo2.mp4', 'مقطع تجريبي 2.mp4', 'video/mp4'],
    ['assets/demo-img.png', 'صورة تجريبية.png', 'image/png'],
    ['assets/music.mp3', 'موسيقى تجريبية.mp3', 'audio/mpeg'],
  ];
  for (const [path, name, mime] of files) {
    try {
      let b = null;
      try { const r = await fetch(path); if (r.ok) b = await r.blob(); } catch (e) {}
      if (!b) { const r = await fetch(CDN_BASE + '/' + path); b = await r.blob(); }
      await addMediaFromBlob(new Blob([b], { type: mime }), name);
    } catch (e) { console.error('demo fail', path, e); }
  }
  toast('مقاطع التجربة جاهزة ✨ دوس على أي واحد يضاف للتايم لاين');
}

/* ---------- timeline rendering ---------- */
function renderTimeline() {
  const px = state.pxPerSec;
  const lay = layout();
  const tot = Math.max(totalDur(), 5);
  const tlW = Math.max((tot + 2) * px, $('tl-scroll').clientWidth - 20);
  $('tl').style.width = tlW + 'px';
  // ruler
  const ruler = $('ruler'); ruler.innerHTML = '';
  const step = px >= 60 ? 1 : px >= 25 ? 2 : 5;
  for (let s = 0; s <= tot + 1; s += step) {
    const t = document.createElement('div'); t.className = 'tick';
    t.style.left = (s * px) + 'px'; t.textContent = fmtT(s);
    ruler.appendChild(t);
  }
  // video track
  const tv = $('track-video');
  tv.querySelectorAll('.clip').forEach(e => e.remove());
  lay.forEach(({ clip, start, end, ov }) => {
    const m = state.media[clip.mediaId]; if (!m) return;
    const d = document.createElement('div');
    d.className = 'clip' + (m.kind === 'image' ? ' img' : '') + (selIs('clip', clip.id) ? ' sel' : '');
    d.style.left = (start * px) + 'px'; d.style.width = Math.max(18, (end - start) * px) + 'px';
    d.dataset.cid = clip.id;
    d.innerHTML = `<div class="handle l"></div><div class="handle r"></div>` +
      (ov > 0 ? '<div class="fade-tri"></div>' : '') +
      `<div class="clabel">${ov > 0 ? '⚡ ' : ''}${esc(m.name)} (${clipDur(clip).toFixed(1)}ث)</div>`;
    tv.appendChild(d);
    attachClipHandlers(d, clip);
  });
  // text track
  const tt = $('track-text');
  tt.querySelectorAll('.clip').forEach(e => e.remove());
  state.texts.forEach(t => {
    const d = document.createElement('div');
    d.className = 'clip' + (selIs('text', t.id) ? ' sel' : '');
    d.style.left = (t.start * px) + 'px'; d.style.width = Math.max(18, (t.end - t.start) * px) + 'px';
    d.innerHTML = `<div class="handle l"></div><div class="handle r"></div><div class="clabel">📝 ${esc(t.content)}</div>`;
    tt.appendChild(d);
    attachTextHandlers(d, t);
  });
  // removal track
  const tr = $('track-ai');
  tr.querySelectorAll('.clip').forEach(e => e.remove());
  state.removals.forEach(r => {
    const d = document.createElement('div');
    d.className = 'clip' + (selIs('removal', r.id) ? ' sel' : '');
    d.style.left = (r.start * px) + 'px'; d.style.width = Math.max(18, (r.end - r.start) * px) + 'px';
    d.innerHTML = `<div class="handle l"></div><div class="handle r"></div><div class="clabel">🪄 ${r.mode === 'blur' ? 'طمس' : 'إزالة'}</div>`;
    tr.appendChild(d);
    attachTextHandlers(d, r, 'removal');
  });
  // music + voice tracks
  [['track-music', state.music, 'music', '🎵'], ['track-voice', state.voice, 'voice', '🎤']].forEach(([tid, arr, stype, icon]) => {
    const tm = $(tid);
    tm.querySelectorAll('.clip').forEach(e => e.remove());
    arr.forEach(mu => {
      const m = state.media[mu.mediaId]; if (!m) return;
      const d = document.createElement('div');
      d.className = 'clip' + (selIs(stype, mu.id) ? ' sel' : '');
      d.style.left = (mu.offset * px) + 'px'; d.style.width = Math.max(18, Math.min(m.duration, tot) * px) + 'px';
      d.innerHTML = `<div class="handle l"></div><div class="clabel">${icon} ${esc(m.name)}</div>`;
      tm.appendChild(d);
      d.addEventListener('pointerdown', (e) => {
        state.selected = { type: stype, id: mu.id }; renderTimeline(); renderProps();
        if (e.target.classList.contains('l')) {
          const px2 = state.pxPerSec, oOff = mu.offset, oS = e.clientX;
          const mv = (ev) => { mu.offset = Math.max(0, Math.round((oOff + (ev.clientX - oS) / px2) * 10) / 10); renderTimeline(); };
          const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
          window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
        }
        e.stopPropagation();
      });
    });
  });
  updatePlayhead();
  $('timecode').textContent = fmtT(state.t) + ' / ' + fmtT(tot);
}
function selIs(type, id) { return state.selected && state.selected.type === type && state.selected.id === id; }

/* clip drag: reorder + trim */
function attachClipHandlers(el, clip) {
  el.addEventListener('pointerdown', (e) => {
    state.selected = { type: 'clip', id: clip.id };
    renderTimeline(); renderProps();
    const isL = e.target.classList.contains('l'), isR = e.target.classList.contains('r');
    const startX = e.clientX, oIn = clip.in, oOut = clip.out;
    const m = state.media[clip.mediaId];
    const px = state.pxPerSec;
    let moved = false, dragging = !isL && !isR;
    const onMove = (ev) => {
      const dx = (e.clientX - ev.clientX) / px; // rtl page, ltr timeline: keep natural
      if (isL) {
        let ni = Math.min(Math.max(0, oIn - dx), clip.out - 0.2);
        if (m.kind === 'video') ni = Math.min(ni, m.duration - 0.2);
        clip.in = Math.round(ni * 10) / 10;
      } else if (isR) {
        let no = Math.max(clip.in + 0.2, oOut - dx);
        if (m.kind === 'video') no = Math.min(no, m.duration);
        clip.out = Math.round(no * 10) / 10;
      } else if (dragging && Math.abs(dx) > 0.2) moved = true;
      renderTimeline();
    };
    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      if (moved && dragging) {
        // reorder by drop x
        const idx = state.clips.indexOf(clip);
        const lay = layout();
        const tlRect = $('tl').getBoundingClientRect();
        const x = ev.clientX - tlRect.left;
        let ni = 0;
        for (let i = 0; i < lay.length; i++) { if (x > (lay[i].start + (lay[i].end - lay[i].start) / 2) * state.pxPerSec) ni = i + 1; }
        state.clips.splice(idx, 1);
        if (ni > idx) ni--;
        state.clips.splice(Math.min(ni, state.clips.length), 0, clip);
        state.clips.forEach((c, i) => { if (i === 0) c.transition = null; });
      }
      renderTimeline(); drawFrame();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    e.preventDefault(); e.stopPropagation();
  });
}
function attachTextHandlers(el, t, stype) {
  el.addEventListener('pointerdown', (e) => {
    state.selected = { type: stype || 'text', id: t.id };
    renderTimeline(); renderProps();
    const isL = e.target.classList.contains('l'), isR = e.target.classList.contains('r');
    const startX = e.clientX, oS = t.start, oE = t.end, px = state.pxPerSec;
    const onMove = (ev) => {
      const dx = (startX - ev.clientX) / px;
      if (isL) t.start = Math.min(Math.max(0, oS - dx), t.end - 0.3);
      else if (isR) t.end = Math.max(t.start + 0.3, oE - dx);
      else { const d = oE - oS; let ns = Math.max(0, oS - dx); t.start = ns; t.end = ns + d; }
      t.start = Math.round(t.start * 10) / 10; t.end = Math.round(t.end * 10) / 10;
      renderTimeline();
    };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); renderTimeline(); drawFrame(); };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
    e.preventDefault(); e.stopPropagation();
  });
}

/* ---------- playhead & ruler ---------- */
function updatePlayhead() {
  $('playhead').style.left = (state.t * state.pxPerSec) + 'px';
  $('timecode').textContent = fmtT(state.t) + ' / ' + fmtT(totalDur());
}
function seekTo(t) { state.t = Math.max(0, Math.min(t, totalDur())); syncMedia(true); updatePlayhead(); drawFrame(); }
$('ruler').addEventListener('pointerdown', (e) => {
  const r = $('tl').getBoundingClientRect();
  const toT = (ev) => seekTo((ev.clientX - r.left) / state.pxPerSec);
  toT(e);
  const mv = (ev) => toT(ev);
  const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
});
$('zoom').addEventListener('input', (e) => { state.pxPerSec = +e.target.value; renderTimeline(); });

/* ---------- playback engine ---------- */
let rafId = null, lastTs = 0;
function activeAt(t) {
  return layout().filter(({ start, end }) => t >= start && t < end);
}
function syncMedia(force) {
  const act = activeAt(state.t);
  const activeClips = new Set(act.map(a => a.clip.id));
  state.clips.forEach(c => {
    const m = state.media[c.mediaId];
    if (!m || m.kind !== 'video' || !m.el) return;
    if (activeClips.has(c.id)) {
      const seg = layout().find(x => x.clip.id === c.id);
      const want = c.in + Math.max(0, state.t - seg.start);
      if (force || Math.abs(m.el.currentTime - want) > 0.35) { try { m.el.currentTime = want; } catch (e) {} }
      m.el.muted = false; m.el.volume = c.volume;
      if (state.playing && m.el.paused) m.el.play().catch(() => {});
      if (!state.playing && !m.el.paused) m.el.pause();
    } else { if (!m.el.paused) m.el.pause(); m.el.muted = true; }
  });
  [['music', state.music], ['voice', state.voice]].forEach(([lst, arr]) => {
    arr.forEach(mu => {
      const m = state.media[mu.mediaId];
      if (!m || !m.elA) { if (m && !m.elA) { m.elA = new Audio(m.url); m.elA.preload = 'auto'; } if (!m || !m.elA) return; }
      const a = m.elA, want = state.t - mu.offset;
      if (state.playing && want >= 0 && want < m.duration) {
        a.volume = mu.volume;
        if (force || Math.abs(a.currentTime - want) > 0.35) { try { a.currentTime = want; } catch (e) {} }
        if (a.paused) a.play().catch(() => {});
      } else if (!a.paused) a.pause();
    });
  });
}
function loop(ts) {
  if (!state.playing) return;
  const dt = (ts - lastTs) / 1000; lastTs = ts;
  state.t += dt;
  if (state.t >= totalDur()) { state.t = totalDur(); pauseAll(); }
  syncMedia(false); updatePlayhead(); drawFrame();
  if (state.playing) rafId = requestAnimationFrame(loop);
}
function play() {
  if (state.t >= totalDur() - 0.05) state.t = 0;
  state.playing = true; $('btn-play').textContent = '⏸';
  lastTs = performance.now(); syncMedia(true);
  rafId = requestAnimationFrame(loop);
}
function pauseAll() {
  state.playing = false; $('btn-play').textContent = '▶';
  Object.values(state.media).forEach(m => { if (m.el && !m.el.paused) m.el.pause(); if (m.elA && !m.elA.paused) m.elA.pause(); });
}
$('btn-play').onclick = () => state.playing ? pauseAll() : play();
$('btn-stop').onclick = () => { pauseAll(); seekTo(0); };

/* ---------- preview drawing ---------- */
const canvas = $('preview'), ctx = canvas.getContext('2d');
function fitCanvas() {
  const [w, h] = outSize();
  const maxH = $('preview-wrap').clientHeight - 20, maxW = $('preview-wrap').clientWidth - 20;
  const s = Math.min(maxW / w, maxH / h);
  canvas.width = Math.round(w * s); canvas.height = Math.round(h * s);
  canvas.style.width = canvas.width + 'px'; canvas.style.height = canvas.height + 'px';
}
function drawCover(c, src, sw, sh, alpha) {
  if (!sw || !sh) return;
  const s = Math.max(c.canvas.width / sw, c.canvas.height / sh);
  const dw = sw * s, dh = sh * s;
  c.globalAlpha = alpha;
  c.drawImage(src, (c.canvas.width - dw) / 2, (c.canvas.height - dh) / 2, dw, dh);
  c.globalAlpha = 1;
}
function drawClipSrc(c, m, W, H, alpha, dx, dy) {
  const src = (m.kind === 'video' && m.el && m.el.readyState >= 2) ? m.el : (m.kind === 'image' && m.img) ? m.img : null;
  if (!src) return;
  const sw = m.kind === 'video' ? m.el.videoWidth : m.img.naturalWidth;
  const sh = m.kind === 'video' ? m.el.videoHeight : m.img.naturalHeight;
  if (!sw || !sh) return;
  const s = Math.max(W / sw, H / sh);
  const dw = sw * s, dh = sh * s;
  c.globalAlpha = alpha;
  c.drawImage(src, (W - dw) / 2 + (dx || 0), (H - dh) / 2 + (dy || 0), dw, dh);
  c.globalAlpha = 1;
}
function drawFrame() {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const W = canvas.width, H = canvas.height;
  const lay = layout();
  const act = lay.filter(({ start, end }) => state.t >= start && state.t < end);
  act.forEach(({ clip, start, ov }) => {
    const m = state.media[clip.mediaId]; if (!m) return;
    const tr = transType(clip);
    if (ov > 0 && tr && state.t < start + ov && tr !== 'fade') {
      const p = Math.min(1, Math.max(0, (state.t - start) / ov));
      ctx.save();
      if (tr === 'wipeleft') { ctx.beginPath(); ctx.rect(0, 0, W * p, H); ctx.clip(); drawClipSrc(ctx, m, W, H, 1); }
      else if (tr === 'wiperight') { ctx.beginPath(); ctx.rect(W * (1 - p), 0, W * p, H); ctx.clip(); drawClipSrc(ctx, m, W, H, 1); }
      else if (tr === 'slideup') drawClipSrc(ctx, m, W, H, 1, 0, H * (1 - p));
      else if (tr === 'slidedown') drawClipSrc(ctx, m, W, H, 1, 0, -H * (1 - p));
      else if (tr === 'circleopen') { const r = p * Math.hypot(W, H) / 2; ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.max(1, r), 0, 7); ctx.clip(); drawClipSrc(ctx, m, W, H, 1); }
      else drawClipSrc(ctx, m, W, H, 1);
      ctx.restore();
      return;
    }
    let alpha = 1;
    if (ov > 0 && state.t < start + ov) alpha = (state.t - start) / ov;
    drawClipSrc(ctx, m, W, H, alpha);
  });
  state.removals.filter(r => state.t >= r.start && state.t <= r.end).forEach(r => drawRemovalPreview(r, W, H));
  state.texts.filter(t => state.t >= t.start && state.t <= t.end).forEach(t => drawTextOn(ctx, t, W, H));
}
const _tmpc = document.createElement('canvas');
function removalRect(r, W, H) { return [r.xPct * W, r.yPct * H, r.wPct * W, r.hPct * H]; }
function drawRemovalPreview(r, W, H) {
  const [x, y, w, h] = removalRect(r, W, H);
  if (w < 2 || h < 2) return;
  // approximate preview: blur patch (export uses real delogo interpolation / boxblur)
  const k = r.mode === 'blur' ? 10 : 6;
  _tmpc.width = Math.max(2, Math.round(w / k)); _tmpc.height = Math.max(2, Math.round(h / k));
  const t = _tmpc.getContext('2d');
  t.drawImage(canvas, x, y, w, h, 0, 0, _tmpc.width, _tmpc.height);
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(_tmpc, 0, 0, _tmpc.width, _tmpc.height, x, y, w, h);
  if (selIs('removal', r.id)) { ctx.setLineDash([6, 4]); ctx.strokeStyle = '#22c07a'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h); ctx.fillStyle = '#22c07a'; ctx.fillRect(x + w - 8, y + h - 8, 12, 12); }
  ctx.restore();
}
function textFont(t, H) { return `700 ${Math.round(H * t.sizePct / 100)}px Cairo, sans-serif`; }
function drawTextOn(c, t, W, H) {
  c.font = textFont(t, H);
  const tw = c.measureText(t.content).width;
  const pad = H * 0.012;
  const boxW = tw + pad * 2, boxH = H * t.sizePct / 100 * 1.5;
  const x = (W - boxW) * t.xPct, y = (H - boxH) * t.yPct;
  c.save();
  if (t.bg) { c.fillStyle = t.bg; roundRect(c, x, y, boxW, boxH, 10); c.fill(); }
  c.font = textFont(t, H);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = Math.max(2, H * t.sizePct / 100 / 8); c.strokeStyle = 'rgba(0,0,0,.85)';
  c.strokeText(t.content, x + boxW / 2, y + boxH / 2);
  c.fillStyle = t.color; c.fillText(t.content, x + boxW / 2, y + boxH / 2);
  c.restore();
}
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

/* drag texts on preview */
canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  const px = e.clientX - r.left, py = e.clientY - r.top;
  { // removal box drag / resize
    const rm = state.removals.filter(q => state.t >= q.start && state.t <= q.end).reverse().find(q => {
      const [x, y, w, h] = removalRect(q, canvas.width, canvas.height); return px >= x - 6 && px <= x + w + 12 && py >= y - 6 && py <= y + h + 12; });
    if (rm) {
      state.selected = { type: 'removal', id: rm.id }; renderTimeline(); renderProps();
      const [x, y, w, h] = removalRect(rm, canvas.width, canvas.height);
      const resize = px > x + w - 16 && py > y + h - 16;
      const offx = px - x, offy = py - y;
      const mv = (ev) => {
        const mx = ev.clientX - r.left, my = ev.clientY - r.top;
        if (resize) { rm.wPct = Math.max(0.03, Math.min(1 - rm.xPct, (mx - x) / canvas.width)); rm.hPct = Math.max(0.03, Math.min(1 - rm.yPct, (my - y) / canvas.height)); }
        else { rm.xPct = Math.max(0, Math.min(1 - rm.wPct, (mx - offx) / canvas.width)); rm.yPct = Math.max(0, Math.min(1 - rm.hPct, (my - offy) / canvas.height)); }
        drawFrame();
      };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); renderProps(); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      e.preventDefault(); return;
    }
  }
  const t = state.texts.filter(t => state.t >= t.start && state.t <= t.end).reverse().find(t => {
    ctx.font = textFont(t, canvas.height);
    const tw = ctx.measureText(t.content).width, pad = canvas.height * 0.012;
    const bw = tw + pad * 2, bh = canvas.height * t.sizePct / 100 * 1.5;
    const x = (canvas.width - bw) * t.xPct, y = (canvas.height - bh) * t.yPct;
    return px >= x && px <= x + bw && py >= y && py <= y + bh;
  });
  if (!t) return;
  state.selected = { type: 'text', id: t.id }; renderTimeline(); renderProps();
  const onMove = (ev) => {
    ctx.font = textFont(t, canvas.height);
    const tw = ctx.measureText(t.content).width, pad = canvas.height * 0.012;
    const bw = tw + pad * 2, bh = canvas.height * t.sizePct / 100 * 1.5;
    t.xPct = Math.max(0, Math.min(1, (ev.clientX - r.left - bw / 2) / (canvas.width - bw)));
    t.yPct = Math.max(0, Math.min(1, (ev.clientY - r.top - bh / 2) / (canvas.height - bh)));
    drawFrame();
  };
  const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
  window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
  e.preventDefault();
});

/* ---------- toolbar actions ---------- */
$('btn-split').onclick = () => {
  if (!state.selected || state.selected.type !== 'clip') return toast('اختار مقطع فيديو الأول');
  const clip = state.clips.find(c => c.id === state.selected.id); if (!clip) return;
  const seg = layout().find(x => x.clip.id === clip.id);
  const at = state.t;
  if (at <= seg.start + 0.15 || at >= seg.end - 0.15) return toast('حرّك المؤشر لجوا المقطع عشان تقص');
  const cutIn = clip.in + (at - seg.start);
  const idx = state.clips.indexOf(clip);
  const c2 = { ...clip, id: uid('c'), in: cutIn, transition: null };
  clip.out = cutIn;
  state.clips.splice(idx + 1, 0, c2);
  state.selected = { type: 'clip', id: c2.id };
  renderTimeline(); renderProps(); drawFrame();
  toast('اتقص المقطع ✂️');
};
$('btn-del').onclick = () => {
  if (!state.selected) return toast('مفيش حاجة محددة');
  const { type, id } = state.selected;
  if (type === 'clip') state.clips = state.clips.filter(c => c.id !== id);
  if (type === 'text') state.texts = state.texts.filter(t => t.id !== id);
  if (type === 'music') state.music = state.music.filter(m => m.id !== id);
  if (type === 'voice') state.voice = state.voice.filter(m => m.id !== id);
  if (type === 'removal') state.removals = state.removals.filter(m => m.id !== id);
  state.selected = null;
  renderTimeline(); renderProps(); drawFrame();
  toast('اتحذف 🗑️');
};
$('btn-addtext').onclick = () => {
  const t0 = state.t;
  const nt = { id: uid('t'), content: 'اكتب هنا', color: '#ffffff', bg: '', sizePct: 6, xPct: 0.5, yPct: 0.45, start: t0, end: Math.min(t0 + 3, Math.max(t0 + 3, totalDur())) };
  state.texts.push(nt);
  state.selected = { type: 'text', id: nt.id };
  renderTimeline(); renderProps(); drawFrame();
  toast('اتضاف نص — عدّله من لوحة الخصائص 📝');
};
$('aspect').onchange = (e) => { state.aspect = e.target.value; fitCanvas(); drawFrame(); };
$('quality').onchange = (e) => { state.quality = e.target.value; };
$('quality').value = state.quality;

/* ---------- import buttons ---------- */
$('btn-import').onclick = () => $('file-input').click();
$('file-input').onchange = async (e) => {
  for (const f of e.target.files) await addMediaFromBlob(f, f.name);
  e.target.value = '';
};
$('btn-demo').onclick = loadDemo;
$('btn-ai').onclick = () => {
  if (!state.clips.length) return toast('ضيف فيديو للتايم لاين الأول');
  const rm = { id: uid('rm'), xPct: 0.35, yPct: 0.4, wPct: 0.3, hPct: 0.15, start: Math.round(state.t * 10) / 10, end: Math.round((state.t + 3) * 10) / 10, mode: 'fill' };
  state.removals.push(rm); state.selected = { type: 'removal', id: rm.id };
  renderTimeline(); renderProps(); drawFrame();
  toast('ظلّل العنصر اللي عايز تشيله: اسحب المربع الأخضر على الشاشة وكبّره من الركن 🪄');
};
$('btn-open').onclick = () => $('proj-input').click();

/* ---------- voiceover ---------- */
let recorder = null, recChunks = [], recStartT = 0;
$('recbtn').onclick = async () => {
  if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recChunks = []; recStartT = state.t;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => recChunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      $('recbtn').classList.remove('rec'); $('recbtn').textContent = '🎤 تسجيل فويس أوفر';
      try {
        const webm = new Blob(recChunks, { type: 'audio/webm' });
        const wav = await webmToWav(webm);
        const m = await addMediaFromBlob(wav, 'تسجيل صوتي ' + new Date().toLocaleTimeString('ar-EG') + '.wav', 'audio');
        state.voice.push({ id: uid('vo'), mediaId: m.id, volume: 1, offset: Math.round(recStartT * 10) / 10 });
        renderTimeline(); drawFrame();
        toast('التسجيل اتضاف لمسار التعليق الصوتي 🎤✅');
      } catch (e) { toast('حصلت مشكلة في التسجيل'); console.error(e); }
    };
    recorder.start();
    $('recbtn').classList.add('rec'); $('recbtn').textContent = '⏹ وقّف التسجيل';
    toast('بيشغّل التسجيل من عند المؤشر... اتكلم دلوقتي 🎤');
  } catch (e) { toast('محتاج إذن المايك عشان التسجيل'); }
};
async function webmToWav(blob) {
  const ab = await blob.arrayBuffer();
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const buf = await ac.decodeAudioData(ab);
  const ch = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + ch.length * 2));
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); out.setUint32(4, 36 + ch.length * 2, true); ws(8, 'WAVEfmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  ws(36, 'data'); out.setUint32(40, ch.length * 2, true);
  for (let i = 0; i < ch.length; i++) { const v = Math.max(-1, Math.min(1, ch[i])); out.setInt16(44 + i * 2, v * 0x7fff, true); }
  return new Blob([out.buffer], { type: 'audio/wav' });
}
