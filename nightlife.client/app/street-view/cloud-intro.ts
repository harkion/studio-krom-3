import * as THREE from "three";

// Cloud intro: when the street opens, the camera floats just above the rooftops,
// looking towards the horizon and the moon, inside a soft bank of clouds. The
// clouds part to the left and right like curtains while the camera sinks down to
// walking height and levels out. Walking is unlocked when it lands (scene.ts
// passes beginExperience as onDone). Clicking or pressing a key speeds it up.
// People who turned off animations on their device skip the flight.

// ---- Easy settings to play with ----
const DESCENT_TIME = 6; // seconds from the start to landing in the street
const TEXT_TIME = 2.2; // seconds before the "Headphones recommended…" text fades out
const SKIP_SPEED = 4; // a click or key press makes the rest this many times faster
const START_POSITION = new THREE.Vector3(0, 13, 10); // just above the rooftops, a bit behind the start
const START_PITCH = -0.22; // looking slightly down (0 is straight ahead)
const SWAY = 1.2; // gentle sideways curve during the flight, in metres
const CLOUD_COUNT = 40;
const CLOUD_COLOR = 0xb4abd0; // moonlit lavender grey
const CLOUD_OPACITY = 0.85; // most solid a cloud can be
const PART_DISTANCE = [16, 26]; // how far (metres) the clouds move apart to each side
const START_FOG = 0.03; // a little thinner fog during the flight
const CLOUD_FADE_TIME = 1.2; // seconds for the parted clouds to disappear after landing
const REDUCED_MOTION_WAIT = 2.5; // without the flight: same wait as the old intro

export function createCloudIntro(scene: THREE.Scene, camera: THREE.Camera, onDone: () => void) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Where the camera ends: the normal starting spot in the street.
  const endPosition = camera.position.clone();
  const endPitch = camera.rotation.x;
  const fog = scene.fog instanceof THREE.FogExp2 ? scene.fog : null;
  const fogTarget = fog ? fog.density : 0;

  let phase: "flying" | "fading" | "done" = "flying";
  let elapsed = 0;
  let speed = 1;
  let cloudFade = 1;

  // ---- Clouds: soft puffs drawn on small canvases, shown as sprites ----
  const textures: THREE.CanvasTexture[] = [];
  function makeCloudTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    for (let k = 0; k < 10; k++) {
      const x = 128 + (Math.random() - 0.5) * 120;
      const y = 138 + (Math.random() - 0.5) * 56;
      const r = 38 + Math.random() * 48;
      const puff = ctx.createRadialGradient(x, y, 0, x, y, r);
      puff.addColorStop(0, "rgba(255, 255, 255, 0.5)");
      puff.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.push(texture);
    return texture;
  }

  type Cloud = {
    sprite: THREE.Sprite;
    material: THREE.SpriteMaterial;
    opacity: number;
    home: THREE.Vector3; // where it starts, in front of you
    away: THREE.Vector3; // where it drifts to when the clouds part
  };
  const clouds = new THREE.Group();
  const cloudList: Cloud[] = [];
  if (!reducedMotion) {
    const variants = [makeCloudTexture(), makeCloudTexture(), makeCloudTexture()];
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const material = new THREE.SpriteMaterial({
        map: variants[i % variants.length],
        color: CLOUD_COLOR,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      // A bank of clouds filling the view ahead of the camera.
      const home = new THREE.Vector3(
        (Math.random() - 0.5) * 18,
        3 + Math.random() * 14,
        -28 + Math.random() * 34,
      );
      // Each cloud parts to its own side (left clouds go left, right clouds go right).
      const side = home.x < 0 ? -1 : 1;
      const distance = PART_DISTANCE[0] + Math.random() * (PART_DISTANCE[1] - PART_DISTANCE[0]);
      const away = home.clone().add(new THREE.Vector3(side * distance, 1 + Math.random() * 3, 0));
      sprite.position.copy(home);
      const size = 10 + Math.random() * 8;
      sprite.scale.set(size, size * 0.6, 1);
      clouds.add(sprite);
      cloudList.push({ sprite, material, opacity: 0.55 + Math.random() * (CLOUD_OPACITY - 0.55), home, away });
    }
    scene.add(clouds);

    // Start just above the rooftops, looking towards the horizon.
    camera.position.copy(START_POSITION);
    camera.rotation.x = START_PITCH;
    if (fog) fog.density = START_FOG;
  }

  // ---- A click or key press speeds up the flight ----
  const hurry = () => {
    if (phase === "flying") speed = SKIP_SPEED;
  };
  window.addEventListener("keydown", hurry);
  window.addEventListener("pointerdown", hurry);
  const removeListeners = () => {
    window.removeEventListener("keydown", hurry);
    window.removeEventListener("pointerdown", hurry);
  };

  // Starts slow, speeds up, and slows down to a full stop at the end.
  const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

  function updateClouds(part: number) {
    for (const cloud of cloudList) {
      cloud.sprite.position.lerpVectors(cloud.home, cloud.away, part);
      // Clouds very close to the camera fade, so you slide through them softly.
      const distance = cloud.sprite.position.distanceTo(camera.position);
      const near = THREE.MathUtils.smoothstep(distance, 2, 8);
      cloud.material.opacity = cloud.opacity * near * cloudFade;
    }
  }

  function land() {
    camera.position.copy(endPosition);
    camera.rotation.set(endPitch, camera.rotation.y, 0);
    if (fog) fog.density = fogTarget;
    removeListeners();
    phase = reducedMotion ? "done" : "fading";
    onDone();
  }

  function removeClouds() {
    scene.remove(clouds);
    cloudList.forEach((cloud) => cloud.material.dispose());
    textures.forEach((texture) => texture.dispose());
    cloudList.length = 0;
  }

  return {
    /** true when the flight is shown (false for people who turned off animations) */
    active: !reducedMotion,
    /** seconds before the intro text should fade out */
    textDelay: reducedMotion ? REDUCED_MOTION_WAIT : TEXT_TIME,

    // Call every frame from the animation loop.
    update(delta: number) {
      if (phase === "done") return;

      if (reducedMotion) {
        elapsed += delta;
        if (elapsed >= REDUCED_MOTION_WAIT) land();
        return;
      }

      if (phase === "flying") {
        elapsed += delta * speed;
        const t = Math.min(1, elapsed / DESCENT_TIME);
        // Every part of the movement uses the same smooth curve, so it all
        // comes to rest together at landing (no sliding at the end).
        const e = easeInOut(t);
        camera.position.set(
          START_POSITION.x + (endPosition.x - START_POSITION.x) * e + Math.sin(e * Math.PI) * SWAY,
          START_POSITION.y + (endPosition.y - START_POSITION.y) * e,
          START_POSITION.z + (endPosition.z - START_POSITION.z) * e,
        );
        camera.rotation.x = START_PITCH + (endPitch - START_PITCH) * e;
        camera.rotation.z = Math.sin(e * Math.PI) * 0.025; // a slight lean, back to level at the end
        if (fog) fog.density = START_FOG + (fogTarget - START_FOG) * e;
        // The clouds start parting just after the start and are fully open before landing.
        updateClouds(easeInOut(clamp01((t - 0.1) / 0.75)));
        if (t >= 1) land();
        return;
      }

      // After landing: the parted clouds fade away, then they are removed.
      cloudFade = Math.max(0, cloudFade - delta / CLOUD_FADE_TIME);
      updateClouds(1);
      if (cloudFade <= 0) {
        removeClouds();
        phase = "done";
      }
    },

    dispose() {
      removeListeners();
      removeClouds();
      phase = "done";
    },
  };
}
