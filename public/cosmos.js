(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lowPower = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || window.innerWidth < 640;
  const canvas = document.createElement('canvas');
  canvas.className = 'cosmos-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let stars = [];
  let meteors = [];
  let pointerX = 0;
  let pointerY = 0;
  let raf = 0;
  let frames = 0;
  let slowFrames = 0;
  let lastTime = performance.now();
  let reducedDensity = false;

  function makeStars() {
    const target = reducedMotion ? 90 : Math.min(lowPower ? 150 : 340, Math.max(90, Math.floor((width * height) / 6500)));
    stars = Array.from({ length: target }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: Math.random() * 1.7 + 0.3,
      depth: Math.random() * 0.9 + 0.1,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.018 + 0.004,
      hue: Math.random() < 0.72 ? '248,250,252' : Math.random() < 0.55 ? '125,211,252' : '134,239,172',
    }));
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeStars();
    if (reducedMotion) draw(performance.now());
  }

  function drawMeteor(meteor) {
    const gradient = ctx.createLinearGradient(meteor.x, meteor.y, meteor.x - meteor.vx * 14, meteor.y - meteor.vy * 14);
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(0.35, 'rgba(125,211,252,0.55)');
    gradient.addColorStop(1, 'rgba(34,197,94,0)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(meteor.x, meteor.y);
    ctx.lineTo(meteor.x - meteor.vx * 14, meteor.y - meteor.vy * 14);
    ctx.stroke();
  }

  function draw(time) {
    ctx.clearRect(0, 0, width, height);
    for (const star of stars) {
      const twinkle = reducedMotion ? 0.75 : 0.45 + Math.abs(Math.sin(time * star.speed + star.phase)) * 0.55;
      const x = star.x + pointerX * 18 * star.depth;
      const y = star.y + pointerY * 12 * star.depth + (reducedMotion ? 0 : (time * 0.004 * star.depth) % (height + 20));
      const wrappedY = y > height + 10 ? y - height - 20 : y;
      ctx.beginPath();
      ctx.fillStyle = `rgba(${star.hue},${twinkle})`;
      ctx.shadowColor = `rgba(${star.hue},0.8)`;
      ctx.shadowBlur = star.radius > 1.45 ? 9 : 0;
      ctx.arc(x, wrappedY, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    if (!reducedMotion && !lowPower && Math.random() < 0.0035 && meteors.length < 2) {
      meteors.push({ x: Math.random() * width * 0.75 + width * 0.2, y: Math.random() * height * 0.3, vx: -(Math.random() * 5 + 7), vy: Math.random() * 3 + 3.5, life: 70 });
    }
    meteors = meteors.filter((meteor) => meteor.life > 0 && meteor.x > -120 && meteor.y < height + 120);
    for (const meteor of meteors) {
      drawMeteor(meteor);
      meteor.x += meteor.vx;
      meteor.y += meteor.vy;
      meteor.life -= 1;
    }
    if (!reducedMotion && !document.hidden) {
      frames += 1;
      if (time - lastTime > 26) slowFrames += 1;
      lastTime = time;
      if (!reducedDensity && frames > 140 && slowFrames / frames > 0.45) {
        stars = stars.slice(0, Math.ceil(stars.length / 2));
        reducedDensity = true;
      }
      raf = requestAnimationFrame(draw);
    }
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 160);
  }, { passive: true });
  window.addEventListener('pointermove', (event) => {
    pointerX = event.clientX / Math.max(1, width) - 0.5;
    pointerY = event.clientY / Math.max(1, height) - 0.5;
    if (!reducedMotion) {
      document.querySelectorAll('.btn:not(:disabled)').forEach((button) => {
        const rect = button.getBoundingClientRect();
        const inside = event.clientX >= rect.left - 24 && event.clientX <= rect.right + 24 && event.clientY >= rect.top - 24 && event.clientY <= rect.bottom + 24;
        if (inside) {
          button.style.setProperty('--mx', `${Math.max(-7, Math.min(7, (event.clientX - (rect.left + rect.width / 2)) * 0.14))}px`);
          button.style.setProperty('--my', `${Math.max(-5, Math.min(5, (event.clientY - (rect.top + rect.height / 2)) * 0.12))}px`);
        } else {
          button.style.setProperty('--mx', '0px');
          button.style.setProperty('--my', '0px');
        }
      });
      document.querySelectorAll('.hero,.panel,.phone-card').forEach((card) => {
        card.classList.add('tilt');
        const rect = card.getBoundingClientRect();
        const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
        if (inside) {
          const x = (event.clientX - rect.left) / rect.width - 0.5;
          const y = (event.clientY - rect.top) / rect.height - 0.5;
          card.style.setProperty('--ry', `${x * 5}deg`);
          card.style.setProperty('--rx', `${y * -5}deg`);
        } else {
          card.style.setProperty('--rx', '0deg');
          card.style.setProperty('--ry', '0deg');
        }
      });
    }
  }, { passive: true });
  window.addEventListener('scroll', () => {
    document.documentElement.style.setProperty('--scroll-y', String(window.scrollY));
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !reducedMotion) {
      cancelAnimationFrame(raf);
      lastTime = performance.now();
      raf = requestAnimationFrame(draw);
    }
  });

  const loader = document.createElement('div');
  loader.className = 'cosmos-loader';
  loader.setAttribute('aria-hidden', 'true');
  loader.innerHTML = '<div class="loader-orb"></div><strong>CallSpot</strong><span>Preparing your cosmic dashboard…</span>';
  document.body.append(loader);
  const hideLoader = () => {
    loader.classList.add('done');
    setTimeout(() => loader.remove(), reducedMotion ? 50 : 650);
  };
  if (document.readyState === 'complete') setTimeout(hideLoader, reducedMotion ? 0 : 350);
  else window.addEventListener('load', () => setTimeout(hideLoader, reducedMotion ? 0 : 350), { once: true });
  setTimeout(hideLoader, 2400);

  const observer = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 }) : null;
  function watchReveals(root = document) {
    root.querySelectorAll('header,.hero,.panel,.phone-card,.room-card').forEach((element, index) => {
      if (element.classList.contains('reveal')) return;
      element.classList.add('reveal');
      element.style.transitionDelay = reducedMotion ? '0ms' : `${Math.min(index, 6) * 70}ms`;
      if (observer && !reducedMotion) observer.observe(element);
      else element.classList.add('in');
    });
  }
  watchReveals();
  new MutationObserver(() => watchReveals()).observe(document.body, { childList: true, subtree: true });

  resize();
  if (!reducedMotion) raf = requestAnimationFrame(draw);
})();
