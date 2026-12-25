(() => {
  const $ = (id) => document.getElementById(id);
  const api = window.palettekit;
  let palette = null;
  let materials = new Map();   // strip -> { own, mapped }: names in the model that belong to it, whatever the strip is called now
  let modelOpen = false;
  let timer = 0;

  const say = (text, kind = '') => { const m = $('msg'); m.textContent = text; m.className = 'msg ' + kind; };

  function setPalette(p) {
    palette = { ...p, map: { ...p.map }, strips: p.strips.map((s) => ({ ...s })) };
    materials = new Map(palette.strips.map((s) => [s, {
      own: Object.hasOwn(palette.map, s.name) ? null : s.name,
      mapped: Object.keys(palette.map).filter((k) => palette.map[k] === s.name),
    }]));
    $('empty').hidden = true; $('editor').hidden = false;
    render(); update();
  }

  function el(tag, props = {}, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  }

  function render() {
    const host = $('strips');
    host.replaceChildren();
    palette.strips.forEach((s, i) => {
      const gradient = Array.isArray(s.gradient);
      const name = el('input', { type: 'text', value: s.name, maxLength: 60, ariaLabel: 'Strip name' });
      name.addEventListener('input', () => { renameStrip(i, name.value); update(); });
      const kind = el('select', { ariaLabel: 'Strip type' }, el('option', { value: 'flat', textContent: 'Flat colour' }), el('option', { value: 'gradient', textContent: 'Gradient' }));
      kind.value = gradient ? 'gradient' : 'flat';
      kind.addEventListener('change', () => {
        if (kind.value === 'gradient') { const c = s.color || s.gradient?.[0] || '#808080'; delete s.color; s.gradient = [c, c]; s.axis = s.axis || 'y'; }
        else { s.color = s.gradient?.[0] || '#808080'; delete s.gradient; delete s.axis; }
        render(); update();
      });
      const sw = el('div', { className: 'swatches' });
      const colors = gradient ? s.gradient : [s.color];
      colors.forEach((c, k) => {
        const inp = el('input', { type: 'color', value: c, ariaLabel: gradient ? (k ? 'Top colour' : 'Bottom colour') : 'Colour' });
        inp.addEventListener('input', () => { if (gradient) s.gradient[k] = inp.value; else s.color = inp.value; update(); });
        sw.append(inp);
      });
      if (gradient) {
        const axis = el('select', { className: 'axis', ariaLabel: 'Gradient axis', title: 'The gradient follows the model along this axis (y is up)' }, ...['x', 'y', 'z'].map((a) => el('option', { value: a, textContent: a })));
        axis.value = s.axis || 'y';
        axis.addEventListener('change', () => { s.axis = axis.value; update(); });
        sw.append(axis);
      }
      const del = el('button', { className: 'del', textContent: '✕', title: 'Remove this strip', ariaLabel: 'Remove strip' });
      del.addEventListener('click', () => { renameStrip(i, undefined); palette.strips.splice(i, 1); render(); update(); });
      host.append(el('div', { className: 'strip' }, name, kind, sw, del));
    });
  }

  // The strip's materials stay with it through "map" entries; `to` undefined: the strip goes away, and its entries with it.
  function renameStrip(i, to) {
    const strip = palette.strips[i], { own, mapped } = materials.get(strip) || { own: null, mapped: [] };
    const point = (k, keep) => { if (keep) palette.map[k] = to; else delete palette.map[k]; };
    for (const k of mapped) point(k, to !== undefined);
    if (own !== null) point(own, to !== undefined && to !== own);
    strip.name = to;
  }

  function update() {
    $('savePalette').disabled = $('apply').disabled = !palette || !palette.strips.length;
    $('apply').disabled = $('apply').disabled || !modelOpen;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!palette) return;
      const r = await api.preview(palette);
      if (r.error) { $('preview').removeAttribute('src'); say(r.error, 'bad'); return; }
      $('preview').src = 'data:image/png;base64,' + r.png;
      if ($('msg').className.includes('bad')) say('');
    }, 120);
  }

  $('addStrip').addEventListener('click', () => {
    if (!palette) return;
    let n = palette.strips.length + 1;
    while (palette.strips.some((s) => s.name === 'strip_' + n)) n++;
    palette.strips.push({ name: 'strip_' + n, color: '#8080ff' });
    render(); update();
  });

  $('openModel').addEventListener('click', async () => {
    const r = await api.open();
    if (!r) return;
    modelOpen = true;
    $('file').textContent = r.file;
    if (r.palette) { setPalette(r.palette); say(`Found ${r.palette.strips.length} material colour${r.palette.strips.length === 1 ? '' : 's'}. Edit them, then apply.`, 'ok'); }
    else {
      say(r.error || 'No palette could be read from this model.', 'bad');
      if (palette) update();
    }
  });

  $('openPalette').addEventListener('click', async () => {
    const r = await api.loadPalette();
    if (!r) return;
    if (r.error) { say(r.error, 'bad'); return; }
    setPalette(r.palette); say('Palette loaded.', 'ok');
  });

  $('savePalette').addEventListener('click', async () => {
    const r = await api.savePalette(palette);
    if (!r) return;
    say(r.error || 'Palette saved.', r.error ? 'bad' : 'ok');
  });

  $('apply').addEventListener('click', async () => {
    say('Working…');
    const r = await api.apply(palette);
    if (!r) { say(''); return; }
    if (r.error) { say(r.error, 'bad'); return; }
    say(`Saved. ${r.primitives} mesh part${r.primitives === 1 ? '' : 's'} now use the palette (${r.materials} material${r.materials === 1 ? '' : 's'}).`, 'ok');
  });
})();
