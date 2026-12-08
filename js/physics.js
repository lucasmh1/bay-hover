import * as THREE from 'three';

/**
 * Checks whether any of the provided key names/codes are pressed in `keys`.
 */
function isKeyDown(keys, ...names) {
  if (!keys) return false;
  for (let i = 0; i < names.length; i++) {
    if (keys[names[i]]) return true;
  }
  return false;
}

/**
 * Normalizes an angle in radians into [-PI, PI].
 */
function wrapAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * Creates the hoverboard physics, trick system, rail/wall-ride mechanics,
 * orb collection, and smooth third-person spring camera.
 */
export function createPhysicsController(rider, world, callbacks = {}) {
  const HOVER_HEIGHT = 0.72;
  const GRAVITY = 28.0;
  const ACCEL = 42.0;
  const BRAKE_ACCEL = 32.0;
  const CRUISE_MAX_SPEED = 36.0;
  const BOOST_MAX_SPEED = 54.0;
  const TURN_RATE = 2.45;
  const AIR_SPIN_RATE = 4.9;
  const AIR_FLIP_RATE = 5.4;
  const WATER_LEVEL = 0.0;

  // Ensure YXZ rotation order so yaw -> pitch -> roll composes cleanly
  rider.group.rotation.order = 'YXZ';

  // Pre-sample rail curves for fast, generous snap detection
  const railSamples = (world.rails || []).map((rail) => {
    const len = rail.length || (rail.curve ? rail.curve.getLength() : 20);
    const count = Math.max(24, Math.min(120, Math.ceil(len / 1.5)));
    const pts = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      pts.push({
        t,
        pos: rail.curve.getPointAt(t),
      });
    }
    return { rail, length: len, pts };
  });

  // Shared state exposed to rider.js, ui.js, audio.js, and debug handle
  const state = {
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    maxSpeed: CRUISE_MAX_SPEED,
    grounded: true,
    isGrinding: false,
    isWallRiding: false,
    isManualing: false,
    isChargingJump: false,
    jumpCharge: 0,
    airTime: 0,
    stateLabel: 'CRUISING',
    activeGrab: null,
    surfaceType: 'road',

    // Visual-driver fields for rider.js
    turnInput: 0,
    carveLean: 0,
    trickAnim: null,
    wobbleTimer: 0,
  };

  // Internal physics trackers
  let coyoteTimer = 0;
  let railCooldown = 0;
  let wallCooldown = 0;
  let trickCooldown = 0;
  let manualTrickCooldown = 0;

  // Active rail grind state
  let activeRail = null;
  let railT = 0;
  let railDir = 1;
  let railSpeed = 24;
  let grindSparkAccum = 0;
  let grindPointTimer = 0;

  // Active wall ride state
  let activeWall = null;
  let wallDir = 1;
  let wallTime = 0;
  let wallSpeed = 22;
  let wallSparkAccum = 0;

  // Air spin & flip accumulators
  let airSpinAccum = 0;
  let airSpinAwardedSteps = 0;
  let airFlipAngle = 0;
  let airFlipAccum = 0;
  let airFlipAwardedSteps = 0;
  let prevSurfaceType = 'road';
  let prevSurfaceNormal = new THREE.Vector3(0, 1, 0);

  // Spring camera state
  const camPos = new THREE.Vector3();
  const camLookAt = new THREE.Vector3();
  let camInitialized = false;
  let smoothCamRoll = 0;

  // Reusable temp vectors to avoid per-frame allocations
  const _forward = new THREE.Vector3();
  const _localLeft = new THREE.Vector3();
  const _tangent = new THREE.Vector3();
  const _slopeForce = new THREE.Vector3();
  const _desiredCamPos = new THREE.Vector3();
  const _desiredLookAt = new THREE.Vector3();
  const _wallBoxExpanded = new THREE.Box3();
  const _up = new THREE.Vector3(0, 1, 0);

  const CAMERA_PRESETS = [
    // 0: Dynamic Flow
    { dist: 7.4, height: 3.05, lookAhead: 5.0, fovMin: 65, fovMax: 82, posStiff: 7.5, lookStiff: 10.5 },
    // 1: Close Action
    { dist: 5.1, height: 2.15, lookAhead: 3.6, fovMin: 70, fovMax: 86, posStiff: 9.5, lookStiff: 13.0 },
    // 2: Wide Vista
    { dist: 11.2, height: 4.7, lookAhead: 7.2, fovMin: 62, fovMax: 76, posStiff: 6.0, lookStiff: 8.5 },
  ];

  function getForward(yaw, out) {
    return out.set(Math.sin(yaw), 0, Math.cos(yaw));
  }

  function getLocalLeft(yaw, out) {
    return out.set(Math.cos(yaw), 0, -Math.sin(yaw));
  }

  function clearAirTrackers() {
    airSpinAccum = 0;
    airSpinAwardedSteps = 0;
    airFlipAngle = 0;
    airFlipAccum = 0;
    airFlipAwardedSteps = 0;
    state.activeGrab = null;
    state.trickAnim = null;
  }

  function detachRail(withHop = false) {
    if (!state.isGrinding) return;
    state.isGrinding = false;
    activeRail = null;
    railCooldown = 0.36;
    if (withHop) {
      state.vel.y = Math.max(state.vel.y, 6.8);
    }
    callbacks.onGrindState?.(false);
  }

  function detachWall() {
    if (!state.isWallRiding) return;
    state.isWallRiding = false;
    activeWall = null;
    wallCooldown = 0.4;
    callbacks.onWallState?.(false);
  }

  // ---------------------------------------------------------------------------
  // PUBLIC ACTIONS: JUMP, TRICKS, RESET
  // ---------------------------------------------------------------------------
  function triggerJumpPress() {
    if (state.isGrinding || state.isWallRiding) {
      // Immediate crisp jump off rail or wall kickoff
      triggerJumpRelease();
      return;
    }
    if (state.grounded || coyoteTimer > 0) {
      state.isChargingJump = true;
      state.jumpCharge = 0.12;
    }
  }

  function triggerJumpRelease() {
    // 1. Jump off Rail Grind
    if (state.isGrinding) {
      const fwd = getForward(state.yaw, _forward);
      state.vel.x = fwd.x * Math.max(railSpeed, 22);
      state.vel.z = fwd.z * Math.max(railSpeed, 22);
      state.vel.y = 13.8;
      detachRail(false);
      state.grounded = false;
      state.airTime = 0.01;
      rider.emitBurst(state.pos, 0xffd166, 12);
      callbacks.onJump?.(false, 'rail');
      return;
    }

    // 2. Wall Kickoff
    if (state.isWallRiding && activeWall) {
      const wallNormal = activeWall.normal;
      const fwd = getForward(state.yaw, _forward);
      state.vel.set(
        fwd.x * Math.max(wallSpeed, 22) + wallNormal.x * 13.5,
        15.2,
        fwd.z * Math.max(wallSpeed, 22) + wallNormal.z * 13.5
      );
      detachWall();
      state.grounded = false;
      state.airTime = 0.01;
      rider.emitBurst(state.pos, 0xff70a6, 16);
      callbacks.onTrick?.('Wall Kickoff', 250, 'wall');
      callbacks.onJump?.(true, 'wall');
      return;
    }

    // 3. Ground / Ramp / Halfpipe Ollie
    if (state.grounded || coyoteTimer > 0 || state.isChargingJump) {
      const charge = Math.min(1, state.jumpCharge);
      const surface = world.getSurfaceInfo
        ? world.getSurfaceInfo(state.pos.x, state.pos.y, state.pos.z)
        : { height: 0, normal: _up, type: 'terrain', launchBoost: 0 };

      const isVert = surface.type === 'ramp' || surface.type === 'halfpipe' || (surface.launchBoost || 0) > 0;
      const basePop = 11.8 + charge * 6.8;
      const vertBonus = isVert ? Math.max(5.5, surface.launchBoost || 7.5) : 0;

      // Preserve any upward slope momentum for huge joyful vert!
      const upwardMomentum = Math.max(0, state.vel.y) * 0.65;
      state.vel.y = basePop + vertBonus + upwardMomentum;

      // Slight forward pop boost when launching off ramps
      if (isVert) {
        const fwd = getForward(state.yaw, _forward);
        state.vel.x += fwd.x * 3.5;
        state.vel.z += fwd.z * 3.5;
      }

      state.grounded = false;
      state.isManualing = false;
      state.isChargingJump = false;
      state.jumpCharge = 0;
      coyoteTimer = 0;
      state.airTime = 0.01;

      const isSuper = charge >= 0.55 || isVert;
      const source = isVert ? surface.type : 'ground';
      rider.emitBurst(state.pos, isSuper ? 0xffd166 : 0x22f5ff, isSuper ? 18 : 10);
      callbacks.onJump?.(isSuper, source);

      if (isVert && state.speed > 14) {
        const label = surface.type === 'halfpipe' ? 'Vert Launch' : 'Big Air Launch';
        callbacks.onTrick?.(label, 200, 'air');
      }
    }
  }

  function triggerAirTrick(rawType) {
    if (state.grounded || state.isGrinding || state.isWallRiding) return;
    if (trickCooldown > 0) return;

    const key = String(rawType || '').toLowerCase();
    let type = 'kickflip';
    let name = 'Kickflip';
    let points = 400;
    let duration = 0.46;
    let isGrab = false;
    let burstColor = 0x22f5ff;

    if (key === 'kickflip' || key === 'q') {
      type = 'kickflip';
      name = 'Kickflip';
      points = 400;
      duration = 0.46;
      burstColor = 0x22f5ff;
    } else if (key === 'heelflip' || key === 'e') {
      type = 'heelflip';
      name = 'Heelflip';
      points = 450;
      duration = 0.46;
      burstColor = 0x5effb8;
    } else if (key === 'indy' || key === 'j') {
      type = 'indy';
      name = 'Indy Grab';
      points = 350;
      duration = 0.52;
      isGrab = true;
      burstColor = 0xffd166;
    } else if (key === 'method' || key === 'k') {
      type = 'method';
      name = 'Method Grab';
      points = 500;
      duration = 0.56;
      isGrab = true;
      burstColor = 0xff70a6;
    } else if (key === 'melon') {
      type = 'melon';
      name = 'Melon Grab';
      points = 420;
      duration = 0.52;
      isGrab = true;
      burstColor = 0x70ffba;
    } else if (key === 'christ_air' || key === 'christair' || key === 'christ' || key === 'l') {
      type = 'christ_air';
      name = 'Christ Air';
      points = 650;
      duration = 0.68;
      isGrab = true;
      burstColor = 0xff5ef2;
    }

    state.trickAnim = { type, progress: 0, duration };
    state.activeGrab = isGrab ? type : null;
    trickCooldown = duration * 0.82;

    // Tiny floaty hangtime kiss when popping a mid-air trick!
    if (state.vel.y < 2.5 && state.vel.y > -10) {
      state.vel.y += 1.6;
    }

    rider.emitBurst(state.pos, burstColor, 12);
    callbacks.onTrick?.(name, points, isGrab ? 'grab' : 'flip');
  }

  function reset() {
    if (state.isGrinding) detachRail(false);
    if (state.isWallRiding) detachWall();

    const sp = world.spawnPoint || new THREE.Vector3(0, 20, 0);
    const sy = typeof world.spawnYaw === 'number' ? world.spawnYaw : 0;

    const surf = world.getSurfaceInfo
      ? world.getSurfaceInfo(sp.x, sp.y + 2, sp.z)
      : { height: sp.y, normal: _up, type: 'road', launchBoost: 0 };

    state.pos.set(sp.x, Math.max(sp.y, surf.height) + HOVER_HEIGHT, sp.z);
    state.vel.set(0, 0, 0);
    state.yaw = sy;
    state.pitch = 0;
    state.roll = 0;
    state.speed = 0;
    state.grounded = true;
    state.isGrinding = false;
    state.isWallRiding = false;
    state.isManualing = false;
    state.isChargingJump = false;
    state.jumpCharge = 0;
    state.airTime = 0;
    state.stateLabel = 'CRUISING';
    state.surfaceType = surf.type || 'road';
    state.turnInput = 0;
    state.carveLean = 0;
    state.wobbleTimer = 0;

    coyoteTimer = 0;
    railCooldown = 0;
    wallCooldown = 0;
    trickCooldown = 0;
    manualTrickCooldown = 0;
    clearAirTrackers();

    rider.group.position.copy(state.pos);
    rider.group.rotation.set(state.pitch, state.yaw, state.roll);
    rider.resetTrails();
    camInitialized = false;

    callbacks.onReset?.();
  }

  // Initialize at spawn immediately
  reset();

  // ---------------------------------------------------------------------------
  // RAIL & WALL DETECTION HELPERS
  // ---------------------------------------------------------------------------
  function tryAttachRail() {
    if (railCooldown > 0 || railSamples.length === 0) return false;

    let bestSample = null;
    let bestT = 0;
    let bestDistSq = 2.15 * 2.15; // Generous snap radius

    for (let r = 0; r < railSamples.length; r++) {
      const sample = railSamples[r];
      const pts = sample.pts;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i].pos;
        const dx = state.pos.x - p.x;
        const dz = state.pos.z - p.z;
        const dy = state.pos.y - p.y;
        // Prefer approaching from above or level with the rail
        if (dy < -0.9 || dy > 2.3) continue;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSample = sample;
          bestT = pts[i].t;
        }
      }
    }

    if (!bestSample) return false;

    activeRail = bestSample;
    railT = Math.min(0.96, Math.max(0.04, bestT));
    const tang = activeRail.rail.curve.getTangentAt(railT, _tangent);
    const fwd = getForward(state.yaw, _forward);
    const moveDir = state.speed > 4 ? state.vel : fwd;
    railDir = moveDir.x * tang.x + moveDir.z * tang.z >= 0 ? 1 : -1;
    railSpeed = Math.min(BOOST_MAX_SPEED, Math.max(22, state.speed * 1.08));

    state.isGrinding = true;
    state.grounded = false;
    state.isManualing = false;
    state.isChargingJump = false;
    state.jumpCharge = 0;
    state.airTime = 0;
    clearAirTrackers();

    grindPointTimer = 0;
    rider.emitSparks(state.pos, 10, activeRail.rail.color || 0xffd166);
    callbacks.onGrindState?.(true);
    const trickName = activeRail.rail.name ? `${activeRail.rail.name} Grind` : '50-50 Rail Grind';
    callbacks.onTrick?.(trickName, 300, 'grind');
    return true;
  }

  function tryAttachWall() {
    if (wallCooldown > 0 || !world.wallRides || world.wallRides.length === 0) return false;
    if (state.speed < 10) return false;

    for (let i = 0; i < world.wallRides.length; i++) {
      const wall = world.wallRides[i];
      if (!wall.box) continue;
      if (state.pos.y < wall.yMin - 0.5 || state.pos.y > wall.yMax + 0.5) continue;

      _wallBoxExpanded.copy(wall.box).expandByScalar(1.35);
      if (!_wallBoxExpanded.containsPoint(state.pos)) continue;

      // Attach to wall ride!
      activeWall = wall;
      const tang = wall.tangent;
      wallDir = state.vel.x * tang.x + state.vel.z * tang.z >= 0 ? 1 : -1;
      wallSpeed = Math.min(BOOST_MAX_SPEED, Math.max(21, state.speed * 1.05));
      wallTime = 0;

      state.isWallRiding = true;
      state.grounded = false;
      state.isManualing = false;
      state.isChargingJump = false;
      state.jumpCharge = 0;
      state.airTime = 0;
      clearAirTrackers();

      // Gentle upward arc on entry
      state.vel.y = Math.max(2.5, Math.min(7.0, state.vel.y + 3.2));
      rider.emitSparks(state.pos, 10, 0xff70a6);
      callbacks.onWallState?.(true);
      callbacks.onTrick?.('Wall Ride', 350, 'wall');
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // MAIN SIMULATION STEP
  // ---------------------------------------------------------------------------
  function update(dt, elapsedTime, keys, camera, cameraMode = 0) {
    const safeDt = Math.min(dt, 0.05);
    if (safeDt <= 0) return;

    // Decrement timers
    if (coyoteTimer > 0) coyoteTimer -= safeDt;
    if (railCooldown > 0) railCooldown -= safeDt;
    if (wallCooldown > 0) wallCooldown -= safeDt;
    if (trickCooldown > 0) trickCooldown -= safeDt;
    if (manualTrickCooldown > 0) manualTrickCooldown -= safeDt;
    if (state.wobbleTimer > 0) state.wobbleTimer = Math.max(0, state.wobbleTimer - safeDt);

    // Advance active trick animation
    if (state.trickAnim) {
      state.trickAnim.progress += safeDt / state.trickAnim.duration;
      if (state.trickAnim.progress >= 1) {
        state.trickAnim = null;
        state.activeGrab = null;
      }
    }

    // Parse directional & manual inputs
    const pressForward = isKeyDown(keys, 'KeyW', 'ArrowUp', 'w', 'W', 'forward');
    const pressBack = isKeyDown(keys, 'KeyS', 'ArrowDown', 's', 'S', 'backward');
    const pressLeft = isKeyDown(keys, 'KeyA', 'ArrowLeft', 'a', 'A', 'left');
    const pressRight = isKeyDown(keys, 'KeyD', 'ArrowRight', 'd', 'D', 'right');
    const pressShift = isKeyDown(keys, 'ShiftLeft', 'ShiftRight', 'Shift', 'shift', 'manual');

    const moveInput = (pressForward ? 1 : 0) - (pressBack ? 1 : 0);
    const steerInput = (pressLeft ? 1 : 0) - (pressRight ? 1 : 0); // +1 = left, -1 = right
    state.turnInput = steerInput;

    // -------------------------------------------------------------------------
    // MODE A: RAIL GRINDING
    // -------------------------------------------------------------------------
    if (state.isGrinding && activeRail) {
      const curve = activeRail.rail.curve;
      const stepT = (railSpeed / Math.max(1, activeRail.length)) * safeDt * railDir;
      railT += stepT;

      if (railT <= 0 || railT >= 1) {
        const clampedT = Math.max(0, Math.min(1, railT));
        const endTang = curve.getTangentAt(clampedT, _tangent).multiplyScalar(railDir);
        state.vel.set(endTang.x * railSpeed, Math.max(6.5, endTang.y * railSpeed + 5.0), endTang.z * railSpeed);
        detachRail(false);
        state.airTime = 0.05;
      } else {
        const pt = curve.getPointAt(railT);
        const tang = curve.getTangentAt(railT, _tangent).multiplyScalar(railDir);

        // Downhill rails slightly speed up
        railSpeed = Math.min(BOOST_MAX_SPEED, Math.max(18, railSpeed - tang.y * 14 * safeDt));

        state.pos.set(pt.x, pt.y + 0.36, pt.z);
        state.vel.copy(tang).multiplyScalar(railSpeed);
        state.speed = railSpeed;
        state.yaw = Math.atan2(tang.x, tang.z);
        state.pitch = THREE.MathUtils.lerp(state.pitch, -Math.asin(THREE.MathUtils.clamp(tang.y, -0.7, 0.7)), 1 - Math.exp(-14 * safeDt));
        state.roll = THREE.MathUtils.lerp(state.roll, steerInput * 0.22, 1 - Math.exp(-10 * safeDt));
        state.carveLean = THREE.MathUtils.lerp(state.carveLean, steerInput * 0.45, 1 - Math.exp(-10 * safeDt));

        grindSparkAccum += safeDt;
        if (grindSparkAccum > 0.035) {
          grindSparkAccum = 0;
          rider.emitSparks(pt, 3, activeRail.rail.color || 0xffd166);
        }

        grindPointTimer += safeDt;
        if (grindPointTimer > 1.2) {
          grindPointTimer = 0;
          callbacks.onTrick?.('Rail Balance', 120, 'grind');
        }
      }
    }
    // -------------------------------------------------------------------------
    // MODE B: WALL RIDING
    // -------------------------------------------------------------------------
    else if (state.isWallRiding && activeWall) {
      wallTime += safeDt;
      const tang = activeWall.tangent;
      const norm = activeWall.normal;

      // Gentle arc along the wall
      state.vel.x = tang.x * wallDir * wallSpeed;
      state.vel.z = tang.z * wallDir * wallSpeed;
      state.vel.y -= GRAVITY * 0.36 * safeDt; // Floaty wall gravity

      state.pos.addScaledVector(state.vel, safeDt);
      state.speed = Math.hypot(state.vel.x, state.vel.z);
      state.yaw = Math.atan2(state.vel.x, state.vel.z);

      // Tilt board dramatically against the wall
      const localLeft = getLocalLeft(state.yaw, _localLeft);
      const wallSide = Math.sign(norm.dot(localLeft)) || 1;
      const targetWallRoll = -wallSide * 1.05; // ~60 degrees tilt
      state.roll = THREE.MathUtils.lerp(state.roll, targetWallRoll, 1 - Math.exp(-14 * safeDt));
      state.pitch = THREE.MathUtils.lerp(state.pitch, -Math.atan2(state.vel.y, wallSpeed) * 0.65, 1 - Math.exp(-10 * safeDt));
      state.carveLean = wallSide * 0.6;

      wallSparkAccum += safeDt;
      if (wallSparkAccum > 0.045) {
        wallSparkAccum = 0;
        rider.emitSparks(state.pos, 2, 0xff70a6);
      }

      // Check if we exited the wall bounds or hit ground or timed out
      _wallBoxExpanded.copy(activeWall.box).expandByScalar(1.9);
      const surf = world.getSurfaceInfo
        ? world.getSurfaceInfo(state.pos.x, state.pos.y, state.pos.z)
        : { height: 0, normal: _up, type: 'terrain', launchBoost: 0 };

      if (
        !_wallBoxExpanded.containsPoint(state.pos) ||
        state.pos.y <= surf.height + HOVER_HEIGHT + 0.1 ||
        wallTime > 2.4
      ) {
        // Push gently away from wall on exit
        state.vel.x += norm.x * 4.5;
        state.vel.z += norm.z * 4.5;
        detachWall();
      }
    }
    // -------------------------------------------------------------------------
    // MODE C: FREE RIDING (GROUNDED OR AIRBORNE)
    // -------------------------------------------------------------------------
    else {
      // Charge jump if holding
      if (state.isChargingJump && (state.grounded || coyoteTimer > 0)) {
        state.jumpCharge = Math.min(1, state.jumpCharge + safeDt * 2.2);
      } else if (!state.grounded && coyoteTimer <= 0) {
        state.isChargingJump = false;
        state.jumpCharge = 0;
      }

      const surf = world.getSurfaceInfo
        ? world.getSurfaceInfo(state.pos.x, state.pos.y, state.pos.z)
        : { height: 0, normal: _up, type: 'terrain', launchBoost: 0 };

      // Water skimming floor so you can joyfully skim the bay!
      const effectiveFloor = Math.max(surf.height, WATER_LEVEL);
      const isOverWater = surf.height < WATER_LEVEL;
      const surfaceNormal = isOverWater ? _up : surf.normal || _up;
      state.surfaceType = isOverWater ? 'water' : surf.type || 'terrain';

      if (state.grounded) {
        coyoteTimer = 0.14;
        state.airTime = 0;

        // Snappy carving yaw
        const turnScale = 0.65 + 0.35 * Math.min(1, state.speed / 12);
        state.yaw += steerInput * TURN_RATE * turnScale * safeDt;
        const fwd = getForward(state.yaw, _forward);
        const localLeft = getLocalLeft(state.yaw, _localLeft);

        // Smooth carve visual lean
        const targetCarve = steerInput * Math.min(1, state.speed / 14);
        state.carveLean = THREE.MathUtils.lerp(state.carveLean, targetCarve, 1 - Math.exp(-10 * safeDt));

        // Acceleration / Braking
        const currFwdSpeed = state.vel.x * fwd.x + state.vel.z * fwd.z;
        if (moveInput > 0) {
          const boostCap = currFwdSpeed > CRUISE_MAX_SPEED ? currFwdSpeed : CRUISE_MAX_SPEED;
          const nextSpd = Math.min(boostCap, currFwdSpeed + ACCEL * safeDt);
          state.vel.x += fwd.x * (nextSpd - currFwdSpeed);
          state.vel.z += fwd.z * (nextSpd - currFwdSpeed);
        } else if (moveInput < 0) {
          const nextSpd = Math.max(-10, currFwdSpeed - BRAKE_ACCEL * safeDt);
          state.vel.x += fwd.x * (nextSpd - currFwdSpeed);
          state.vel.z += fwd.z * (nextSpd - currFwdSpeed);
        } else {
          // Gentle hover glide drag
          const drag = Math.exp(-0.85 * safeDt);
          state.vel.x *= drag;
          state.vel.z *= drag;
        }

        // Downhill gravity boost (projected onto surface slope)
        // Gravity vector (0, -G, 0) projected onto plane with normal N:
        // g_proj = g - (g . N) * N = (0, -G, 0) + G * Ny * N = (G*Ny*Nx, G*(Ny*Ny - 1), G*Ny*Nz)
        const slopePull = 22.0;
        _slopeForce.set(
          slopePull * surfaceNormal.y * surfaceNormal.x,
          0,
          slopePull * surfaceNormal.y * surfaceNormal.z
        );
        // Help downhill feel thrilling, dampen uphill resistance so hills stay fun!
        const slopeAlongFwd = _slopeForce.dot(fwd);
        if (slopeAlongFwd > 0) {
          state.vel.x += _slopeForce.x * 1.25 * safeDt;
          state.vel.z += _slopeForce.z * 1.25 * safeDt;
        } else {
          state.vel.x += _slopeForce.x * 0.35 * safeDt;
          state.vel.z += _slopeForce.z * 0.35 * safeDt;
        }

        // Lateral carving grip (smoothly align velocity toward facing direction)
        const horizSpeed = Math.hypot(state.vel.x, state.vel.z);
        if (horizSpeed > 0.1) {
          const clampedSpeed = Math.min(BOOST_MAX_SPEED, horizSpeed);
          const sign = currFwdSpeed >= -0.5 ? 1 : -1;
          const grip = 1 - Math.exp(-7.8 * safeDt);
          state.vel.x = THREE.MathUtils.lerp(state.vel.x, fwd.x * clampedSpeed * sign, grip);
          state.vel.z = THREE.MathUtils.lerp(state.vel.z, fwd.z * clampedSpeed * sign, grip);
        }

        // Integrate horizontal motion
        state.pos.x += state.vel.x * safeDt;
        state.pos.z += state.vel.z * safeDt;

        // Re-sample surface at new XZ position
        const nextSurf = world.getSurfaceInfo
          ? world.getSurfaceInfo(state.pos.x, state.pos.y, state.pos.z)
          : { height: 0, normal: _up, type: 'terrain', launchBoost: 0 };
        const nextFloor = Math.max(nextSurf.height, WATER_LEVEL);
        const targetY = nextFloor + HOVER_HEIGHT;

        // Detect natural lip launch off ramps or half-pipes!
        const wasOnVert = prevSurfaceType === 'ramp' || prevSurfaceType === 'halfpipe';
        const nowOffVert = nextSurf.type !== 'ramp' && nextSurf.type !== 'halfpipe';
        const dropDelta = state.pos.y - targetY;

        if (wasOnVert && nowOffVert && state.speed > 13 && dropDelta > 0.25) {
          // Natural vert launch!
          const launchUp = Math.max(10.5, state.vel.y + (surf.launchBoost || 6.5));
          state.vel.y = launchUp;
          state.grounded = false;
          state.isManualing = false;
          state.airTime = 0.02;
          rider.emitBurst(state.pos, 0x22f5ff, 12);
          callbacks.onJump?.(true, prevSurfaceType);
        } else if (dropDelta > 1.35) {
          // Rode off a roof ledge or steep drop -> become airborne smoothly
          state.grounded = false;
          state.isManualing = false;
          state.airTime = 0.02;
        } else {
          // Smoothly follow terrain height
          const prevY = state.pos.y;
          state.pos.y = THREE.MathUtils.lerp(state.pos.y, targetY, 1 - Math.exp(-22 * safeDt));
          state.vel.y = (state.pos.y - prevY) / safeDt;

          // Align pitch & roll to surface normal
          const nextNormal = nextSurf.height < WATER_LEVEL ? _up : nextSurf.normal || _up;
          const targetPitch = Math.asin(THREE.MathUtils.clamp(nextNormal.dot(fwd), -0.88, 0.88));
          const targetRoll = -Math.asin(THREE.MathUtils.clamp(nextNormal.dot(localLeft), -0.88, 0.88));
          const alignLerp = 1 - Math.exp(-12 * safeDt);
          state.pitch = THREE.MathUtils.lerp(state.pitch, targetPitch, alignLerp);
          state.roll = THREE.MathUtils.lerp(state.roll, targetRoll, alignLerp);

          // Water skim spray!
          if (nextSurf.height < WATER_LEVEL && state.speed > 8 && Math.random() < 0.35) {
            rider.emitSparks(
              new THREE.Vector3(state.pos.x, WATER_LEVEL + 0.1, state.pos.z),
              2,
              0x7ef9ff
            );
          }

          // Manual handling (hold Shift while moving on the ground)
          const wantsManual = pressShift && state.speed > 3.5 && !state.isChargingJump;
          if (wantsManual && !state.isManualing) {
            state.isManualing = true;
            if (manualTrickCooldown <= 0) {
              manualTrickCooldown = 1.4;
              callbacks.onTrick?.('Manual', 150, 'manual');
            }
          } else if (!wantsManual) {
            state.isManualing = false;
          }

          prevSurfaceType = nextSurf.type || 'terrain';
          prevSurfaceNormal.copy(nextNormal);
        }
      } else {
        // ---------------------------------------------------------------------
        // AIRBORNE PHYSICS, SPINS, FLIPS & LANDING
        // ---------------------------------------------------------------------
        state.airTime += safeDt;
        state.isManualing = false;

        // Gravity
        state.vel.y -= GRAVITY * safeDt;

        // Air spins (A/D)
        if (steerInput !== 0) {
          const dYaw = steerInput * AIR_SPIN_RATE * safeDt;
          state.yaw += dYaw;
          airSpinAccum += Math.abs(dYaw);

          const spinSteps = Math.floor((airSpinAccum + 0.38) / Math.PI);
          if (spinSteps > airSpinAwardedSteps) {
            airSpinAwardedSteps = spinSteps;
            const deg = spinSteps * 180;
            callbacks.onTrick?.(`${deg}° Spin`, 150 + spinSteps * 120, 'spin');
          }
        }

        // Air flips (W = frontflip, S = backflip)
        if (moveInput !== 0) {
          const dFlip = moveInput * AIR_FLIP_RATE * safeDt;
          airFlipAngle += dFlip;
          airFlipAccum += Math.abs(dFlip);

          const flipSteps = Math.floor((airFlipAccum + 0.78) / (Math.PI * 2));
          if (flipSteps > airFlipAwardedSteps) {
            airFlipAwardedSteps = flipSteps;
            const label = moveInput > 0 ? 'Frontflip' : 'Backflip';
            callbacks.onTrick?.(label, 550, 'flip');
            rider.emitBurst(state.pos, 0xff5ef2, 12);
          }
        } else {
          // Forgiving auto-level assist toward upright when releasing W/S
          const err = wrapAngle(airFlipAngle);
          airFlipAngle -= err * (1 - Math.exp(-5.5 * safeDt));
        }

        // Gentle forgiving air directional nudge so players can aim for rails & ramps
        const fwd = getForward(state.yaw, _forward);
        if (moveInput !== 0) {
          state.vel.x += fwd.x * moveInput * 5.5 * safeDt;
          state.vel.z += fwd.z * moveInput * 5.5 * safeDt;
        }

        // Integrate position
        state.pos.addScaledVector(state.vel, safeDt);
        state.pitch = airFlipAngle;
        state.roll = THREE.MathUtils.lerp(state.roll, -steerInput * 0.25, 1 - Math.exp(-8 * safeDt));
        state.carveLean = THREE.MathUtils.lerp(state.carveLean, steerInput * 0.4, 1 - Math.exp(-8 * safeDt));

        // Try snapping to Rail or Wall Ride in mid-air!
        if (!tryAttachRail() && !tryAttachWall()) {
          // Check ground landing
          const landSurf = world.getSurfaceInfo
            ? world.getSurfaceInfo(state.pos.x, state.pos.y, state.pos.z)
            : { height: 0, normal: _up, type: 'terrain', launchBoost: 0 };
          const landFloor = Math.max(landSurf.height, WATER_LEVEL);
          const targetY = landFloor + HOVER_HEIGHT;

          if (state.pos.y <= targetY && state.vel.y <= 1.5) {
            state.pos.y = targetY;
            state.vel.y = 0;
            state.grounded = true;

            const landedAirTime = state.airTime;
            const flipError = Math.abs(wrapAngle(airFlipAngle));
            const isClean = flipError < 1.18; // ~68 degrees tolerance — super forgiving!

            if (landedAirTime > 0.22) {
              if (isClean) {
                rider.emitBurst(state.pos, 0x22f5ff, 14);
                // Small joyful speed boost on clean landing
                if (state.speed < CRUISE_MAX_SPEED) {
                  state.vel.x *= 1.06;
                  state.vel.z *= 1.06;
                }
              } else {
                // Gentle sketchy wobble (no harsh ragdoll!)
                state.wobbleTimer = 0.55;
                state.vel.x *= 0.72;
                state.vel.z *= 0.72;
                rider.emitSparks(state.pos, 8, 0xff6b52);
              }

              // If landing while holding Shift, smoothly roll right into a manual!
              if (isClean && pressShift && state.speed > 3.5) {
                state.isManualing = true;
              }
              callbacks.onLand?.(isClean, landedAirTime);
            }

            state.airTime = 0;
            clearAirTrackers();
            prevSurfaceType = landSurf.type || 'terrain';
          }
        }
      }

      // Soft world boundary rescue (gently curves you back toward SF if you fly far out)
      const distFromOrigin = Math.hypot(state.pos.x, state.pos.z);
      if (distFromOrigin > 390) {
        const pull = (distFromOrigin - 390) * 0.4;
        state.vel.x -= (state.pos.x / distFromOrigin) * pull * safeDt * 12;
        state.vel.z -= (state.pos.z / distFromOrigin) * pull * safeDt * 12;
      }

      state.speed = Math.hypot(state.vel.x, state.vel.z);
    }

    // -------------------------------------------------------------------------
    // SUNSHINE ORB COLLECTION
    // -------------------------------------------------------------------------
    if (world.orbs && world.orbs.length > 0) {
      const collectRadiusSq = 2.75 * 2.75;
      for (let i = 0; i < world.orbs.length; i++) {
        const orb = world.orbs[i];
        if (orb.collected) continue;
        const orbPos = orb.pos || (orb.mesh ? orb.mesh.position : null);
        if (!orbPos) continue;
        if (state.pos.distanceToSquared(orbPos) < collectRadiusSq) {
          orb.collected = true;
          orb.respawnTimer = 15.0;
          if (orb.mesh) orb.mesh.visible = false;
          rider.emitBurst(orbPos, 0xffd166, 18);
          callbacks.onOrbCollect?.(orb);
          callbacks.onTrick?.('Sun Orb', 250, 'orb');
        }
      }
    }

    // -------------------------------------------------------------------------
    // UPDATE STATE LABEL & RIDER VISUALS
    // -------------------------------------------------------------------------
    if (state.isGrinding) {
      state.stateLabel = 'RAIL GRIND';
    } else if (state.isWallRiding) {
      state.stateLabel = 'WALL RIDE';
    } else if (!state.grounded) {
      state.stateLabel = state.airTime > 0.65 ? 'BIG AIR' : 'AIRBORNE';
    } else if (state.isManualing) {
      state.stateLabel = 'MANUAL';
    } else if (state.isChargingJump) {
      state.stateLabel = 'OLLIE CHARGE';
    } else {
      state.stateLabel = 'CRUISING';
    }

    rider.group.position.copy(state.pos);
    rider.group.rotation.set(state.pitch, state.yaw, state.roll);
    rider.updateVisuals(safeDt, elapsedTime, state);

    // -------------------------------------------------------------------------
    // SMOOTH THIRD-PERSON SPRING CAMERA
    // -------------------------------------------------------------------------
    if (camera) {
      const preset = CAMERA_PRESETS[cameraMode % CAMERA_PRESETS.length] || CAMERA_PRESETS[0];
      const fwd = getForward(state.yaw, _forward);
      const speedNorm = Math.min(1, state.speed / CRUISE_MAX_SPEED);

      // Pull back slightly at high speed for exhilarating sense of velocity
      const dynamicDist = preset.dist + speedNorm * 1.4;
      const dynamicHeight = preset.height + (state.grounded ? 0 : 0.65);

      _desiredCamPos.set(
        state.pos.x - fwd.x * dynamicDist,
        state.pos.y + dynamicHeight,
        state.pos.z - fwd.z * dynamicDist
      );

      // Prevent camera from dipping below terrain or bay water
      const camTerrainY = world.getTerrainHeight
        ? world.getTerrainHeight(_desiredCamPos.x, _desiredCamPos.z)
        : 0;
      _desiredCamPos.y = Math.max(_desiredCamPos.y, Math.max(camTerrainY, WATER_LEVEL) + 1.25);

      _desiredLookAt.set(
        state.pos.x + fwd.x * preset.lookAhead,
        state.pos.y + 1.05,
        state.pos.z + fwd.z * preset.lookAhead
      );

      if (!camInitialized) {
        camPos.copy(_desiredCamPos);
        camLookAt.copy(_desiredLookAt);
        camInitialized = true;
      } else {
        const posLerp = 1 - Math.exp(-preset.posStiff * safeDt);
        const lookLerp = 1 - Math.exp(-preset.lookStiff * safeDt);
        camPos.lerp(_desiredCamPos, posLerp);
        camLookAt.lerp(_desiredLookAt, lookLerp);
      }

      camera.position.copy(camPos);
      camera.lookAt(camLookAt);

      // Subtle dynamic roll banking into carves / wall rides
      const targetCamRoll = -state.carveLean * 0.045;
      smoothCamRoll = THREE.MathUtils.lerp(smoothCamRoll, targetCamRoll, 1 - Math.exp(-6 * safeDt));
      if (Math.abs(smoothCamRoll) > 0.0005) {
        camera.rotateZ(smoothCamRoll);
      }

      // Speed-reactive FOV (e.g., 65° -> 82°)
      const targetFov = THREE.MathUtils.lerp(preset.fovMin, preset.fovMax, speedNorm);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-5.5 * safeDt));
        camera.updateProjectionMatrix();
      }
    }
  }

  return {
    state,
    update,
    triggerJumpPress,
    triggerJumpRelease,
    triggerAirTrick,
    reset,
  };
}
