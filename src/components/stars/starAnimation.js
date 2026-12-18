const settings = {
  starCount: 500,
  palette: [ '#7CF5FF', '#8CE0FF', '#0048ff', '#9D7CFF', '#C77CFF', '#FF7CE8' ],
  paletteWeights: [ 0.45, 0.2, 0.15, 0.125, 0.1, 0.078 ],
  holeRadius: 50,
  reachScale: 1.25,

  minStreakLength: 25,
  maxStreakLength: 500,
  minStreakWidth: 2.5,
  maxStreakWidth: 6.5,

  warpSpeed: 3, // trips from the hole to the edge per second at full intensity
  glowRadius: 200,
  glowSoftness: 3,
  acceleration: 2.5,
  travelCurve: 2, // 1 = constant speed; higher = stars speed up toward the edge
  tailFade: 0.7,
};

function hexToRgb(hex) {
  const clean = hex.replace('#', '');

  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function pickWeightedColor() {
  let roll = Math.random();

  for (let i = 0; i < settings.palette.length; i++) {
    roll -= settings.paletteWeights[i];
    if (roll <= 0) return hexToRgb(settings.palette[i]);
  }

  return hexToRgb(settings.palette[0])
}

function random(min, max) {
  return min + Math.random() * (max - min)
}

function createStars() {
  const stars = [];

  for (let i = 0; i < settings.starCount; i++) {
    const angle = Math.random() * Math.PI * 2;

    stars.push({
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      offset: Math.random(),
      length: random(settings.minStreakLength, settings.maxStreakLength),
      width: random(settings.minStreakWidth, settings.maxStreakWidth),
      color: pickWeightedColor(),
    })
  }

  return stars;
}

export function createStarField(canvas) {
  const ctx = canvas.getContext("2d");
  const stars = createStars();

  let width, height, centerX, centerY, maxDistance, pixelRatio;
  let phase = 0;

  function resize() {
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;

    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    centerX = width / 2;
    centerY = height / 2;
    maxDistance = Math.hypot(width / 2, height / 2) * settings.reachScale;

    draw();
  }

  function advance(intensity, dt) {
    phase += Math.pow(intensity, 1 / settings.acceleration) * settings.warpSpeed * dt;
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = "butt";

    for (const star of stars) {
      const travel = (((phase - star.offset) % 1) + 1) % 1;

      const headDistance =
        settings.holeRadius + Math.pow(travel, settings.travelCurve) * (maxDistance - settings.holeRadius);

      const streakLength = star.length * (0.2 + travel * 0.8);
      const tailDistance = Math.max(
        settings.holeRadius,
        headDistance - streakLength,
      );

      const tailX = centerX + star.dirX * tailDistance;
      const tailY = centerY + star.dirY * tailDistance;
      const headX = centerX + star.dirX * headDistance;
      const headY = centerY + star.dirY * headDistance;

      let opacity = 1;

      if (headDistance < settings.glowRadius) {
        const t =
          (headDistance - settings.holeRadius) /
          (settings.glowRadius - settings.holeRadius);
        opacity = Math.pow(Math.max(0, t), settings.glowSoftness);
      }

      if (opacity <= 0.01) continue;

      const [r, g, b] = star.color;
      const gradient = ctx.createLinearGradient(tailX, tailY, headX, headY);
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
      gradient.addColorStop(settings.tailFade, `rgba(${r}, ${g}, ${b}, ${opacity})`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${opacity})`);

      ctx.strokeStyle = gradient;
      ctx.lineWidth = star.width * (0.5 + travel * 0.9);
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
    }
  }

  resize();
  window.addEventListener("resize", resize);

  return {
    advance,
    destroy: () => window.removeEventListener("resize", resize),
  };
}
