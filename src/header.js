(function () {
  'use strict';

  const header = document.querySelector('header');
  const title = header.querySelector('.page-title');

  // 折り返しや文字の拡大時にも、フォーカス先がヘッダーに隠れないようにする。
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--header-height', `${header.offsetHeight}px`);
  }).observe(header);

  function updateTitleLink() {
    title.toggleAttribute('href', window.scrollY > 0);
  }
  updateTitleLink();
  window.addEventListener('scroll', updateTitleLink);
  window.addEventListener('pageshow', updateTitleLink);
  title.addEventListener('click', (event) => {
    if (!title.hasAttribute('href') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.scrollTo({ top: 0 });
  });

  const logo = header.querySelector('button#logo');
  if (!logo) return;
  const icon = logo.querySelector('img');
  function enableLogo() {
    logo.disabled = false;
  }
  if (icon.naturalWidth) enableLogo();
  else icon.addEventListener('load', enableLogo, { once: true });
  logo.addEventListener('click', play);

  // 3、531、441はすべて同じ状態から始められる。各6拍をつなぎ、最後は3に戻す。
  const patterns = ['3', '531', '441'];
  function patternAt(beat) {
    return patterns[Math.floor(beat / 6)] || '3';
  }

  function heightAt(beat) {
    const pattern = patternAt(beat);
    return Number(pattern[beat % pattern.length]);
  }

  // 高い球ほど中央から投げ、降りてくる球とすれ違えるようにする。
  const release = { 1: 0.42, 3: 0.37, 4: 0.22, 5: 0 };
  function position(first, beat) {
    // nを投げた球を次に投げるのはn拍後。奇数は逆の手、偶数は同じ手。
    let start = first;
    let n = heightAt(start);
    while (beat >= start + n) {
      start += n;
      n = heightAt(start);
    }
    const side = start % 2 === 0 ? 1 : -1;
    const hand = n % 2 === 0 ? side : -side;
    const target = n === 1 ? 0.62 : 1;
    const t = beat - start;
    const flight = n - 0.6;
    if (t < flight) {
      const from = side * release[n];
      // 重力をそろえ、飛行時間の2乗に比例する高さにする。
      return { x: from + (hand * target - from) * (t / flight), y: -1.68 * t * (flight - t) };
    }
    // 受けてから0.6拍かけて次の投げ位置に運ぶ。
    const u = (t - flight) / 0.6;
    const next = release[heightAt(start + n)];
    return { x: hand * (target + (next - target) * u * u * (3 - 2 * u) + 0.35 * u * (1 - u)), y: u * (1 - u) };
  }

  // 高い投げの前後は舞台全体を動かし、軌道を中央付近に収める。
  function ease(beat, from, to) {
    const u = Math.min(1, Math.max(0, (beat - from) / (to - from)));
    return u * u * (3 - 2 * u);
  }

  function play() {
    if (header.querySelector('.juggling')) return;
    const box = header.getBoundingClientRect();
    const room = window.innerHeight - box.bottom;
    const size = Math.min(48, box.width / 7, room / 12);
    if (size <= 0) return;

    const stage = document.createElement('div');
    stage.className = 'juggling';
    stage.setAttribute('aria-hidden', 'true');
    stage.style.height = `${room}px`;
    const rect = icon.getBoundingClientRect();
    const scale = rect.width / icon.naturalWidth;
    const diameter = 63;
    const center = box.width / 2;
    const centerY = Math.min(room / 2, size * 6.8);
    const label = document.createElement('b');
    label.style.fontSize = `${size * 0.78}px`;
    stage.append(label);

    // 152px角のアイコンから各ボールを切り出し、開始直前の3拍に割り当てる。
    function ball(left, top, first) {
      const element = document.createElement('span');
      element.style.backgroundPosition = `-${left}px -${top}px`;
      stage.append(element);
      const x = rect.left - box.left + (left + diameter / 2) * scale;
      const y = rect.top - box.bottom + (top + diameter / 2) * scale;
      return { element, x, y, first };
    }
    const balls = [ball(48, 6, -2), ball(5, 70, -1), ball(83, 81, -3)];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const controller = new AbortController();
    const { signal } = controller;
    const transition = 340;
    const interval = 280;
    const duration = reduced ? 1200 : 2 * transition + 20 * interval;
    const start = performance.now();
    let frame;

    header.append(stage);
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
      const elapsed = Math.max(now - start, 0);
      if (elapsed >= duration) {
        stop();
        return;
      }
      const amount = reduced ? 1 : ease(Math.min(elapsed, duration - elapsed), 0, transition);
      const beats = reduced ? 9 : Math.max(0, Math.min(20, (elapsed - transition) / interval));
      const beat = beats - 0.8;
      const offset = 3.2 * ease(beat, 3.6, 8.1) - 1.7 * ease(beat, 11, 14.6) - 1.5 * ease(beat, 16.3, 19.2);
      const baseline = centerY + size * offset;
      label.style.transform = `translate(calc(-50% + 0.15em), ${baseline + size}px)`;
      const index = Math.max(0, Math.floor(beat));
      const pattern = patternAt(index);
      if (label.textContent !== pattern) label.textContent = pattern;
      label.style.opacity = String(amount);
      label.style.setProperty('--beat', String(index % pattern.length));
      const zoom = scale + (size / diameter - scale) * amount;
      stage.style.backgroundColor = `rgb(255 255 255 / ${amount})`;
      for (const { element, x, y, first } of balls) {
        const pos = position(first, beat);
        const left = x + (center + size * 2.5 * pos.x - x) * amount;
        const top = y + (baseline + size * pos.y - y) * amount;
        element.style.transform = `translate(${left - diameter / 2}px, ${top - diameter / 2}px) scale(${zoom}) rotate(${beats / 5}turn)`;
      }
      frame = reduced ? setTimeout(stop, duration) : requestAnimationFrame(tick);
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
