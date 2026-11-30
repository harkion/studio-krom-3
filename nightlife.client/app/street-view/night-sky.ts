import * as THREE from "three";

// Night sky for the street view: a dark colour-gradient sky with a faint Milky Way,
// twinkling and sparkling stars, occasional shooting stars, a full moon with a soft
// glow, and fog that hides the end of the street.
//
// Use it from scene.ts like this:
//   const sky = addNightSky(scene);       // once, after the scene is made
//   sky.update(camera, time);             // every frame, before rendering
//   sky.dispose();                        // when the page closes

export type NightSkyOptions = {
  skyTopColor?: number; // colour straight above you
  horizonColor?: number; // colour of the haze at the end of the street (also the fog colour)
  fogDensity?: number; // higher = thicker fog, the street end disappears sooner
  starCount?: number;
  sparkleShare?: number; // share of stars that sparkle with a glint (0.08 = 8%)
  milkyWay?: boolean; // faint band of light across the sky
  shootingStars?: boolean;
  moonDirection?: THREE.Vector3; // where the moon hangs; -z is straight down the street
  moonSize?: number;
  moonLight?: boolean; // a soft blue light from the moon onto the buildings
};

// ---- Easy settings to play with ----
const DEFAULTS = {
  skyTopColor: 0x05040f, // almost black, deep night (was 0x14102a)
  horizonColor: 0x3f3552, // darker purple haze (was 0x6a5a78); also the fog colour
  fogDensity: 0.045, // nothing past ~45 m is visible
  starCount: 1800,
  sparkleShare: 0.08,
  milkyWay: true,
  shootingStars: true,
  // Almost straight down the street, about 33° up, so it clears the tall hotels and clock tower.
  moonDirection: new THREE.Vector3(0.08, 0.55, -0.83),
  moonSize: 16,
  moonLight: true,
};
const SHOOTING_STAR_EVERY = [6, 16]; // seconds between shooting stars (random in this range)
const SHOOTING_STAR_TIME = 0.9; // seconds one shooting star lasts

// Everything in the sky sits at this distance; it must stay below the camera's far value (100).
const SKY_RADIUS = 90;
const STAR_RADIUS = 85;
const SHOOT_RADIUS = 83;
const MOON_DISTANCE = 80;

const STAR_COLORS = [0xf2f0ff, 0xf2f0ff, 0xf2f0ff, 0xd4e2ff, 0xffe8cc]; // mostly white, some blue, some warm

export function addNightSky(scene: THREE.Scene, options: NightSkyOptions = {}) {
  const settings = { ...DEFAULTS, ...options };
  const moonDir = settings.moonDirection.clone().normalize();
  // People who turned off animations in their system get calmer stars and no shooting stars.
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- Fog ----
  // The fog fades the buildings and floor into the horizon colour, and the sky's
  // lowest part has that same colour, so the street seems to dissolve into haze.
  scene.background = new THREE.Color(settings.horizonColor);
  scene.fog = new THREE.FogExp2(settings.horizonColor, settings.fogDensity);

  // The whole sky moves with the camera, so you can never walk out of it
  // (and nothing jumps when the street wraps around).
  const sky = new THREE.Group();
  scene.add(sky);

  // ---- Sky dome: a big ball around the camera, painted from the inside ----
  const domeMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(settings.skyTopColor) },
      horizonColor: { value: new THREE.Color(settings.horizonColor) },
      moonGlowColor: { value: new THREE.Color(0x7880b0) },
      moonDir: { value: moonDir },
      milkyColor: { value: new THREE.Color(0xb8aee0) },
      milkyStrength: { value: settings.milkyWay ? 0.1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 moonGlowColor;
      uniform vec3 moonDir;
      uniform vec3 milkyColor;
      uniform float milkyStrength;
      varying vec3 vDir;

      // Small value-noise for the cloudy look of the Milky Way.
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
              mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
              mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }

      void main() {
        vec3 dir = normalize(vDir);
        float height = clamp(dir.y, 0.0, 1.0);
        // Haze near the horizon, turning dark quickly above it.
        vec3 color = mix(horizonColor, topColor, smoothstep(0.0, 1.0, pow(height, 0.35)));

        // Milky Way: a soft cloudy band running along the street, above the buildings.
        vec3 bandNormal = normalize(vec3(1.0, 0.15, 0.25));
        float band = exp(-pow(dot(dir, bandNormal) / 0.2, 2.0));
        float clouds = noise(dir * 6.0) * 0.6 + noise(dir * 15.0) * 0.4;
        float milky = band * smoothstep(0.35, 0.85, clouds) * smoothstep(0.1, 0.5, height);
        color += milkyColor * milky * milkyStrength;

        // A faint halo in the sky around the moon.
        color += moonGlowColor * pow(max(dot(dir, moonDir), 0.0), 24.0) * 0.3;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), domeMaterial);
  dome.renderOrder = -1; // draw the sky first, everything else on top
  sky.add(dome);

  // ---- Stars ----
  const count = settings.starCount;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const sparkles = new Float32Array(count);
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // A random point on the upper half of a sphere.
    const y = Math.random();
    const angle = Math.random() * Math.PI * 2;
    const ring = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(angle) * ring * STAR_RADIUS;
    positions[i * 3 + 1] = y * STAR_RADIUS;
    positions[i * 3 + 2] = Math.sin(angle) * ring * STAR_RADIUS;

    const sparkle = Math.random() < settings.sparkleShare;
    sparkles[i] = sparkle ? 1 : 0;
    // Mostly small stars; sparkling ones are a bit bigger.
    sizes[i] = sparkle ? 2.6 + Math.random() * 1.2 : 0.9 + Math.random() * 1.7;
    phases[i] = Math.random(); // so they don't all twinkle together
    tint.set(STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)]);
    colors[i * 3] = tint.r;
    colors[i * 3 + 1] = tint.g;
    colors[i * 3 + 2] = tint.b;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute("starColor", new THREE.BufferAttribute(colors, 3));
  starGeometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  starGeometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
  starGeometry.setAttribute("sparkle", new THREE.BufferAttribute(sparkles, 1));

  const starMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 },
      pixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      twinkleAmount: { value: reducedMotion ? 0.15 : 0.6 }, // how much stars dim and brighten
      flashAmount: { value: reducedMotion ? 0 : 1 }, // the bright glints of sparkling stars
    },
    vertexShader: /* glsl */ `
      attribute vec3 starColor;
      attribute float size;
      attribute float phase;
      attribute float sparkle;
      uniform float time;
      uniform float pixelRatio;
      uniform float twinkleAmount;
      uniform float flashAmount;
      varying float vAlpha;
      varying float vFlash;
      varying float vSparkle;
      varying vec3 vColor;
      void main() {
        vec3 dir = normalize(position);
        // Every star slowly dims and brightens at its own speed.
        float speed = 0.6 + phase * 2.2;
        float twinkle = 1.0 - twinkleAmount + twinkleAmount * (0.5 + 0.5 * sin(time * speed + phase * 6.2831));
        // Sparkling stars also flash brightly for a moment every few seconds.
        float flash = pow(0.5 + 0.5 * sin(time * (0.35 + phase * 0.5) + phase * 40.0), 12.0) * flashAmount;
        float horizonFade = smoothstep(0.06, 0.3, dir.y); // stars vanish into the haze
        vFlash = flash;
        vSparkle = sparkle;
        vColor = starColor;
        vAlpha = (sparkle > 0.5 ? 0.8 + 0.2 * twinkle + 0.7 * flash : twinkle) * horizonFade;
        // Sparkling stars get a bigger square so their glint rays fit.
        gl_PointSize = size * pixelRatio * (sparkle > 0.5 ? 5.0 : 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vFlash;
      varying float vSparkle;
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        float alpha;
        if (vSparkle > 0.5) {
          // Small bright core plus a four-point glint that grows when it flashes.
          float core = 1.0 - smoothstep(0.0, 0.11, d);
          float rays = exp(-abs(p.x) * 60.0) * (1.0 - smoothstep(0.0, 0.5, abs(p.y)))
                     + exp(-abs(p.y) * 60.0) * (1.0 - smoothstep(0.0, 0.5, abs(p.x)));
          alpha = core + rays * (0.15 + 0.85 * vFlash);
        } else {
          alpha = 1.0 - smoothstep(0.0, 0.5, d);
        }
        gl_FragColor = vec4(vColor, alpha * vAlpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  sky.add(stars);

  // ---- Shooting star: a thin streak that fades in and out ----
  const SHOOT_LENGTH = 14;
  const shootGeometry = new THREE.PlaneGeometry(SHOOT_LENGTH, 0.18);
  shootGeometry.translate(-SHOOT_LENGTH / 2, 0, 0); // head at the centre, tail trailing behind
  const shootMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { fade: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float fade;
      varying vec2 vUv;
      void main() {
        float along = pow(vUv.x, 3.0); // bright head, fading tail
        float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.92), along * across * fade);
        #include <colorspace_fragment>
      }
    `,
  });
  const shootingStar = new THREE.Mesh(shootGeometry, shootMaterial);
  shootingStar.visible = false;
  shootingStar.renderOrder = 1;
  sky.add(shootingStar);

  const shotStart = new THREE.Vector3();
  const shotEnd = new THREE.Vector3();
  const axisX = new THREE.Vector3();
  const axisY = new THREE.Vector3();
  const axisZ = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  let shotProgress = -1; // -1 = no shooting star right now
  const randomWait = () =>
    SHOOTING_STAR_EVERY[0] + Math.random() * (SHOOTING_STAR_EVERY[1] - SHOOTING_STAR_EVERY[0]);
  let nextShot = randomWait();
  let lastTime = -1;

  function startShootingStar() {
    // Start high above the street (where it isn't hidden by buildings) and fall
    // towards the horizon, along the street.
    const x = (Math.random() - 0.5) * 0.5;
    const y = 0.55 + Math.random() * 0.35;
    const zSign = Math.random() < 0.5 ? -1 : 1;
    shotStart.set(x, y, zSign * Math.sqrt(Math.max(0.01, 1 - x * x - y * y))).normalize();
    shotEnd.copy(shotStart).add(axisX.set((Math.random() - 0.5) * 0.1, -0.22, zSign * 0.3)).normalize();
    shotProgress = 0;
    shootingStar.visible = true;
  }

  function updateShootingStar(delta: number) {
    if (shotProgress < 0) {
      nextShot -= delta;
      if (nextShot <= 0) startShootingStar();
      return;
    }
    shotProgress += delta / SHOOTING_STAR_TIME;
    if (shotProgress >= 1) {
      shotProgress = -1;
      shootingStar.visible = false;
      nextShot = randomWait();
      return;
    }
    // Position along the path, and turn the streak to face the camera and point along its path.
    const position = shootingStar.position.copy(shotStart).lerp(shotEnd, shotProgress).normalize();
    axisZ.copy(position).negate();
    axisX.copy(shotEnd).sub(shotStart);
    axisX.addScaledVector(position, -axisX.dot(position)).normalize();
    axisY.crossVectors(axisZ, axisX);
    basis.makeBasis(axisX, axisY, axisZ);
    shootingStar.quaternion.setFromRotationMatrix(basis);
    position.multiplyScalar(SHOOT_RADIUS);
    shootMaterial.uniforms.fade.value = Math.sin(Math.PI * shotProgress);
  }

  // ---- Full moon: a picture drawn once on a small canvas ----
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const c = 128;
  const discRadius = 64;
  // soft glow around the moon
  const glow = ctx.createRadialGradient(c, c, discRadius * 0.9, c, c, 128);
  glow.addColorStop(0, "rgba(215, 220, 255, 0.35)");
  glow.addColorStop(1, "rgba(215, 220, 255, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  // the moon itself
  const disc = ctx.createRadialGradient(c - 18, c - 18, 8, c, c, discRadius);
  disc.addColorStop(0, "#fbf8ee");
  disc.addColorStop(1, "#d8d5ca");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(c, c, discRadius, 0, Math.PI * 2);
  ctx.fill();
  // a few soft grey patches
  ctx.fillStyle = "rgba(140, 140, 155, 0.18)";
  for (const [x, y, r] of [[-20, -14, 16], [18, 8, 22], [-8, 26, 10], [26, -24, 8], [-30, 14, 7]]) {
    ctx.beginPath();
    ctx.arc(c + x, c + y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const moonTexture = new THREE.CanvasTexture(canvas);
  moonTexture.colorSpace = THREE.SRGBColorSpace;
  const moonMaterial = new THREE.SpriteMaterial({
    map: moonTexture,
    transparent: true,
    depthWrite: false,
    fog: false, // the moon stays clear, the fog is only for the street
  });
  const moon = new THREE.Sprite(moonMaterial);
  moon.scale.set(settings.moonSize, settings.moonSize, 1);
  moon.position.copy(moonDir).multiplyScalar(MOON_DISTANCE);
  sky.add(moon);

  // ---- Moonlight: a faint cool light from the moon's direction ----
  let moonLight: THREE.DirectionalLight | null = null;
  if (settings.moonLight) {
    moonLight = new THREE.DirectionalLight(0xc8d0ff, 0.35);
    moonLight.position.copy(moonDir).multiplyScalar(50);
    scene.add(moonLight);
  }

  return {
    // Call every frame: keeps the sky around the camera and animates the stars.
    update(camera: THREE.Camera, time: number) {
      sky.position.copy(camera.position);
      starMaterial.uniforms.time.value = time;
      const delta = lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      if (settings.shootingStars && !reducedMotion) updateShootingStar(delta);
    },
    dispose() {
      scene.remove(sky);
      if (moonLight) scene.remove(moonLight);
      dome.geometry.dispose();
      domeMaterial.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
      shootGeometry.dispose();
      shootMaterial.dispose();
      moonTexture.dispose();
      moonMaterial.dispose();
    },
  };
}
