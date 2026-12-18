const settings = {
  starCount: 250,
  twinkleChance: 0.3, // fraction of stars that twinkle, the rest stay steady
  minRadius: 0.4,
  maxRadius: 1.6,
  minOpacity: 0.3,
  maxOpacity: 0.9,
  minTwinkleSpeed: 1, // radians per second
  maxTwinkleSpeed: 3.5,
  twinkleDepth: 0.6, // how far a twinkling star dims, 0 = not at all, 1 = fully out

  maxShootingStars: 3,
  minSpawnDelay: 3, // seconds between shooting stars
  maxSpawnDelay: 6,
  minShootingSpeed: 200, // px per second
  maxShootingSpeed: 1000,
  minTravel: 300, // px covered before it fades out
  maxTravel: 700,
  minTailLength: 80,
  maxTailLength: 200,
  shootingWidth: 1.5,
};

function random(min, max) {
  return min + Math.random() * (max - min);
}

// positions are stored as 0-1 fractions so a resize needs no regeneration
function createStars() {
  return Array.from({ length: settings.starCount }, () => ({
    x: Math.random(),
    y: Math.random(),
    radius: random(settings.minRadius, settings.maxRadius),
    opacity: random(settings.minOpacity, settings.maxOpacity),
    twinkles: Math.random() < settings.twinkleChance,
    twinkleSpeed: random(settings.minTwinkleSpeed, settings.maxTwinkleSpeed),
    phase: Math.random() * Math.PI * 2, // desyncs the twinklers from each other
  }));
}

// Binds a night sky to a canvas: a fixed set of stars, some of which twinkle,
// with the occasional shooting star. Returns `destroy()` to stop the loop.
export function createNightSky(canvas) {
  const ctx = canvas.getContext("2d");
  const stars = createStars();
  const shootingStars = [];
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  let width, height;
  let time = 0; // seconds of animated time, so a hidden tab doesn't cause a jump
  let nextSpawnAt = random(settings.minSpawnDelay, settings.maxSpawnDelay);
  let frameId;

  function resize() {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;

    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    draw();
  }

  function spawnShootingStar() {
    // heads down and across at a shallow angle, either left-to-right or right-to-left
    const angle = random(Math.PI * 0.1, Math.PI * 0.35);
    const heading = Math.random() < 0.5 ? angle : Math.PI - angle;
    const speed = random(settings.minShootingSpeed, settings.maxShootingSpeed);

    shootingStars.push({
      x: random(0, width),
      y: random(0, height * 0.5),
      dirX: Math.cos(heading),
      dirY: Math.sin(heading),
      speed,
      tail: random(settings.minTailLength, settings.maxTailLength),
      life: random(settings.minTravel, settings.maxTravel) / speed,
      age: 0,
    });
  }

  function update(dt) {
    time += dt;

    if (time >= nextSpawnAt) {
      if (shootingStars.length < settings.maxShootingStars) spawnShootingStar();
      nextSpawnAt = time + random(settings.minSpawnDelay, settings.maxSpawnDelay);
    }

    for (let i = shootingStars.length - 1; i >= 0; i--) {
      shootingStars[i].age += dt;
      if (shootingStars[i].age >= shootingStars[i].life) shootingStars.splice(i, 1);
    }
  }

  function drawStars() {
    for (const star of stars) {
      let opacity = star.opacity;

      if (star.twinkles && !reducedMotion) {
        const wave = 0.5 + 0.5 * Math.sin(time * star.twinkleSpeed + star.phase);
        opacity *= 1 - settings.twinkleDepth * wave;
      }

      ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
      ctx.beginPath();
      ctx.arc(star.x * width, star.y * height, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShootingStars() {
    ctx.lineWidth = settings.shootingWidth;
    ctx.lineCap = "round";

    for (const star of shootingStars) {
      const progress = star.age / star.life;
      const alpha = Math.sin(progress * Math.PI); // fades in, then out, so it never pops

      const headX = star.x + star.dirX * star.speed * star.age;
      const headY = star.y + star.dirY * star.speed * star.age;
      const tailX = headX - star.dirX * star.tail;
      const tailY = headY - star.dirY * star.tail;

      const gradient = ctx.createLinearGradient(tailX, tailY, headX, headY);
      gradient.addColorStop(0, "rgba(255, 255, 255, 0)");
      gradient.addColorStop(1, `rgba(255, 255, 255, ${alpha})`);

      ctx.strokeStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
    }
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    drawStars();
    drawShootingStars();
  }

  let lastFrame = performance.now();

  function animate(now) {
    // clamped so a long gap between frames doesn't fling things across the screen
    const dt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;

    update(dt);
    draw();
    frameId = requestAnimationFrame(animate);
  }

  resize();
  window.addEventListener("resize", resize);

  // with reduced motion the sky is drawn once (steady stars, no shooting stars)
  if (!reducedMotion) frameId = requestAnimationFrame(animate);

  return {
    destroy() {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", resize);
    },
  };
}
