(function () {
  'use strict';

  const button = document.getElementById('author-icon');
  const icon = button.querySelector('img');
  const stage = document.createElement('div');
  stage.className = 'author-juggling';
  stage.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  const scale = 3;
  // 最後の高い軌道にも、ほかの球と同じ重力で描けるだけの余白を取る。
  const headroom = 156;
  const height = headroom + 96 + 8;
  canvas.width = 112 * scale;
  canvas.height = height * scale;
  stage.append(canvas);
  let draw;

  function enable() {
    if (icon.naturalWidth === 96 && icon.naturalHeight === 96) button.disabled = false;
  }
  if (icon.complete) enable();
  else icon.addEventListener('load', enable, { once: true });
  button.addEventListener('click', play);

  // 原画の青・赤・緑の中心。青から1拍ずつずらして投げる。
  const rest = [
    [49, 17],
    [75, 15],
    [25, 21],
  ];
  const beat = 318;
  const wait = 180;
  const flight = 2.4;
  const arcs = Array.from({ length: 6 }, (_, i) => {
    const right = i % 2 === 0;
    const from = right ? [34, 20] : [64, 16];
    return { start: i, end: i + flight, from: i === 0 ? rest[0] : from, to: right ? [84, 16] : [14, 22] };
  });
  // 青だけを4拍かけて高く投げ、赤と緑が戻ってからもしばらく見上げて待つ。
  arcs.push({ start: 6.4, end: 10.4, from: [45, 19], to: rest[0] });
  const lastCatch = arcs[arcs.length - 1].end;

  function ease(t) {
    const u = Math.max(0, Math.min(1, t));
    return u * u * (3 - 2 * u);
  }

  function point(a, b, t, h = 0) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * h * t * (1 - t)];
  }

  function position(ball, t, drop) {
    let held = rest[ball];
    let last = ball - 0.5;
    for (let i = ball; i < arcs.length; i += 3) {
      const { start, end, from, to } = arcs[i];
      if (t < start) {
        // 受けた位置から頭の内側へ転がし、次の投げ上げにつなぐ。
        const [x, y] = point(held, from, ease((t - last) / (start - last)));
        return [x, y + drop];
      }
      if (t < end) {
        const rise = 55 * ((end - start) / flight) ** 2;
        return point(from, to, (t - start) / (end - start), rise);
      }
      last = end;
      held = to;
    }
    const [x, y] = point(held, rest[ball], ease((t - last) / 0.38), ball === 0 ? 2.6 : 2);
    return [x, y + drop];
  }

  function makePainter() {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(scale, 0, 0, scale, 8 * scale, headroom * scale);
    function surface(n) {
      const c = document.createElement('canvas');
      c.width = c.height = n;
      return c.getContext('2d');
    }

    // 14pxのボールを2px刻みの輪郭に沿って切り出す。原画は変更しない。
    const sprites = rest.map(([x, y]) => {
      const s = surface(14);
      [4, 2, 0, 0, 0, 2, 4].forEach((edge, i) => {
        s.drawImage(icon, x - 7 + edge, y - 7 + i * 2, 14 - edge * 2, 2, edge, i * 2, 14 - edge * 2, 2);
      });
      return s.canvas;
    });
    // ボールで隠れている天面の縁だけを補う。赤の下で縁が折れる。
    const bg = surface(96);
    bg.drawImage(icon, 0, 0);
    for (const [x, y, w, edge] of [
      [18, 14, 14, 20],
      [42, 10, 14, 18],
      [68, 8, 8, 14],
      [76, 8, 6, 16],
    ]) {
      bg.fillStyle = '#fff';
      bg.fillRect(x, y, w, edge - y);
      bg.fillStyle = '#3587ff';
      bg.fillRect(x, edge, w, 2);
      bg.fillStyle = '#abfffd';
      bg.fillRect(x, edge + 2, w, y + 12 - edge);
    }
    const body = bg.canvas;
    return function draw(t) {
      ctx.clearRect(-8, -headroom, 112, height);
      let bob = 2 * ease((t + 0.53) / 0.26) * (1 - ease((t + 0.27) / 0.27));
      // 受けるときだけ頭を沈める。足元のボールはそのまま。
      for (const a of arcs) {
        const impact = t - a.end;
        if (impact >= 0 && impact < 0.45) bob = (a.end === lastCatch ? 4 : 2) * Math.sin((Math.PI * impact) / 0.45);
      }
      const drop = Math.round(bob * scale) / scale;
      ctx.drawImage(body, 0, 54, 96, 42, 0, 54, 96, 42);
      ctx.drawImage(body, 0, 0, 96, 54, 0, drop, 96, 54);
      ctx.drawImage(body, 0, 54, 74, 6, 0, 54 + drop, 74, 6);

      const blink = (t > -0.44 && t < -0.16) || (t > lastCatch && t < lastCatch + 0.28);
      const lookUp = t >= -0.16 && t <= lastCatch;
      if (blink || lookUp) {
        for (const [x, y] of [
          [34, 36],
          [74, 32],
        ]) {
          ctx.fillStyle = '#00ffff';
          ctx.fillRect(x, y + drop, 6, 12);
          if (blink) {
            ctx.fillStyle = '#4d00b1';
            ctx.fillRect(x, y + drop + 6, 6, 2);
          } else {
            ctx.drawImage(icon, x, y, 6, 12, x, y + drop - 2, 6, 12);
          }
        }
      }
      sprites.forEach((sprite, i) => {
        const [x, y] = position(i, t, drop);
        ctx.drawImage(sprite, x - 7, y - 7);
      });
    };
  }

  function play() {
    if (stage.isConnected) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = icon.getBoundingClientRect();
    const initial = rect.width / icon.naturalWidth;
    const maxZoom = Math.min(scale, (window.innerWidth - 24) / 112);
    if (maxZoom <= 0 || window.innerHeight <= 32) return;
    if (!draw) draw = makePainter();
    const controller = new AbortController();
    const { signal } = controller;
    const transition = 310;
    const duration = reduced ? 1200 : 2 * transition + wait + (lastCatch + 0.65) * beat;
    const start = performance.now();
    let frame;

    document.body.append(stage);
    icon.style.visibility = 'hidden';
    stage.addEventListener('click', stop, { signal });
    for (const type of ['scroll', 'resize', 'pagehide']) window.addEventListener(type, stop, { signal });
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape' || event.key === 'Tab') stop();
      },
      { signal },
    );
    tick(start);

    function tick(now) {
      const elapsed = Math.max(0, now - start);
      if (elapsed >= duration) {
        stop();
        return;
      }
      const amount = reduced ? 1 : ease(Math.min(elapsed, duration - elapsed) / transition);
      const t = reduced ? 8.4 : (elapsed - transition - wait) / beat;
      // 大きな投げに合わせて画角を広げ、着地後に原画へ戻す。
      const extra = 100 * (1 - ease((t - 4.8) / 3.4));
      const zoom = Math.min(maxZoom, (window.innerHeight - 32) / (height - extra));
      const size = initial + (zoom - initial) * amount;
      const left = (rect.left - 8 * initial) * (1 - amount) + ((window.innerWidth - 112 * zoom) / 2) * amount;
      const top = (rect.top - headroom * initial) * (1 - amount) + ((window.innerHeight - (height + extra) * zoom) / 2) * amount;
      stage.style.backgroundColor = `rgb(255 255 255 / ${amount})`;
      canvas.style.transform = `translate(${left}px, ${top}px) scale(${size / scale})`;
      draw(t);
      if (reduced) frame = window.setTimeout(stop, duration);
      else frame = requestAnimationFrame(tick);
    }

    function stop() {
      if (reduced) clearTimeout(frame);
      else cancelAnimationFrame(frame);
      controller.abort();
      stage.remove();
      icon.style.removeProperty('visibility');
    }
  }
})();
