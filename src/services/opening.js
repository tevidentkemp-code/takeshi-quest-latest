// First visit in this tab only. The app boots underneath and retains its own
// loader, failure handling and navigation. The spectator has its own document.
(() => {
  const key = 'sq.opening.entered';
  const entry=window.SQ_ENTRY;
  if(entry.guest)return;
  const dialog = document.createElement('dialog');
  if (!dialog.showModal) return;
  dialog.id = 'sqOpening';
  dialog.setAttribute('aria-label', 'Shateki Quest');
  dialog.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div class="sq-load">LOADING</div>
    <button type="button" class="sq-skip" hidden>SKIP ››</button>
    <section class="sq-choices" hidden aria-label="Choose how to play">
      <button type="button" class="sq-play">LOG IN</button>
      <button type="button" data-choice="guest">GUEST</button>
      <button type="button" data-choice="register">REGISTER</button>
      <small role="status"></small>
      <a href="./privacy/" target="_blank" rel="noopener noreferrer">Privacy policy</a>
    </section>`;
  const canvas = dialog.querySelector('canvas');
  const c = canvas.getContext('2d');
  const choices=dialog.querySelector('.sq-choices');
  const skip = dialog.querySelector('.sq-skip');
  const play = dialog.querySelector('.sq-play');
  const load = dialog.querySelector('.sq-load');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2,
    white = '#f7fbff',
    orange = '#ff691e',
    blue = '#59cdff',
    ink = '#040817';
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const out = (x) => 1 - (1 - clamp(x)) ** 4;
  const mix = (a, b, x) => a + (b - a) * x;
  const noise = (n) => (((Math.sin(n * 147.41 + 1.91) * 46241.17) % 1) + 1) % 1;
  let exitTime, w, h, scale, span, clock, previous, frame, phase, timer, target, mist, crest;
  const layer = (size, paint) => {
    const el = document.createElement('canvas');
    el.width = el.height = size;
    const ctx = el.getContext('2d');
    ctx.translate(size / 2, size / 2);
    paint(ctx);
    return el;
  };

  function label(ctx, text, x, y, width, height, color, line = 0) {
    ctx.save();
    ctx.font = '800 160px SQOpening, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.translate(x, y);
    const cap = ctx.measureText('H').actualBoundingBoxAscent || 112;
    ctx.scale(width / ctx.measureText(text).width, height / cap);
    if (line) {
      ctx.strokeStyle = color;
      ctx.lineWidth = (line * cap) / height;
      ctx.strokeText(text, 0, cap / 2);
    } else {
      ctx.fillStyle = color;
      ctx.fillText(text, 0, cap / 2);
    }
    ctx.restore();
  }

  function polygon(ctx, points, fill, stroke, width = 1) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function ring(ctx, r, color, line, a = 0, b = TAU) {
    ctx.beginPath();
    ctx.arc(0, 0, r, a, b);
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.stroke();
  }

  // A cached translucent smoke field. The two banks drift independently.
  function fog(ctx) {
    const size = 384,
      pixels = ctx.createImageData(size, size);
    const smooth = (x) => x * x * (3 - 2 * x);
    function field(x, y) {
      const i = Math.floor(x),
        j = Math.floor(y),
        n = i + j * 521;
      const a = smooth(x - i),
        b = smooth(y - j);
      return mix(mix(noise(n), noise(n + 1), a), mix(noise(n + 521), noise(n + 522), a), b);
    }
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = x / size,
          v = y / size;
        const a = u + 0.36 * field(u * 4, v * 4),
          b = v + 0.33 * field(u * 4 + 8, v * 4);
        let f = 0;
        for (let k = 1; k <= 64; k *= 2) f += field(5 * k * a, 5 * k * b) / k ** 0.78;
        const i = (x + size * y) * 4;
        pixels.data[i] = 149;
        pixels.data[i + 1] = 147;
        pixels.data[i + 2] = 255;
        pixels.data[i + 3] = 187 * clamp(f - 0.79) ** 2 * clamp(1 - 4 * ((u - 0.5) ** 2 + (v - 0.5) ** 2));
      }
    ctx.putImageData(pixels, 0, 0);
  }

  function board(ctx) {
    const numbers = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    const step = TAU / 20;
    ring(ctx, 268, ink, 536);
    for (let j = 0; j < 20; j++) {
      const a = -Math.PI / 2 - step / 2,
        b = a + step;
      const color = j % 2 ? '#1789ff' : orange;
      ring(ctx, 228, j % 2 ? '#c0ddf4' : '#091332', 380, a, b);
      ring(ctx, 406, color, 22, a, b);
      ring(ctx, 252, color, 20, a, b);
      ring(ctx, 513, color, 8, a + 0.018, b - 0.018);
      ring(ctx, 525, white, 3, a + 0.08, b - 0.08);
      const radial = (r) => [r * Math.cos(a), r * Math.sin(a)];
      polygon(ctx, [radial(38), radial(418)], null, '#a2c3eb', 2);
      label(ctx, String(numbers[j]), 0, -463, numbers[j] > 9 ? 63 : 33, 58, white);
      for (let k = 0; k < 10; k++)
        ring(ctx, 538, '#98cffe', k === 5 ? 13 : 5, a + (k * step) / 10, a + (k * step) / 10 + 0.003);
      ctx.rotate(step);
    }
    ring(ctx, 20, '#168eff', 40);
    ring(ctx, 8, orange, 16);
    for (const r of [16, 39, 242, 262, 395, 417, 504]) ring(ctx, r, '#d7edff', 2);
  }

  // Project a spinning four-fin dart. As the camera swings behind it, the
  // flight comes closer to the lens and the barrel foreshortens.
  function dart(ctx, x, y, length, angle, roll, pitch, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(length / 900, length / 900);
    ctx.lineJoin = 'round';
    const sin = Math.sin(pitch),
      cos = Math.cos(pitch);
    function project(d, r = 0, a = 0) {
      const z = r * Math.sin(a),
        perspective = 1500 / (1500 - d * sin - z * cos);
      return [r * Math.cos(a) * perspective, (-d * cos + z * sin) * perspective];
    }
    const metal = ctx.createLinearGradient(-33, 0, 33, 0);
    ['#edfaff', '#4695c6', '#163766', '#f0fcff', '#6a92b6', '#08102b', '#60cdff'].forEach((col, i) =>
      metal.addColorStop(i / 6, col),
    );
    const shaft = [
      [0, 0],
      [159, 6],
      [184, 24],
      [213, 31],
      [420, 31],
      [448, 14],
      [462, 9],
      [687, 8],
    ];
    const edge = (side) => shaft.map(([d, r]) => project(d, r, side));
    polygon(ctx, [...edge(0), ...edge(Math.PI).reverse()], metal, white, 2.8);
    for (let i = 0; i < 20; i++) {
      const d = 223 + i * 10;
      polygon(ctx, [project(d, 31, 0), project(d, 31, Math.PI)], null, i % 6 ? ink : color, 5);
    }
    const blades = [0, 1, 2, 3].map((i) => roll + (i * TAU) / 4).sort((a, b) => Math.sin(a) - Math.sin(b));
    blades.forEach((a) => {
      const shape = (pts) => pts.map(([d, r]) => project(d, r, a));
      polygon(
        ctx,
        shape([
          [590, 0],
          [713, 119],
          [743, 128],
          [842, 102],
          [897, 20],
          [890, 0],
        ]),
        Math.sin(a) > 0 ? color : '#0a2244',
        white,
        4,
      );
      polygon(
        ctx,
        shape([
          [642, 9],
          [740, 102],
          [826, 82],
          [869, 18],
          [864, 9],
        ]),
        '#091337',
        white,
        2,
      );
      polygon(
        ctx,
        shape([
          [675, 16],
          [743, 85],
          [786, 75],
          [732, 45],
          [803, 52],
          [843, 20],
          [759, 32],
        ]),
        white,
      );
      for (let i = 0; i < 3; i++)
        polygon(
          ctx,
          shape([
            [802 + 14 * i, 70 - 10 * i],
            [817 + 14 * i, 64 - 10 * i],
            [793 + 14 * i, 59 - 10 * i],
          ]),
          color,
        );
    });
    ctx.restore();
  }

  // A single rendered title plate keeps the type and fine etching sharp
  // without redrawing hundreds of strokes on every idle frame.
  function emblem(ctx) {
    ctx.rotate(-0.085);
    ctx.drawImage(target, -424, -475, 848, 848);
    ctx.fillStyle = '#0207238c';
    ctx.beginPath();
    ctx.arc(0, -51, 318, 0, TAU);
    ctx.fill();
    for (const i of [-1, 1, 0])
      dart(ctx, 0, 32, i ? 505 : 595, i * 0.57, i * 0.26 + 0.49, 0, i ? blue : orange);
    ctx.transform(1, 0, -0.145, 1, 0, 0);
    for (const [str, y, width, height, top, bottom] of [
      ['SHATEKI', -31, 1085, 217, white, '#ccedff'],
      ['QUEST', 203, 942, 214, '#ffad33', '#ff5012'],
    ]) {
      const grad = ctx.createLinearGradient(0, y - height / 2, 0, y + height / 2);
      grad.addColorStop(0, top);
      grad.addColorStop(1, bottom);
      ctx.lineJoin = 'round';
      label(ctx, str, 0, y + 16, width, height, '#65caff', 39);
      label(ctx, str, 0, y + 17, width, height, ink, 34);
      label(ctx, str, 0, y, width, height, ink, 29);
      label(ctx, str, 0, y + 9, width, height, str === 'QUEST' ? '#a02705' : '#456fa1');
      label(ctx, str, 0, y, width, height, grad);
    }
    for (const j of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const x = j * (404 - 34 * i);
        polygon(
          ctx,
          [
            [x, 377],
            [x - j * 32, 350],
            [x - j * 12, 350],
            [x + j * 20, 377],
            [x - j * 12, 404],
            [x - j * 32, 404],
          ],
          white,
        );
      }
      polygon(
        ctx,
        [
          [j * 45, 377],
          [j * 275, 370],
          [j * 275, 384],
        ],
        orange,
      );
    }
    polygon(
      ctx,
      [
        [0, 343],
        [10, 367],
        [37, 368],
        [16, 386],
        [22, 412],
        [0, 397],
        [-23, 412],
        [-16, 386],
        [-37, 368],
        [-10, 367],
      ],
      white,
    );
  }

  function atmosphere(t) {
    c.fillStyle = ink;
    c.fillRect(-w / 2, -h / 2, w, h);
    const f = Math.min(w, h);
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const i of [1, -1]) {
      const x = i * (w * 0.43 + f * 0.09 * Math.sin(t * 0.55 + i));
      const y = i * h * 0.19 + h * 0.11 * Math.cos(t * 0.32 + i);
      const r = Math.max(w * 0.54, h * 0.63);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i > 0 ? '#0037ac' : '#9e0055');
      g.addColorStop(0.48, i > 0 ? '#031763' : '#400745');
      g.addColorStop(1, 'transparent');
      c.fillStyle = g;
      c.fillRect(-w / 2, -h / 2, w, h);
      c.save();
      c.translate(x, y);
      c.rotate(i * t * 0.1);
      c.globalAlpha = 0.48;
      c.drawImage(mist, -r, -r, r * 2, r * 2);
      c.restore();
      c.save();
      c.translate(i * w * 0.38, -h * 0.53);
      c.rotate(i * (0.45 + 0.29 * Math.cos(t * 0.58 + i)));
      const glow = c.createLinearGradient(-f * 0.17, 0, f * 0.17, 0);
      glow.addColorStop(0, 'transparent');
      glow.addColorStop(0.5, '#63caff4a');
      glow.addColorStop(1, 'transparent');
      c.fillStyle = glow;
      c.fillRect(-f * 0.17, 0, f * 0.34, 2 * h);
      c.restore();
    }
    for (let i = 1; i <= 115; i++) {
      const x = (noise(i) - 0.5) * w + 14 * Math.sin(t + i);
      const y = (0.5 - ((noise(i + 124) + t * 0.023) % 1)) * h;
      const r = 0.45 + noise(i + 321) * 1.18;
      c.fillStyle = i % 3 ? '#e2fdffba' : '#ff9547';
      c.fillRect(x, y, r, r * 1.45);
    }
    c.restore();
  }

  function flight(t) {
    const short = Math.min(w, h);
    const long = Math.hypot(w, h);
    const approach = clamp((t - 1.28) / 1.52);
    const pivot = out((t - 1.14) / 1.12);
    const zoom = 0.16 + 0.84 * approach ** 4;
    const x = mix(0.42 * w, -0.45 * w, clamp(t / 1.42)) * (1 - pivot);
    const y = mix(-0.38 * h, 0.27 * h, clamp(t / 1.42)) * (1 - pivot);
    c.save();
    c.translate(x, y);
    c.rotate(-0.89 * (1 - approach));
    const size = short * zoom * 1.15;
    c.drawImage(target, -size / 2, -size / 2, size, size);
    for (let j = 0; j < 5; j++) {
      const p = (t * 1.15 + j / 5) % 1;
      const r = size * 0.51 + p ** 3 * long;
      c.globalAlpha = (1 - p) * clamp(p * 7);
      ring(c, r, blue, 1.5);
      for (let i = 0; i < 20; i++) {
        const a = (TAU * i) / 20 + t * 0.36;
        ring(c, r + 9, i % 2 ? white : orange, 4 + p * 17, a, a + 0.18);
      }
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 96; i++) {
      const a = TAU * noise(i);
      const r = size * 0.49 + long * ((t * 1.3 + noise(i + 101)) % 1) ** 3;
      const end = r * (1.08 + noise(i + 121) * 0.72);
      const u = Math.cos(a),
        v = Math.sin(a);
      polygon(
        c,
        [
          [r * u, r * v],
          [end * u, end * v],
        ],
        null,
        i % 4 ? '#86cfff75' : '#ff8c42ba',
        1 + (i % 4),
      );
    }
    c.restore();
    const sweep = out(t / 0.64);
    const side = mix(0.66, 0.34, clamp((t - 0.45) / 0.9));
    const dx = w * (side - (1 - sweep) * 1.35) * (1 - pivot);
    const dy = -h * (side * 0.81 - (1 - sweep)) * (1 - pivot);
    const length = mix(long * (1.55 - 0.61 * sweep), short * 0.83, pivot) * (1 - approach ** 3 * 0.95);
    const angle = mix(-Math.PI + Math.atan2(w, h) + 0.18, -Math.PI + 0.18, pivot);
    c.save();
    c.translate(dx, dy);
    c.rotate(angle);
    for (let j = -3; j <= 3; j++) {
      const a = j * length * 0.032;
      polygon(
        c,
        [
          [a, -length * 0.81],
          [a + length * 0.014, -length * 2.8],
          [a - length * 0.014, -length * 2.8],
        ],
        j % 2 ? '#2aa7ff8a' : '#ff581eaa',
      );
    }
    c.restore();
    dart(c, dx, dy, length, angle, t * 3.9, 1.46 * pivot, orange);
  }

  function title(t) {
    const idle = Math.max(0, t - 5);
    const entry = out((t - 3.16) / 0.96);
    const width = span * (1 + 0.014 * Math.sin(idle * 0.51) + 1.15 * (1 - entry));
    c.save();
    c.translate(0, 0);
    c.rotate(-0.085);
    // Opposing LED ribbons around the title.
    for (const side of [-1, 1]) {
      const pitch = Math.min(560, span * 0.78);
      const y = side * h * 0.403;
      c.fillStyle = '#060c24aa';
      c.fillRect(-w, y - pitch * 0.078, w * 2, pitch * 0.156);
      for (const edge of [-1, 1]) {
        const strip = y + edge * pitch * 0.078;
        c.fillStyle = '#6dbaff88';
        c.fillRect(-w, strip, w * 2, 1);
        for (let j = -16; j < 17; j++) {
          const x = j * pitch * 0.16 + side * ((Math.min(t, 5) * 164 + idle * 23) % (pitch * 0.32));
          c.fillStyle = j % 2 ? '#77d3ff' : '#ff7443';
          c.fillRect(x, strip - 1, pitch * 0.09, 2);
        }
      }
      for (let i = -Math.ceil(w / pitch); i <= Math.ceil(w / pitch); i++) {
        const x = pitch * i + side * ((Math.min(t, 5) * 164 + idle * 23) % pitch);
        label(c, 'SHATEKI QUEST', x, y, pitch * 0.79, pitch * 0.091, '#c0e1ff85', 1);
        c.fillStyle = orange;
        c.fillRect(x + pitch * 0.445, y - pitch * 0.036, pitch * 0.014, pitch * 0.072);
      }
    }
    c.restore();
    c.save();
    c.translate(
      0,
      (w / h < 0.6 ? -0.045 : -0.073) * h + (1 - entry) * h * 0.33 + Math.sin(idle * 0.74) * span * 0.007,
    );
    c.rotate((1 - entry) * 0.57);
    c.globalAlpha = out((t - 3.16) / 0.49);
    c.drawImage(crest, -width / 2, -width / 2, width, width);
    c.restore();
  }

  function draw(t) {
    c.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
    atmosphere(t);
    if (t < 2.8) flight(t);
    if (t >= 2.8 && t < 3.65) {
      const k = clamp((t - 2.8) / 0.85);
      const width = Math.min(w, h) * 1.15 * (1 + k ** 3 * 45);
      c.globalAlpha = 1 - k ** 3;
      c.drawImage(target, -width / 2, -width / 2, width, width);
      c.globalAlpha = 1;
    }
    if (t >= 3.16) title(t);
    if (t >= 2.8 && t < 4.35) {
      const p = (t - 2.8) / 1.55;
      const r = Math.hypot(w, h) * p;
      c.save();
      c.globalAlpha = (1 - p) ** 2;
      for (let i = 0; i < 112; i++) {
        const a = noise(i) * TAU;
        const x = Math.cos(a),
          y = Math.sin(a);
        const u = r * (0.25 + noise(310 + i)),
          v = u + 4 + noise(500 + i) * 58;
        polygon(
          c,
          [
            [x * u, y * u],
            [x * v, y * v],
          ],
          null,
          i % 3 ? '#ff951e' : white,
          1 + (i % 5),
        );
      }
      ring(c, Math.max(0.01, r), orange, 16);
      ring(c, Math.max(0.01, r * 1.08), white, 3);
      c.globalAlpha = 0.76 * (1 - clamp(p * 6)) ** 2;
      c.fillStyle = white;
      c.fillRect(-w / 2, -h / 2, w, h);
      c.restore();
    }
  }

  // Same 36-frame diagonal wipe as Shateki Match Intro 02.
  function swipe(c, w, h, n) {
    if (n <= 0 || n >= 36) return;
    const span = w * 1.14 + h * 0.26,
      z = (span + w + 0.25 * h + 300) * (n / 36) - span - 150;
    c.save();
    c.translate(z, 0);
    c.transform(1, 0, -0.25, 1, 0, 0);
    c.fillStyle = '#fff';
    c.fillRect(-14, 0, span + 28, h);
    c.fillStyle = '#06070a';
    c.fillRect(0, 0, span, h);
    for (let j = 0; j < 4; j++) {
      c.fillStyle = j % 2 ? '#ffffff' : '#08090c';
      c.fillRect(span + 17 + j * 13, 0, 6, h);
      c.fillRect(-23 - j * 13, 0, 6, h);
    }
    c.font = '800 200px SQOpening,sans-serif';
    c.textBaseline = 'alphabetic';
    c.textAlign = 'center';
    const txt = 'SHATEKI QUEST',
      sy = h / 10 / (c.measureText('H').actualBoundingBoxAscent || 140);
    const sx = (w * 0.91) / c.measureText(txt).width;
    c.fillStyle = '#fff';
    c.strokeStyle = '#fff';
    for (let k = 0; k < 9; k++) {
      c.save();
      c.translate(span * 0.5, ((k + 0.5) * h) / 9 + h * 0.05);
      c.scale(sx, sy);
      c.lineWidth = 1.65 / sy;
      if (k === 4) c.fillText(txt, 0, 0);
      else c.strokeText(txt, 0, 0);
      c.restore();
    }
    c.restore();
  }

  function resize() {
    w = dialog.clientWidth || innerWidth;
    h = dialog.clientHeight || innerHeight;
    scale = Math.min(devicePixelRatio || 1, 1600 / Math.max(w, h), Math.sqrt(1440000 / (w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    span = Math.min(w * 1.035, h * 0.713);
    if (phase === 'hold') draw(5);
  }

  function close() {
    phase = 'closed';
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    removeEventListener('resize', resize);
    motion.removeEventListener('change', preference);
    dialog.close();
    dialog.remove();
    document.getElementById('startGameBtn')?.focus({ preventScroll: true });
  }

  function render(now) {
    try {
      const t = Math.max(0, now - clock) / 1000;
      if (phase === 'wipe') {
        if (t >= 0.6) return close();
        if (t >= 0.3) {
          dialog.dataset.exit = '';
          c.resetTransform();
          c.clearRect(0, 0, canvas.width, canvas.height);
        } else draw(exitTime);
        c.setTransform(scale, 0, 0, scale, 0, 0);
        swipe(c, w, h, 60 * t);
      } else if (phase === 'intro') {
        if (t >= 5) return hold();
        draw(t);
      } else if (phase === 'hold' && now - previous >= 1000 / 24) {
        draw(5 + t);
        previous = now;
      }
      frame = requestAnimationFrame(render);
    } catch (_) {
      fallback();
    }
  }

  function fallback(){
    if(entry.active)return close();
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    load.hidden=skip.hidden=true;
    choices.hidden=false;
    phase='hold';
    canvas.hidden=true;
  }

  function hold() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    const keyboard = document.activeElement === skip && skip.matches(':focus-visible');
    load.hidden = skip.hidden = true;
    phase = 'hold';
    choices.hidden = false;
    try { sessionStorage.setItem(key,'1'); } catch {}
    if (keyboard) play.focus({ preventScroll: true });
    clock = previous = performance.now();
    draw(5);
    if (!motion.matches) frame = requestAnimationFrame(render);
  }

  function enter() {
    if (phase === 'wipe' || phase === 'closed') return;
    exitTime = phase === 'hold' ? 5 + (performance.now() - clock) / 1000 : 5;
    phase = 'wipe';
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    choices.hidden = skip.hidden = load.hidden = true;
    try {
      sessionStorage.setItem(key, '1');
    } catch (_) {}
    if (motion.matches || !crest) return close();
    clock = performance.now();
    frame = requestAnimationFrame(render);
  }

  function preference() {
    if (phase === 'wipe') return close();
    if (crest) hold();
  }

  async function open() {
    document.body.append(dialog);
    dialog.showModal();
    resize();
    addEventListener('resize', resize);
    motion.addEventListener('change', preference);
    dialog.addEventListener('cancel', event=>{event.preventDefault(); if(phase==='intro')hold();});
    skip.onclick = hold;
    choices.onclick=async event=>{
      const button=event.target.closest('button');
      if(!button||choices.inert)return;
      choices.inert=true;
      try {
        if(!window.SQ_PLAYER)throw Error();
        await window.SQ_PLAYER.entry(button.dataset.choice||'login');
      }catch{choices.querySelector('small').textContent='Unable to continue. Please retry.';}
      finally{choices.inert=false;}
    };
    window.addEventListener('sq:entered',enter,{once:true});
    window.addEventListener('sq:profile',event=>{
      const name=event.detail;
      play.classList.toggle('sq-returning',!!name);
      play.textContent=name?'CONTINUE AS '+name:'LOG IN';
    });
    phase = 'loading';
    const start = performance.now();
    const font = document.fonts.load('800 100px SQOpening').catch(() => {});
    // Give the black loader one paint before preparing the cached artwork.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (phase !== 'loading') return;
    mist = layer(384, fog);
    await Promise.race([font, new Promise((resolve) => setTimeout(resolve, 580))]);
    if (phase !== 'loading') return;
    target = layer(1100, board);
    crest = layer(1240, emblem);
    if (motion.matches || entry.skip) return hold();
    timer = setTimeout(
      () => {
        load.hidden = true;
        skip.hidden = false;
        phase = 'intro';
        clock = performance.now();
        frame = requestAnimationFrame(render);
      },
      Math.max(0, 680 - (performance.now() - start)),
    );
  }
  open().catch(fallback);
})();
