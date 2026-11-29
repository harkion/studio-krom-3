import * as THREE from "three";

// Story transcript, per orb.
//  - PC (wider than 768px): a beam of light shoots out of the orb, then a text
//    bubble in the orb's colour opens next to it and follows the orb on screen.
//  - Mobile (768px or narrower): the bottom control panel turns into a text box.
// In both, the text scrolls down by itself at a fixed speed. Scrolling by hand
// pauses it for a moment. Any key press, or a tap/click outside the text, closes it.
// Closing the transcript never stops the story audio.

// ---- Easy settings to play with ----
const MOBILE_QUERY = "(max-width: 768px)"; // keep in step with the mobile size in street.css
const SCROLL_SPEED = 24; // auto-scroll speed, in pixels per second
const SCROLL_START_DELAY = 1.5; // seconds before the text starts moving
const RESUME_AFTER = 3; // seconds after scrolling by hand before auto-scroll carries on
const BEAM_TIME = 0.4; // seconds for the light beam to reach the bubble
const GAP = 150; // space in pixels between the orb and the bubble (the length of the beam)
const MIN_GAP = 40; // on small screens the gap can shrink down to this, so the bubble still fits
const ORB_RADIUS = 0.4; // must match the orb size in scene.ts (SphereGeometry(0.4, ...))
const EMPTY_TEXT = "There is no transcript for this story yet.";

// The database column that holds the story text ("Narrative Text" in the admin dashboard).
const TRANSCRIPT_FIELDS = ["narrative_text"];

// Keys that never close the transcript (so keyboard users can still move focus around).
const IGNORED_KEYS = ["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock"];

export function readTranscript(story: object): string {
  const record = story as Record<string, unknown>;
  for (const field of TRANSCRIPT_FIELDS) {
    const value = record[field];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

// Dark text on light orbs, white text on dark orbs.
function textColorFor(color: number) {
  const r = ((color >> 16) & 255) / 255;
  const g = ((color >> 8) & 255) / 255;
  const b = (color & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? "#16131f" : "#ffffff";
}

type OpenState = {
  key: unknown; // which orb this transcript belongs to
  mode: "desktop" | "mobile";
  mesh: THREE.Object3D;
  scrollEl: HTMLElement;
  scrollPos: number;
  lastSet: number;
  wait: number;
  beam: number; // 0 = beam at the orb, 1 = beam reached the bubble
  // Where the bubble sits. Worked out once when it opens (and again if the window
  // is resized), so the bubble stays still while the orb floats up and down.
  layout: { left: number; top: number; right: boolean; width: number; height: number } | null;
};

export function createTranscript(host: HTMLElement, choiceBox: HTMLElement, toggleButton: HTMLElement) {
  const mobile = window.matchMedia(MOBILE_QUERY);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const removers: (() => void)[] = [];
  function on(target: EventTarget, type: string, handler: EventListener, capture = false) {
    target.addEventListener(type, handler, capture);
    removers.push(() => target.removeEventListener(type, handler, capture));
  }

  // ---- PC: light beam (drawn as an SVG shape) and the text bubble ----
  const svgNS = "http://www.w3.org/2000/svg";
  const beamSvg = document.createElementNS(svgNS, "svg");
  beamSvg.setAttribute("class", "sv-beam");
  beamSvg.setAttribute("aria-hidden", "true");
  const beamShape = document.createElementNS(svgNS, "polygon");
  beamSvg.appendChild(beamShape);

  const bubble = document.createElement("div");
  bubble.className = "sv-bubble";
  bubble.setAttribute("role", "region");
  bubble.setAttribute("aria-label", "Story transcript");
  host.append(beamSvg, bubble);

  // ---- Mobile: a text area inside the existing control panel ----
  const panelText = document.createElement("div");
  panelText.className = "sv-choice-transcript";
  panelText.setAttribute("role", "region");
  panelText.setAttribute("aria-label", "Story transcript");
  choiceBox.appendChild(panelText);

  toggleButton.setAttribute("aria-expanded", "false");
  let state: OpenState | null = null;

  function open(key: unknown, text: string, color: number, mesh: THREE.Object3D) {
    close();
    const mode = mobile.matches ? "mobile" : "desktop";
    const scrollEl = mode === "mobile" ? panelText : bubble;
    scrollEl.textContent = text || EMPTY_TEXT;
    scrollEl.scrollTop = 0;

    if (mode === "mobile") {
      choiceBox.classList.add("sv-choice--transcript");
    } else {
      const css = `#${color.toString(16).padStart(6, "0")}`;
      bubble.style.background = css;
      bubble.style.color = textColorFor(color);
      beamShape.setAttribute("fill", css);
      beamShape.setAttribute("points", "");
      beamSvg.classList.add("visible");
    }

    state = {
      key,
      mode,
      mesh,
      scrollEl,
      scrollPos: 0,
      lastSet: 0,
      wait: SCROLL_START_DELAY + (mode === "desktop" ? BEAM_TIME : 0),
      beam: reducedMotion.matches ? 1 : 0,
      layout: null,
    };
    toggleButton.setAttribute("aria-expanded", "true");
  }

  function close() {
    if (!state) return;
    if (state.mode === "mobile") {
      choiceBox.classList.remove("sv-choice--transcript");
    } else {
      bubble.classList.remove("visible");
      beamSvg.classList.remove("visible");
    }
    state = null;
    toggleButton.setAttribute("aria-expanded", "false");
  }

  // ---- Closing: any key, or a tap/click outside the text ----
  on(window, "keydown", ((event: KeyboardEvent) => {
    if (!state || IGNORED_KEYS.includes(event.key)) return;
    // Pressing Enter/Space on the button itself is handled by the button.
    if (event.target === toggleButton && (event.key === "Enter" || event.key === " ")) return;
    close();
  }) as EventListener, true);

  on(host, "pointerdown", ((event: PointerEvent) => {
    if (!state) return;
    const target = event.target as Node;
    if (toggleButton.contains(target)) return;
    const textArea = state.mode === "mobile" ? choiceBox : bubble;
    if (textArea.contains(target)) return; // touching the text lets you scroll it
    close();
  }) as EventListener, true);

  // ---- Scrolling by hand pauses the auto-scroll for a moment ----
  for (const el of [bubble, panelText]) {
    const pause = () => {
      if (state && state.scrollEl === el) state.wait = Math.max(state.wait, RESUME_AFTER);
    };
    on(el, "wheel", pause);
    on(el, "pointerdown", pause);
    on(el, "scroll", () => {
      if (!state || state.scrollEl !== el) return;
      if (Math.abs(el.scrollTop - state.lastSet) > 1) {
        // The visitor moved the text: carry on from where they left it.
        state.scrollPos = el.scrollTop;
        state.lastSet = el.scrollTop;
        state.wait = RESUME_AFTER;
      }
    });
  }

  // ---- Every frame ----
  const world = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const up = new THREE.Vector3();

  function placeBubble(s: OpenState, camera: THREE.Camera, delta: number) {
    const w = host.clientWidth;
    const h = host.clientHeight;

    // Where the orb is on screen, and how big it looks.
    s.mesh.getWorldPosition(world);
    up.set(0, ORB_RADIUS, 0).applyQuaternion(camera.quaternion);
    edge.copy(world).add(up).project(camera);
    world.project(camera);
    if (world.z > 1) {
      beamShape.setAttribute("points", ""); // orb is behind you
      return;
    }
    const ox = ((world.x + 1) / 2) * w;
    const oy = ((1 - world.y) / 2) * h;
    const r = Math.max(4, Math.hypot(((edge.x + 1) / 2) * w - ox, ((1 - edge.y) / 2) * h - oy));

    // Place the bubble once (and again only if the window size changes).
    // It stays still from then on; only the beam's end at the orb follows the orb.
    if (!s.layout || s.layout.width !== w || s.layout.height !== h) {
      const bw = bubble.offsetWidth;
      const bh = bubble.offsetHeight;
      // Centre the bubble on where the orb is at the moment it opens.
      const restY = oy;
      const roomRight = w - 16 - (ox + r) - bw; // free space for the beam on the right
      const roomLeft = ox - r - 16 - bw; // ...and on the left
      let right: boolean;
      let gap: number;
      if (roomRight >= GAP) { right = true; gap = GAP; }
      else if (roomLeft >= GAP) { right = false; gap = GAP; }
      else { right = roomRight >= roomLeft; gap = Math.max(MIN_GAP, right ? roomRight : roomLeft); }
      let left = right ? ox + r + gap : ox - r - gap - bw;
      left = Math.min(Math.max(left, 16), Math.max(16, w - bw - 16));

      // Stay below the toolbar and inside the screen.
      const toolbar = host.querySelector<HTMLElement>("#street-toolbar");
      const minTop = toolbar ? toolbar.offsetTop + toolbar.offsetHeight + 12 : 16;
      const top = Math.max(minTop, Math.min(restY - bh / 2, h - bh - 16));

      s.layout = { left, top, right, width: w, height: h };
      bubble.style.left = `${left}px`;
      bubble.style.top = `${top}px`;
      bubble.style.transformOrigin = right ? "left center" : "right center";
    }
    const { left, top, right } = s.layout;
    const bw = bubble.offsetWidth;
    const bh = bubble.offsetHeight;

    // The beam grows from the orb to the bubble, then the bubble opens.
    s.beam = Math.min(1, s.beam + delta / BEAM_TIME);
    const t = 1 - (1 - s.beam) ** 3; // ease out
    const farX = right ? left : left + bw;
    const inset = Math.min(24, bh / 4);
    const fx = ox + (farX - ox) * t;
    const fTop = oy + (top + inset - oy) * t;
    const fBottom = oy + (top + bh - inset - oy) * t;
    beamShape.setAttribute("points",
      `${ox},${oy - r * 0.85} ${fx},${fTop} ${fx},${fBottom} ${ox},${oy + r * 0.85}`);
    if (s.beam >= 1 && !bubble.classList.contains("visible")) bubble.classList.add("visible");
  }

  function autoScroll(s: OpenState, delta: number) {
    if (reducedMotion.matches) return; // people who turned off motion scroll by hand
    if (s.wait > 0) {
      s.wait -= delta;
      return;
    }
    const max = s.scrollEl.scrollHeight - s.scrollEl.clientHeight;
    if (max <= 0 || s.scrollPos >= max) return;
    s.scrollPos = Math.min(max, s.scrollPos + SCROLL_SPEED * delta);
    s.scrollEl.scrollTop = s.scrollPos;
    s.lastSet = s.scrollEl.scrollTop;
  }

  return {
    open,
    close,
    isOpen: () => state !== null,
    openKey: () => state?.key ?? null,
    // Call every frame from the animation loop.
    update(camera: THREE.Camera, delta: number) {
      if (!state) return;
      // Window resized past the mobile size: close, the next open picks the right style.
      if ((mobile.matches ? "mobile" : "desktop") !== state.mode) {
        close();
        return;
      }
      if (state.mode === "desktop") placeBubble(state, camera, delta);
      autoScroll(state, delta);
    },
    dispose() {
      close();
      removers.forEach((remove) => remove());
      beamSvg.remove();
      bubble.remove();
      panelText.remove();
    },
  };
}
