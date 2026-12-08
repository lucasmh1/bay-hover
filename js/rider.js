import * as THREE from 'three';

/**
 * Creates the futuristic hoverboard + expressive stylized San Francisco rider rig,
 * along with glowing ribbon trails and pooled spark/burst particles.
 */
export function createRider(scene) {
  const group = new THREE.Group();
  const tiltGroup = new THREE.Group(); // Carve lean & air flip visual wrapper
  const boardGroup = new THREE.Group();
  const riderGroup = new THREE.Group();

  tiltGroup.add(boardGroup);
  tiltGroup.add(riderGroup);
  group.add(tiltGroup);
  scene.add(group);

  // ---------------------------------------------------------------------------
  // 1. FUTURISTIC HOVERBOARD
  // ---------------------------------------------------------------------------
  const deckShape = new THREE.Shape();
  // Build in 2D (x = width, y = length along +Z after rotation)
  const hw = 0.29;
  const hl = 0.96;
  deckShape.moveTo(0, hl);
  deckShape.bezierCurveTo(hw * 0.95, hl, hw * 1.06, hl * 0.55, hw * 0.92, 0);
  deckShape.bezierCurveTo(hw * 1.04, -hl * 0.55, hw * 0.92, -hl, 0, -hl);
  deckShape.bezierCurveTo(-hw * 0.92, -hl, -hw * 1.04, -hl * 0.55, -hw * 0.92, 0);
  deckShape.bezierCurveTo(-hw * 1.06, hl * 0.55, -hw * 0.95, hl, 0, hl);

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 16,
  });
  // Rotate so shape's +Y points to +Z (nose forward) and extrusion is vertical
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.translate(0, 0.05, 0);

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xf7f9fc,
    roughness: 0.26,
    metalness: 0.35,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  boardGroup.add(deckMesh);

  // Racing stripe & sunset graphic accent on top deck
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xff6b57,
    emissive: 0xff3d2e,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    metalness: 0.2,
  });
  const centerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 1.56), stripeMat);
  centerStripe.position.set(0, 0.082, 0.02);
  boardGroup.add(centerStripe);

  const cyanTrimMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00d9ff,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });
  const noseAccent = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.14), cyanTrimMat);
  noseAccent.position.set(0, 0.083, 0.68);
  boardGroup.add(noseAccent);

  // Dark grip pads where feet plant
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x1e2533,
    roughness: 0.92,
    metalness: 0.05,
  });
  const frontGrip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.015, 0.36), gripMat);
  frontGrip.position.set(0, 0.082, 0.34);
  boardGroup.add(frontGrip);

  const backGrip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.015, 0.36), gripMat);
  backGrip.position.set(0, 0.082, -0.34);
  boardGroup.add(backGrip);

  // Neon underglow ring hugging the underside of the board
  const underglowMat = new THREE.MeshBasicMaterial({
    color: 0x22f5ff,
    transparent: true,
    opacity: 0.92,
  });
  const ringGeo = new THREE.TorusGeometry(0.28, 0.022, 10, 28);
  ringGeo.rotateX(Math.PI / 2);
  ringGeo.scale(1.02, 1, 3.05);
  const underglowRing = new THREE.Mesh(ringGeo, underglowMat);
  underglowRing.position.set(0, -0.02, 0);
  boardGroup.add(underglowRing);

  // Twin glowing anti-gravity hover pads underneath
  const padHousingMat = new THREE.MeshStandardMaterial({
    color: 0x222c3d,
    roughness: 0.35,
    metalness: 0.75,
  });
  const padGlowMat = new THREE.MeshBasicMaterial({
    color: 0x4efaff,
    transparent: true,
    opacity: 0.95,
  });

  const hoverPads = [];
  for (const zPos of [0.46, -0.46]) {
    const padGroup = new THREE.Group();
    padGroup.position.set(0, -0.045, zPos);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.045, 20), padHousingMat);
    padGroup.add(housing);

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.052, 20), padGlowMat);
    core.position.y = -0.006;
    padGroup.add(core);

    const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.014, 8, 20), underglowMat);
    pulseRing.rotation.x = Math.PI / 2;
    pulseRing.position.y = -0.032;
    padGroup.add(pulseRing);

    boardGroup.add(padGroup);
    hoverPads.push({ padGroup, core, pulseRing });
  }

  // Twin thruster exhaust flames at tail (-Z)
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const thrusters = [];
  for (const xOff of [-0.11, 0.11]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.12, 12), padHousingMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(xOff, 0.01, -0.94);
    boardGroup.add(nozzle);

    const flamePivot = new THREE.Group();
    flamePivot.position.set(xOff, 0.01, -1.0);

    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.55, 12), flameOuterMat);
    outerCone.rotation.x = -Math.PI / 2;
    outerCone.position.z = -0.275;
    flamePivot.add(outerCone);

    const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.34, 10), flameInnerMat);
    innerCone.rotation.x = -Math.PI / 2;
    innerCone.position.z = -0.17;
    flamePivot.add(innerCone);

    boardGroup.add(flamePivot);
    thrusters.push(flamePivot);
  }

  // Dynamic point light under the board
  const underLight = new THREE.PointLight(0x22f5ff, 2.4, 9.0, 1.8);
  underLight.position.set(0, -0.25, 0);
  boardGroup.add(underLight);

  // ---------------------------------------------------------------------------
  // 2. EXPRESSIVE STYLIZED SAN FRANCISCO RIDER
  // ---------------------------------------------------------------------------
  riderGroup.position.set(0, 0.1, 0);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0xff6b52, // Coral / sunset jacket
    roughness: 0.52,
    metalness: 0.06,
  });
  const jacketTrimMat = new THREE.MeshStandardMaterial({
    color: 0xffd166, // Golden-hour trim
    roughness: 0.4,
    metalness: 0.1,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x26344a, // Deep coastal navy
    roughness: 0.72,
    metalness: 0.05,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.1,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0xfafcff,
    roughness: 0.18,
    metalness: 0.25,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x00e8ff,
    emissive: 0x0099cc,
    emissiveIntensity: 0.55,
    roughness: 0.08,
    metalness: 0.85,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xffbe3d,
    emissive: 0xff7b29,
    emissiveIntensity: 0.2,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
  });

  // Rider stance container (sideways snowboard stance: feet along Z, chest angled)
  const bodyRoot = new THREE.Group();
  riderGroup.add(bodyRoot);

  // Hips / pelvis
  const hipsGroup = new THREE.Group();
  hipsGroup.position.set(0, 0.86, 0);
  bodyRoot.add(hipsGroup);

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.34), pantsMat);
  pelvisMesh.castShadow = true;
  hipsGroup.add(pelvisMesh);

  // Helper to create an articulated leg (hip -> thigh -> knee -> shin -> shoe)
  function createLeg(zOffset) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(0, -0.04, zOffset);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.28, 6, 10), pantsMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.39, 0);
    hipPivot.add(kneePivot);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 6, 10), pantsMat);
    shin.position.y = -0.18;
    shin.castShadow = true;
    kneePivot.add(shin);

    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.39, 0);
    kneePivot.add(shoeGroup);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.095, 0.13), shoeMat);
    shoe.position.set(0.02, 0.02, 0);
    shoe.castShadow = true;
    shoeGroup.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.025, 0.14), cyanTrimMat);
    sole.position.set(0.02, -0.025, 0);
    shoeGroup.add(sole);

    hipsGroup.add(hipPivot);
    return { hipPivot, kneePivot, shoeGroup };
  }

  // Front leg (+Z) and back leg (-Z)
  const frontLeg = createLeg(0.24);
  const backLeg = createLeg(-0.24);

  // Torso (slightly angled sideways for stylish skate/hoverboard stance)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.08, 0);
  torsoGroup.rotation.y = -0.55; // Angled stance facing slightly right
  hipsGroup.add(torsoGroup);

  const chestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.26), jacketMat);
  chestMesh.position.y = 0.25;
  chestMesh.castShadow = true;
  torsoGroup.add(chestMesh);

  // Jacket stripe & collar
  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.335, 0.09, 0.275), jacketTrimMat);
  chestStripe.position.y = 0.34;
  torsoGroup.add(chestStripe);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.12), pantsMat);
  backpack.position.set(0, 0.26, -0.17);
  backpack.castShadow = true;
  torsoGroup.add(backpack);

  const backpackLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), cyanTrimMat);
  backpackLight.position.set(0, 0.32, -0.23);
  torsoGroup.add(backpackLight);

  // Fluttering scarf / hoodie tail attached at upper back of collar
  const scarfRoot = new THREE.Group();
  scarfRoot.position.set(0, 0.48, -0.11);
  torsoGroup.add(scarfRoot);

  const scarfSegments = [];
  let parentScarf = scarfRoot;
  for (let i = 0; i < 4; i++) {
    const segPivot = new THREE.Group();
    if (i > 0) segPivot.position.set(0, 0, -0.19);
    const width = 0.16 - i * 0.02;
    const segMesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.028, 0.21),
      i % 2 === 0 ? scarfMat : jacketMat
    );
    segMesh.position.set(0, 0, -0.095);
    segMesh.castShadow = true;
    segPivot.add(segMesh);
    parentScarf.add(segPivot);
    scarfSegments.push(segPivot);
    parentScarf = segPivot;
  }

  // Head & Helmet with glossy cyan visor (turned forward toward +Z)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.54, 0);
  headGroup.rotation.y = 0.55; // Counter-rotate so rider looks straight ahead (+Z)
  torsoGroup.add(headGroup);

  const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 16), helmetMat);
  helmetShell.position.y = 0.12;
  helmetShell.scale.set(0.96, 1.02, 1.08);
  helmetShell.castShadow = true;
  headGroup.add(helmetShell);

  // Visor curved across front (+Z) of helmet
  const visorGeo = new THREE.SphereGeometry(0.178, 16, 12, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.3, Math.PI * 0.36);
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, 0.12, 0.015);
  // SphereGeometry phi=0 starts at +X; rotateY(-PI/2) centers it on +Z
  visorMesh.rotation.y = -Math.PI / 2;
  headGroup.add(visorMesh);

  // Coral helmet racing fin
  const helmetStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 0.28), jacketMat);
  helmetStripe.position.set(0, 0.285, -0.01);
  headGroup.add(helmetStripe);

  // Articulated Arms
  function createArm(sideSign) {
    // sideSign: +1 = left shoulder (+X in torso space), -1 = right shoulder (-X in torso space)
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.21, 0.44, 0);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.22, 6, 8), jacketMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.21, 6, 8), jacketTrimMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), gloveMat);
    hand.position.y = -0.27;
    elbow.add(hand);

    torsoGroup.add(shoulder);
    return { shoulder, elbow };
  }

  const leftArm = createArm(1);
  const rightArm = createArm(-1);

  // ---------------------------------------------------------------------------
  // 3. SMOOTH GLOWING RIBBON TRAIL (WORLD SPACE)
  // ---------------------------------------------------------------------------
  const TRAIL_POINTS = 32;
  const trailPositions = new Float32Array(TRAIL_POINTS * 2 * 3);
  const trailColors = new Float32Array(TRAIL_POINTS * 2 * 3);
  const trailIndices = [];
  for (let i = 0; i < TRAIL_POINTS - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    trailIndices.push(a, b, c, b, d, c);
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));
  trailGeo.setIndex(trailIndices);

  const trailMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.frustumCulled = false;
  scene.add(trailMesh);

  const trailHistory = [];
  for (let i = 0; i < TRAIL_POINTS; i++) {
    trailHistory.push({
      left: new THREE.Vector3(),
      right: new THREE.Vector3(),
    });
  }
  let trailInitialized = false;
  let trailSampleAccum = 0;

  const _tmpLeft = new THREE.Vector3();
  const _tmpRight = new THREE.Vector3();
  const _trailColorHead = new THREE.Color(0x22f5ff);
  const _trailColorTail = new THREE.Color(0xff6b52);
  const _tmpColor = new THREE.Color();

  function resetTrails() {
    trailInitialized = false;
    trailPositions.fill(0);
    trailGeo.attributes.position.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // 4. SPARK & LANDING BURST PARTICLE POOL (WORLD SPACE)
  // ---------------------------------------------------------------------------
  const MAX_PARTICLES = 240;
  const particleGeo = new THREE.OctahedronGeometry(0.085, 0);
  const particleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
  particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  particleMesh.frustumCulled = false;
  scene.add(particleMesh);

  const particles = [];
  const _dummy = new THREE.Object3D();
  const _pColor = new THREE.Color();
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.5,
      scale: 1,
      gravity: 14,
    });
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    particleMesh.setMatrixAt(i, _dummy.matrix);
    particleMesh.setColorAt(i, _pColor.setHex(0xffffff));
  }
  particleMesh.instanceMatrix.needsUpdate = true;
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

  let particleCursor = 0;

  function spawnParticle(pos, vel, colorHex, maxLife, scale, gravity) {
    const idx = particleCursor;
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    const p = particles[idx];
    p.active = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scale = scale;
    p.gravity = gravity;
    particleMesh.setColorAt(idx, _pColor.setHex(colorHex));
    if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
  }

  function emitSparks(pos, count = 4, colorHex = 0xffd166) {
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      v.set(
        (Math.random() - 0.5) * 6.5,
        1.5 + Math.random() * 4.5,
        (Math.random() - 0.5) * 6.5
      );
      spawnParticle(
        pos,
        v,
        i % 3 === 0 ? 0xffffff : colorHex,
        0.25 + Math.random() * 0.25,
        0.65 + Math.random() * 0.6,
        18
      );
    }
  }

  function emitBurst(pos, colorHex = 0x22f5ff, count = 16) {
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 2.8 + Math.random() * 5.2;
      v.set(
        Math.cos(angle) * spd,
        1.2 + Math.random() * 3.8,
        Math.sin(angle) * spd
      );
      spawnParticle(
        pos,
        v,
        i % 4 === 0 ? 0xffffff : colorHex,
        0.35 + Math.random() * 0.35,
        0.9 + Math.random() * 0.8,
        10
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 5. PROCEDURAL ANIMATION STATE
  // ---------------------------------------------------------------------------
  let wasGrounded = true;
  let landingSpring = 0;
  let landingSpringVel = 0;
  let smoothCrouch = 0;
  let smoothManual = 0;
  let smoothGrind = 0;
  let smoothCarve = 0;
  let smoothChrist = 0;
  let smoothGrab = 0;

  function updateVisuals(dt, elapsedTime, state) {
    const safeDt = Math.min(dt, 0.05);
    const speedNorm = Math.min(1.3, (state.speed || 0) / Math.max(1, state.maxSpeed || 36));

    // Detect landing impulse for springy knee absorption
    if (state.grounded && !wasGrounded) {
      landingSpringVel = -7.5;
    }
    wasGrounded = !!state.grounded;

    // Damped spring for landing squash
    const k = 120;
    const damp = 14;
    landingSpringVel += (-k * landingSpring - damp * landingSpringVel) * safeDt;
    landingSpring += landingSpringVel * safeDt;
    const squash = Math.max(0, Math.min(0.45, -landingSpring));

    // Smooth blend weights
    const lerpFast = 1 - Math.exp(-14 * safeDt);
    const lerpMed = 1 - Math.exp(-9 * safeDt);

    const targetCrouch = state.isChargingJump
      ? 0.25 + (state.jumpCharge || 0) * 0.75
      : state.isGrinding
        ? 0.35
        : state.activeGrab
          ? 0.75
          : !state.grounded
            ? 0.28
            : 0.08 + speedNorm * 0.14;
    smoothCrouch += (targetCrouch - smoothCrouch) * lerpFast;

    const targetManual = state.isManualing ? 1 : 0;
    smoothManual += (targetManual - smoothManual) * lerpFast;

    const targetGrind = state.isGrinding ? 1 : 0;
    smoothGrind += (targetGrind - smoothGrind) * lerpFast;

    const targetCarve = state.carveLean || 0;
    smoothCarve += (targetCarve - smoothCarve) * lerpMed;

    const targetChrist = state.activeGrab === 'christ_air' ? 1 : 0;
    smoothChrist += (targetChrist - smoothChrist) * lerpFast;

    const targetGrab =
      state.activeGrab === 'indy' || state.activeGrab === 'method' || state.activeGrab === 'melon'
        ? 1
        : 0;
    smoothGrab += (targetGrab - smoothGrab) * lerpFast;

    // 1. Hover bobbing & board base transforms
    const bobAmp = state.grounded && !state.isGrinding ? 0.055 * (1 - smoothCrouch * 0.6) : 0.015;
    const hoverBob = Math.sin(elapsedTime * 5.2) * bobAmp;
    const chargeDip = state.isChargingJump ? -(state.jumpCharge || 0) * 0.14 : 0;
    const wobbleRoll =
      state.wobbleTimer && state.wobbleTimer > 0
        ? Math.sin(elapsedTime * 34) * 0.32 * Math.min(1, state.wobbleTimer * 2)
        : 0;

    // Board trick animations (kickflip, heelflip, method tweak)
    let boardTrickRoll = 0;
    let boardTrickPitch = 0;
    let boardTrickYaw = 0;
    let boardPopY = 0;

    if (state.trickAnim) {
      const p = Math.min(1, Math.max(0, state.trickAnim.progress));
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      if (state.trickAnim.type === 'kickflip') {
        boardTrickRoll = ease * Math.PI * 2;
        boardPopY = Math.sin(p * Math.PI) * 0.16;
      } else if (state.trickAnim.type === 'heelflip') {
        boardTrickRoll = -ease * Math.PI * 2;
        boardPopY = Math.sin(p * Math.PI) * 0.16;
      } else if (state.trickAnim.type === 'method') {
        const bell = Math.sin(p * Math.PI);
        boardTrickRoll = bell * 0.72;
        boardTrickYaw = bell * 0.45;
        boardPopY = bell * 0.22;
      } else if (state.trickAnim.type === 'indy' || state.trickAnim.type === 'melon') {
        const bell = Math.sin(p * Math.PI);
        boardTrickRoll = bell * -0.25;
        boardPopY = bell * 0.15;
      } else if (state.trickAnim.type === 'christ_air') {
        const bell = Math.sin(p * Math.PI);
        boardPopY = -bell * 0.22;
        boardTrickPitch = bell * 0.22;
      }
    }

    // Manual pitches nose UP (negative X rotation because +Z is nose)
    const manualPitch = -0.34 * smoothManual;
    // Grind turns board slightly into a stylish boardslide angle
    const grindYaw = 0.42 * smoothGrind;

    boardGroup.position.set(0, hoverBob + chargeDip + boardPopY - squash * 0.22, 0);
    boardGroup.rotation.set(
      manualPitch + boardTrickPitch,
      grindYaw + boardTrickYaw,
      boardTrickRoll + wobbleRoll
    );

    // Subtle carve banking on tiltGroup
    tiltGroup.rotation.z = -smoothCarve * 0.26;

    // 2. Rider procedural posture
    const totalCrouch = Math.min(1, smoothCrouch + squash * 1.4);
    const hipDrop = totalCrouch * 0.34;
    hipsGroup.position.set(
      smoothCarve * 0.12,
      0.86 - hipDrop + hoverBob * 0.7 + chargeDip * 0.8,
      -smoothManual * 0.14
    );

    // Bend knees & hips smoothly when crouching / landing / grabbing
    const kneeBend = 0.18 + totalCrouch * 1.05;
    frontLeg.hipPivot.rotation.x = -kneeBend * 0.55;
    frontLeg.kneePivot.rotation.x = kneeBend * 0.95;
    backLeg.hipPivot.rotation.x = -kneeBend * 0.55 - smoothManual * 0.25;
    backLeg.kneePivot.rotation.x = kneeBend * 0.95 + smoothManual * 0.2;

    // Straighten legs together during Christ Air
    if (smoothChrist > 0.05) {
      frontLeg.hipPivot.rotation.x *= 1 - smoothChrist;
      frontLeg.kneePivot.rotation.x *= 1 - smoothChrist;
      backLeg.hipPivot.rotation.x *= 1 - smoothChrist;
      backLeg.kneePivot.rotation.x *= 1 - smoothChrist;
    }

    // Torso lean forward with speed & crouch, upright during Christ Air
    torsoGroup.rotation.x = (0.14 + totalCrouch * 0.34) * (1 - smoothChrist * 0.85);
    torsoGroup.rotation.z = -smoothCarve * 0.22 + Math.sin(elapsedTime * 7) * 0.04 * smoothManual;

    // Head looks into turns
    headGroup.rotation.y = 0.55 + smoothCarve * 0.32;
    headGroup.rotation.x = -torsoGroup.rotation.x * 0.65;

    // Arms animation: cruising balance -> manual balance -> grab reach -> Christ Air wide open
    const sway = Math.sin(elapsedTime * 6.5) * 0.12;
    const balanceOut = Math.max(smoothManual, smoothGrind);

    // Base cruising arms
    let lShoulderZ = 0.45 + balanceOut * 0.85 + sway * (0.4 + balanceOut);
    let rShoulderZ = -0.45 - balanceOut * 0.85 + sway * (0.4 + balanceOut);
    let lShoulderX = -0.25 - totalCrouch * 0.35;
    let rShoulderX = 0.15 - totalCrouch * 0.25;
    let lElbowX = -0.55 * (1 - balanceOut * 0.5);
    let rElbowX = -0.55 * (1 - balanceOut * 0.5);

    // Grab pose: reach right arm down toward board edge, left arm out for style
    if (smoothGrab > 0.01) {
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, -1.15, smoothGrab);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 0.22, smoothGrab);
      rElbowX = THREE.MathUtils.lerp(rElbowX, -0.2, smoothGrab);
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, 1.35, smoothGrab);
      lElbowX = THREE.MathUtils.lerp(lElbowX, -0.25, smoothGrab);
    }

    // Christ Air: both arms straight out horizontally!
    if (smoothChrist > 0.01) {
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, 1.52, smoothChrist);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, -1.52, smoothChrist);
      lShoulderX = THREE.MathUtils.lerp(lShoulderX, 0, smoothChrist);
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, 0, smoothChrist);
      lElbowX = THREE.MathUtils.lerp(lElbowX, 0, smoothChrist);
      rElbowX = THREE.MathUtils.lerp(rElbowX, 0, smoothChrist);
    }

    leftArm.shoulder.rotation.set(lShoulderX, 0, lShoulderZ);
    leftArm.elbow.rotation.x = lElbowX;
    rightArm.shoulder.rotation.set(rShoulderX, 0, rShoulderZ);
    rightArm.elbow.rotation.x = rElbowX;

    // Fluttering scarf segments driven by speed & wind
    const windStrength = 0.25 + speedNorm * 0.95;
    for (let i = 0; i < scarfSegments.length; i++) {
      const seg = scarfSegments[i];
      const wave = Math.sin(elapsedTime * (10 + speedNorm * 12) - i * 1.15);
      seg.rotation.x = 0.08 * windStrength + wave * 0.18 * windStrength;
      seg.rotation.y = Math.cos(elapsedTime * 8 - i * 0.9) * 0.14 * windStrength - smoothCarve * 0.12;
    }

    // 3. Thruster exhaust, hover pad glow & dynamic underlight
    const pulse = 0.85 + 0.15 * Math.sin(elapsedTime * 16);
    const flameLen = 0.45 + speedNorm * 1.45 + (state.isChargingJump ? (state.jumpCharge || 0) * 0.7 : 0);
    for (const t of thrusters) {
      t.scale.set(0.85 + speedNorm * 0.35, 0.85 + speedNorm * 0.35, flameLen * pulse);
    }

    for (const pad of hoverPads) {
      pad.pulseRing.scale.setScalar(0.92 + 0.12 * Math.sin(elapsedTime * 12));
    }

    // Color-code underglow based on trick state
    let glowHex = 0x22f5ff;
    if (state.isGrinding) glowHex = 0xffd166;
    else if (state.isWallRiding) glowHex = 0xff70a6;
    else if (state.activeGrab || state.trickAnim) glowHex = 0xff5ef2;
    else if (state.isManualing) glowHex = 0x5effb8;
    else if (state.isChargingJump) glowHex = 0xffa63d;

    underglowMat.color.setHex(glowHex);
    padGlowMat.color.setHex(glowHex);
    flameOuterMat.color.setHex(glowHex);
    underLight.color.setHex(glowHex);
    underLight.intensity = 2.0 + speedNorm * 1.6 + (state.isGrinding || state.trickAnim ? 1.4 : 0);

    // 4. Update glowing ribbon trail in world space
    group.updateMatrixWorld(true);
    _tmpLeft.set(-0.22, 0.02, -0.92).applyMatrix4(boardGroup.matrixWorld);
    _tmpRight.set(0.22, 0.02, -0.92).applyMatrix4(boardGroup.matrixWorld);

    if (!trailInitialized) {
      for (let i = 0; i < TRAIL_POINTS; i++) {
        trailHistory[i].left.copy(_tmpLeft);
        trailHistory[i].right.copy(_tmpRight);
      }
      trailInitialized = true;
    } else {
      trailSampleAccum += safeDt;
      if (trailSampleAccum >= 0.016) {
        trailSampleAccum = 0;
        for (let i = TRAIL_POINTS - 1; i > 0; i--) {
          trailHistory[i].left.copy(trailHistory[i - 1].left);
          trailHistory[i].right.copy(trailHistory[i - 1].right);
        }
      }
      trailHistory[0].left.copy(_tmpLeft);
      trailHistory[0].right.copy(_tmpRight);
    }

    _trailColorHead.setHex(glowHex);
    const trailVisible = Math.min(1, Math.max(0.15, speedNorm));
    trailMat.opacity = 0.48 * trailVisible;

    for (let i = 0; i < TRAIL_POINTS; i++) {
      const t = 1 - i / (TRAIL_POINTS - 1); // 1 at head, 0 at tail
      const idx = i * 6;
      const h = trailHistory[i];
      trailPositions[idx] = h.left.x;
      trailPositions[idx + 1] = h.left.y;
      trailPositions[idx + 2] = h.left.z;
      trailPositions[idx + 3] = h.right.x;
      trailPositions[idx + 4] = h.right.y;
      trailPositions[idx + 5] = h.right.z;

      _tmpColor.copy(_trailColorTail).lerp(_trailColorHead, t).multiplyScalar(t * t);
      trailColors[idx] = _tmpColor.r;
      trailColors[idx + 1] = _tmpColor.g;
      trailColors[idx + 2] = _tmpColor.b;
      trailColors[idx + 3] = _tmpColor.r;
      trailColors[idx + 4] = _tmpColor.g;
      trailColors[idx + 5] = _tmpColor.b;
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;

    // 5. Update pooled particles
    let anyActive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        particleMesh.setMatrixAt(i, _dummy.matrix);
        anyActive = true;
        continue;
      }
      anyActive = true;
      p.vel.y -= p.gravity * safeDt;
      p.pos.addScaledVector(p.vel, safeDt);
      const lifeRatio = p.life / p.maxLife;
      const s = p.scale * lifeRatio;
      _dummy.position.copy(p.pos);
      _dummy.rotation.set(p.life * 8, p.life * 6, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (anyActive) {
      particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group,
    boardGroup,
    riderGroup,
    updateVisuals,
    emitSparks,
    emitBurst,
    resetTrails,
  };
}
