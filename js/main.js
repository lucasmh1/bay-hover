import * as THREE from 'three';
import { createWorld } from './world.js';
import { createRider } from './rider.js';
import { createPhysicsController } from './physics.js';
import { createAudioEngine } from './audio.js';
import { createUI } from './ui.js';

const CAMERA_MODE_COUNT = 3;

const container = document.getElementById('canvas-container');

// Renderer setup: crisp, sunlit, smooth 60fps
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

// Scene & Camera
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  68,
  window.innerWidth / window.innerHeight,
  0.15,
  1800
);

// Build modules
const world = createWorld(scene);
const rider = createRider(scene);
const audio = createAudioEngine();

let isPlaying = false;
let cameraMode = 0;

// Shared keyboard state map (supports e.code, e.key.toLowerCase(), and semantic aliases)
const keys = Object.create(null);

function syncSemanticKeys() {
  keys.forward = Boolean(keys.KeyW || keys.ArrowUp || keys.w || keys.arrowup);
  keys.backward = Boolean(keys.KeyS || keys.ArrowDown || keys.s || keys.arrowdown);
  keys.left = Boolean(keys.KeyA || keys.ArrowLeft || keys.a || keys.arrowleft);
  keys.right = Boolean(keys.KeyD || keys.ArrowRight || keys.d || keys.arrowright);
  keys.shift = Boolean(keys.ShiftLeft || keys.ShiftRight || keys.shift);
  keys.manual = keys.shift;
  keys.space = Boolean(keys.Space || keys[' ']);
  keys.jump = keys.space;
}

function clearKeys() {
  for (const k of Object.keys(keys)) {
    keys[k] = false;
  }
  syncSemanticKeys();
}

let physics = null;

// UI setup
const ui = createUI({
  onStart: () => startGame(),
  onToggleAudio: () => {
    audio.init();
    const enabled = audio.toggleMute();
    ui.setAudioEnabled(enabled);
  },
  onCycleCamera: () => cycleCamera(),
  onReset: () => {
    if (physics) {
      physics.reset();
    }
  },
  onComboBank: (_banked, mult) => {
    audio.playComboBank(mult);
  },
  onComboDrop: () => {
    audio.playComboDrop();
  },
});

ui.setAudioEnabled(audio.isEnabled());
ui.setCameraMode(cameraMode);

// Physics controller setup with full UI & Audio callbacks
physics = createPhysicsController(rider, world, {
  onTrick: (name, points, category) => {
    const mult = ui.addTrick(name, points);
    if (category !== 'orb') {
      audio.playTrick(mult);
    }
    if (mult >= 5 && mult % 5 === 0) {
      ui.showCelebration(`${mult}× FLOW!`, 'Keep it going!');
    }
  },
  onJump: (isSuper, _source) => {
    audio.playJump(Boolean(isSuper));
    if (isSuper) {
      ui.keepComboAlive();
    }
  },
  onLand: (clean, airTime) => {
    audio.playLand(Boolean(clean));
    if (clean && airTime > 0.75) {
      ui.keepComboAlive();
    }
    ui.onLand(Boolean(clean));
  },
  onGrindState: (isGrinding) => {
    if (isGrinding) {
      ui.keepComboAlive();
    }
  },
  onWallState: (isWallRiding) => {
    if (isWallRiding) {
      ui.keepComboAlive();
    }
  },
  onOrbCollect: (_orb) => {
    audio.playOrbCollect();
  },
  onReset: () => {
    ui.resetCombo(true);
    if (typeof rider.resetTrails === 'function') {
      rider.resetTrails();
    }
  },
});

function startGame() {
  if (isPlaying) return;
  isPlaying = true;
  audio.init();
  ui.setAudioEnabled(audio.isEnabled());
  ui.hideStartModal();
}

function cycleCamera() {
  cameraMode = (cameraMode + 1) % CAMERA_MODE_COUNT;
  ui.setCameraMode(cameraMode);
}

// Keyboard controls
const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

const AIR_TRICK_MAP = {
  KeyQ: 'kickflip',
  KeyE: 'heelflip',
  KeyJ: 'indy',
  KeyK: 'method',
  KeyL: 'christair',
};

window.addEventListener('keydown', (e) => {
  if (PREVENT_DEFAULT_CODES.has(e.code)) {
    e.preventDefault();
  }

  // Dismiss start screen instantly on Space or Enter
  if (!isPlaying) {
    if (e.code === 'Space' || e.code === 'Enter') {
      startGame();
    }
    return;
  }

  // Ensure audio context is unlocked on any gesture
  audio.init();

  const lowerKey = e.key ? e.key.toLowerCase() : '';
  const wasDown = Boolean(keys[e.code]);
  keys[e.code] = true;
  if (lowerKey) keys[lowerKey] = true;
  syncSemanticKeys();

  if (wasDown || e.repeat) return;

  if (e.code === 'Space') {
    physics.triggerJumpPress();
    return;
  }

  if (e.code === 'KeyR') {
    physics.reset();
    return;
  }

  if (e.code === 'KeyC') {
    cycleCamera();
    return;
  }

  if (e.code === 'KeyM') {
    const enabled = audio.toggleMute();
    ui.setAudioEnabled(enabled);
    return;
  }

  const trickType = AIR_TRICK_MAP[e.code];
  if (trickType) {
    physics.triggerAirTrick(trickType);
  }
});

window.addEventListener('keyup', (e) => {
  const lowerKey = e.key ? e.key.toLowerCase() : '';
  keys[e.code] = false;
  if (lowerKey) keys[lowerKey] = false;
  syncSemanticKeys();

  if (!isPlaying) return;

  if (e.code === 'Space') {
    physics.triggerJumpRelease();
  }
});

window.addEventListener('blur', () => {
  clearKeys();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Position camera nicely on the scenic spawn vista while start overlay is visible
const vistaPos = new THREE.Vector3();
const vistaLook = new THREE.Vector3();
const forwardVec = new THREE.Vector3();

function updateStartVistaCamera(elapsedTime) {
  const s = physics.state;
  const yaw = typeof s.yaw === 'number' ? s.yaw : (world.spawnYaw || 0);
  forwardVec.set(Math.sin(yaw), 0, Math.cos(yaw));

  const sway = Math.sin(elapsedTime * 0.45) * 1.4;
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);

  vistaPos.copy(s.pos)
    .addScaledVector(forwardVec, -8.5)
    .add(new THREE.Vector3(rightX * (1.8 + sway), 3.4 + Math.sin(elapsedTime * 0.7) * 0.25, rightZ * (1.8 + sway)));

  vistaLook.copy(s.pos)
    .addScaledVector(forwardVec, 18)
    .add(new THREE.Vector3(0, 1.2, 0));

  camera.position.lerp(vistaPos, 0.08);
  camera.lookAt(vistaLook);
}

// Initialize camera immediately at spawn vista so first frame is framed cleanly
{
  const s = physics.state;
  const yaw = typeof s.yaw === 'number' ? s.yaw : (world.spawnYaw || 0);
  forwardVec.set(Math.sin(yaw), 0, Math.cos(yaw));
  camera.position.copy(s.pos).addScaledVector(forwardVec, -8.5).add(new THREE.Vector3(1.8, 3.4, 0));
  camera.lookAt(s.pos.clone().addScaledVector(forwardVec, 18).add(new THREE.Vector3(0, 1.2, 0)));
}

// Debug & automated verification handle
window.__bayHover = {
  physics,
  world,
  rider,
  ui,
  audio,
  startGame,
  cycleCamera,
  setCameraMode: (mode) => {
    cameraMode = ((Number(mode) || 0) % CAMERA_MODE_COUNT + CAMERA_MODE_COUNT) % CAMERA_MODE_COUNT;
    ui.setCameraMode(cameraMode);
  },
  get isPlaying() {
    return isPlaying;
  },
};

// Main animation loop
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsedTime = clock.elapsedTime;

  world.updateWorld(dt, elapsedTime);

  if (isPlaying) {
    physics.update(dt, elapsedTime, keys, camera, cameraMode);

    const s = physics.state;
    // Continuous flow points for grinding, wall-riding, and manuals
    if (s.isGrinding) {
      ui.addContinuousPoints(220 * dt);
    } else if (s.isWallRiding) {
      ui.addContinuousPoints(260 * dt);
    } else if (s.isManualing && s.speed > 2.5) {
      ui.addContinuousPoints(110 * dt);
    }

    const speedNorm = Math.min(1, Math.max(0, (s.speed || 0) / Math.max(1, s.maxSpeed || 45)));
    audio.update(
      speedNorm,
      ui.getMultiplier(),
      Boolean(s.isGrinding),
      Boolean(s.isWallRiding),
      !s.grounded && !s.isGrinding && !s.isWallRiding
    );
  } else {
    // Keep rider hovering gently & sunlit world alive behind start overlay
    rider.updateVisuals(dt, elapsedTime, physics.state);
    updateStartVistaCamera(elapsedTime);
  }

  ui.update(dt, physics.state);
  renderer.render(scene, camera);
}

animate();
