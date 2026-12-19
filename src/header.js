(function () {
  'use strict';

  const header = document.querySelector('header');
  const title = header.querySelector('.page-title');
  const logo = document.getElementById('logo');
  const icon = logo.querySelector('img');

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

  function enableLogo() {
    logo.disabled = false;
  }
  if (icon.naturalWidth) enableLogo();
  else icon.addEventListener('load', enableLogo, { once: true });
  logo.addEventListener('click', play);

  // 3ボールカスケード。1球が反対の手に渡る3拍のうち、2.4拍は空中、0.6拍は手の中。
  function cascade(beat) {
    const direction = beat % 6 < 3 ? 1 : -1;
    const t = beat % 3;
    if (t < 2.4) {
      const u = t / 2.4;
      return { x: direction * (1.4 * u - 0.4), y: -4 * u * (1 - u) };
    }
    // 外側で受けてから内側へすくい、次の投げ上げにつなぐ。
    const u = (t - 2.4) / 0.6;
    return { x: direction * (1 + 0.35 * u * (1 - u) - 0.6 * u * u * (3 - 2 * u)), y: u * (1 - u) };
  }

  function play() {
    if (header.querySelector('.juggling')) return;
    const box = header.getBoundingClientRect();
    const room = window.innerHeight - box.bottom;
    const size = Math.min(48, box.width / 7, room / 6);
    if (size <= 0) return;

    const stage = document.createElement('div');
    stage.className = 'juggling';
    stage.setAttribute('aria-hidden', 'true');
    stage.style.height = `${room}px`;
    const rect = icon.getBoundingClientRect();
    const scale = rect.width / icon.naturalWidth;
    const diameter = 63;
    const center = box.width / 2;
    const baseline = Math.min(room * 0.5 + size, size * 6);

    // 152px角のアイコンから各ボールを切り出し、2拍ずつずらして投げる。
    function ball(left, top, phase) {
      const element = document.createElement('span');
      element.style.backgroundPosition = `-${left}px -${top}px`;
      stage.append(element);
      const x = rect.left - box.left + (left + diameter / 2) * scale;
      const y = rect.top - box.bottom + (top + diameter / 2) * scale;
      return { element, x, y, phase };
    }
    const balls = [ball(48, 6, 1.2), ball(5, 70, 5.2), ball(83, 81, 3.2)];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const controller = new AbortController();
    const { signal } = controller;
    const transition = 340;
    const interval = 280;
    const duration = reduced ? 1000 : 2 * transition + 6 * interval;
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
      const u = reduced ? 1 : Math.min(1, elapsed / transition, (duration - elapsed) / transition);
      const amount = u * u * (3 - 2 * u);
      const beat = reduced ? 0 : Math.max(0, Math.min(6, (elapsed - transition) / interval));
      const zoom = scale + (size / diameter - scale) * amount;
      stage.style.backgroundColor = `rgb(255 255 255 / ${amount})`;
      for (const { element, x, y, phase } of balls) {
        const pos = cascade(beat + phase);
        const left = x + (center + size * 2.25 * pos.x - x) * amount;
        const top = y + (baseline + size * 3 * pos.y - y) * amount;
        element.style.transform = `translate(${left - diameter / 2}px, ${top - diameter / 2}px) scale(${zoom}) rotate(${beat / 6}turn)`;
      }
      frame = requestAnimationFrame(tick);
    }

    function stop() {
      cancelAnimationFrame(frame);
      controller.abort();
      stage.remove();
      icon.style.removeProperty('visibility');
    }
  }
})();
