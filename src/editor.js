'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const all = (query) => [...document.querySelectorAll(query)];
  const { buf, ctx } = Art;
  const { clamp } = Grid;
  const view = $('view'),
    g = ctx(view);
  const scene = buf(1),
    ground = buf(1);
  const labels = {
    select: '选择移动',
    stamp: '放置',
    spray: '随机散布',
    brush: '画笔',
    erase: '橡皮擦',
    rect: '矩形',
    fill: '油漆桶',
    pick: '吸管',
    pan: '平移',
    inspect: '观察',
    elevation: '高度画笔',
  };
  const keys = { b: 'brush', e: 'erase', r: 'rect', f: 'fill', p: 'pick', h: 'pan', i: 'inspect' };
  const palette = [
    '#ffffff',
    '#ffe9a1',
    '#f8d17d',
    '#ff893d',
    '#ef502d',
    '#bd8754',
    '#593339',
    '#151e29',
    '#cefa87',
    '#98d553',
    '#6baf48',
    '#33a553',
    '#218652',
    '#17694e',
    '#144d48',
    '#435764',
    '#b4f5df',
    '#5cdbd5',
    '#30b6ca',
    '#2099c1',
    '#10769b',
    '#27416f',
    '#8558ab',
    '#ff93bb',
  ];

  let project = Grid.empty(),
    saved = project,
    mode = 'map',
    tool = 'brush',
    pixelDiameter = 1,
    value = 1;
  let sx = 12,
    sy = 6,
    tileId = 0;
  let brushIndex = 0,
    layerIndex = 0,
    assetIndex = 0,
    selected = -1;
  const current = () => project.brushes?.[brushIndex] ?? project;
  const tilePixels = () => current().tiles[0].width;
  const isDecor = () => mode === 'decor';
  const layer = () => project.layers?.[layerIndex];
  const asset = () => project.assets?.[assetIndex];
  const object = () => layer()?.items[selected];
  const diameter = () => (isTile() ? pixelDiameter : current().diameter);
  const isTile = () => mode === 'tile';
  const width = () => current().data[0].length - 1,
    height = () => current().data.length - 1;
  const active = () => (isTile() ? tileId : Grid.mask(current().data, sx, sy));
  const source = () => (isTile() ? current().tiles[tileId] : scene);
  const unit = () => (isTile() ? 1 : project.size);
  const camera = { scale: 1, x: 0, y: 0, fit: true };
  let hover = null,
    stroke = null,
    space = false,
    lastScene = null,
    frame = 0;
  let timer;
  function toast(text, persistent = false) {
    $('toast').textContent = text;
    $('toast').classList.add('show');
    clearTimeout(timer);
    if (!persistent) timer = setTimeout(() => $('toast').classList.remove('show'), 2500);
  }
  function press(button, on) {
    button.setAttribute('aria-pressed', String(on));
  }
  function button(parent, fn) {
    const b = document.createElement('button');
    b.onclick = fn;
    $(parent).append(b);
    return b;
  }

  // Projects share unchanged tiles. A stroke clones either the data grid or one tile.
  const undo = [],
    redo = [];
  function snapshot() {
    return { project, sx, sy, tileId, brushIndex, layerIndex, assetIndex, selected };
  }
  function remember(before) {
    undo.push(before);
    if (undo.length > 100) undo.shift();
    redo.length = 0;
  }
  function edit(changes, select) {
    remember(snapshot());
    project = { ...project, ...changes };
    select?.();
    update();
  }
  function withBrush(changes) {
    return { brushes: World.replace(project.brushes, brushIndex, { ...current(), ...changes }) };
  }
  function editBrush(changes) {
    edit(withBrush(changes));
  }
  function restore(from, to) {
    if (!from.length || stroke) return;
    to.push(snapshot());
    const oldSize = project.size;
    ({ project, sx, sy, tileId, brushIndex, layerIndex, assetIndex, selected } = from.pop());
    hover = null;
    if (isTile() || oldSize !== project.size) camera.fit = true;
    update();
  }
  $('undo').onclick = () => restore(undo, redo);
  $('redo').onclick = () => restore(redo, undo);
  window.addEventListener('beforeunload', (e) => {
    if (project !== saved) {
      e.preventDefault();
      e.returnValue = true;
    }
  });

  function chooseTool(t) {
    tool = t;
    for (const b of all('[data-tool]')) press(b, b.dataset.tool === t);
    $('brushSizes').hidden = isDecor() || !['brush', 'erase', 'elevation'].includes(t);
    $('currentTool').textContent = labels[t];
    $('tip').textContent =
      {
        stamp: '点击放置　·　右键移除',
        spray: '拖动散布　·　右键擦除',
        select: '拖动移动　·　方向键微调　·　Delete 删除',
        brush: '左键绘制　·　右键' + (isTile() ? '擦除' : '反向绘制'),
        rect: '拖出填充矩形',
        fill: '点击填充相连区域',
        erase: isTile() ? '擦除为透明' : '擦除为地形 0',
        pick: '点击取样',
        inspect: '点击选取渲染瓦片',
        elevation: '左键绘制高度　·　右键归零',
        pan: '按住拖动画布',
      }[t] + '　·　滚轮缩放　·　空格拖动平移';
    if (isDecor() && current().tiles) {
      all('[data-quick]').forEach((b) => press(b, b.dataset.quick === t));
      if (t === 'erase') $('tip').textContent = '拖动擦除当前装饰层的对象';
      properties();
    }
    view.style.cursor = space || tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair';
    paint();
  }
  function chooseTerrain(n) {
    value = n;
    all('[data-value]').forEach((b) => press(b, +b.dataset.value === n));
    if (!['rect', 'fill', 'brush'].includes(tool)) chooseTool('brush');
    paint();
  }
  function chooseColor(hex) {
    $('color').value = hex;
    $('hex').textContent = hex.toUpperCase();
    all('#palette button').forEach((b) => press(b, b.title === hex));
    if (!['rect', 'fill', 'brush'].includes(tool)) chooseTool('brush');
  }
  for (const color of palette) {
    const b = button('palette', () => chooseColor(color));
    b.title = color;
    b.setAttribute('aria-label', color);
    b.style.backgroundColor = color;
  }
  $('color').oninput = () => chooseColor($('color').value);
  all('[data-value]').forEach((b) => (b.onclick = () => chooseTerrain(+b.dataset.value)));
  all('[data-tool]').forEach((b) => (b.onclick = () => chooseTool(b.dataset.tool)));
  function setDiameter(n) {
    if (!current().tiles) return;
    n = clamp(Math.round(n) || 1, 1, 31);
    if (isTile()) {
      pixelDiameter = n;
      update();
    } else if (n !== diameter()) editBrush({ diameter: n });
    else $('diameter').value = n;
  }
  $('diameter').onchange = (e) => setDiameter(+e.target.value);
  all('[data-radius]').forEach((b) => (b.onclick = () => setDiameter(2 * Number(b.dataset.radius) + 1)));
  all('[data-quick]').forEach((b) => (b.onclick = () => chooseTool(b.dataset.quick)));
  function setMode(next) {
    if (next !== mode) {
      if (next === 'tile') {
        tileId = active();
        preview();
      }
      camera.fit = isTile() || next === 'tile' || camera.fit;
      mode = next;
      hover = null;
      chooseTool(isDecor() ? 'select' : 'brush');
      document.querySelector('aside').scrollTop = 0;
    }
    document.body.classList.toggle('editing', isTile());
    document.body.classList.toggle('decorating', isDecor());
    all('[data-mode]').forEach((b) => press(b, b.dataset.mode === mode));
    $('clear').querySelector('span').textContent = isTile()
      ? '清空瓦片'
      : isDecor()
        ? '清空本层'
        : '清空地形';
    $('hint').textContent = isTile() ? '选择瓦片进行像素绘制' : '点击瓦片，替换地图中的选区';
    update();
  }
  all('[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $('tileFilter').onchange = (e) => editBrush({ filter: e.target.value });
  $('decor').onchange = () => edit({ decor: $('decor').checked }, () => (selected = -1));
  for (const id of ['dataGrid', 'tileGrid', 'pixels']) $(id).onchange = paint;
  $('clear').onclick = () => {
    if (isDecor()) {
      if (!canEditLayer() || !layer().items.length) return;
      modal('clear', '清空装饰层', '清空', '将移除这一层的全部装饰，可撤销。', () => setItems([], -1));
      return;
    }
    if (mode === 'map' && !current().visible) return toast('请先显示当前地形层');
    if (isTile()) replaceTile(buf(tilePixels()));
    else editBrush({ data: Grid.matrix(width() + 1, height() + 1) });
    toast(isTile() ? '瓦片已清空，可撤销' : '地形层已清空，可撤销');
  };

  function replaceTile(tile) {
    const tiles = current().tiles.slice();
    tiles[tileId] = tile;
    editBrush({ tiles });
  }
  // The internal clipboard holds an immutable tile, never the system clipboard.
  let clipboard = null;
  $('copyTile').onclick = () => {
    clipboard = source();
    $('pasteTile').disabled = false;
    toast('已复制瓦片 #' + tileId);
  };
  function transformTile(src, rotation, flip) {
    const s = tilePixels(),
      out = buf(s),
      c = ctx(out);
    c.translate(s / 2, s / 2);
    c.imageSmoothingEnabled = current().filter === 'linear';
    c.rotate(rotation);
    if (flip) c.scale(-1, 1);
    c.drawImage(src, -s / 2, -s / 2, s, s);
    replaceTile(out);
  }
  $('pasteTile').onclick = () => transformTile(clipboard, 0, false);
  $('rotate').onclick = () => transformTile(source(), Math.PI / 2, false);
  $('flip').onclick = () => transformTile(source(), 0, true);

  function applyMask(m) {
    if (!isTile() && !current().visible) return toast('请先显示当前地形层');
    if (isTile()) {
      tileId = m;
      update();
    } else if (active() !== m) {
      const data = current().data.map((row) => row.slice());
      Grid.setMask(data, sx, sy, m);
      editBrush({ data });
    }
  }
  const corners = ['左上', '右上', '左下', '右下'].map((name, i) => {
    const b = button('corners', () => applyMask(active() ^ (1 << i)));
    b.title = name + ' · 权重 ' + (1 << i) + '，点击切换';
    b.setAttribute('aria-label', b.title);
    return b;
  });
  const atlas = Array.from({ length: 16 }, (_, i) => {
    const b = button('tiles', () => applyMask(i));
    const num = document.createElement('span');
    num.textContent = i;
    b.append(buf(1), num);
    b.title = '瓦片 #' + i;
    return b;
  });
  function copy(dest, src) {
    dest.width = src.width;
    dest.height = src.height;
    ctx(dest).drawImage(src, 0, 0);
  }
  let lastTiles = null;
  function inspect() {
    const m = active();
    $('coords').textContent = '(' + sx + ', ' + sy + ')';
    $('tileLabel').textContent = '#' + m;
    const parts = corners.map((b, i) => {
      const bit = (m >> i) & 1;
      b.classList.toggle('land', !!bit);
      b.textContent = bit;
      return '<span class="' + (bit ? 'land' : '') + '">' + (bit << i) + '</span>';
    });
    $('formula').innerHTML = parts.join(' + ') + ' = <b>' + m + '</b>';
    copy($('result'), current().tiles[m]);
    atlas.forEach((b, i) => {
      press(b, m === i);
      if (lastTiles?.[i] !== current().tiles[i]) copy(b.querySelector('canvas'), current().tiles[i]);
    });
    if (lastTiles !== current().tiles) {
      for (const b of all('[data-value]')) {
        const n = +b.dataset.value;
        copy(b.querySelector('canvas'), current().tiles[n * 15]);
      }
    }
    lastTiles = current().tiles;
  }
  function update() {
    const empty = !current().tiles;
    if (empty && !$('downloads').hidden) menu(false);
    document.body.classList.toggle('empty', empty);
    for (const b of all('nav button, #save, #export')) b.disabled = empty;
    $('recover').hidden = !undo.length;
    if (empty && mode !== 'map') {
      setMode('map');
      return;
    }
    $('name').textContent = project.name + (saved !== project ? ' *' : '');
    $('undo').disabled = !undo.length;
    $('redo').disabled = !redo.length;
    $('decor').checked = project.decor;
    $('dimensions').textContent = '地图  ' + width() + ' × ' + height();
    if (!current().tiles) {
      $('importSize').disabled = !!project.brushes;
      $('resolution').textContent = '未导入图集';
      return;
    }
    if (imageAssets !== project.assets) {
      images = new Map(project.assets.map((a) => [a.id, a.image]));
      imageAssets = project.assets;
    }
    $('diameter').value = diameter();
    all('[data-radius]').forEach((b) => press(b, 2 * Number(b.dataset.radius) + 1 === diameter()));
    refreshPanels();
    $('tileFilter').value = current().filter ?? 'nearest';
    updateLighting();
    $('resolution').textContent = '逻辑格 ' + project.size + ' · 贴图 ' + tilePixels() + ' px · ' +
      Number((tilePixels() / project.size).toFixed(3)) + '×';
    inspect();
    paint();
  }

  // Terrain and object transforms change independently. Compare the visible
  // masks so a short brush stroke only repaints affected ground cells.
  let masks = [],
    lastStack = [],
    images = new Map(),
    imageAssets = null;
  function render() {
    if (lastScene === project) return;
    const { size, decor, brushes, layers, assets } = project;
    const w = width(),
      h = height(),
      stack = World.stack(brushes);
    const reset =
      !lastScene || scene.width !== w * size || scene.height !== h * size || lastScene.size !== size;
    if (reset) {
      ground.width = scene.width = w * size;
      ground.height = scene.height = h * size;
      masks = [];
    }
    const terrainChanged = reset || lastScene.brushes !== brushes;
    const objectsChanged =
      reset || lastScene.layers !== layers || lastScene.decor !== decor || lastScene.assets !== assets;
    if (terrainChanged) {
      const bg = ctx(ground);
      const full = reset || stack.length !== lastStack.length;
      if (full) masks = stack.map(() => new Uint8Array(w * h));
      for (let y = 0, k = 0; y < h; y++)
        for (let x = 0; x < w; x++, k++) {
          let dirty = full;
          for (let i = 0; i < stack.length; i++) {
            const m = Grid.mask(stack[i].data, x, y);
            if (masks[i][k] !== m || lastStack[i]?.tiles[m] !== stack[i].tiles[m] ||
                lastStack[i]?.filter !== stack[i].filter) dirty = true;
            masks[i][k] = m;
          }
          if (!dirty) continue;
          bg.clearRect(x * size, y * size, size, size);
          for (let i = 0; i < stack.length; i++) {
            const id = masks[i][k];
            if (i !== 0 && !id) continue;
            bg.imageSmoothingEnabled = stack[i].filter === 'linear';
            bg.drawImage(stack[i].tiles[id], x * size, y * size, size, size);
          }
        }
      lastStack = stack;
    }
    lastScene = project;
    if (!terrainChanged && !objectsChanged) return;
    const fg = ctx(scene);
    fg.clearRect(0, 0, scene.width, scene.height);
    fg.drawImage(ground, 0, 0);
    if (decor)
      for (const { item } of World.ordered(layers, images)) World.drawItem(fg, item, images.get(item.assetId));
    if (isTile()) preview();
  }
  function preview() {
    const a = $('preview');
    const ratio = Math.min(720 / scene.width, 480 / scene.height, 1);
    a.width = Math.max(1, Math.round(scene.width * ratio));
    a.height = Math.max(1, Math.round(scene.height * ratio));
    ctx(a).drawImage(scene, 0, 0, a.width, a.height);
  }
  function paint() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  const sizeOfView = () => [view.clientWidth, view.clientHeight];
  function fitScale() {
    const [w, h] = sizeOfView();
    return Math.min((w - 2 * clamp(w * 0.035, 12, 42)) / source().width, (h - 24) / source().height);
  }
  function limitPan() {
    const [w, h] = sizeOfView();
    const dx = (source().width * camera.scale + w) / 2 - 24;
    const dy = (source().height * camera.scale + h) / 2 - 24;
    camera.x = clamp(camera.x, -dx, dx);
    camera.y = clamp(camera.y, -dy, dy);
  }
  function zoom(scale, x = 0, y = 0) {
    const next = clamp(scale, Math.min(0.1, fitScale()), Math.max(64, fitScale() * 2));
    const ratio = next / camera.scale;
    camera.x = x + (camera.x - x) * ratio;
    camera.y = y + (camera.y - y) * ratio;
    camera.scale = next;
    camera.fit = false;
    hover = null;
    paint();
  }
  $('minus').onclick = () => zoom(camera.scale / 1.25);
  $('plus').onclick = () => zoom(camera.scale * 1.25);
  $('zoom').onclick = () => zoom(1);
  $('fit').onclick = () => {
    camera.fit = true;
    paint();
  };
  view.onwheel = (e) => {
    e.preventDefault();
    if (stroke) return;
    const r = view.getBoundingClientRect();
    zoom(
      camera.scale * Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -150, 150) * 0.002),
      e.clientX - r.left - r.width / 2,
      e.clientY - r.top - r.height / 2,
    );
  };
  const check = buf(16);
  ctx(check).fillStyle = '#393b43';
  ctx(check).fillRect(0, 0, 16, 16);
  ctx(check).fillStyle = '#2b2c32';
  ctx(check).fillRect(0, 0, 8, 8);
  ctx(check).fillRect(8, 8, 8, 8);

  function origin() {
    const [w, h] = sizeOfView();
    return [
      Math.round((w - source().width * camera.scale) / 2 + camera.x),
      Math.round((h - source().height * camera.scale) / 2 + camera.y),
    ];
  }
  // Draw from the original tiles above 1:1, without an atlas-sized map canvas.
  // Snap shared edges once in device pixels to avoid seams at fractional zoom.
  function drawDetail(scale, dpr, ox, oy, w, h) {
    const step = project.size * scale;
    const x0 = Math.max(0, Math.floor(-ox / step)), x1 = Math.min(width(), Math.ceil((w - ox) / step));
    const y0 = Math.max(0, Math.floor(-oy / step)), y1 = Math.min(height(), Math.ceil((h - oy) / step));
    const edge = (pos, i) => Math.round((pos + i * step) * dpr) / dpr - pos;
    g.save();
    g.beginPath();
    g.rect(0, 0, width() * step, height() * step);
    g.clip();
    lastStack.forEach((b, i) => {
      g.imageSmoothingEnabled = b.filter === 'linear';
      for (let y = y0; y < y1; y++) {
        const top = edge(oy, y), bottom = edge(oy, y + 1);
        for (let x = x0; x < x1; x++) {
          const id = masks[i][y * width() + x];
          if (i !== 0 && !id) continue;
          const left = edge(ox, x);
          g.drawImage(b.tiles[id], left, top, edge(ox, x + 1) - left, bottom - top);
        }
      }
    });
    if (project.decor) {
      g.scale(scale, scale);
      g.imageSmoothingEnabled = false;
      for (const { item } of World.ordered(project.layers, images)) {
        const img = images.get(item.assetId), r = World.bounds(item, img);
        if (r.x + r.w < -ox / scale || r.y + r.h < -oy / scale ||
            r.x > (w - ox) / scale || r.y > (h - oy) / scale) continue;
        World.drawItem(g, item, img);
      }
    }
    g.restore();
  }

  function draw() {
    frame = 0;
    if (!current().tiles) return;
    render();
    const [w, h] = sizeOfView(),
      dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    if (view.width !== Math.round(w * dpr) || view.height !== Math.round(h * dpr)) {
      view.width = Math.round(w * dpr);
      view.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, w, h);
    if (camera.fit) Object.assign(camera, { scale: fitScale(), x: 0, y: 0 });
    limitPan();
    const scale = camera.scale,
      step = scale * unit(),
      [ox, oy] = origin();
    const W = source().width * scale,
      H = source().height * scale;
    $('zoom').textContent = Math.round(scale * 100) + '%';
    $('position').textContent =
      'X: ' + (hover?.x ?? (isTile() ? '–' : sx)) + '   Y: ' + (hover?.y ?? (isTile() ? '–' : sy));
    g.save();
    g.translate(ox, oy);
    g.shadowColor = '#0007';
    g.shadowBlur = 18;
    g.shadowOffsetY = 4;
    g.fillStyle = g.createPattern(check, 'repeat');
    g.fillRect(0, 0, W, H);
    g.shadowColor = 'transparent';
    if (!isTile() && scale * dpr > 1) drawDetail(scale, dpr, ox, oy, w, h);
    else g.drawImage(source(), 0, 0, W, H);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    function grid(offset, color, dash = []) {
      g.beginPath();
      g.strokeStyle = color;
      g.lineWidth = 1;
      g.setLineDash(dash);
      for (let x = offset; x < W; x += step) {
        g.moveTo(x, 0);
        g.lineTo(x, H);
      }
      for (let y = offset; y < H; y += step) {
        g.moveTo(0, y);
        g.lineTo(W, y);
      }
      g.stroke();
      g.setLineDash([]);
    }
    if (isTile()) {
      if ($('pixels').checked && step >= 5) grid(0, '#15162359');
    } else {
      if ($('tileGrid').checked) grid(0, '#ffffffba', [5, 4]);
      if ($('dataGrid').checked) {
        grid(step / 2, '#14213399');
        if (step >= 7)
          current().data.forEach((row, y) =>
            row.forEach((v, x) => {
              g.fillStyle = '#142133';
              g.fillRect(x * step - 3, y * step - 3, 6, 6);
              g.fillStyle = v ? '#c5ff74' : '#6eeaff';
              g.fillRect(x * step - 2, y * step - 2, 4, 4);
            }),
          );
      }
    }
    if (tool === 'elevation' && project.elevation) {
      g.save();
      g.font = '11px monospace';
      g.textAlign = 'center';
      project.elevation.forEach((row, y) => row.forEach((z, x) => {
        if (!z) return;
        g.fillStyle = z > 0 ? '#dd5c25aa' : '#0074afaa';
        g.fillRect((x - .5) * step, (y - .5) * step, step, step);
        if (step > 26) {
          g.fillStyle = 'white';
          g.fillText(String(z), x * step, y * step + 4);
        }
      }));
      g.restore();
    }
    if (isDecor()) overlay(g, scale);
    else if (hover && !space && tool !== 'pan') {
      const n = ['brush', 'erase', 'elevation'].includes(tool) ? diameter() : 1;
      const r = Math.floor((n - 1) / 2);
      const offset = isTile() || tool === 'inspect' ? 0 : 0.5;
      const a = stroke?.tool === 'rect' ? stroke.start : hover;
      const x = (Math.min(a.x, hover.x) - r - offset) * step,
        y = (Math.min(a.y, hover.y) - r - offset) * step;
      const dw = (Math.abs(a.x - hover.x) + n) * step,
        dh = (Math.abs(a.y - hover.y) + n) * step;
      g.fillStyle = isTile() ? $('color').value + '70' : '#ffffff47';
      g.fillRect(x, y, dw, dh);
      g.strokeStyle = 'white';
      g.lineWidth = 1.5;
      g.strokeRect(x, y, dw, dh);
    }
    g.restore();
    if (mode === 'map') {
      const x = sx * step,
        y = sy * step,
        r = clamp(step * 0.12, 2, 5);
      g.lineWidth = 4;
      g.strokeStyle = '#15273490';
      g.strokeRect(x, y, step, step);
      g.lineWidth = 2;
      g.strokeStyle = 'white';
      g.strokeRect(x, y, step, step);
      corners.forEach((_, i) => {
        const u = x + (i % 2) * step,
          v = y + (i >> 1) * step;
        g.fillStyle = '#183042';
        g.fillRect(u - r - 1, v - r - 1, r * 2 + 2, r * 2 + 2);
        g.fillStyle = 'white';
        g.fillRect(u - r, v - r, r * 2, r * 2);
        g.fillStyle = (active() >> i) & 1 ? '#8bd349' : '#2cc6ee';
        g.fillRect(u - r + 1.5, v - r + 1.5, 2 * r - 3, 2 * r - 3);
      });
    }
    g.restore();
  }
  new ResizeObserver(paint).observe(view);

  // Pixel values use RGBA bytes packed into an unsigned integer, including alpha.
  function readPixels(tile) {
    const s = tile.width,
      bytes = ctx(tile).getImageData(0, 0, s, s).data;
    const rows = Grid.matrix(s, s);
    for (let j = 0, k = 0; j < s; j++)
      for (let i = 0; i < s; i++, k += 4)
        rows[j][i] = ((bytes[k] << 24) | (bytes[k + 1] << 16) | (bytes[k + 2] << 8) | bytes[k + 3]) >>> 0;
    return rows;
  }
  function raster(rows) {
    const s = rows.length,
      a = buf(s),
      im = ctx(a).createImageData(s, s);
    let k = 0;
    for (const row of rows)
      for (const v of row) {
        im.data[k++] = v >>> 24;
        im.data[k++] = (v >>> 16) & 255;
        im.data[k++] = (v >>> 8) & 255;
        im.data[k++] = v & 255;
      }
    ctx(a).putImageData(im, 0, 0);
    return a;
  }
  function point(e, limit = false) {
    if (isDecor()) return pixelPoint(e, limit);
    const r = view.getBoundingClientRect(),
      [ox, oy] = origin();
    const step = unit() * camera.scale;
    const x = (e.clientX - r.left - ox) / step,
      y = (e.clientY - r.top - oy) / step;
    const w = source().width / unit(),
      h = source().height / unit();
    if (!limit && (x < 0 || x > w || y < 0 || y > h)) return null;
    const cell = isTile() || tool === 'inspect';
    const snap = cell ? Math.floor : Math.round;
    return { x: clamp(snap(x), 0, w - Number(cell)), y: clamp(snap(y), 0, h - Number(cell)) };
  }
  function drag(p, finish = false) {
    if (isDecor()) {
      dragDecor(p, finish);
      return;
    }
    const { tool: t, start, last, rows, ink } = stroke;
    const radius = Math.floor((diameter() - 1) / 2),
      extra = diameter() - 1 - radius;
    hover = p;
    if (!isTile()) {
      sx = clamp(p.x, 0, width() - 1);
      sy = clamp(p.y, 0, height() - 1);
    }
    if (t === 'inspect' || (t === 'rect' && !finish)) {
      inspect();
      paint();
      return;
    }
    if (t === 'rect') Grid.box(rows, start.x, start.y, p.x, p.y, ink);
    else if (t === 'fill') Grid.flood(rows, p.x, p.y, ink);
    else
      Grid.line(last.x, last.y, p.x, p.y, (x, y) =>
        Grid.box(rows, x - radius, y - radius, x + extra, y + extra, ink),
      );
    stroke.last = p;
    // Each frame gets a fresh tile for reliable render-cache invalidation.
    if (isTile()) {
      const tiles = current().tiles.slice();
      tiles[tileId] = raster(rows);
      project = { ...project, ...withBrush({ tiles }) };
    } else if (t === 'elevation') project = { ...project, elevation: rows };
    else project = { ...project, ...withBrush({ data: rows }) };
    inspect();
    paint();
  }
  function endStroke(e, cancel = false) {
    if (!stroke || stroke.id !== e.pointerId) return;
    const { before, tool: t, rows, original } = stroke;
    if (!cancel && t !== 'pan' && t !== 'ignore' && t !== 'fill') {
      const end = point(e, true);
      if (t === 'rect' || end.x !== hover?.x || end.y !== hover?.y) drag(end, true);
    }
    if (isDecor() && t !== 'pan') {
      if (cancel) project = before.project;
      else if (project !== before.project) remember(before);
    }
    if (rows) {
      const changed = rows.some((row, y) => row.some((v, x) => original[y][x] !== v));
      if (cancel || !changed) project = before.project;
      else remember(before);
    }
    stroke = null;
    hover = null;
    chooseTool(tool);
    update();
  }
  view.oncontextmenu = (e) => e.preventDefault();
  view.onpointerdown = (e) => {
    if (!e.isPrimary || stroke || e.button > 2) return;
    if (document.activeElement.matches('input')) document.activeElement.blur();
    const start = point(e),
      pan = space || tool === 'pan' || e.button === 1;
    if (!pan && !start) return;
    if (!pan && mode === 'map' && !current().visible && !['inspect', 'elevation'].includes(tool))
      return toast('请先显示当前地形层');
    e.preventDefault();
    if (!pan && tool === 'pick') {
      if (isTile()) {
        const rgba = readPixels(source())[start.y][start.x];
        if (!(rgba & 255)) chooseTool('erase');
        else chooseColor('#' + (rgba >>> 8).toString(16).padStart(6, '0'));
      } else chooseTerrain(current().data[start.y][start.x]);
      return;
    }
    view.setPointerCapture(e.pointerId);
    stroke = { id: e.pointerId, before: snapshot(), tool: pan ? 'pan' : tool, start, last: start };
    if (pan) {
      camera.fit = false;
      stroke.dx = camera.x - e.clientX;
      stroke.dy = camera.y - e.clientY;
      view.style.cursor = 'grabbing';
      hover = null;
      paint();
      return;
    }
    if (isDecor()) {
      startDecor(start, e.button);
      return;
    }
    if (tool === 'elevation') {
      stroke.original = project.elevation ?? Grid.matrix(width() + 1, height() + 1);
      stroke.rows = stroke.original.map(row => row.slice());
      stroke.ink = e.button === 2 ? 0 : clamp(Math.round(+$('elevation').value), -128, 128);
    } else if (tool !== 'inspect') {
      const original = isTile() ? readPixels(source()) : current().data;
      stroke.original = original;
      stroke.rows = original.map((row) => row.slice());
      stroke.ink = isTile()
        ? e.button === 2 || tool === 'erase'
          ? 0
          : parseInt($('color').value.slice(1) + 'ff', 16)
        : tool === 'erase'
          ? 0
          : e.button === 2
            ? 1 - value
            : value;
    }
    drag(start);
  };
  view.onpointermove = (e) => {
    if (!e.isPrimary) return;
    if (!stroke) {
      hover = point(e);
      paint();
      return;
    }
    if (e.pointerId !== stroke.id) return;
    if (stroke.tool === 'pan') {
      camera.x = e.clientX + stroke.dx;
      camera.y = e.clientY + stroke.dy;
      paint();
      return;
    }
    if (stroke.tool === 'fill' || stroke.tool === 'ignore') return;
    const next = point(e, true);
    if (next.x !== hover?.x || next.y !== hover?.y) drag(next);
  };
  view.onpointerleave = () => {
    if (!stroke) {
      hover = null;
      paint();
    }
  };
  view.onpointerup = (e) => endStroke(e);
  view.onlostpointercapture = view.onpointercancel = (e) => endStroke(e, true);

  // The first row in each list is the topmost layer.
  function control(parent, title, icon, action, disabled = false) {
    const el = document.createElement('button');
    el.title = title;
    el.setAttribute('aria-label', title);
    el.disabled = disabled;
    el.append(makeIcon(icon));
    el.onclick = action;
    parent.append(el);
    return el;
  }
  function listPanel(key, index, root) {
    const terrain = key === 'brushes',
      list = project[key],
      kind = terrain ? '地形笔刷' : '装饰图层';
    root.replaceChildren();
    function focus(i) {
      if (terrain) {
        brushIndex = i;
        if (isTile()) camera.fit = true;
      }
      else {
        layerIndex = i;
        selected = -1;
      }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const entry = list[i],
        row = document.createElement('div');
      row.className = 'stackRow' + (i === index ? ' active' : '');
      root.append(row);
      const patch = (changes) =>
        edit({ [key]: World.replace(list, i, { ...entry, ...changes }) }, () => {
          if (!terrain && i === layerIndex) selected = -1;
        });
      const select = document.createElement('button');
      select.className = 'entryName';
      select.title = entry.name;
      if (terrain) {
        const thumb = buf(1);
        copy(thumb, entry.tiles[15]);
        select.append(thumb);
      }
      const span = document.createElement('span');
      span.textContent = entry.name;
      select.append(span);
      row.append(select);
      select.onclick = () => {
        focus(i);
        if (terrain && mode === 'map') chooseTerrain(1);
        update();
      };
      control(row, (entry.visible ? '隐藏' : '显示') + kind, entry.visible ? 'eye' : 'hidden', () =>
        patch({ visible: !entry.visible }),
      );
      if (!terrain)
        control(row, (entry.locked ? '解锁' : '锁定') + kind, entry.locked ? 'lock' : 'unlock', () =>
          patch({ locked: !entry.locked }),
        );
      const reorder = (to) => edit({ [key]: World.move(list, i, to) }, () => focus(to));
      control(row, '上移' + kind, 'up', () => reorder(i + 1), i === list.length - 1);
      control(row, '下移' + kind, 'down', () => reorder(i - 1), i === 0);
      control(row, '重命名' + kind, 'pen', () =>
        nameDialog('重命名' + kind, entry.name, (name) => patch({ name })),
      );
      control(
        row,
        '删除' + kind,
        'trash',
        () => {
          const text = terrain
            ? list.length === 1
              ? '删除最后一支笔刷后需重新导入图集，装饰层会保留。'
              : '将同时移除这层的绘制数据。'
            : '将同时移除本层的 ' + entry.items.length + ' 个装饰。';
          modal('delete', '删除「' + entry.name + '」', '删除', text + '此操作可撤销。', () => {
            const next = list.filter((_, j) => i !== j);
            if (!terrain && !next.length) next.push(World.layer('装饰 1'));
            edit({ [key]: next }, () => focus(Math.max(0, Math.min(i, next.length - 1))));
          });
        },
        !terrain && entry.locked,
      );
    }
  }

  function refreshPanels() {
    if (!isDecor()) {
      $('clear').disabled = false;
      listPanel('brushes', brushIndex, $('brushList'));
      $('hint').textContent = isTile()
        ? '选择瓦片进行像素绘制'
        : !current().visible
          ? '当前地形层已隐藏'
          : '点击瓦片，替换当前地形层的选区';
      return;
    }
    listPanel('layers', layerIndex, $('layerList'));
    $('assets').replaceChildren();
    project.assets.forEach((a, i) => {
      const el = button('assets', () => {
        assetIndex = i;
        selected = -1;
        chooseTool(tool === 'spray' ? 'spray' : 'stamp');
        update();
      });
      el.title = a.name;
      el.setAttribute('aria-label', a.name);
      press(el, i === assetIndex);
      const thumb = buf(48);
      const img = a.image;
      const ratio = Math.min(44 / img.width, 44 / img.height, 5);
      const w = Math.round(img.width * ratio),
        h = Math.round(img.height * ratio);
      ctx(thumb).drawImage(img, Math.floor((48 - w) / 2), Math.floor((48 - h) / 2), w, h);
      el.append(thumb);
    });
    $('assetName').textContent = asset()?.name || '请导入装饰素材';
    $('assetUp').disabled = !assetIndex;
    $('assetDown').disabled = assetIndex >= project.assets.length - 1;
    $('assetRename').disabled = $('assetDelete').disabled = !asset();
    $('restoreAssets').hidden = builtinIds.every((id) => images.has(id));
    $('clear').disabled = layer().locked || !layer().visible || !project.decor;
    properties();
  }
  const builtinIds = Art.library().map((a) => a.id);
  $('restoreAssets').onclick = () => {
    const assets = project.assets.concat(Art.library().filter((a) => !images.has(a.id)));
    if (assets.reduce((n, a) => n + a.image.width * a.image.height, 0) > World.limits.assetPixels)
      return toast('素材库空间不足');
    if (assets.length > World.limits.assets) return toast('素材库空间不足');
    edit({ assets });
  };
  function moveAsset(to) {
    edit({ assets: World.move(project.assets, assetIndex, to) }, () => (assetIndex = to));
  }
  $('assetUp').onclick = () => moveAsset(assetIndex - 1);
  $('assetDown').onclick = () => moveAsset(assetIndex + 1);
  $('assetRename').onclick = () =>
    nameDialog('重命名装饰笔刷', asset().name, (name) => {
      edit({ assets: World.replace(project.assets, assetIndex, { ...asset(), name }) });
    });
  $('assetDelete').onclick = () => {
    const id = asset().id;
    const references = (item) => item.assetId === id;
    if (project.layers.some((l) => l.locked && l.items.some(references))) {
      toast('锁定的图层仍在使用这支笔刷，请先解锁');
      return;
    }
    const used = project.layers.reduce((n, l) => n + l.items.filter(references).length, 0);
    const warning = used ? '，并从所有图层移除 ' + used + ' 个关联对象' : '';
    modal(
      'delete',
      '删除装饰笔刷',
      '删除',
      '将从素材库删除「' + asset().name + '」' + warning + '。可撤销。',
      () => {
        const assets = project.assets.filter((a) => a.id !== id);
        const layers = project.layers.map((l) =>
          l.items.some(references) ? { ...l, items: l.items.filter((o) => !references(o)) } : l,
        );
        edit({ assets, layers }, () => {
          selected = -1;
          assetIndex = Math.max(0, Math.min(assetIndex, assets.length - 1));
        });
      },
    );
  };
  function addLayer(name, items = []) {
    if (project.layers.length >= World.limits.layers) return toast('装饰图层数量已达上限');
    if (totalItems() + items.length > World.limits.items) return toast('装饰对象数量已达上限');
    const layers = [...project.layers, World.layer(name, items)];
    edit({ layers, decor: true }, () => {
      layerIndex = layers.length - 1;
      selected = -1;
    });
    $('layerList').scrollTop = 0;
  }
  $('newLayer').onclick = () =>
    nameDialog('新增装饰图层', '装饰 ' + (project.layers.length + 1), (name) => addLayer(name));
  $('populate').onclick = () => {
    const items = Art.populate(current().data, project.size, project.assets);
    if (!items.length) return toast('没有可放置的内置素材，请补全素材或绘制地形');
    addLayer('自动铺设 · ' + current().name.slice(0, 50), items);
  };
  $('recover').onclick = () => restore(undo, redo);

  const settings = () => asset()?.settings ?? World.defaults;
  function changeSettings(change) {
    if (!asset()) return;
    const entry = { ...asset(), settings: { ...settings(), ...change } };
    edit({ assets: World.replace(project.assets, assetIndex, entry) });
  }
  function totalItems() {
    return project.layers.reduce((n, l) => n + l.items.length, 0);
  }
  function canEditLayer() {
    if (!project.decor || !layer().visible) {
      toast('请先显示装饰和当前图层');
      return false;
    }
    if (layer().locked) {
      toast('当前图层已锁定');
      return false;
    }
    return true;
  }
  function layerChanges(items) {
    return { layers: World.replace(project.layers, layerIndex, { ...layer(), items }) };
  }
  function setItems(items, focus) {
    if (!canEditLayer()) return;
    edit(layerChanges(items), () => (selected = focus));
  }
  function modify(changes) {
    if (!object()) return;
    const x = changes.x === undefined ? object().x : clamp(changes.x, 0, width() * project.size);
    const y = changes.y === undefined ? object().y : clamp(changes.y, 0, height() * project.size);
    const item = { ...object(), ...changes, x, y };
    setItems(World.replace(layer().items, selected, item), selected);
  }
  function properties() {
    if (!isDecor() || !layer()) return;
    const item = tool === 'select' ? object() : null;
    $('objectScale').parentElement.hidden = $('objectFlip').parentElement.hidden = tool === 'erase';
    $('objectTitle').textContent =
      tool === 'erase' ? '擦除设置' : item ? '对象属性' : tool === 'spray' ? '散布设置' : '放置设置';
    $('objectCount').textContent = layer().items.length + ' 个';
    $('coordsEdit').hidden = !item;
    $('plane').value = layer().plane ?? 'ground';
    $('plane').disabled = layer().locked;
    $('depthEdit').hidden = !item || $('plane').value === 'ground';
    if (item) {
      $('foot').value = Math.round((item.foot ?? 1) * 100);
      $('fade').value = Math.round((item.fade ?? .45) * 100);
      maskInputs.forEach((input, i) => input.value = Math.round((item.occlusion ?? [0,0,1,1])[i] * 100));
    }
    if (item) {
      $('objectX').value = item.x;
      $('objectY').value = item.y;
      $('objectX').max = width() * project.size - 1;
      $('objectY').max = height() * project.size - 1;
    }
    const cfg = settings();
    $('objectScale').disabled = $('objectFlip').disabled = !asset();
    $('density').value = cfg.density;
    $('vary').checked = cfg.vary;
    if (tool !== 'erase') $('spraySize').value = cfg.radius;
    $('objectScale').max = Math.max(400, Math.ceil((item?.scale ?? cfg.scale) * 100));
    $('objectScale').value = Math.round((item?.scale ?? cfg.scale) * 100);
    $('scaleText').textContent = Math.round((item?.scale ?? settings().scale) * 100) + '%';
    press($('objectFlip'), item?.flip ?? settings().flip);
    $('sprayOptions').hidden = !['erase', 'spray'].includes(tool);
    $('density').parentElement.hidden = $('vary').parentElement.hidden = tool === 'erase';
    $('sprayText').textContent = $('spraySize').value + ' px';
    $('densityText').textContent = $('density').value + ' 个';
    for (const id of ['objectFront', 'objectBack', 'objectDelete', 'objectCopy']) $(id).disabled = !item;
    $('objectHint').textContent = !project.decor
      ? '装饰已隐藏，勾选下方「显示装饰」继续。'
      : !layer().visible
        ? '当前图层已隐藏'
        : layer().locked
          ? '当前图层已锁定'
          : item
            ? '拖动对象移动，方向键微调，Delete 删除。'
            : tool === 'select'
              ? '点击已有装饰选取，或点选素材后放置。'
              : tool === 'spray'
                ? '拖动批量散布，右键擦除当前层。'
                : tool === 'erase'
                  ? '拖动移除圆圈内的装饰。'
                  : '点击画布放置，右键移除当前层的装饰。';
  }
  const maskInputs = ['maskLeft', 'maskTop', 'maskRight', 'maskBottom'].map(id => $(id));
  $('plane').onchange = () => {
    if (!layer().locked) edit({ layers: World.replace(project.layers, layerIndex, { ...layer(), plane: $('plane').value }) });
  };
  for (const key of ['foot', 'fade']) $(key).onchange = () => {
    if (!$(key).value || !$(key).checkValidity()) return properties();
    modify({ [key]: +$(key).value / 100 });
  };
  for (const input of maskInputs) input.onchange = () => {
    const rect = maskInputs.map(el => +el.value / 100);
    if (maskInputs.some(el => !el.value || !el.checkValidity()) || rect[0] >= rect[2] || rect[1] >= rect[3]) {
      toast('遮挡范围需从左上到右下');
      return properties();
    }
    modify({ occlusion: rect });
  };
  for (const axis of ['X', 'Y'])
    $('object' + axis).onchange = (e) => modify({ [axis.toLowerCase()]: +e.target.value });
  $('objectFlip').onclick = () => {
    if (tool === 'select' && object()) modify({ flip: !object().flip });
    else changeSettings({ flip: !settings().flip });
  };
  $('objectScale').oninput = (e) => {
    $('scaleText').textContent = e.target.value + '%';
    paint();
  };
  $('objectScale').onchange = (e) => {
    const scale = Number(e.target.value) / 100;
    if (tool === 'select' && object()) modify({ scale });
    else changeSettings({ scale });
  };
  $('density').oninput = (e) => ($('densityText').textContent = e.target.value + ' 个');
  $('spraySize').oninput = (e) => {
    $('sprayText').textContent = e.target.value + ' px';
    paint();
  };
  $('density').onchange = (e) => changeSettings({ density: +e.target.value });
  $('vary').onchange = (e) => changeSettings({ vary: e.target.checked });
  $('spraySize').onchange = (e) => {
    if (tool !== 'erase') changeSettings({ radius: +e.target.value });
  };
  $('objectDelete').onclick = () =>
    setItems(
      layer().items.filter((_, i) => i !== selected),
      -1,
    );
  $('objectCopy').onclick = () => {
    if (totalItems() >= World.limits.items) return toast('装饰对象数量已达上限');
    const item = {
      ...object(),
      x: clamp(object().x + 5, 0, scene.width - 1),
      y: clamp(object().y + 5, 0, scene.height - 1),
    };
    setItems([...layer().items, item], layer().items.length);
  };
  $('objectFront').onclick = () =>
    setItems(World.move(layer().items, selected, layer().items.length - 1), layer().items.length - 1);
  $('objectBack').onclick = () => setItems(World.move(layer().items, selected, 0), 0);

  function decorKey(k) {
    const action = { v: 'select', b: 'stamp', s: 'spray', e: 'erase', h: 'pan' }[k];
    if (action) {
      chooseTool(action);
      return true;
    }
    if (k === 'escape') {
      selected = -1;
      chooseTool('select');
      return true;
    }
    if (!object() || tool !== 'select') return false;
    if (k === 'delete' || k === 'backspace') {
      $('objectDelete').click();
      return true;
    }
    const delta = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
    if (!delta) return false;
    modify({ x: object().x + delta[0], y: object().y + delta[1] });
    return true;
  }
  function pixelPoint(e, limit) {
    const r = view.getBoundingClientRect(),
      [ox, oy] = origin();
    const x = Math.floor((e.clientX - r.left - ox) / camera.scale),
      y = Math.floor((e.clientY - r.top - oy) / camera.scale);
    if (!limit && (x < 0 || y < 0 || x >= scene.width || y >= scene.height)) return null;
    return { x: clamp(x, 0, scene.width - 1), y: clamp(y, 0, scene.height - 1) };
  }
  function instance(p, random = false) {
    const scale = clamp(settings().scale * (random ? 0.75 + Math.random() * 0.5 : 1), 0.05, 16);
    return {
      ...p,
      assetId: asset().id,
      scale: Math.round(scale * 100) / 100,
      flip: random ? Math.random() < 0.5 : settings().flip,
    };
  }
  function startDecor(p, button) {
    hover = p;
    if (!project.decor) {
      stroke.tool = 'ignore';
      toast('请先勾选「显示装饰」');
      return;
    }
    if (button === 2) stroke.tool = tool === 'spray' || tool === 'erase' ? 'erase' : 'remove';
    if (stroke.tool === 'select') {
      selected = -1;
      for (const { l, i, item } of World.ordered(project.layers, images).reverse()) {
        if (project.layers[l].locked || World.hit([item], images, p) < 0) continue;
        layerIndex = l;
        selected = i;
        assetIndex = project.assets.findIndex((a) => a.id === object().assetId);
        stroke.origin = object();
        break;
      }
      if (!object()) stroke.tool = 'ignore';
      update();
      return;
    }
    if (!canEditLayer()) {
      stroke.tool = 'ignore';
      return;
    }
    selected = -1;
    if (stroke.tool === 'remove') {
      const index = World.ordered([layer()], images).reverse()
        .find(({ item }) => World.hit([item], images, p) >= 0)?.i ?? -1;
      if (index >= 0) project = { ...project, ...layerChanges(layer().items.filter((_, i) => i !== index)) };
      stroke.tool = 'ignore';
      paint();
      return;
    }
    if (stroke.tool !== 'erase' && !asset()) {
      stroke.tool = 'ignore';
      toast('请先选择装饰素材');
      return;
    }
    stroke.capacity = World.limits.items - totalItems();
    dragDecor(p);
  }
  function dragDecor(p) {
    hover = p;
    const { start, tool: t, origin } = stroke;
    const r = +$('spraySize').value;
    let items = layer().items;
    if (t === 'select') {
      const x = clamp(origin.x + p.x - start.x, 0, scene.width - 1);
      const y = clamp(origin.y + p.y - start.y, 0, scene.height - 1);
      if (x === object().x && y === object().y) return;
      items = World.replace(items, selected, { ...origin, x, y });
    } else if (t === 'erase') {
      const a = stroke.last,
        dx = p.x - a.x,
        dy = p.y - a.y;
      // Distance to the whole segment, even if the pointer jumps several tiles.
      items = items.filter((o) => {
        const u = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        return Math.hypot(o.x - a.x - u * dx, o.y - a.y - u * dy) > r;
      });
      stroke.last = p;
      if (items.length === layer().items.length) {
        paint();
        return;
      }
    } else if (t === 'stamp' || t === 'spray') {
      if (stroke.capacity <= 0) {
        toast('装饰对象数量已达上限');
        return;
      }
      const dist = Math.hypot(p.x - stroke.last.x, p.y - stroke.last.y);
      const interval =
        t === 'stamp'
          ? Math.max(4, Math.max(asset().image.width, asset().image.height) * settings().scale * 0.75)
          : Math.max(4, r * 0.65);
      if (stroke.started && dist < interval) {
        paint();
        return;
      }
      const count = stroke.started ? Math.floor(dist / interval) : 1;
      const added = [];
      for (let step = 1; step <= count && added.length < stroke.capacity; step++) {
        const pos = {
          x: Math.round(stroke.last.x + ((p.x - stroke.last.x) * step) / count),
          y: Math.round(stroke.last.y + ((p.y - stroke.last.y) * step) / count),
        };
        const points = t === 'stamp' ? [pos] : World.scatter(pos, r, +$('density').value);
        for (const q of points) {
          if (added.length >= stroke.capacity) break;
          if (q.x < 0 || q.x >= scene.width || q.y < 0 || q.y >= scene.height) continue;
          added.push(instance(q, t === 'spray' && $('vary').checked));
        }
      }
      if (!added.length) added.push(instance(p));
      stroke.started = true;
      stroke.last = p;
      stroke.capacity -= added.length;
      items = items.concat(added);
    } else return;
    project = { ...project, ...layerChanges(items) };
    properties();
    paint();
  }
  function overlay(g, scale) {
    if (!project.decor) return;
    if (tool === 'select' && object() && layer().visible && !layer().locked) {
      const box = World.bounds(object(), images.get(object().assetId));
      g.lineWidth = 3;
      g.strokeStyle = '#191416aa';
      g.strokeRect(box.x * scale, box.y * scale, box.w * scale, box.h * scale);
      g.lineWidth = 1.5;
      g.strokeStyle = '#ffaf72';
      g.strokeRect(box.x * scale, box.y * scale, box.w * scale, box.h * scale);
      if (layer().plane && layer().plane !== 'ground') {
        const item = object();
        const [l, t, r, b] = item.occlusion ?? [0, 0, 1, 1];
        const x = (box.x + box.w * (item.flip ? 1 - r : l)) * scale, y = (box.y + box.h * t) * scale;
        g.fillStyle = '#55ccff38';
        g.fillRect(x, y, (r-l)*box.w*scale, (b-t)*box.h*scale);
        g.strokeStyle = '#52e1ff';
        g.strokeRect(x, y, (r-l)*box.w*scale, (b-t)*box.h*scale);
        g.fillStyle = '#ffdb69';
        g.fillRect(box.x * scale, (box.y + (item.foot ?? 1) * box.h) * scale - 1, box.w * scale, 2);
      }
    }
    if (!hover || space || !layer().visible || layer().locked) return;
    if (tool === 'stamp' && asset() && !stroke) {
      g.save();
      g.scale(scale, scale);
      g.globalAlpha = 0.65;
      World.drawItem(g, instance(hover), asset().image);
      g.restore();
    }
    if (['erase', 'spray'].includes(tool)) {
      g.beginPath();
      g.arc(hover.x * scale, hover.y * scale, +$('spraySize').value * scale, 0, 2 * Math.PI);
      g.fillStyle = tool === 'erase' ? '#ff704528' : '#ffffff20';
      g.fill();
      g.strokeStyle = 'white';
      g.lineWidth = 1.3;
      g.stroke();
    }
  }
  // Files are read locally. Never reference external URLs supplied by a project.
  function download(blob, suffix) {
    if (!blob) {
      toast('浏览器无法生成文件');
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = project.name.replace(/[\\/:*?"<>|]/g, '_') + suffix;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  $('save').onclick = async () => {
    const target = project;
    const json = JSON.stringify(World.serialize(target));
    const file = new Blob([json], { type: 'application/json' });
    if (file.size > 96 * 1024 * 1024) return toast('工程超过 96 MiB，请精简素材后再保存');
    if (window.desktop) {
      try {
        if (!(await window.desktop.saveProject(json)) || project !== target) return;
      } catch (error) {
        return toast('保存失败 · ' + error.message);
      }
    } else download(file, '.json');
    saved = target;
    update();
    toast('已生成工程 JSON');
  };
  const bakeInputs = {
    aoPower: ['aoStrength', 100], shadowPower: ['shadowStrength', 100],
    shadowAngle: ['angle', 1], shadowLength: ['length', 1],
    bakeWidth: ['width', 1], bakeHeight: ['height', 1], bakeInset: ['inset', 1],
  };
  const bakeSource = () => ({
    width: width(), height: height(), size: project.size, lighting: project.lighting,
    elevation: project.elevation, decor: project.decor, layers: project.layers,
  });
  const lightSettings = () => LightingBake.settings(bakeSource());
  function updateLighting() {
    const settings = lightSettings();
    for (const [id, [key, factor]] of Object.entries(bakeInputs))
      $(id).value = Number((settings[key] * factor).toFixed(4));
    $('lightMasks').hidden = true;
  }
  for (const [id, [key, factor]] of Object.entries(bakeInputs)) {
    $(id).onchange = () => {
      try {
        const lighting = { ...project.lighting, [key]: $(id).valueAsNumber / factor };
        LightingBake.settings({ ...bakeSource(), lighting });
        edit({ lighting });
      } catch (err) {
        updateLighting();
        toast(err.message);
      }
    };
  }

  // Let the status paint before the local canvas pass. Do not mix two
  // project revisions if a map was opened while the job was queued.
  async function writeBrowserFolder(root, files) {
    for await (const name of root.keys()) {
      if (name !== '.DS_Store') throw Error('请新建或选择空文件夹，已有文件不会被覆盖');
    }
    for (const [path, data] of files) {
      const parts = path.split('/');
      const dir = parts.length === 1 ? root : await root.getDirectoryHandle(parts[0], { create: true });
      const file = await dir.getFileHandle(parts.at(-1), { create: true });
      const stream = await file.createWritable();
      try {
        await stream.write(data);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => {});
        throw error;
      }
    }
  }
  let baking = false;
  async function bakeOutput(kind) {
    if (baking) return;
    const target = project;
    baking = true;
    $('previewLight').disabled = true;
    toast('正在烘焙环境光遮蔽和静态投影…');
    try {
      let directory;
      if (kind === 'folder' && !window.desktop) {
        if (!window.showDirectoryPicker)
          return toast('当前浏览器不支持写入文件夹，请使用桌面版或导出 ZIP');
        directory = await window.showDirectoryPicker({ mode: 'readwrite' });
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (target !== project) return toast('地图已更改，请重新导出');
      const progress = (n, total) => toast('正在无损压缩地图图片 · ' + n + ' / ' + total, true);
      if (kind === 'folder') {
        const files = await GamePackage.entries(World.serialize(target), images, progress);
        if (target !== project) return toast('地图已更改，请重新导出');
        if (window.desktop) {
          if (!(await window.desktop.saveFolder([...files]))) return toast('已取消导出');
        } else await writeBrowserFolder(directory, files);
        return toast('已导出地图文件夹，包含 AO 和静态投影');
      }
      if (kind === 'package') {
        const blob = await GamePackage.build(World.serialize(target), images, progress);
        if (target !== project) return toast('地图已更改，请重新导出');
        download(blob, '.zip');
        return toast('已生成游戏资源包，包含 AO 和静态投影');
      }
      const masks = LightingBake.bake(bakeSource(), images);
      if (kind === 'preview') {
        for (const key of ['ao', 'shadow']) {
          const src = masks[key], dest = $(key + 'Preview');
          const factor = Math.min(1, 480 / Math.max(src.width, src.height));
          dest.width = Math.max(1, Math.round(src.width * factor));
          dest.height = Math.max(1, Math.round(src.height * factor));
          dest.getContext('2d').drawImage(src, 0, 0, dest.width, dest.height);
        }
        $('lightMasks').hidden = false;
        toast('光照预览已更新');
      } else {
        const blob = await new Promise(resolve => masks[kind].toBlob(resolve));
        if (target !== project) return toast('地图已更改，请重新导出');
        if (!blob) throw Error('无法生成 PNG 图片');
        download(blob, '-' + kind + '.png');
        toast('光照贴图已生成');
      }
    } catch (error) {
      toast(error.name === 'AbortError' ? '已取消导出' : '导出失败 · ' + error.message);
    } finally {
      $('previewLight').disabled = false;
      baking = false;
    }
  }
  $('previewLight').onclick = () => bakeOutput('preview');

  function menu(open) {
    if (!open && $('downloads').hidden) return;
    $('downloads').hidden = !open;
    $('export').setAttribute('aria-expanded', String(open));
    const s = project.size;
    const light = lightSettings();
    const sizes = {
      folder: ['无损压缩'], package: ['无损压缩'],
      map: [width() * s, height() * s],
      ao: [light.width, light.height], shadow: [light.width, light.height],
      objects: [totalItems() + ' 个'], atlas: [tilePixels() * 4, tilePixels() * 4],
      csv: [width(), height()], data: [width() + 1, height() + 1],
    };
    for (const btn of all('#downloads [data-output]'))
      btn.querySelector('small').textContent = sizes[btn.dataset.output].join(' × ');
  }
  $('export').onclick = () => menu($('downloads').hidden);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#export')) menu(false);
  });
  for (const b of all('[data-output]'))
    b.onclick = () => {
      const kind = b.dataset.output;
      if (['folder', 'package', 'ao', 'shadow'].includes(kind)) {
        bakeOutput(kind);
      } else if (kind === 'objects') {
        download(
          new Blob([JSON.stringify(World.serialize(project, true))], { type: 'application/json' }),
          '-decor.json',
        );
      } else if (kind === 'map' || kind === 'atlas') {
        render();
        const a = kind === 'map' ? scene : Art.sheet(current().tiles);
        a.toBlob((blob) => download(blob, '-' + kind + '.png'));
      } else {
        const rows = kind === 'csv' ? Grid.indices(current().data) : current().data;
        download(
          new Blob([rows.map((row) => row.join(',')).join('\n') + '\n'], { type: 'text/csv' }),
          kind === 'csv' ? '-tiles.csv' : '-data.csv',
        );
      }
    };
  const dialog = $('dialog');
  let accept;
  function modal(kind, title, action, notice, fn) {
    $('heading').textContent = title;
    $('confirm').textContent = action;
    $('fields').hidden = !['create', 'rename', 'name'].includes(kind);
    $('settings').hidden = kind !== 'create';
    $('cancel').hidden = kind === 'help';
    $('guide').hidden = kind !== 'help';
    $('notice').textContent = notice;
    $('fieldLabel').textContent = kind === 'name' ? '名称' : '工程名称';
    $('projectName').value = kind === 'create' ? '未命名地图' : project.name;
    $('width').value = width();
    $('height').value = height();
    $('logicalSize').value = project.size ?? '';
    accept = fn;
    dialog.showModal();
    if (!$('fields').hidden) {
      $('projectName').focus();
      $('projectName').select();
    }
  }
  function nameDialog(title, initial, fn) {
    modal('name', title, '确定', '', fn);
    $('projectName').value = initial;
    $('projectName').select();
  }
  $('close').onclick = $('cancel').onclick = () => dialog.close();
  $('form').onsubmit = (e) => {
    e.preventDefault();
    try {
      const name = $('projectName').value.trim();
      if (!$('fields').hidden && !name) throw Error('请输入工程名称');
      accept?.(name);
      dialog.close();
    } catch (error) {
      $('notice').textContent = error.message;
    }
  };
  function load(p, isSaved) {
    brushIndex = layerIndex = assetIndex = 0;
    selected = -1;
    imageAssets = null;
    images = new Map();
    lastStack = [];
    const empty = !p.brushes?.length;
    document.body.classList.toggle('empty', empty);

    $('downloads').hidden = true;
    $('export').setAttribute('aria-expanded', 'false');
    $('toast').classList.remove('show');
    $('dataGrid').checked = $('tileGrid').checked = false;
    $('pasteTile').disabled = true;
    clipboard = lastTiles = lastScene = null;
    masks = [];
    if (empty) {
      $('importSize').value = p.size ?? '';
      for (const canvas of [view, scene, ground, ...all('aside canvas')]) canvas.width = 1;
    }
    undo.length = redo.length = 0;
    project = p;
    saved = isSaved ? p : null;
    sx = Math.floor(width() / 2);
    sy = Math.floor(height() / 2);
    hover = null;
    camera.fit = true;
    setMode('map');
    chooseTool('brush');
    chooseTerrain(1);
  }
  function warning() {
    return saved !== project ? '当前有未保存的修改，继续将丢失这些修改。' : '';
  }
  $('create').onclick = () =>
    modal('create', '新建地图', '创建', warning(), (name) => {
      const w = +$('width').value, h = +$('height').value;
      const next = Grid.empty(name, w, h);
      if ($('logicalSize').value) {
        next.size = +$('logicalSize').value;
        Grid.dimensions(w, h, next.size);
      }
      load(next, true);
    });
  $('rename').onclick = () =>
    modal('rename', '重命名工程', '确定', '', (name) => {
      if (name === project.name) return;
      if (project.brushes) edit({ name });
      else load({ ...project, name }, true);
    });
  $('help').onclick = () => modal('help', '双网格操作指南', '知道了', '');
  function nameFromFile(file, fallback) {
    return (
      file.name
        .replace(/\.png$/i, '')
        .trim()
        .slice(0, 60) || fallback
    );
  }
  function fromUrl(url) {
    return new Blob([Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0))], {
      type: 'image/png',
    });
  }
  async function png(blob, checkSize, limit = 5) {
    if (blob.size > limit * 1024 * 1024) throw Error('单张图片上限为 ' + limit + ' MiB');
    const head = new DataView(await blob.slice(0, 24).arrayBuffer());
    if (head.byteLength < 24 || head.getUint32(0) !== 0x89504e47 || head.getUint32(4) !== 0x0d0a1a0a)
      throw Error('请选择 PNG 图片');
    const w = head.getUint32(16),
      h = head.getUint32(20);
    checkSize(w, h);
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    try {
      await img.decode();
      if (img.naturalWidth !== w || img.naturalHeight !== h) throw Error('PNG 尺寸无效');
      return img;
    } finally {
      URL.revokeObjectURL(img.src);
    }
  }
  async function decode(blob, expected, budget = World.limits.atlasPixels) {
    const image = await png(blob, (w, h) => {
      Grid.tilePixels(w, h, expected);
      if (w * h > budget) throw Error('地形图集像素总数超过上限');
    }, 20);
    return Art.split(image, image.naturalWidth / 4);
  }
  async function sprite(blob, budget) {
    const img = await png(blob, (w, h) => {
      if (Math.max(w, h) > 512) throw Error('装饰 PNG 每边最多 512 px');
      if (w * h > budget) throw Error('装饰素材总像素超出上限');
    });
    const image = buf(img.naturalWidth, img.naturalHeight);
    ctx(image).drawImage(img, 0, 0);
    return image;
  }
  function attach(
    name,
    size,
    brushes,
    assets = Art.library(),
    layers = [World.layer('装饰 1')],
    decor = true,
  ) {
    const data = brushes[0].data;
    return { ...Grid.empty(name, data[0].length - 1, data.length - 1), brushes, size, assets, layers, decor };
  }
  async function deserialize(p) {
    World.validate(p);
    const unpack = (a, pixels = p.size) => decode(fromUrl(a), pixels);
    if (p.version === 1) {
      const assets = Art.library();
      const items = p.decor ? Art.populate(p.data, p.size, assets) : [];
      const brush = World.terrain('地形 1', await unpack(p.atlas), p.data);
      return attach(p.name, p.size, [brush], assets, [World.layer('装饰 1', items)], p.decor);
    }
    const brushes = [],
      assets = [];
    for (const b of p.brushes)
      brushes.push({
        name: b.name,
        data: b.data,
        tiles: await unpack(b.atlas, b.tilePixels),
        filter: b.filter ?? 'nearest',
        visible: b.visible,
        diameter: b.diameter,
      });
    let budget = World.limits.assetPixels;
    for (const a of p.assets) {
      const image = await sprite(fromUrl(a.png), budget);
      budget -= image.width * image.height;
      assets.push({ id: a.id, name: a.name, image, settings: a.settings });
    }
    return { ...attach(p.name, p.size, brushes, assets, p.layers, p.decor), elevation: p.elevation, lighting: p.lighting };
  }
  async function openFiles(files, kind) {
    const [file] = files;
    if (!file) return;
    const target = project,
      index = brushIndex;
    const stale = () => target !== project || brushIndex !== index || stroke || dialog.open;
    try {
      if (kind === 'jsonFile') {
        if (file.size > 96 * 1024 * 1024) throw Error('请选择 96 MiB 以内的工程');
        const next = await deserialize(JSON.parse(await file.text()));
        if (stale()) return;
        const open = () => load(next, true);
        if (warning()) modal('open', '打开工程', '继续打开', warning(), open);
        else open();
        return;
      }
      if (kind === 'spriteFile') {
        if (!current().tiles) return;
        if (project.assets.length + files.length > World.limits.assets)
          throw Error('单个工程最多 128 种装饰素材');
        const assets = project.assets.slice();
        let budget =
          World.limits.assetPixels - assets.reduce((n, a) => n + a.image.width * a.image.height, 0);
        for (const f of files) {
          const image = await sprite(f, budget);
          budget -= image.width * image.height;
          assets.push({ id: crypto.randomUUID(), name: nameFromFile(f, '装饰'), image });
        }
        if (stale()) return;
        edit({ assets }, () => {
          assetIndex = assets.length - files.length;
          selected = -1;
        });
        chooseTool('stamp');
        $('assets').scrollTop = $('assets').scrollHeight;
        toast('已导入 ' + files.length + ' 种装饰');
        return;
      }
      const add = kind === 'atlasFile';
      const used = (project.brushes ?? []).reduce((n, b, i) =>
        !add && i === index ? n : n + 16 * b.tiles[0].width ** 2, 0);
      const tiles = await decode(file, undefined, World.limits.atlasPixels - used);
      if (stale()) return;
      const requested = project.brushes ? project.size : ($('importSize').value ? +$('importSize').value : undefined);
      const size = Grid.logicalSize(width(), height(), tiles[0].width, requested);
      const brush = World.terrain(
        nameFromFile(file, '新地形'),
        tiles,
        Grid.matrix(width() + 1, height() + 1),
      );
      if (tiles[0].width > size) brush.filter = 'linear';
      if (!current().tiles && !project.brushes) {
        load(attach(project.name, size, [brush]), false);
        toast('已导入图集，可以开始绘制');
      } else if (add || !current().tiles) {
        if (project.brushes.length >= World.limits.brushes) throw Error('最多 32 个地形笔刷');
        const brushes = project.brushes.concat(brush);
        edit({ brushes, size }, () => (brushIndex = brushes.length - 1));
        if (mode === 'map') chooseTerrain(1);
        $('brushList').scrollTop = 0;
        toast('已添加地形笔刷');
      } else {
        camera.fit = isTile() || camera.fit;
        editBrush({ tiles });
        toast('已替换当前笔刷图集，可撤销');
      }
    } catch (e) {
      toast(e.name === 'Error' ? e.message : '无法读取文件，请检查文件格式和内容');
    }
  }
  $('startOpen').onclick = $('open').onclick = () => $('jsonFile').click();
  $('firstImport').onclick = $('import').onclick = () => $('pngFile').click();
  $('addAsset').onclick = () => $('spriteFile').click();
  $('newBrush').onclick = () => $('atlasFile').click();
  for (const id of ['pngFile', 'jsonFile', 'atlasFile', 'spriteFile'])
    $(id).onchange = (e) => {
      openFiles([...e.target.files], id);
      e.target.value = '';
    };
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    if (!files.length || stroke || dialog.open) return;
    openFiles(files, /\.json$/i.test(files[0].name) ? 'jsonFile' : isDecor() ? 'spriteFile' : 'pngFile');
  });
  window.addEventListener('keydown', (e) => {
    if (dialog.open || stroke || e.altKey || e.target.matches('select')) return;
    if (e.target.matches('input[type=number],input[type=range]') && !e.ctrlKey && !e.metaKey) {
      if (e.key === 'Enter') e.target.blur();
      if (e.target.type === 'number' || e.key.startsWith('Arrow')) return;
    }
    if (!current().tiles) {
      if ((e.ctrlKey || e.metaKey) && ['s', 'z'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (e.key.toLowerCase() === 'z') restore(undo, redo);
      }
      return;
    }
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (isTile() && (k === 'c' || k === 'v')) {
        e.preventDefault();
        $(k === 'c' ? 'copyTile' : 'pasteTile').click();
        return;
      }
      if (!['s', 'z', 'y'].includes(k)) return;
      e.preventDefault();
      $(k === 's' ? 'save' : k === 'y' || e.shiftKey ? 'redo' : 'undo').click();
      return;
    }
    if (k === 'escape') menu(false);
    if (k === ' ') {
      e.preventDefault();
      if (!e.repeat) {
        space = true;
        chooseTool(tool);
      }
    }
    if (isDecor() && decorKey(k)) {
      e.preventDefault();
      return;
    }
    if (!isDecor() && Object.hasOwn(keys, k) && !(isTile() && k === 'i')) chooseTool(keys[k]);
    if (mode === 'map' && (k === 'g' || k === 'w')) chooseTerrain(Number(k === 'g'));
    const action = { 0: 'fit', '+': 'plus', '=': 'plus', '-': 'minus', '?': 'help' }[k];
    if (action) $(action).click();
  });
  function release() {
    if (!space) return;
    space = false;
    chooseTool(tool);
  }
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') release();
  });
  window.addEventListener('blur', release);

  // MCP links carry a compressed project in the fragment. Reuse the normal
  // validation and unsaved-changes prompt, even on a second desktop launch.
  let linkSequence = 0;
  async function openLink() {
    if (!location.hash.startsWith('#map=')) return;
    const token = ++linkSequence;
    const encoded = location.hash.slice(5);
    const target = project;
    try {
      history.replaceState(null, '', location.href.split('#')[0]);
      if (encoded.length > 1500000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw Error();
      const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
        c.charCodeAt(0),
      );
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const chunks = [];
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > 96 * 1024 * 1024) throw Error();
        chunks.push(chunk);
      }
      if (token !== linkSequence || project !== target || dialog.open || stroke) return;
      await openFiles([new Blob(chunks)], 'jsonFile');
    } catch {
      toast('地图链接无效、过大或当前浏览器不支持解压');
    }
  }

  chooseColor($('color').value);
  load(project, true);
  window.addEventListener('hashchange', openLink);
  openLink();
})();
