/* استوديو المونتاج — properties, save/load, export engine */
'use strict';

/* ---------- properties panel ---------- */
function renderProps() {
  const b = $('props-body');
  const sel = state.selected;
  if (!sel) { b.innerHTML = '<span class="hint">اختار مقطع أو نص من التايم لاين عشان تعدّل خصائصه.</span>'; return; }
  if (sel.type === 'clip') {
    const c = state.clips.find(x => x.id === sel.id); if (!c) return;
    const m = state.media[c.mediaId];
    b.innerHTML = `
      <div class="prow"><label>المقطع</label><input type="text" value="${esc(m.name)}" disabled></div>
      <div class="prow"><label>البداية (ثانية)</label><input id="p-in" type="number" step="0.1" min="0" value="${c.in}"></div>
      <div class="prow"><label>النهاية (ثانية)</label><input id="p-out" type="number" step="0.1" min="0" value="${c.out}"></div>
      ${m.kind === 'video' ? `<div class="prow"><label>صوت المقطع: <span id="p-volv">${Math.round(c.volume * 100)}%</span></label><input id="p-vol" type="range" min="0" max="100" value="${Math.round(c.volume * 100)}"></div>` : ''}
      ${m.kind === 'image' ? `<div class="prow"><label>مدة الصورة (ثانية)</label><input id="p-dur" type="number" step="0.5" min="0.5" value="${clipDur(c)}"></div>` : ''}
      <div class="prow"><label>الانتقال مع اللي قبله</label>
        <div class="pbtns" id="p-trans">
          <button data-tr="" class="${!transType(c) ? 'on' : ''}">🚫 بدون</button>
          ${Object.keys(TRANS_TYPES).map(k => `<button data-tr="${k}" class="${transType(c) === k ? 'on' : ''}">${TRANS_TYPES[k]}</button>`).join('')}
        </div></div>`;
    $('p-in').onchange = (e) => { c.in = Math.max(0, Math.min(+e.target.value, c.out - 0.2)); renderTimeline(); drawFrame(); };
    $('p-out').onchange = (e) => { c.out = Math.max(c.in + 0.2, +e.target.value); if (m.kind === 'video') c.out = Math.min(c.out, m.duration); renderTimeline(); drawFrame(); };
    if ($('p-vol')) $('p-vol').oninput = (e) => { c.volume = +e.target.value / 100; $('p-volv').textContent = e.target.value + '%'; };
    if ($('p-dur')) $('p-dur').onchange = (e) => { const d = Math.max(0.5, +e.target.value); c.out = c.in + d; renderTimeline(); drawFrame(); };
    $('p-trans').querySelectorAll('[data-tr]').forEach(btn => btn.onclick = () => {
      const i = state.clips.indexOf(c);
      if (i === 0) return toast('أول مقطع ميحتاجش انتقال');
      c.transition = btn.dataset.tr || null; renderTimeline(); renderProps(); drawFrame();
    });
  } else if (sel.type === 'text') {
    const t = state.texts.find(x => x.id === sel.id); if (!t) return;
    const colors = ['#ffffff', '#ffd02f', '#4f8cff', '#22c07a', '#ff5c5c', '#000000'];
    b.innerHTML = `
      <div class="prow"><label>النص</label><textarea id="p-txt" rows="2">${esc(t.content)}</textarea></div>
      <div class="prow"><label>اللون</label><div class="colors">${colors.map(c => `<div class="sw ${t.color === c ? 'sel' : ''}" data-c="${c}" style="background:${c}"></div>`).join('')}</div></div>
      <div class="prow"><label>الحجم: <span id="p-szv">${t.sizePct}%</span></label><input id="p-sz" type="range" min="2" max="15" step="0.5" value="${t.sizePct}"></div>
      <div class="prow"><label>خلفية النص</label><div class="pbtns"><button id="p-bg" class="${t.bg ? 'on' : ''}">${t.bg ? '✅ شغالة' : 'من غير خلفية'}</button></div></div>
      <div class="prow"><label>المكان (أو اسحبه على الشاشة)</label><div class="posbtns">
        ${['↖️ فوق شمال', '⬆️ فوق', '↗️ فوق يمين', '⬅️ نص شمال', '⏺️ النص', '➡️ نص يمين', '↙️ تحت شمال', '⬇️ تحت', '↘️ تحت يمين'].map((l, i) => `<button data-p="${i}">${l}</button>`).join('')}
      </div></div>
      <div class="prow"><label>من (ثانية)</label><input id="p-ts" type="number" step="0.1" min="0" value="${t.start}"></div>
      <div class="prow"><label>لحد (ثانية)</label><input id="p-te" type="number" step="0.1" min="0" value="${t.end}"></div>`;
    $('p-txt').oninput = (e) => { t.content = e.target.value; renderTimeline(); drawFrame(); };
    b.querySelectorAll('.sw').forEach(s => s.onclick = () => { t.color = s.dataset.c; renderProps(); drawFrame(); });
    $('p-sz').oninput = (e) => { t.sizePct = +e.target.value; $('p-szv').textContent = e.target.value + '%'; drawFrame(); };
    $('p-bg').onclick = () => { t.bg = t.bg ? '' : 'rgba(0,0,0,.55)'; renderProps(); drawFrame(); };
    b.querySelectorAll('[data-p]').forEach(btn => btn.onclick = () => {
      const p = +btn.dataset.p;
      t.xPct = [0, .5, 1][p % 3]; t.yPct = [0.06, 0.45, 0.85][Math.floor(p / 3)];
      drawFrame();
    });
    $('p-ts').onchange = (e) => { t.start = Math.max(0, Math.min(+e.target.value, t.end - 0.3)); renderTimeline(); drawFrame(); };
    $('p-te').onchange = (e) => { t.end = Math.max(t.start + 0.3, +e.target.value); renderTimeline(); drawFrame(); };
  } else if (sel.type === 'removal') {
    const r = state.removals.find(x => x.id === sel.id); if (!r) return;
    const pc = (v) => Math.round(v * 100);
    b.innerHTML = `
      <div class="prow"><label>🪄 إزالة عنصر: اسحب المربع الأخضر على الفيديو وكبّره من الركن</label></div>
      <div class="prow"><label>الطريقة</label><div class="pbtns">
        <button data-m="fill" class="${r.mode !== 'blur' ? 'on' : ''}">تعبئة من اللي حواليه</button><button data-m="blur" class="${r.mode === 'blur' ? 'on' : ''}">طمس</button></div></div>
      <div class="prow"><label>المكان أفقي: <span id="r-xv">${pc(r.xPct)}%</span></label><input id="r-x" type="range" min="0" max="95" value="${pc(r.xPct)}"></div>
      <div class="prow"><label>المكان رأسي: <span id="r-yv">${pc(r.yPct)}%</span></label><input id="r-y" type="range" min="0" max="95" value="${pc(r.yPct)}"></div>
      <div class="prow"><label>العرض: <span id="r-wv">${pc(r.wPct)}%</span></label><input id="r-w" type="range" min="3" max="100" value="${pc(r.wPct)}"></div>
      <div class="prow"><label>الارتفاع: <span id="r-hv">${pc(r.hPct)}%</span></label><input id="r-h" type="range" min="3" max="100" value="${pc(r.hPct)}"></div>
      <div class="prow"><label>من (ثانية)</label><input id="r-ts" type="number" step="0.1" min="0" value="${r.start}"></div>
      <div class="prow"><label>لحد (ثانية)</label><input id="r-te" type="number" step="0.1" min="0" value="${r.end}"></div>
      <div class="hint">المعاينة تقريبية (طمس). الناتج النهائي بيتعمل وقت التصدير. الأنسب للعناصر الصغيرة زي لوجو أو علامة مائية أو نص.</div>`;
    b.querySelectorAll('[data-m]').forEach(btn => btn.onclick = () => { r.mode = btn.dataset.m; renderProps(); renderTimeline(); drawFrame(); });
    [['x', 'xPct'], ['y', 'yPct'], ['w', 'wPct'], ['h', 'hPct']].forEach(([k, f]) => $('r-' + k).oninput = (e) => {
      r[f] = +e.target.value / 100;
      r.wPct = Math.min(r.wPct, 1 - r.xPct); r.hPct = Math.min(r.hPct, 1 - r.yPct);
      $('r-' + k + 'v').textContent = e.target.value + '%'; drawFrame(); });
    $('r-ts').onchange = (e) => { r.start = Math.max(0, Math.min(+e.target.value, r.end - 0.2)); renderTimeline(); drawFrame(); };
    $('r-te').onchange = (e) => { r.end = Math.max(r.start + 0.2, +e.target.value); renderTimeline(); drawFrame(); };
  } else if (sel.type === 'music' || sel.type === 'voice') {
    const arr = sel.type === 'music' ? state.music : state.voice;
    const mu = arr.find(x => x.id === sel.id); if (!mu) return;
    const m = state.media[mu.mediaId];
    b.innerHTML = `
      <div class="prow"><label>${sel.type === 'voice' ? 'التعليق الصوتي 🎤' : 'الموسيقى 🎵'}</label><input type="text" value="${esc(m.name)}" disabled></div>
      <div class="prow"><label>مستوى الصوت: <span id="p-mvolv">${Math.round(mu.volume * 100)}%</span></label><input id="p-mvol" type="range" min="0" max="100" value="${Math.round(mu.volume * 100)}"></div>
      <div class="prow"><label>يبدأ بعد (ثانية)</label><input id="p-moff" type="number" step="0.1" min="0" value="${mu.offset}"></div>`;
    $('p-mvol').oninput = (e) => { mu.volume = +e.target.value / 100; $('p-mvolv').textContent = e.target.value + '%'; };
    $('p-moff').onchange = (e) => { mu.offset = Math.max(0, +e.target.value); renderTimeline(); };
  }
}

/* ---------- save / load project ---------- */
$('btn-save').onclick = () => {
  const data = {
    app: 'montage-studio', version: 1,
    aspect: state.aspect, quality: state.quality,
    media: Object.values(state.media).map(m => ({ id: m.id, kind: m.kind, name: m.name, mime: m.mime, dataURL: m.dataURL })),
    clips: state.clips, texts: state.texts, music: state.music, voice: state.voice, removals: state.removals,
  };
  if (data.media.some(m => !m.dataURL)) toast('ثانية واحدة، بنجهّز الملفات للحفظ...');
  const trySave = () => {
    if (data.media.some(m => !m.dataURL)) return setTimeout(trySave, 500);
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'مشروع-مونتاج.montaj.json'; a.click();
    toast('المشروع اتحفظ 💾');
  };
  trySave();
};
$('proj-input').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.app !== 'montage-studio') throw new Error('bad file');
    pauseAll();
    state.media = {}; state.clips = data.clips || []; state.texts = data.texts || []; state.music = data.music || []; state.voice = data.voice || []; state.removals = data.removals || [];
    state.aspect = data.aspect || '9:16'; state.quality = data.quality || '720'; state.selected = null; state.t = 0;
    $('aspect').value = state.aspect; $('quality').value = state.quality;
    for (const md of data.media) {
      const blob = await (await fetch(md.dataURL)).blob();
      const url = URL.createObjectURL(blob);
      const m = { ...md, url, el: null, img: null, thumb: null, duration: 3 };
      if (m.kind === 'video') {
        const v = document.createElement('video');
        v.src = url; v.muted = true; v.preload = 'auto'; v.playsInline = true;
        await new Promise((res) => { v.onloadedmetadata = res; v.onerror = res; });
        m.duration = v.duration || 5; m.el = v; m.thumb = await grabThumb(v);
      } else if (m.kind === 'image') {
        const img = new Image();
        await new Promise((res) => { img.onload = res; img.onerror = res; img.src = url; });
        m.img = img; m.thumb = url; m.duration = 3;
      } else {
        const a = new Audio(); a.src = url; a.preload = 'auto';
        await new Promise((res) => { a.onloadedmetadata = res; a.onerror = res; });
        m.duration = a.duration || 5;
      }
      state.media[m.id] = m;
    }
    fitCanvas(); renderMediaList(); renderTimeline(); renderProps(); drawFrame();
    toast('المشروع اتفتح 📂✅');
  } catch (err) { console.error(err); toast('الملف ده مش مشروع مونتاج صالح'); }
};

/* ---------- export ---------- */
let exporting = false, exportFF = null;
$('ov-cancel').onclick = () => { if (exportFF) { try { exportFF.terminate(); } catch (e) {} exportFF = null; } exporting = false; $('overlay').style.display = 'none'; toast('اتلغى التصدير'); };
$('ov-close').onclick = () => { $('overlay').style.display = 'none'; };

function setProg(pct, msg) {
  $('pbar').firstElementChild.style.width = Math.round(pct * 100) + '%';
  if (msg) $('pstatus').textContent = msg;
}

async function probeAudio(ffmpeg, name) {
  // detect audio stream by running -i and parsing logs
  let has = false;
  const h = ({ message }) => { if (/Stream #.*Audio:/.test(message)) has = true; };
  ffmpeg.on('log', h);
  try { await ffmpeg.exec(['-hide_banner', '-i', name, '-f', 'null', '-t', '0.01', '-']); } catch (e) {}
  ffmpeg.off('log', h);
  return has;
}

async function renderTextPNG(t, W, H) {
  await document.fonts.load(`700 ${Math.round(H * t.sizePct / 100)}px Cairo`);
  const c = document.createElement('canvas');
  const cx = c.getContext('2d');
  cx.font = textFont(t, H);
  const tw = cx.measureText(t.content).width;
  const pad = H * 0.012;
  c.width = Math.ceil(tw + pad * 2); c.height = Math.ceil(H * t.sizePct / 100 * 1.5);
  const c2 = c.getContext('2d');
  if (t.bg) { c2.fillStyle = t.bg; roundRect(c2, 0, 0, c.width, c.height, 10); c2.fill(); }
  c2.font = textFont(t, H); c2.textAlign = 'center'; c2.textBaseline = 'middle';
  c2.lineWidth = Math.max(2, H * t.sizePct / 100 / 8); c2.strokeStyle = 'rgba(0,0,0,.85)';
  c2.strokeText(t.content, c.width / 2, c.height / 2);
  c2.fillStyle = t.color; c2.fillText(t.content, c.width / 2, c.height / 2);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

async function doExport() {
  if (exporting) return;
  if (!state.clips.length) return toast('ضيف مقاطع فيديو أو صور للتايم لاين الأول');
  pauseAll();
  exporting = true;
  $('overlay').style.display = 'flex';
  $('ov-title').textContent = 'جاري التصدير...';
  $('ov-progress').style.display = 'block'; $('ov-result').style.display = 'none';
  setProg(0, 'بنجهّز الملفات...');
  try {
    const { FFmpeg } = FFmpegWASM;
    const { fetchFile, toBlobURL } = FFmpegUtil;
    const isFile = location.protocol === 'file:';
    const ffmpeg = isFile ? createFileFF() : new FFmpeg();
    exportFF = ffmpeg;
    const [W, H] = outSize();
    const total = totalDur();

    // 1. load core
    setProg(0.02, 'بنحمّل محرك المونتاج (أول مرة بس)…');
    let cfg;
    if (isFile) {
      cfg = undefined; // createFileFF loads the core by itself
    } else {
      const local = new URL('./vendor/', location.href).href;
      const umd = (b) => toBlobURL(b, 'text/javascript');
      try {
        cfg = { coreURL: await umd(local + 'ffmpeg-core.js'), wasmURL: await toBlobURL(local + 'ffmpeg-core.wasm', 'application/wasm') };
      } catch (e) {
        cfg = { coreURL: await umd('https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.js'), wasmURL: await toBlobURL('https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.wasm', 'application/wasm') };
      }
    }
    ffmpeg.on('progress', ({ progress }) => { if (isFinite(progress)) setProg(0.1 + Math.min(1, Math.max(0, progress)) * 0.85, 'بيشتغل على الفيديو… ' + Math.round(progress * 100) + '%'); });
    await ffmpeg.load(cfg);
    if (!exporting) return;
    setProg(0.06, 'بنكتب الملفات…');

    // 2. write inputs
    const lay = layout();
    const usedIds = [];
    lay.forEach(({ clip }) => { if (!usedIds.includes(clip.mediaId)) usedIds.push(clip.mediaId); });
    state.music.concat(state.voice).forEach(mu => { if (!usedIds.includes(mu.mediaId)) usedIds.push(mu.mediaId); });
    const fname = {};
    for (const id of usedIds) {
      const m = state.media[id];
      let ext = (m.name.match(/\.(\w{2,4})$/) || [])[1] || (m.kind === 'video' ? 'mp4' : m.kind === 'image' ? 'png' : 'mp3');
      const fn = 'in' + usedIds.indexOf(id) + '.' + ext.toLowerCase();
      fname[id] = fn;
      let data;
      if (m.dataURL) data = await fetchFile(m.dataURL);
      else data = await fetchFile(m.url);
      await ffmpeg.writeFile(fn, data);
    }
    // text PNGs
    const txts = state.texts.filter(t => t.end > 0 && t.start < total && t.content.trim());
    for (let i = 0; i < txts.length; i++) {
      await ffmpeg.writeFile('txt' + i + '.png', await renderTextPNG(txts[i], W, H));
    }
    if (!exporting) return;
    setProg(0.09, 'بنحلل الصوت…');
    // probe audio for video inputs
    const hasA = {};
    for (const id of usedIds) { const m = state.media[id]; hasA[id] = m.kind === 'audio' ? true : m.kind === 'image' ? false : await probeAudio(ffmpeg, fname[id]); }
    if (!exporting) return;

    // 3. build args
    const args = [];
    const imgDur = {};
    lay.forEach(({ clip }) => {
      const m = state.media[clip.mediaId];
      if (m.kind === 'image') imgDur[clip.mediaId] = Math.max(imgDur[clip.mediaId] || 0, clipDur(clip));
    });
    const inputIdx = {};
    usedIds.forEach(id => {
      const m = state.media[id];
      inputIdx[id] = args.filter((x, i) => args[i - 1] === '-i').length;
      if (m.kind === 'image') args.push('-loop', '1', '-t', String(imgDur[id] || 3), '-i', fname[id]);
      else args.push('-i', fname[id]);
    });
    txts.forEach((t, i) => args.push('-i', 'txt' + i + '.png'));

    // video chain
    const f = [];
    lay.forEach(({ clip }, j) => {
      const m = state.media[clip.mediaId];
      f.push(`[${inputIdx[clip.mediaId]}:v]trim=start=${clip.in.toFixed(2)}:end=${clip.out.toFixed(2)},setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${j}]`);
    });
    let cur = '[v0]', curD = clipDur(lay[0].clip);
    for (let j = 1; j < lay.length; j++) {
      const ov = lay[j].ov;
      if (ov > 0) {
        f.push(`${cur}[v${j}]xfade=transition=${transType(lay[j].clip) || 'fade'}:duration=${ov.toFixed(2)}:offset=${(curD - ov).toFixed(2)}[x${j}]`);
        cur = `[x${j}]`; curD = curD + clipDur(lay[j].clip) - ov;
      } else {
        f.push(`${cur}[v${j}]concat=n=2:v=1:a=0[x${j}]`);
        cur = `[x${j}]`; curD += clipDur(lay[j].clip);
      }
    }
    // object removal (classic fill via delogo interpolation, or blur)
    state.removals.filter(r => r.end > 0 && r.start < total).forEach((r, i) => {
      let x = Math.max(2, Math.round(r.xPct * W)), y = Math.max(2, Math.round(r.yPct * H));
      let w = Math.min(Math.round(r.wPct * W), W - 2 - x), h = Math.min(Math.round(r.hPct * H), H - 2 - y);
      if (w < 4 || h < 4) return;
      const en = `enable='between(t,${r.start.toFixed(2)},${r.end.toFixed(2)})'`;
      if (r.mode === 'blur') {
        f.push(`${cur}split[ra${i}][rb${i}];[rb${i}]crop=${w}:${h}:${x}:${y},boxblur=${Math.max(6, Math.round(Math.min(w, h) / 5))}:3[rc${i}];[ra${i}][rc${i}]overlay=${x}:${y}:${en}[rv${i}]`);
      } else {
        f.push(`${cur}delogo=x=${x}:y=${y}:w=${w}:h=${h}:${en}[rv${i}]`);
      }
      cur = `[rv${i}]`;
    });
    // text overlays
    txts.forEach((t, i) => {
      const out = i === txts.length - 1 ? '[vfin]' : `[vt${i}]`;
      f.push(`${cur}[${usedIds.length + i}:v]overlay=x='(W-w)*${t.xPct.toFixed(3)}':y='(H-h)*${t.yPct.toFixed(3)}':enable='between(t,${t.start.toFixed(2)},${t.end.toFixed(2)})'${out}`);
      cur = out;
    });
    if (txts.length === 0) f.push(`${cur}copy[vfin]`);

    // audio chain
    const aSegs = [];
    lay.forEach(({ clip }, j) => {
      if (hasA[clip.mediaId] && state.media[clip.mediaId].kind === 'video') {
        f.push(`[${inputIdx[clip.mediaId]}:a]atrim=start=${clip.in.toFixed(2)}:end=${clip.out.toFixed(2)},asetpts=PTS-STARTPTS,volume=${clip.volume.toFixed(2)}[a${j}]`);
        aSegs.push(j);
      }
    });
    let audioLabels = [];
    if (aSegs.length) {
      let acur = `[a${aSegs[0]}]`;
      for (let k = 1; k < aSegs.length; k++) {
        const j = aSegs[k];
        const ov = lay[j].ov;
        if (ov > 0) f.push(`${acur}[a${j}]acrossfade=d=${ov.toFixed(2)}[aa${j}]`);
        else f.push(`${acur}[a${j}]concat=n=2:v=0:a=1[aa${j}]`);
        acur = `[aa${j}]`;
      }
      audioLabels.push(acur);
    }
    state.music.concat(state.voice).forEach((mu, k) => {
      const m = state.media[mu.mediaId];
      const dur = Math.max(0.1, Math.min(m.duration, total - mu.offset));
      f.push(`[${inputIdx[mu.mediaId]}:a]atrim=start=0:end=${dur.toFixed(2)},asetpts=PTS-STARTPTS,adelay=${Math.round(mu.offset * 1000)}|${Math.round(mu.offset * 1000)},volume=${mu.volume.toFixed(2)}[mu${k}]`);
      audioLabels.push(`[mu${k}]`);
    });
    let aOut;
    if (audioLabels.length === 0) { f.push(`anullsrc=r=44100:cl=stereo[an]`); aOut = '[an]'; }
    else if (audioLabels.length === 1) { f.push(`${audioLabels[0]}acopy[amix]`); aOut = '[amix]'; }
    else { f.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:normalize=0[amix]`); aOut = '[amix]'; }

    args.push('-filter_complex', f.join(';'));
    args.push('-map', '[vfin]', '-map', aOut);
    args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p', '-r', '30');
    args.push('-c:a', 'aac', '-b:a', '160k');
    args.push('-t', total.toFixed(2));
    args.push('-movflags', '+faststart', '-y', 'out.mp4');

    setProg(0.1, 'بيشتغل على الفيديو… 0%');
    const rc = await ffmpeg.exec(args, state.quality === '2160' ? -1 : 1200000);
    if (!exporting) return;
    if (rc !== 0) throw new Error('ffmpeg exited with code ' + rc);
    setProg(0.97, 'بنقرأ النتيجة…');
    const data = await ffmpeg.readFile('out.mp4');
    const blob = new Blob([data.buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);
    setProg(1, 'خلص! ✅');
    $('ov-progress').style.display = 'none';
    $('ov-result').style.display = 'block';
    $('ov-title').textContent = 'الفيديو جاهز 🎉';
    $('ov-video').src = url;
    $('ov-dl').href = url;
    $('ov-dl').download = 'مونتاج-' + new Date().toISOString().slice(0, 10) + '.mp4';
    $('ov-size').textContent = 'الحجم: ' + (blob.size / 1024 / 1024).toFixed(1) + ' ميجا — المدة: ' + fmtT(total);
    window.__lastExport = { ok: true, bytes: blob.size, duration: total };
    try { ffmpeg.terminate(); } catch (e) {}
    exportFF = null;
  } catch (err) {
    console.error(err);
    window.__lastExport = { ok: false, error: String(err && (err.message || err)) };
    $('ov-title').textContent = 'حصلت مشكلة في التصدير';
    $('pstatus').textContent = 'جرّب تقليل الجودة أو قصّر المقاطع. (' + String(err && (err.message || err)).slice(0, 120) + ')';
    try { if (exportFF) exportFF.terminate(); } catch (e) {}
    exportFF = null;
  }
  exporting = false;
}
$('btn-export').onclick = doExport;

/* ---------- file:// mode: classic blob worker + eval'd core (module workers and blob importScripts are blocked on file://) ---------- */
const MONTAJ_WORKER_SRC = `
let ffmpeg = null;
self.onmessage = async ({data:{id,type,data}}) => {
  const transfers = [];
  let res;
  try {
    if (type === 'LOAD') {
      const { coreCode, wasmBinary } = data;
      (0,eval)(coreCode);
      ffmpeg = await createFFmpegCore({ wasmBinary: wasmBinary });
      ffmpeg.setLogger((d) => self.postMessage({ type: 'LOG', data: d }));
      ffmpeg.setProgress((d) => self.postMessage({ type: 'PROGRESS', data: d }));
      res = true;
    } else if (type === 'EXEC') {
      const { args, timeout = -1 } = data;
      ffmpeg.setTimeout(timeout);
      ffmpeg.exec(...args);
      const r = ffmpeg.ret;
      ffmpeg.reset();
      res = r;
    } else if (type === 'WRITE_FILE') { ffmpeg.FS.writeFile(data.path, data.data); res = true; }
    else if (type === 'READ_FILE') { res = ffmpeg.FS.readFile(data.path, { encoding: data.encoding }); }
    else if (type === 'DELETE_FILE') { ffmpeg.FS.unlink(data.path); res = true; }
    else throw new Error('unknown message type ' + type);
  } catch (e) { self.postMessage({ id, type: 'ERROR', data: String(e && (e.stack || e.message || e)) }); return; }
  if (res instanceof Uint8Array) transfers.push(res.buffer);
  self.postMessage({ id, type, data: res }, transfers);
};
`;

function createFileFF() {
  const listeners = { log: [], progress: [] };
  let worker = null, idc = 0;
  const pending = {};
  function send(type, data, transfer) {
    return new Promise((res, rej) => { const id = ++idc; pending[id] = { res, rej }; worker.postMessage({ id, type, data }, transfer || []); });
  }
  return {
    on(ev, cb) { (listeners[ev] || (listeners[ev] = [])).push(cb); },
    off(ev, cb) { if (listeners[ev]) listeners[ev] = listeners[ev].filter((x) => x !== cb); },
    async load() {
      let coreCode = null, wasmBinary = null;
      // try bundled local files first (works when launched via the .bat with local file access)
      try {
        coreCode = await (await fetch('vendor/ffmpeg-core.js')).text();
        wasmBinary = await (await fetch('vendor/ffmpeg-core.wasm')).arrayBuffer();
      } catch (e) { /* fall back to CDN below */ }
      if (!coreCode || !wasmBinary || wasmBinary.byteLength < 1000000) {
        const base = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
        coreCode = await (await fetch(base + '/ffmpeg-core.js')).text();
        wasmBinary = await (await fetch(base + '/ffmpeg-core.wasm')).arrayBuffer();
      }
      worker = new Worker(URL.createObjectURL(new Blob([MONTAJ_WORKER_SRC], { type: 'text/javascript' })));
      worker.onmessage = ({ data }) => {
        if (data.type === 'LOG') (listeners.log || []).forEach((cb) => cb({ message: data.data }));
        else if (data.type === 'PROGRESS') (listeners.progress || []).forEach((cb) => cb(data.data));
        else if (data.id !== undefined && pending[data.id]) {
          const p = pending[data.id]; delete pending[data.id];
          if (data.type === 'ERROR') p.rej(new Error(String(data.data))); else p.res(data.data);
        }
      };
      await send('LOAD', { coreCode, wasmBinary }, [wasmBinary]);
    },
    writeFile: (path, data) => send('WRITE_FILE', { path, data }),
    readFile: (path) => send('READ_FILE', { path }),
    exec: (args, timeout) => send('EXEC', { args, timeout: timeout || -1 }),
    terminate: () => { try { if (worker) worker.terminate(); } catch (e) {} },
  };
}

/* ---------- init ---------- */
function init() {
  fitCanvas(); renderMediaList(); renderTimeline(); renderProps(); drawFrame();
}
window.addEventListener('resize', () => { fitCanvas(); drawFrame(); });
init();

/* ---------- self test (?selftest=1) ---------- */
if (location.search.includes('selftest')) {
  (async () => {
    const st = { steps: [] };
    try {
      st.steps.push('demo');
      await loadDemo();
      const vids = Object.values(state.media).filter(m => m.kind === 'video');
      const img = Object.values(state.media).find(m => m.kind === 'image');
      const mus = Object.values(state.media).find(m => m.kind === 'audio');
      if (vids.length < 2 || !img || !mus) throw new Error('demo assets missing');
      addToTimeline(vids[0]); addToTimeline(vids[1]); addToTimeline(img); addToTimeline(mus);
      st.steps.push('timeline ' + state.clips.length + ' clips, dur ' + totalDur().toFixed(1));
      // trim second clip + split first
      state.clips[1].in = 0.5; state.clips[1].out = 2.5;
      seekTo(2); state.selected = { type: 'clip', id: state.clips[0].id };
      $('btn-split').onclick();
      st.steps.push('split ok, clips ' + state.clips.length);
      // text
      state.texts.push({ id: uid('t'), content: 'تجربة المونتاج ✨', color: '#ffd02f', bg: 'rgba(0,0,0,.55)', sizePct: 7, xPct: 0.5, yPct: 0.15, start: 0.5, end: 4 });
      st.steps.push('text ok');
      // ensure a transition
      if (state.clips[1]) state.clips[1].transition = 'wipeleft';
      state.voice.push({ id: uid('vo'), mediaId: mus.id, volume: 1, offset: 1 });
      state.removals.push({ id: uid('rm'), xPct: 0.1, yPct: 0.5, wPct: 0.3, hPct: 0.2, start: 0.5, end: 3, mode: 'fill' });
      state.removals.push({ id: uid('rm'), xPct: 0.6, yPct: 0.1, wPct: 0.25, hPct: 0.2, start: 1, end: 4, mode: 'blur' });
      if (state.clips[2]) state.clips[2].transition = 'circleopen';
      state.aspect = '1:1'; state.quality = '720';
      $('aspect').value = '1:1';
      fitCanvas(); renderTimeline(); drawFrame();
      st.steps.push('render ok');
      // save/load round trip (in memory)
      st.steps.push('exporting');
      await doExport();
      const r = window.__lastExport;
      if (!r || !r.ok) throw new Error('export failed: ' + (r && r.error));
      st.steps.push('exported ' + r.bytes + ' bytes');
      st.ok = true; st.bytes = r.bytes;
      // auto-download for the harness
      $('ov-dl').click();
    } catch (e) { st.ok = false; st.error = String(e && (e.stack || e.message || e)); }
    window.__selftest = st;
    document.title = st.ok ? 'SELFTEST_OK' : 'SELFTEST_FAIL';
  })();
}
