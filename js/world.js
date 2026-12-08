import * as THREE from 'three';

/**
 * Bay Hover — Sunny Golden-Hour San Francisco Open-World Playground
 * Coordinate convention:
 *   yaw = 0 faces +Z (downhill toward Central Bay Skate Plaza & Golden Gate Bridge)
 *   +X is right when facing +Z, +Y is up
 */

// ---------------------------------------------------------------------------
// Analytical Terrain Height & Zone Helpers
// ---------------------------------------------------------------------------

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function getTerrainHeight(x, z) {
  // Base plaza elevation
  const plazaY = 4.0;

  // 1. Waterfront drop-off into San Francisco Bay (z > 112)
  const bayBlend = smoothstep(106, 134, z);

  // 2. Main South-to-North hillside (z < -26 rises toward spawn vista at z = -165)
  const hillT = smoothstep(-26, -172, z);
  // Classic San Francisco rolling boulevard profile with a playful mid-hill crest
  const boulevardHill =
    hillT * 22.5 +
    Math.sin(hillT * Math.PI * 2.0) * 1.45 * (1 - smoothstep(0.85, 1.0, hillT));

  // Extra scenic backdrop rise behind spawn (z < -172)
  const backRise = smoothstep(-172, -245, z) * 16.0;

  // 3. Flatten the Central Bay Skate Plaza basin (x in [-76, 76], z in [-28, 96])
  const plazaMaskX = 1 - smoothstep(64, 96, Math.abs(x));
  const plazaMaskZ = smoothstep(-46, -24, z) * (1 - smoothstep(92, 114, z));
  const plazaMask = plazaMaskX * plazaMaskZ;

  // 4. Embarcadero waterfront promenade shelf (z in [94, 116], x in [-125, 125])
  const embarcaderoMask =
    (1 - smoothstep(115, 145, Math.abs(x))) *
    smoothstep(88, 96, z) *
    (1 - smoothstep(112, 122, z));

  // 5. Boulevard corridor flattening (smooth road bed along x in [-19, 19], z in [-185, -24])
  const roadMask =
    (1 - smoothstep(16, 28, Math.abs(x))) *
    smoothstep(-195, -175, z) *
    (1 - smoothstep(-32, -18, z));

  // 6. Side hills: Pacific Heights (West, x < -26) & Telegraph / Lombard Hill (East, x > 26)
  const westHillMask = smoothstep(-26, -85, x) * (1 - smoothstep(20, 80, z));
  const eastHillMask = smoothstep(26, 85, x) * (1 - smoothstep(15, 78, z));

  const westRidge =
    westHillMask *
    (10.5 + 4.0 * Math.sin(z * 0.028 + 0.8) + 3.0 * Math.cos(x * 0.032));
  const eastRidge =
    eastHillMask *
    (12.0 + 4.5 * Math.cos(z * 0.026 - 0.5) + 3.2 * Math.sin(x * 0.03));

  // Telegraph Hill peak for Coit Tower around (115, -85)
  const dxCoit = x - 115;
  const dzCoit = z + 85;
  const coitPeak = 18.0 * Math.exp(-(dxCoit * dxCoit + dzCoit * dzCoit) / (55 * 55));

  // Gentle organic coastal undulation away from roads/plaza
  const gentleRoll =
    (Math.sin(x * 0.022) * Math.cos(z * 0.022) * 2.2 +
      Math.sin((x + z) * 0.015) * 1.4) *
    (1 - Math.max(plazaMask, roadMask, embarcaderoMask));

  let h = plazaY + boulevardHill + backRise + westRidge + eastRidge + coitPeak + gentleRoll;

  // Blend cleanly onto flat plaza
  h = h * (1 - plazaMask) + plazaY * plazaMask;

  // Blend cleanly onto flat Embarcadero promenade
  const embarcaderoY = 3.6;
  h = h * (1 - embarcaderoMask) + embarcaderoY * embarcaderoMask;

  // Blend into SF Bay seabed beyond the seawall
  const seabedY = -6.5;
  h = h * (1 - bayBlend) + seabedY * bayBlend;

  return h;
}

function getTerrainNormal(x, z) {
  const eps = 0.4;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
}

function getBaseSurfaceType(x, z) {
  // Main downhill boulevard
  if (Math.abs(x) <= 17.5 && z >= -188 && z <= -22) return 'road';
  // Central Bay Skate Plaza
  if (Math.abs(x) <= 74 && z > -22 && z <= 95) return 'road';
  // Embarcadero Boardwalk
  if (Math.abs(x) <= 122 && z > 95 && z <= 116) return 'road';
  // Lombard winding brick hill path
  if (x >= 34 && x <= 86 && z >= -125 && z <= -18) {
    const center = 60 + Math.sin((z + 125) * 0.12) * 14;
    if (Math.abs(x - center) <= 6.5) return 'road';
  }
  return 'terrain';
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures (Roads, Billboards, Victorian Windows)
// ---------------------------------------------------------------------------

function createBillboardTexture(title, subtitle, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Vibrant sunset gradient background
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(0.5, palette[1]);
  grad.addColorStop(1, palette[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Retro sun circle
  ctx.save();
  ctx.fillStyle = 'rgba(255, 246, 200, 0.85)';
  ctx.beginPath();
  ctx.arc(415, 118, 68, 0, Math.PI * 2);
  ctx.fill();
  // Horizontal retro sun stripes
  ctx.fillStyle = palette[1];
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(340, 126 + i * 14, 150, 4 + i * 1.4);
  }
  ctx.restore();

  // Diagonal dynamic flow stripes
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 190);
  ctx.lineTo(512, 130);
  ctx.lineTo(512, 162);
  ctx.lineTo(0, 222);
  ctx.closePath();
  ctx.fill();

  // Crisp white border
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 236);

  // Bold California typography
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(15, 25, 45, 0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.font = '900 54px "Outfit", "Arial Black", sans-serif';
  ctx.fillText(title, 34, 122);

  ctx.font = '700 24px "Space Grotesk", Arial, sans-serif';
  ctx.fillStyle = '#fff5d6';
  ctx.fillText(subtitle, 36, 174);

  // Wall-ride chevron arrows
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffef9f';
  ctx.font = '900 22px sans-serif';
  ctx.fillText('WALL RIDE  >>>', 36, 218);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPlazaTileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f2e5d0';
  ctx.fillRect(0, 0, 256, 256);

  // Warm sunlit travertine tiles
  ctx.strokeStyle = 'rgba(180, 152, 120, 0.32)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  // Subtle sunny speckle
  ctx.fillStyle = 'rgba(255, 250, 240, 0.35)';
  for (let i = 0; i < 60; i++) {
    const px = (i * 47) % 256;
    const py = (i * 83) % 256;
    ctx.fillRect(px, py, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 18);
  return tex;
}

// ---------------------------------------------------------------------------
// Analytical Rideable Surface Builders (Exact Math + Matching 3D Meshes)
// ---------------------------------------------------------------------------

/**
 * Curved Half-Pipe oriented along Z axis (riders pump across X)
 */
function createHalfPipeSpec({ cx, cz, baseY, length, flatHalf, transW, height, deckW }) {
  const halfLen = length * 0.5;
  const totalHalf = flatHalf + transW + deckW;
  const power = 2.15;

  function evalProfile(absX) {
    if (absX <= flatHalf) {
      return { y: baseY, slope: 0, boost: 0.05 };
    }
    if (absX <= flatHalf + transW) {
      const u = (absX - flatHalf) / transW;
      const y = baseY + height * Math.pow(u, power);
      const slope = (height * power / transW) * Math.pow(u, power - 1);
      const boost = u > 0.55 ? 0.45 + 0.75 * ((u - 0.55) / 0.45) : 0.15;
      return { y, slope, boost };
    }
    return { y: baseY + height, slope: 0, boost: 0.2 };
  }

  function query(x, _y, z) {
    const dz = z - cz;
    if (Math.abs(dz) > halfLen) return null;
    const dx = x - cx;
    const absX = Math.abs(dx);
    if (absX > totalHalf) return null;

    const p = evalProfile(absX);
    const signX = dx >= 0 ? 1 : -1;
    const normal = new THREE.Vector3(-signX * p.slope, 1, 0).normalize();
    return {
      height: p.y,
      normal,
      type: 'halfpipe',
      launchBoost: p.boost,
    };
  }

  function buildMesh(surfaceMat, sideMat, trimMat) {
    const group = new THREE.Group();
    const samplesPerSide = 16;

    // Build 2D cross-section profile points in X-Y
    const pts = [];
    // Left deck outer -> left deck inner -> left curve -> flat -> right curve -> right deck
    pts.push([-totalHalf, baseY + height]);
    pts.push([-(flatHalf + transW), baseY + height]);
    for (let i = samplesPerSide - 1; i >= 0; i--) {
      const u = i / samplesPerSide;
      const xPos = -(flatHalf + u * transW);
      pts.push([xPos, evalProfile(Math.abs(xPos)).y]);
    }
    for (let i = 0; i <= samplesPerSide; i++) {
      const u = i / samplesPerSide;
      const xPos = flatHalf + u * transW;
      pts.push([xPos, evalProfile(Math.abs(xPos)).y]);
    }
    pts.push([totalHalf, baseY + height]);

    // Riding surface ribbon extruded along Z
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i < pts.length; i++) {
      const [px, py] = pts[i];
      const absX = Math.abs(px);
      const p = evalProfile(absX);
      const signX = px >= 0 ? 1 : -1;
      const n = new THREE.Vector3(-signX * p.slope, 1, 0).normalize();
      const uCoord = i / (pts.length - 1);

      // Front vertex (-halfLen)
      positions.push(cx + px, py, cz - halfLen);
      normals.push(n.x, n.y, n.z);
      uvs.push(uCoord * 4, 0);

      // Back vertex (+halfLen)
      positions.push(cx + px, py, cz + halfLen);
      normals.push(n.x, n.y, n.z);
      uvs.push(uCoord * 4, 6);
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, c, b, d);
    }

    const surfGeo = new THREE.BufferGeometry();
    surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    surfGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    surfGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    surfGeo.setIndex(indices);
    const surfMesh = new THREE.Mesh(surfGeo, surfaceMat);
    surfMesh.receiveShadow = true;
    surfMesh.castShadow = true;
    group.add(surfMesh);

    // Solid side end-caps using Extrude/Shape for clean enclosed look
    const shape = new THREE.Shape();
    shape.moveTo(-totalHalf, baseY - 0.5);
    for (let i = 0; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.lineTo(totalHalf, baseY - 0.5);
    shape.closePath();

    const capGeo = new THREE.ShapeGeometry(shape);
    const capMat = sideMat.clone();
    capMat.side = THREE.DoubleSide;

    const capFront = new THREE.Mesh(capGeo, capMat);
    capFront.position.set(cx, 0, cz - halfLen);
    capFront.castShadow = true;
    capFront.receiveShadow = true;
    group.add(capFront);

    const capBack = new THREE.Mesh(capGeo, capMat);
    capBack.position.set(cx, 0, cz + halfLen);
    capBack.castShadow = true;
    capBack.receiveShadow = true;
    group.add(capBack);

    // Outer vertical back walls on left and right decks
    const outerWallGeo = new THREE.BoxGeometry(0.4, height + 0.5, length);
    const leftOuter = new THREE.Mesh(outerWallGeo, sideMat);
    leftOuter.position.set(cx - totalHalf, baseY + height * 0.5 - 0.25, cz);
    leftOuter.castShadow = true;
    leftOuter.receiveShadow = true;
    group.add(leftOuter);

    const rightOuter = new THREE.Mesh(outerWallGeo, sideMat);
    rightOuter.position.set(cx + totalHalf, baseY + height * 0.5 - 0.25, cz);
    rightOuter.castShadow = true;
    rightOuter.receiveShadow = true;
    group.add(rightOuter);

    // Painted racing stripe along the flat bottom
    const stripeGeo = new THREE.PlaneGeometry(2.2, length - 0.4);
    const stripe = new THREE.Mesh(stripeGeo, trimMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(cx, baseY + 0.03, cz);
    group.add(stripe);

    return group;
  }

  return { query, buildMesh, cx, cz, baseY, length, flatHalf, transW, height, deckW };
}

/**
 * Curved Quarter-Pipe oriented by yaw (local +Z is riding UP the transition toward the lip)
 */
function createQuarterPipeSpec({ cx, cz, baseY, width, transLen, height, deckLen, yaw }) {
  const halfW = width * 0.5;
  const totalLen = transLen + deckLen;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const power = 2.1;

  function evalZ(lz) {
    if (lz <= transLen) {
      const u = clamp(lz / transLen, 0, 1);
      const y = baseY + height * Math.pow(u, power);
      const slope = (height * power / transLen) * Math.pow(u, power - 1);
      const boost = u > 0.5 ? 0.55 + 0.75 * ((u - 0.5) / 0.5) : 0.2;
      return { y, slope, boost };
    }
    return { y: baseY + height, slope: 0, boost: 0.25 };
  }

  function query(x, _y, z) {
    const dx = x - cx;
    const dz = z - cz;
    // Transform world delta to local coordinates (local +Z = (sinY, cosY), local +X = (cosY, -sinY))
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    if (Math.abs(lx) > halfW || lz < 0 || lz > totalLen) return null;

    const p = evalZ(lz);
    // Local normal is (0, 1, -slope) normalized, rotated into world space
    const ln = new THREE.Vector3(0, 1, -p.slope).normalize();
    const normal = new THREE.Vector3(
      ln.x * cosY + ln.z * sinY,
      ln.y,
      -ln.x * sinY + ln.z * cosY
    ).normalize();

    return {
      height: p.y,
      normal,
      type: 'halfpipe',
      launchBoost: p.boost,
    };
  }

  function buildMesh(surfaceMat, sideMat, copingMat) {
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    group.rotation.y = yaw;

    const steps = 16;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const lz = (i / steps) * transLen;
      pts.push([lz, evalZ(lz).y]);
    }
    pts.push([totalLen, baseY + height]);

    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i < pts.length; i++) {
      const [lz, py] = pts[i];
      const p = evalZ(lz);
      const ln = new THREE.Vector3(0, 1, -p.slope).normalize();
      const vCoord = i / (pts.length - 1);

      positions.push(-halfW, py, lz);
      normals.push(ln.x, ln.y, ln.z);
      uvs.push(0, vCoord * 3);

      positions.push(halfW, py, lz);
      normals.push(ln.x, ln.y, ln.z);
      uvs.push(4, vCoord * 3);
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, surfaceMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Solid side enclosure
    const shape = new THREE.Shape();
    shape.moveTo(0, baseY - 0.5);
    for (let i = 0; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.lineTo(totalLen, baseY - 0.5);
    shape.closePath();

    const sideMatDbl = sideMat.clone();
    sideMatDbl.side = THREE.DoubleSide;
    const sideGeo = new THREE.ShapeGeometry(shape);

    const leftSide = new THREE.Mesh(sideGeo, sideMatDbl);
    leftSide.rotation.y = -Math.PI / 2;
    leftSide.position.x = -halfW;
    group.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo, sideMatDbl);
    rightSide.rotation.y = -Math.PI / 2;
    rightSide.position.x = halfW;
    group.add(rightSide);

    // Back wall
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(width, height + 0.5, 0.4),
      sideMat
    );
    backWall.position.set(0, baseY + height * 0.5 - 0.25, totalLen);
    backWall.castShadow = true;
    group.add(backWall);

    // Glowing coping bar along the lip
    const coping = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, width, 10),
      copingMat
    );
    coping.rotation.z = Math.PI / 2;
    coping.position.set(0, baseY + height + 0.08, transLen);
    group.add(coping);

    return group;
  }

  return { query, buildMesh };
}

/**
 * Concave Launch Ramp / Kicker (local +Z runs from base -length/2 to lip +length/2)
 */
function createRampSpec({ cx, cz, baseY, width, length, height, yaw = 0, launchBoost = 0.85, color = 0xff7b54 }) {
  const halfW = width * 0.5;
  const halfL = length * 0.5;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const power = 1.45;

  function evalU(u) {
    const cu = clamp(u, 0, 1);
    const y = baseY + height * Math.pow(cu, power);
    const slope = (height * power / length) * Math.pow(Math.max(cu, 0.01), power - 1);
    return { y, slope };
  }

  function query(x, _y, z) {
    const dx = x - cx;
    const dz = z - cz;
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    if (Math.abs(lx) > halfW || lz < -halfL || lz > halfL) return null;

    const u = (lz + halfL) / length;
    const { y, slope } = evalU(u);
    const ln = new THREE.Vector3(0, 1, -slope).normalize();
    const normal = new THREE.Vector3(
      ln.x * cosY + ln.z * sinY,
      ln.y,
      -ln.x * sinY + ln.z * cosY
    ).normalize();

    return {
      height: y,
      normal,
      type: 'ramp',
      launchBoost: u > 0.45 ? launchBoost : launchBoost * 0.35,
    };
  }

  function buildMesh(deckMat) {
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    group.rotation.y = yaw;

    const steps = 10;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const lz = -halfL + u * length;
      const { y, slope } = evalU(u);
      const ln = new THREE.Vector3(0, 1, -slope).normalize();

      positions.push(-halfW, y, lz);
      normals.push(ln.x, ln.y, ln.z);
      uvs.push(0, u);

      positions.push(halfW, y, lz);
      normals.push(ln.x, ln.y, ln.z);
      uvs.push(1, u);
    }

    for (let i = 0; i < steps; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }

    const surfGeo = new THREE.BufferGeometry();
    surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    surfGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    surfGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    surfGeo.setIndex(indices);
    const surfMesh = new THREE.Mesh(surfGeo, deckMat);
    surfMesh.castShadow = true;
    surfMesh.receiveShadow = true;
    group.add(surfMesh);

    // Vibrant side panels
    const sideShape = new THREE.Shape();
    sideShape.moveTo(-halfL, baseY - 0.8);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      sideShape.lineTo(-halfL + u * length, evalU(u).y);
    }
    sideShape.lineTo(halfL, baseY - 0.8);
    sideShape.closePath();

    const sideMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.45,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const sideGeo = new THREE.ShapeGeometry(sideShape);
    const leftSide = new THREE.Mesh(sideGeo, sideMat);
    leftSide.rotation.y = -Math.PI / 2;
    leftSide.position.x = -halfW;
    group.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo, sideMat);
    rightSide.rotation.y = -Math.PI / 2;
    rightSide.position.x = halfW;
    group.add(rightSide);

    // Back vertical panel
    const backPanel = new THREE.Mesh(
      new THREE.BoxGeometry(width, height + 0.8, 0.3),
      sideMat
    );
    backPanel.position.set(0, baseY + height * 0.5 - 0.4, halfL);
    backPanel.castShadow = true;
    group.add(backPanel);

    // Glowing lip strip so riders spot kickers from afar
    const lipGlow = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.1, 0.22, 0.35),
      new THREE.MeshStandardMaterial({
        color: 0xfff08a,
        emissive: 0xffb703,
        emissiveIntensity: 0.7,
        roughness: 0.2,
      })
    );
    lipGlow.position.set(0, baseY + height + 0.02, halfL - 0.1);
    group.add(lipGlow);

    return group;
  }

  return { query, buildMesh };
}

/**
 * Elevated Rideable Deck / Rooftop / Pier (rectangular flat surface)
 */
function createFlatDeckSpec({ minX, maxX, minZ, maxZ, y, type = 'roof', requireAbove = true }) {
  const normal = new THREE.Vector3(0, 1, 0);
  function query(x, py, z) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return null;
    if (requireAbove && py < y - 2.6) return null;
    return {
      height: y,
      normal,
      type,
      launchBoost: 0,
    };
  }
  return { query };
}

// ---------------------------------------------------------------------------
// Main World Builder
// ---------------------------------------------------------------------------

export function createWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // Rideable surface lists
  const solidSurfaces = []; // ramps & halfpipes (always solid from ground)
  const deckSurfaces = [];  // rooftops & pier (elevated decks)
  const rails = [];
  const wallRides = [];
  const orbs = [];

  // -------------------------------------------------------------------------
  // 1. Golden-Hour Sky Dome, Sun Halo, Fog & Warm Lighting
  // -------------------------------------------------------------------------
  scene.fog = new THREE.FogExp2(0xf8d7b2, 0.00135);

  const sunDir = new THREE.Vector3(0.32, 0.36, 0.88).normalize();
  const sunPos = sunDir.clone().multiplyScalar(560);

  // Procedural sunny California golden-hour sky dome
  const skyGeo = new THREE.SphereGeometry(760, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1f7fe0) },
      midColor: { value: new THREE.Color(0x74c6f7) },
      horizonColor: { value: new THREE.Color(0xffe1b0) },
      sunColor: { value: new THREE.Color(0xfff6cf) },
      sunDirection: { value: sunDir },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDirection;
      varying vec3 vWorldPosition;
      void main() {
        vec3 dir = normalize(vWorldPosition);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.24, 0.82, h));

        float sunDot = max(dot(dir, normalize(sunDirection)), 0.0);
        // Warm golden atmospheric glow around the sun
        col += vec3(1.0, 0.72, 0.35) * pow(sunDot, 6.0) * 0.42;
        col += sunColor * pow(sunDot, 90.0) * 0.95;
        col += vec3(1.0, 0.99, 0.92) * smoothstep(0.9975, 0.9992, sunDot);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyDome);

  // Lighting: Golden Sunlight + Warm Sky/Ground Hemisphere + Soft Fill
  const hemiLight = new THREE.HemisphereLight(0xa8dcff, 0xf2b578, 0.82);
  hemiLight.position.set(0, 140, 0);
  worldGroup.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff0d4, 2.35);
  sunLight.position.set(sunDir.x * 220, sunDir.y * 220, sunDir.z * 220);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 520;
  const shadowSpan = 165;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.00045;
  sunLight.target.position.set(0, 6, -15);
  worldGroup.add(sunLight);
  worldGroup.add(sunLight.target);

  // Gentle cool bounce light from the bay side
  const fillLight = new THREE.DirectionalLight(0x7cc8ff, 0.52);
  fillLight.position.set(-90, 60, -120);
  worldGroup.add(fillLight);

  // Fluffy Drifting Clouds
  const clouds = [];
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xfffaf0,
    emissive: 0xffdfba,
    emissiveIntensity: 0.18,
    roughness: 0.95,
    metalness: 0.0,
  });
  const cloudSphereGeo = new THREE.SphereGeometry(1, 10, 8);

  for (let i = 0; i < 18; i++) {
    const cloudGroup = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(cloudSphereGeo, cloudMat);
      const scale = 6 + ((i * 7 + p * 5) % 8);
      puff.scale.set(scale * 1.4, scale * 0.72, scale * 1.1);
      puff.position.set((p - (puffs - 1) * 0.5) * 9.5, (p % 2) * 2.2, ((p * 3) % 5) - 2);
      cloudGroup.add(puff);
    }
    const cx = -320 + ((i * 113) % 640);
    const cy = 92 + (i % 5) * 14;
    const cz = -160 + ((i * 79) % 520);
    cloudGroup.position.set(cx, cy, cz);
    worldGroup.add(cloudGroup);
    clouds.push({ mesh: cloudGroup, speed: 1.4 + (i % 4) * 0.55 });
  }

  // -------------------------------------------------------------------------
  // 2. Sculpted San Francisco Terrain Mesh (Vertex-Colored Roads, Hills, Plaza)
  // -------------------------------------------------------------------------
  const terrainSizeX = 460;
  const terrainSizeZ = 420;
  const terrainCenterZ = -55;
  const segX = 115;
  const segZ = 105;

  const terrainGeo = new THREE.PlaneGeometry(terrainSizeX, terrainSizeZ, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  const tPos = terrainGeo.attributes.position;
  const tColors = new Float32Array(tPos.count * 3);

  const colGrass = new THREE.Color(0x63b86b);
  const colGoldHill = new THREE.Color(0xc5b867);
  const colRoad = new THREE.Color(0x4a5262);
  const colPlaza = new THREE.Color(0xebd8be);
  const colBoardwalk = new THREE.Color(0xd2a472);
  const colBrick = new THREE.Color(0xc95f49);
  const colSand = new THREE.Color(0xe6c896);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vz = tPos.getZ(i) + terrainCenterZ;
    const vy = getTerrainHeight(vx, vz);
    tPos.setXYZ(i, vx, vy, vz);

    // Assign vibrant sunlit vertex colors by zone
    if (vy < 1.2) {
      tmpColor.copy(colSand);
    } else if (Math.abs(vx) <= 17.5 && vz >= -188 && vz <= -24) {
      // Main downhill boulevard asphalt + crisp light sidewalks at edges
      if (Math.abs(vx) > 13.5) {
        tmpColor.setHex(0xeae0d0);
      } else {
        tmpColor.copy(colRoad);
      }
    } else if (Math.abs(vx) <= 74 && vz > -24 && vz <= 94) {
      tmpColor.copy(colPlaza);
    } else if (Math.abs(vx) <= 122 && vz > 94 && vz <= 116) {
      tmpColor.copy(colBoardwalk);
    } else if (vx >= 34 && vx <= 86 && vz >= -125 && vz <= -18) {
      // Lombard winding brick road
      const center = 60 + Math.sin((vz + 125) * 0.12) * 14;
      if (Math.abs(vx - center) <= 5.5) {
        tmpColor.copy(colBrick);
      } else {
        tmpColor.copy(colGrass).lerp(colGoldHill, clamp((vy - 10) / 28, 0, 0.55));
      }
    } else {
      const hillMix = clamp((vy - 8) / 28, 0, 0.65);
      tmpColor.copy(colGrass).lerp(colGoldHill, hillMix);
    }

    tColors[i * 3] = tmpColor.r;
    tColors[i * 3 + 1] = tmpColor.g;
    tColors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // Decorative sunlit travertine overlay for Central Bay Skate Plaza
  const plazaTileTex = createPlazaTileTexture();
  const plazaFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(144, 114),
    new THREE.MeshStandardMaterial({
      map: plazaTileTex,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  plazaFloor.rotation.x = -Math.PI / 2;
  plazaFloor.position.set(0, 4.04, 36);
  plazaFloor.receiveShadow = true;
  worldGroup.add(plazaFloor);

  // Embarcadero seawall & promenade edge trim
  const seawallMat = new THREE.MeshStandardMaterial({ color: 0xd8c8b0, roughness: 0.75 });
  const seawall = new THREE.Mesh(new THREE.BoxGeometry(244, 5.2, 2.2), seawallMat);
  seawall.position.set(0, 1.4, 115.5);
  seawall.receiveShadow = true;
  seawall.castShadow = true;
  worldGroup.add(seawall);

  // Wooden Waterfront Pier jutting straight toward the Golden Gate Bridge
  const pierMat = new THREE.MeshStandardMaterial({ color: 0xc28a56, roughness: 0.78 });
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.7, 56), pierMat);
  pierDeck.position.set(0, 3.35, 142);
  pierDeck.receiveShadow = true;
  pierDeck.castShadow = true;
  worldGroup.add(pierDeck);

  // Pier wooden pilings
  const pilingGeo = new THREE.CylinderGeometry(0.42, 0.48, 8.5, 8);
  const pilingMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.9 });
  for (let pz = 120; pz <= 168; pz += 12) {
    for (const px of [-7.6, 7.6]) {
      const piling = new THREE.Mesh(pilingGeo, pilingMat);
      piling.position.set(px, -0.4, pz);
      worldGroup.add(piling);
    }
  }
  // Register rideable pier deck
  deckSurfaces.push(
    createFlatDeckSpec({
      minX: -8.8,
      maxX: 8.8,
      minZ: 113,
      maxZ: 170,
      y: 3.7,
      type: 'road',
      requireAbove: false,
    })
  );

  // -------------------------------------------------------------------------
  // 3. Animated Glistening San Francisco Bay Water + Sailboats + Alcatraz
  // -------------------------------------------------------------------------
  const waterGeo = new THREE.PlaneGeometry(1100, 560, 44, 28);
  waterGeo.rotateX(-Math.PI / 2);
  const waterBaseY = new Float32Array(waterGeo.attributes.position.count);
  const wPos = waterGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    waterBaseY[i] = 0;
  }

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1697c5,
    emissive: 0x063d5c,
    emissiveIntensity: 0.25,
    roughness: 0.16,
    metalness: 0.35,
    flatShading: true,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0, 0.0, 385);
  waterMesh.receiveShadow = true;
  worldGroup.add(waterMesh);

  // Golden sun reflection shimmer path on the water
  const shimmerMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a0,
    transparent: true,
    opacity: 0.26,
  });
  const shimmerPlane = new THREE.Mesh(new THREE.PlaneGeometry(58, 360), shimmerMat);
  shimmerPlane.rotation.x = -Math.PI / 2;
  shimmerPlane.rotation.z = -0.22;
  shimmerPlane.position.set(78, 0.22, 300);
  worldGroup.add(shimmerPlane);

  // Sailboats gliding across the bay
  const sailboats = [];
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const sailColors = [0xfff8eb, 0xff7b54, 0xffd166, 0x4cc9f0];

  for (let i = 0; i < 8; i++) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 6.2), hullMat);
    hull.position.y = 0.4;
    boat.add(hull);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 7.2, 6),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc8 })
    );
    mast.position.y = 4.0;
    boat.add(mast);

    const sailShape = new THREE.Shape();
    sailShape.moveTo(0, 0);
    sailShape.lineTo(0, 6.0);
    sailShape.lineTo(3.4, 0.6);
    sailShape.closePath();
    const sail = new THREE.Mesh(
      new THREE.ShapeGeometry(sailShape),
      new THREE.MeshStandardMaterial({
        color: sailColors[i % sailColors.length],
        roughness: 0.55,
        side: THREE.DoubleSide,
      })
    );
    sail.position.set(0, 1.1, 0);
    sail.rotation.y = Math.PI / 2;
    boat.add(sail);

    const bx = -160 + i * 48;
    const bz = 185 + (i % 3) * 42;
    boat.position.set(bx, 0.2, bz);
    boat.rotation.y = i % 2 === 0 ? Math.PI * 0.45 : -Math.PI * 0.45;
    worldGroup.add(boat);
    sailboats.push({
      mesh: boat,
      baseZ: bz,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 2.2 + (i % 3) * 0.85,
      phase: i * 1.1,
    });
  }

  // Alcatraz Island Silhouette in the East Bay
  const alcatrazGroup = new THREE.Group();
  alcatrazGroup.position.set(165, 0, 245);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x9c8b76, roughness: 0.92, flatShading: true });
  const islandRock = new THREE.Mesh(new THREE.CylinderGeometry(24, 34, 11, 9), rockMat);
  islandRock.scale.set(1.5, 1, 0.75);
  islandRock.position.y = 4.5;
  alcatrazGroup.add(islandRock);

  const cellhouse = new THREE.Mesh(
    new THREE.BoxGeometry(28, 7, 10),
    new THREE.MeshStandardMaterial({ color: 0xe4d5c0, roughness: 0.8 })
  );
  cellhouse.position.set(-2, 12.5, 0);
  alcatrazGroup.add(cellhouse);

  const lighthouse = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.6, 13, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff8ee, roughness: 0.5 })
  );
  lighthouse.position.set(15, 15.5, 2);
  alcatrazGroup.add(lighthouse);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(1.2, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff0a0 })
  );
  beacon.position.set(15, 22.5, 2);
  alcatrazGroup.add(beacon);
  worldGroup.add(alcatrazGroup);

  // -------------------------------------------------------------------------
  // 4. Iconic Golden Gate Bridge & Marin Headlands Backdrop (+Z Vista!)
  // -------------------------------------------------------------------------
  const bridgeGroup = new THREE.Group();
  const bridgeZ = 345;
  bridgeGroup.position.set(0, 0, bridgeZ);

  const ggRedMat = new THREE.MeshStandardMaterial({
    color: 0xd94b2b, // International Orange
    roughness: 0.45,
    metalness: 0.25,
  });
  const ggDeckMat = new THREE.MeshStandardMaterial({
    color: 0x525763,
    roughness: 0.75,
  });

  const deckY = 36;
  const towerXs = [-118, 118];
  const towerHeight = 112;

  // Bridge Roadway Deck
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(620, 4.2, 16), ggDeckMat);
  bridgeDeck.position.set(0, deckY, 0);
  bridgeGroup.add(bridgeDeck);

  // Orange side trusses along deck
  const trussGeo = new THREE.BoxGeometry(620, 4.8, 1.4);
  const frontTruss = new THREE.Mesh(trussGeo, ggRedMat);
  frontTruss.position.set(0, deckY + 0.5, -8.2);
  bridgeGroup.add(frontTruss);
  const backTruss = new THREE.Mesh(trussGeo, ggRedMat);
  backTruss.position.set(0, deckY + 0.5, 8.2);
  bridgeGroup.add(backTruss);

  // Twin Art Deco Towers
  for (const tx of towerXs) {
    // Concrete pier base
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(16, 12, 26),
      new THREE.MeshStandardMaterial({ color: 0xd0c6b8, roughness: 0.85 })
    );
    pier.position.set(tx, 5, 0);
    bridgeGroup.add(pier);

    // Two stepped legs per tower
    for (const tz of [-7.5, 7.5]) {
      const legLower = new THREE.Mesh(new THREE.BoxGeometry(7.2, 62, 5.2), ggRedMat);
      legLower.position.set(tx, 34, tz);
      bridgeGroup.add(legLower);

      const legUpper = new THREE.Mesh(new THREE.BoxGeometry(5.6, 54, 4.2), ggRedMat);
      legUpper.position.set(tx, 86, tz);
      bridgeGroup.add(legUpper);
    }

    // Art Deco horizontal cross-braces
    for (const braceY of [24, 52, 74, 94, 110]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(5.4, 4.4, 17.5), ggRedMat);
      brace.position.set(tx, braceY, 0);
      bridgeGroup.add(brace);
    }
  }

  // Sweeping Catenary Main Suspension Cables & Vertical Suspender Ropes
  function cableHeightAtX(x) {
    if (Math.abs(x) <= 118) {
      // Center span parabola: lowest at x=0 (deckY + 6), highest at x=±118 (towerHeight)
      const u = x / 118;
      return deckY + 6 + (towerHeight - (deckY + 6)) * u * u;
    }
    // Outer spans descending smoothly to anchorages at x=±300
    const dist = Math.abs(x) - 118;
    const t = clamp(dist / 182, 0, 1);
    return towerHeight - (towerHeight - deckY) * Math.pow(t, 0.85);
  }

  const suspenderMat = new THREE.MeshStandardMaterial({ color: 0xe26a48, roughness: 0.5 });
  const suspenderGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 4);

  for (const czOff of [-7.5, 7.5]) {
    const cablePts = [];
    for (let x = -300; x <= 300; x += 15) {
      cablePts.push(new THREE.Vector3(x, cableHeightAtX(x), czOff));
    }
    const cableCurve = new THREE.CatmullRomCurve3(cablePts);
    const cableMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 64, 1.05, 6, false),
      ggRedMat
    );
    bridgeGroup.add(cableMesh);

    // Vertical suspender cables
    for (let x = -270; x <= 270; x += 18) {
      if (Math.abs(Math.abs(x) - 118) < 8) continue;
      const topY = cableHeightAtX(x);
      const h = topY - deckY;
      if (h > 2) {
        const rope = new THREE.Mesh(suspenderGeo, suspenderMat);
        rope.scale.set(1, h, 1);
        rope.position.set(x, deckY + h * 0.5, czOff);
        bridgeGroup.add(rope);
      }
    }
  }
  worldGroup.add(bridgeGroup);

  // Golden Marin Headlands distant hills behind the Golden Gate Bridge
  const headlandMat = new THREE.MeshStandardMaterial({
    color: 0xc8a472,
    roughness: 0.95,
    flatShading: true,
  });
  const headlandSpecs = [
    { x: -240, z: 465, rx: 165, ry: 72, rz: 85 },
    { x: -70, z: 505, rx: 190, ry: 88, rz: 95 },
    { x: 140, z: 495, rx: 175, ry: 68, rz: 90 },
    { x: 310, z: 455, rx: 160, ry: 82, rz: 90 },
  ];
  const hillSphereGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  for (const hl of headlandSpecs) {
    const mound = new THREE.Mesh(hillSphereGeo, headlandMat);
    mound.scale.set(hl.rx, hl.ry, hl.rz);
    mound.position.set(hl.x, -4, hl.z);
    worldGroup.add(mound);
  }

  // -------------------------------------------------------------------------
  // 5. Painted Ladies Victorian Row Houses (with Rideable Flat Rooftops!)
  // -------------------------------------------------------------------------
  const pastelColors = [
    0xff9aa2, // Coral Pink
    0xffdac1, // Warm Peach
    0xfff1a8, // Buttercup Yellow
    0xb5ead7, // Mint Teal
    0xa0d8ef, // Coastal Sky Blue
    0xd5b8ff, // Lavender
  ];
  const trimWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.55 });
  const roofDeckMat = new THREE.MeshStandardMaterial({ color: 0xd9c8b4, roughness: 0.72 });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0x5ab9ea,
    emissive: 0x1b4965,
    emissiveIntensity: 0.22,
    roughness: 0.15,
    metalness: 0.4,
  });

  function buildPaintedLady(x, z, facingSignX, colorHex, width = 10.5, depth = 12, height = 11.5) {
    const baseY = getTerrainHeight(x, z);
    const house = new THREE.Group();
    house.position.set(x, baseY, z);

    const facadeMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.65 });

    // Main Victorian body (sunk 4 units below baseY so hillsides never show gaps)
    const body = new THREE.Mesh(new THREE.BoxGeometry(depth, height + 4, width), facadeMat);
    body.position.y = (height - 4) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    house.add(body);

    // Rideable flat rooftop deck + parapet trim
    const roof = new THREE.Mesh(new THREE.BoxGeometry(depth + 0.5, 0.5, width + 0.5), roofDeckMat);
    roof.position.y = height + 0.25;
    roof.receiveShadow = true;
    house.add(roof);

    // Classic Victorian decorative front gable pediment facing the boulevard
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-width * 0.48, 0);
    gableShape.lineTo(0, 3.2);
    gableShape.lineTo(width * 0.48, 0);
    gableShape.closePath();
    const gable = new THREE.Mesh(
      new THREE.ExtrudeGeometry(gableShape, { depth: 0.8, bevelEnabled: false }),
      facadeMat
    );
    gable.rotation.y = facingSignX > 0 ? Math.PI / 2 : -Math.PI / 2;
    gable.position.set(facingSignX * (depth * 0.5 - 0.4), height + 0.4, 0);
    gable.castShadow = true;
    house.add(gable);

    // Projecting Victorian Bay Window facing the street
    const bay = new THREE.Mesh(new THREE.BoxGeometry(1.5, height * 0.72, width * 0.44), trimWhiteMat);
    bay.position.set(facingSignX * (depth * 0.5 + 0.5), height * 0.52, -width * 0.14);
    bay.castShadow = true;
    house.add(bay);

    // Glossy cyan-tinted bay windows (2 stories)
    for (const wy of [height * 0.35, height * 0.7]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, width * 0.34), windowGlassMat);
      win.position.set(facingSignX * (depth * 0.5 + 1.2), wy, -width * 0.14);
      house.add(win);

      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.1, 1.8), windowGlassMat);
      sideWin.position.set(facingSignX * (depth * 0.5 + 0.1), wy, width * 0.26);
      house.add(sideWin);
    }

    // White horizontal cornice trim
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(depth + 0.8, 0.6, width + 0.8), trimWhiteMat);
    cornice.position.y = height - 0.1;
    house.add(cornice);

    // Front stoop stairs
    const stoop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 2.6), trimWhiteMat);
    stoop.position.set(facingSignX * (depth * 0.5 + 1.1), 0.7, width * 0.26);
    house.add(stoop);

    worldGroup.add(house);

    // Register rideable flat rooftop surface!
    const roofY = baseY + height + 0.5;
    deckSurfaces.push(
      createFlatDeckSpec({
        minX: x - depth * 0.52,
        maxX: x + depth * 0.52,
        minZ: z - width * 0.52,
        maxZ: z + width * 0.52,
        y: roofY,
        type: 'roof',
        requireAbove: true,
      })
    );

    return { roofY };
  }

  // West Row of Painted Ladies (with rideable rooftops linked by a rooftop grind rail!)
  const westRoofPoints = [];
  for (let i = 0; i < 7; i++) {
    const z = -142 + i * 14.5;
    const x = -28;
    const { roofY } = buildPaintedLady(x, z, 1, pastelColors[i % pastelColors.length], 11.8, 12.5, 10.5);
    westRoofPoints.push(new THREE.Vector3(x + 2.0, roofY + 0.85, z));
  }

  // East Row of Painted Ladies
  for (let i = 0; i < 6; i++) {
    const z = -146 + i * 15.5;
    const x = 28;
    buildPaintedLady(x, z, -1, pastelColors[(i + 2) % pastelColors.length], 12.0, 12.5, 10.8);
  }

  // Extra colorful SF hillside neighborhood houses for rich skyline depth
  const extraHouses = [
    [-52, -135, 1, 0],
    [-54, -112, 1, 3],
    [-58, -88, 1, 4],
    [-64, -62, 1, 1],
    [-82, -25, 1, 2],
    [-88, 12, 1, 5],
    [94, -110, -1, 4],
    [98, -70, -1, 0],
    [95, -30, -1, 2],
    [96, 15, -1, 3],
  ];
  for (const [hx, hz, dir, ci] of extraHouses) {
    buildPaintedLady(hx, hz, dir, pastelColors[ci], 13, 13, 12.5);
  }

  // -------------------------------------------------------------------------
  // 6. Iconic SF Skyline Landmarks (Coit Tower, Transamerica Pyramid, Downtown)
  // -------------------------------------------------------------------------
  // Coit Tower atop Telegraph Hill (x=115, z=-85)
  const coitBaseY = getTerrainHeight(115, -85);
  const coitGroup = new THREE.Group();
  coitGroup.position.set(115, coitBaseY - 1, -85);
  const coitMat = new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.65 });
  const coitBase = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 12), coitMat);
  coitBase.position.y = 2.5;
  coitGroup.add(coitBase);
  const coitShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.9, 34, 14), coitMat);
  coitShaft.position.y = 21;
  coitShaft.castShadow = true;
  coitGroup.add(coitShaft);
  const coitCrown = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 7, 14), coitMat);
  coitCrown.position.y = 41;
  coitGroup.add(coitCrown);
  worldGroup.add(coitGroup);

  // Transamerica Pyramid on East Downtown Skyline (x=145, z=18)
  const transBaseY = getTerrainHeight(145, 18);
  const transGroup = new THREE.Group();
  transGroup.position.set(145, transBaseY - 2, 18);
  const transMat = new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.45, metalness: 0.15 });
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(16, 118, 4), transMat);
  pyramid.rotation.y = Math.PI / 4;
  pyramid.position.y = 59;
  pyramid.castShadow = true;
  transGroup.add(pyramid);
  // Signature twin elevator wings
  const wingGeo = new THREE.BoxGeometry(6, 56, 7);
  const wingL = new THREE.Mesh(wingGeo, transMat);
  wingL.position.set(-10, 40, 0);
  transGroup.add(wingL);
  const wingR = new THREE.Mesh(wingGeo, transMat);
  wingR.position.set(10, 40, 0);
  transGroup.add(wingR);
  worldGroup.add(transGroup);

  // Stylized sunny downtown skyline towers behind Transamerica
  const towerColors = [0xdbe8f5, 0xf2e4d8, 0xcbe0eb, 0xe8dfd5];
  const skylineSpecs = [
    [168, -18, 18, 68, 18],
    [176, 42, 20, 78, 18],
    [152, 66, 16, 54, 16],
    [184, 10, 22, 62, 20],
    [-138, -55, 18, 44, 18],
    [-148, -10, 20, 52, 18],
  ];
  skylineSpecs.forEach(([tx, tz, w, h, d], idx) => {
    const ty = getTerrainHeight(tx, tz);
    const bldg = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color: towerColors[idx % towerColors.length],
        roughness: 0.55,
      })
    );
    bldg.position.set(tx, ty + h * 0.5 - 3, tz);
    worldGroup.add(bldg);
  });

  // -------------------------------------------------------------------------
  // 7. Brass Cable Car Tracks & Animated San Francisco Cable Cars
  // -------------------------------------------------------------------------
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.7, roughness: 0.3 });
  const trackXs = [-6.2, -4.6, 4.6, 6.2];
  for (const tx of trackXs) {
    const pts = [];
    for (let z = -180; z <= -26; z += 6) {
      pts.push(new THREE.Vector3(tx, getTerrainHeight(tx, z) + 0.06, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const trackMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.06, 4, false), brassMat);
    worldGroup.add(trackMesh);
  }

  function createCableCarMesh() {
    const car = new THREE.Group();
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc9382b, roughness: 0.38 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff2d6, roughness: 0.45 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a4822, roughness: 0.7 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.35, 8.2), redMat);
    chassis.position.y = 1.05;
    chassis.castShadow = true;
    car.add(chassis);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.35, 6.0), creamMat);
    upper.position.y = 2.35;
    upper.castShadow = true;
    car.add(upper);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.38, 8.6), woodMat);
    roof.position.y = 3.15;
    roof.castShadow = true;
    car.add(roof);

    // Headlight
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff5b0 })
    );
    lamp.position.set(0, 1.25, 4.18);
    car.add(lamp);
    return car;
  }

  const cableCars = [
    { mesh: createCableCarMesh(), x: -5.4, z: -130, dir: 1, speed: 9.5, minZ: -175, maxZ: -32 },
    { mesh: createCableCarMesh(), x: 5.4, z: -55, dir: -1, speed: 9.0, minZ: -175, maxZ: -32 },
  ];
  for (const cc of cableCars) {
    worldGroup.add(cc.mesh);
  }

  // -------------------------------------------------------------------------
  // 8. Palms, Cypress Trees & Lombard Flowerbeds
  // -------------------------------------------------------------------------
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8f6642, roughness: 0.9 });
  const palmLeafMat = new THREE.MeshStandardMaterial({ color: 0x3da85c, roughness: 0.65, side: THREE.DoubleSide });
  const cypressMat = new THREE.MeshStandardMaterial({ color: 0x2c6e49, roughness: 0.8 });

  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.44, 8.5, 7);
  const frondGeo = new THREE.ConeGeometry(1.1, 4.2, 4);
  const cypressTrunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 2.2, 6);
  const cypressFoliageGeo = new THREE.ConeGeometry(1.45, 7.6, 7);

  function placePalmTree(x, z, scale = 1.0) {
    const y = getTerrainHeight(x, z);
    const palm = new THREE.Group();
    palm.position.set(x, y - 0.2, z);
    palm.scale.setScalar(scale);

    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 4.25;
    trunk.rotation.z = ((x * 7 + z) % 3 - 1) * 0.05;
    trunk.castShadow = true;
    palm.add(trunk);

    for (let f = 0; f < 6; f++) {
      const frond = new THREE.Mesh(frondGeo, palmLeafMat);
      const angle = (f / 6) * Math.PI * 2;
      frond.position.set(Math.cos(angle) * 1.4, 8.3, Math.sin(angle) * 1.4);
      frond.rotation.z = -Math.PI * 0.36;
      frond.rotation.y = -angle;
      frond.scale.set(0.5, 1.0, 0.28);
      palm.add(frond);
    }
    worldGroup.add(palm);
  }

  function placeCypressTree(x, z, scale = 1.0) {
    const y = getTerrainHeight(x, z);
    const tree = new THREE.Group();
    tree.position.set(x, y - 0.2, z);
    tree.scale.setScalar(scale);

    const trunk = new THREE.Mesh(cypressTrunkGeo, trunkMat);
    trunk.position.y = 1.1;
    tree.add(trunk);

    const foliage = new THREE.Mesh(cypressFoliageGeo, cypressMat);
    foliage.position.y = 5.4;
    foliage.castShadow = true;
    tree.add(foliage);
    worldGroup.add(tree);
  }

  // Embarcadero waterfront palms
  for (let px = -108; px <= 108; px += 18) {
    if (Math.abs(px) < 16) continue;
    placePalmTree(px, 108.5, 1.05 + (Math.abs(px) % 3) * 0.08);
  }

  // Boulevard & Plaza accent palms
  for (const [px, pz] of [
    [-19, -150], [19, -150], [-19, -110], [19, -110],
    [-19, -70], [19, -70], [-19, -34], [19, -34],
    [-68, 12], [-68, 56], [68, 12], [68, 56],
  ]) {
    placePalmTree(px, pz, 0.92);
  }

  // Lombard Hill flowerbeds & Italian cypresses
  const flowerColors = [0xff6b8b, 0x56cfe1, 0xffd166, 0xc77dff];
  const bushGeo = new THREE.DodecahedronGeometry(1.4, 0);
  for (let lz = -118; lz <= -24; lz += 11) {
    const center = 60 + Math.sin((lz + 125) * 0.12) * 14;
    placeCypressTree(center - 9.5, lz, 0.95);
    placeCypressTree(center + 9.5, lz, 1.0);

    const flowerMat = new THREE.MeshStandardMaterial({
      color: flowerColors[Math.abs(lz) % flowerColors.length],
      roughness: 0.75,
    });
    for (const side of [-7.0, 7.0]) {
      const fx = center + side;
      const bush = new THREE.Mesh(bushGeo, flowerMat);
      bush.position.set(fx, getTerrainHeight(fx, lz) + 0.65, lz);
      bush.scale.set(1.3, 0.85, 1.3);
      worldGroup.add(bush);
    }
  }

  // -------------------------------------------------------------------------
  // 9. FLOW-FIRST TRICK SPOTS (True Mathematical Surfaces!)
  // -------------------------------------------------------------------------
  const skateConcreteMat = new THREE.MeshStandardMaterial({
    color: 0xf4ede2,
    roughness: 0.42,
    metalness: 0.05,
  });
  const skateAccentBlueMat = new THREE.MeshStandardMaterial({
    color: 0x26a6d1,
    roughness: 0.48,
  });
  const skateAccentCoralMat = new THREE.MeshStandardMaterial({
    color: 0xff7b54,
    roughness: 0.48,
  });
  const copingGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3a8,
    emissive: 0xffb703,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.6,
  });

  // 9A. MEGA HALF-PIPE on the West side of Central Bay Skate Plaza
  const megaHalfPipe = createHalfPipeSpec({
    cx: -40,
    cz: 34,
    baseY: 4.02,
    length: 44,
    flatHalf: 5.5,
    transW: 8.5,
    height: 7.4,
    deckW: 2.8,
  });
  solidSurfaces.push(megaHalfPipe);
  worldGroup.add(megaHalfPipe.buildMesh(skateConcreteMat, skateAccentBlueMat, skateAccentCoralMat));

  // 9B. WATERFRONT VERT QUARTER-PIPE facing the downhill boulevard (big airs framing the Golden Gate!)
  const waterfrontQP = createQuarterPipeSpec({
    cx: -26,
    cz: 76,
    baseY: 4.02,
    width: 24,
    transLen: 8.0,
    height: 6.4,
    deckLen: 2.5,
    yaw: 0, // local +Z = +Z world, so riding North (+Z) rides UP the quarter-pipe!
  });
  solidSurfaces.push(waterfrontQP);
  worldGroup.add(waterfrontQP.buildMesh(skateConcreteMat, skateAccentCoralMat, copingGlowMat));

  // East Plaza Quarter-Pipe for pumping lines back toward center
  const eastQP = createQuarterPipeSpec({
    cx: 54,
    cz: 52,
    baseY: 4.02,
    width: 22,
    transLen: 7.5,
    height: 5.8,
    deckLen: 2.4,
    yaw: Math.PI / 2, // local +Z = +X world
  });
  solidSurfaces.push(eastQP);
  worldGroup.add(eastQP.buildMesh(skateConcreteMat, skateAccentBlueMat, copingGlowMat));

  // 9C. ELEVATED LAUNCH RAMPS / KICKERS
  const rampDefs = [
    // 1. Spawn Hill Crest Kicker — right down the center of the boulevard!
    {
      cx: 0,
      cz: -124,
      baseY: getTerrainHeight(0, -124) - 0.15,
      width: 9.0,
      length: 10.0,
      height: 2.8,
      yaw: 0,
      launchBoost: 0.9,
      color: 0xff7b54,
    },
    // 2. West Rooftop Launcher — jump from the boulevard onto the Painted Ladies rooftops!
    {
      cx: -14,
      cz: -98,
      baseY: getTerrainHeight(-14, -98) - 0.15,
      width: 7.5,
      length: 10.5,
      height: 4.4,
      yaw: -Math.PI * 0.28,
      launchBoost: 1.15,
      color: 0xffb703,
    },
    // 3. Plaza Entry Mega Kicker — sends you soaring into Central Plaza!
    {
      cx: 0,
      cz: -16,
      baseY: 4.0,
      width: 11.0,
      length: 11.0,
      height: 3.4,
      yaw: 0,
      launchBoost: 1.0,
      color: 0x00b4d8,
    },
    // 4. Central Plaza Funbox South-to-North Kicker
    {
      cx: 0,
      cz: 20,
      baseY: 4.0,
      width: 10.0,
      length: 9.5,
      height: 2.9,
      yaw: 0,
      launchBoost: 0.92,
      color: 0xff7b54,
    },
    // 5. Central Plaza Funbox North-to-South Return Kicker
    {
      cx: 0,
      cz: 36,
      baseY: 4.0,
      width: 10.0,
      length: 9.5,
      height: 2.9,
      yaw: Math.PI,
      launchBoost: 0.92,
      color: 0xff7b54,
    },
    // 6. Embarcadero Waterfront Big Air Ramp (facing East along the promenade)
    {
      cx: 26,
      cz: 82,
      baseY: 4.0,
      width: 9.0,
      length: 10.0,
      height: 3.3,
      yaw: Math.PI * 0.15,
      launchBoost: 1.05,
      color: 0xff6b8b,
    },
    // 7. Pier End Bay-View Mega Launch Kicker (facing back or soaring over the bay!)
    {
      cx: 0,
      cz: 158,
      baseY: 3.68,
      width: 9.5,
      length: 10.0,
      height: 3.6,
      yaw: Math.PI, // launches you dramatically back from the Golden Gate pier toward the city!
      launchBoost: 1.1,
      color: 0xffb703,
    },
    // 8. Lombard Hill Exit Kicker into East Plaza
    {
      cx: 48,
      cz: -22,
      baseY: getTerrainHeight(48, -22) - 0.1,
      width: 8.5,
      length: 9.5,
      height: 3.0,
      yaw: -Math.PI * 0.18,
      launchBoost: 0.95,
      color: 0x2ec4b6,
    },
  ];

  for (const rDef of rampDefs) {
    const ramp = createRampSpec(rDef);
    solidSurfaces.push(ramp);
    worldGroup.add(ramp.buildMesh(skateConcreteMat));
  }

  // Flat deck bridge between the two Central Plaza funbox kickers
  const funboxTop = new THREE.Mesh(new THREE.BoxGeometry(10.0, 2.9, 6.8), skateConcreteMat);
  funboxTop.position.set(0, 4.0 + 1.45, 28);
  funboxTop.castShadow = true;
  funboxTop.receiveShadow = true;
  worldGroup.add(funboxTop);
  deckSurfaces.push(
    createFlatDeckSpec({
      minX: -5.0,
      maxX: 5.0,
      minZ: 24.5,
      maxZ: 31.5,
      y: 6.9,
      type: 'ramp',
      requireAbove: false,
    })
  );

  // -------------------------------------------------------------------------
  // 10. Interconnected Glowing Grind Rails (CatmullRomCurve3 Splines)
  // -------------------------------------------------------------------------
  const stanchionMat = new THREE.MeshStandardMaterial({
    color: 0x333c4a,
    metalness: 0.65,
    roughness: 0.35,
  });

  function addGrindRail(id, name, points, colorHex, tubularSegments = 48) {
    const curve = new THREE.CatmullRomCurve3(points);
    const length = curve.getLength();

    const railMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.55,
    });
    const railMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, tubularSegments, 0.15, 8, false),
      railMat
    );
    railMesh.castShadow = true;
    worldGroup.add(railMesh);

    // Support stanchions down to ground/roof
    const postCount = Math.max(2, Math.min(12, Math.floor(length / 11) + 1));
    for (let i = 0; i <= postCount; i++) {
      const t = i / postCount;
      const pt = curve.getPointAt(t);
      const groundY = getTerrainHeight(pt.x, pt.z);
      const h = Math.max(0.5, pt.y - groundY);
      if (h < 18) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, h, 6), stanchionMat);
        post.position.set(pt.x, groundY + h * 0.5, pt.z);
        worldGroup.add(post);
      }
    }

    rails.push({ id, curve, length, color: colorHex, name });
    return curve;
  }

  // Rail 1: Downhill Boulevard Center Flow Rail (catch right after spawn!)
  const blvdRailPts = [];
  for (let z = -114; z <= -28; z += 12) {
    const x = Math.sin((z + 114) * 0.045) * 3.8;
    blvdRailPts.push(new THREE.Vector3(x, getTerrainHeight(x, z) + 1.15, z));
  }
  addGrindRail('boulevard-center', 'Golden Gate Rail', blvdRailPts, 0x00f5d4, 56);

  // Rail 2: West Boulevard Sidewalk Rail
  const westBlvdPts = [];
  for (let z = -138; z <= -36; z += 14) {
    westBlvdPts.push(new THREE.Vector3(-15.2, getTerrainHeight(-15.2, z) + 1.1, z));
  }
  addGrindRail('boulevard-west', 'Victorian Sidewalk Rail', westBlvdPts, 0xffbe0b, 48);

  // Rail 3: Painted Ladies Rooftop-to-Rooftop Skyline Rail
  addGrindRail('rooftop-west', 'Painted Ladies Rooftop Rail', westRoofPoints, 0xff5ca8, 44);

  // Rail 4 & 5: Central Plaza Funbox Hubba Rails
  addGrindRail(
    'plaza-hubba-left',
    'Plaza Hubba West',
    [
      new THREE.Vector3(-6.8, 4.9, 13),
      new THREE.Vector3(-6.8, 7.6, 24),
      new THREE.Vector3(-6.8, 7.6, 32),
      new THREE.Vector3(-6.8, 4.9, 43),
    ],
    0x00bbf9,
    36
  );
  addGrindRail(
    'plaza-hubba-right',
    'Plaza Hubba East',
    [
      new THREE.Vector3(6.8, 4.9, 13),
      new THREE.Vector3(6.8, 7.6, 24),
      new THREE.Vector3(6.8, 7.6, 32),
      new THREE.Vector3(6.8, 4.9, 43),
    ],
    0xff7b54,
    36
  );

  // Rail 6 & 7: Mega Half-Pipe Lip Coping Rails
  const hpY = 4.02 + 7.4 + 0.16;
  const hpLipXWest = -40 - (5.5 + 8.5);
  const hpLipXEast = -40 + (5.5 + 8.5);
  addGrindRail(
    'halfpipe-coping-west',
    'Half-Pipe West Coping',
    [
      new THREE.Vector3(hpLipXWest, hpY, 12),
      new THREE.Vector3(hpLipXWest, hpY, 34),
      new THREE.Vector3(hpLipXWest, hpY, 56),
    ],
    0xffd166,
    24
  );
  addGrindRail(
    'halfpipe-coping-east',
    'Half-Pipe East Coping',
    [
      new THREE.Vector3(hpLipXEast, hpY, 12),
      new THREE.Vector3(hpLipXEast, hpY, 34),
      new THREE.Vector3(hpLipXEast, hpY, 56),
    ],
    0xffd166,
    24
  );

  // Rail 8: Sweeping Elevated Spiral / S-Curve Overpass Rail over East Plaza
  const spiralPts = [
    new THREE.Vector3(20, 5.1, -6),
    new THREE.Vector3(32, 8.6, 10),
    new THREE.Vector3(24, 11.4, 28),
    new THREE.Vector3(38, 10.6, 48),
    new THREE.Vector3(32, 7.2, 66),
    new THREE.Vector3(18, 5.0, 82),
  ];
  addGrindRail('plaza-overpass', 'Bay Skyway Overpass', spiralPts, 0x9b5de5, 64);

  // Rail 9: Lombard Winding Hill Rail
  const lombardPts = [];
  for (let z = -112; z <= -22; z += 15) {
    const x = 60 + Math.sin((z + 125) * 0.12) * 14;
    lombardPts.push(new THREE.Vector3(x, getTerrainHeight(x, z) + 1.15, z));
  }
  addGrindRail('lombard-rail', 'Lombard Switchback Rail', lombardPts, 0xff595e, 56);

  // Rail 10 & 11: Embarcadero Waterfront Promenade Rails
  addGrindRail(
    'embarcadero-west',
    'Embarcadero West Rail',
    [
      new THREE.Vector3(-96, 4.8, 103),
      new THREE.Vector3(-56, 5.2, 103),
      new THREE.Vector3(-16, 4.8, 103),
    ],
    0x00f5d4,
    40
  );
  addGrindRail(
    'embarcadero-east',
    'Embarcadero East Rail',
    [
      new THREE.Vector3(16, 4.8, 103),
      new THREE.Vector3(56, 5.2, 103),
      new THREE.Vector3(96, 4.8, 103),
    ],
    0x00f5d4,
    40
  );

  // Rail 12: Golden Gate Pier Center Rail
  addGrindRail(
    'pier-rail',
    'Golden Gate Pier Rail',
    [
      new THREE.Vector3(0, 4.7, 115),
      new THREE.Vector3(0, 5.0, 134),
      new THREE.Vector3(0, 5.8, 152),
    ],
    0xffbe0b,
    32
  );

  // -------------------------------------------------------------------------
  // 11. Vertical Wall-Ride Billboards & Plaza Mural Walls
  // -------------------------------------------------------------------------
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2f3644, metalness: 0.5, roughness: 0.4 });

  function addWallRideBillboard({ id, x, z, width, height, yaw, title, subtitle, palette }) {
    const baseY = getTerrainHeight(x, z);
    const yMin = baseY + 0.6;
    const yMax = yMin + height;
    const centerY = (yMin + yMax) * 0.5;

    const tex = createBillboardTexture(title, subtitle, palette);
    const faceMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.35,
      metalness: 0.05,
    });

    const boardGroup = new THREE.Group();
    boardGroup.position.set(x, centerY, z);
    boardGroup.rotation.y = yaw;

    // Billboard panel (front face is local +Z)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.9), [
      frameMat,
      frameMat,
      frameMat,
      frameMat,
      faceMat, // +Z front
      faceMat, // -Z back
    ]);
    panel.castShadow = true;
    panel.receiveShadow = true;
    boardGroup.add(panel);

    // Steel support legs into ground
    for (const sx of [-width * 0.35, width * 0.35]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.34, height * 0.5 + 2.5, 8),
        frameMat
      );
      leg.position.set(sx, -height * 0.5 - 0.5, 0);
      boardGroup.add(leg);
    }

    worldGroup.add(boardGroup);

    // Compute exact world-space Box3, outward normal (+Z in local rotated by yaw), and tangent (+X in local)
    boardGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(panel);
    // Slightly pad box for generous wall-ride detection
    box.expandByScalar(0.35);

    const normal = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    const tangent = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

    wallRides.push({
      id,
      box,
      normal,
      tangent,
      yMin,
      yMax,
      center: new THREE.Vector3(x, centerY, z),
    });
  }

  addWallRideBillboard({
    id: 'wall-sunny-bay',
    x: 17.5,
    z: -74,
    width: 20,
    height: 7.2,
    yaw: -Math.PI / 2, // faces -X (into boulevard)
    title: 'SUNNY BAY',
    subtitle: 'SAN FRANCISCO FLOW',
    palette: ['#ff5f6d', '#ff9966', '#ffd166'],
  });

  addWallRideBillboard({
    id: 'wall-golden-coast',
    x: -17.5,
    z: -48,
    width: 20,
    height: 7.2,
    yaw: Math.PI / 2, // faces +X (into boulevard)
    title: 'GOLDEN COAST',
    subtitle: 'CATCH THE BREEZE',
    palette: ['#00b4d8', '#48cae4', '#ffbe0b'],
  });

  addWallRideBillboard({
    id: 'wall-flow-state',
    x: 64,
    z: 24,
    width: 24,
    height: 8.2,
    yaw: -Math.PI / 2, // faces -X (into plaza)
    title: 'FLOW STATE',
    subtitle: 'BAY SKATE PLAZA',
    palette: ['#7209b7', '#f72585', '#ff9e00'],
  });

  addWallRideBillboard({
    id: 'wall-pacific-vibes',
    x: -54,
    z: 88,
    width: 22,
    height: 7.5,
    yaw: Math.PI, // faces -Z (into plaza)
    title: 'PACIFIC VIBES',
    subtitle: 'EMBARCADERO LINE',
    palette: ['#06d6a0', '#118ab2', '#ffd166'],
  });

  addWallRideBillboard({
    id: 'wall-bay-hover',
    x: 54,
    z: 88,
    width: 22,
    height: 7.5,
    yaw: Math.PI, // faces -Z (into plaza)
    title: 'BAY HOVER',
    subtitle: 'GOLDEN HOUR SESSION',
    palette: ['#ff6b6b', '#feca57', '#48dbfb'],
  });

  // -------------------------------------------------------------------------
  // 12. Floating Glowing Sunshine Orbs / Flow Rings (Auto-Respawn in 15s)
  // -------------------------------------------------------------------------
  const orbCoreGeo = new THREE.OctahedronGeometry(0.68, 1);
  const orbRingGeo = new THREE.TorusGeometry(1.12, 0.1, 8, 22);
  const orbCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfff3a0,
    emissive: 0xffb703,
    emissiveIntensity: 0.95,
    roughness: 0.15,
    metalness: 0.2,
  });
  const orbRingMat = new THREE.MeshStandardMaterial({
    color: 0x00f5d4,
    emissive: 0x00d9c0,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  function addOrb(x, y, z) {
    const orbGroup = new THREE.Group();
    const core = new THREE.Mesh(orbCoreGeo, orbCoreMat);
    const ring = new THREE.Mesh(orbRingGeo, orbRingMat);
    orbGroup.add(core);
    orbGroup.add(ring);
    orbGroup.position.set(x, y, z);
    worldGroup.add(orbGroup);

    const basePos = new THREE.Vector3(x, y, z);
    orbs.push({
      mesh: orbGroup,
      pos: basePos.clone(),
      basePos,
      collected: false,
      respawnTimer: 0,
    });
  }

  // Line 1: Downhill Boulevard welcoming arc from spawn over crest kicker
  for (let i = 0; i < 6; i++) {
    const z = -150 + i * 16;
    const extraY = i === 2 ? 4.8 : i === 3 ? 3.5 : 1.7;
    addOrb(0, getTerrainHeight(0, z) + extraY, z);
  }

  // Line 2: Mega Half-Pipe big vert air arcs above BOTH lips!
  for (let i = 0; i < 4; i++) {
    const z = 18 + i * 11;
    addOrb(hpLipXWest, hpY + 3.6, z);
    addOrb(hpLipXEast, hpY + 3.6, z);
  }

  // Line 3: Central Plaza Funbox & Skyway Overpass
  addOrb(0, 9.8, 28);
  addOrb(0, 7.8, -6);
  const overpassCurve = rails.find((r) => r.id === 'plaza-overpass').curve;
  for (let i = 1; i <= 5; i++) {
    const pt = overpassCurve.getPointAt(i / 6);
    addOrb(pt.x, pt.y + 1.5, pt.z);
  }

  // Line 4: Painted Ladies Rooftop Skyline Line
  for (let i = 0; i < westRoofPoints.length; i += 2) {
    const rp = westRoofPoints[i];
    addOrb(rp.x, rp.y + 1.4, rp.z);
  }

  // Line 5: Embarcadero Waterfront & Pier Golden Gate Line
  for (const x of [-68, -40, 40, 68]) {
    addOrb(x, 6.4, 103);
  }
  for (const z of [122, 136, 150]) {
    addOrb(0, 6.6, z);
  }

  // Line 6: Lombard Switchback Flow Orbs
  for (let z = -105; z <= -35; z += 22) {
    const x = 60 + Math.sin((z + 125) * 0.12) * 14;
    addOrb(x, getTerrainHeight(x, z) + 2.2, z);
  }

  // Line 7: Wall-ride bonus orbs
  addOrb(15.2, getTerrainHeight(15.2, -74) + 3.8, -74);
  addOrb(-15.2, getTerrainHeight(-15.2, -48) + 3.8, -48);
  addOrb(61.5, 8.2, 24);

  // -------------------------------------------------------------------------
  // 13. Unified Surface Query API for Physics
  // -------------------------------------------------------------------------
  function getSurfaceInfo(x, y, z) {
    let best = {
      height: getTerrainHeight(x, z),
      normal: getTerrainNormal(x, z),
      type: getBaseSurfaceType(x, z),
      launchBoost: 0,
    };

    // Check ground-resting ramps & half-pipes (always pick highest)
    for (let i = 0; i < solidSurfaces.length; i++) {
      const res = solidSurfaces[i].query(x, y, z);
      if (res && res.height >= best.height - 0.05) {
        best = res;
      }
    }

    // Check elevated decks (rooftops, funbox bridge, pier)
    for (let i = 0; i < deckSurfaces.length; i++) {
      const res = deckSurfaces[i].query(x, y, z);
      if (res && res.height >= best.height - 0.05) {
        best = res;
      }
    }

    return best;
  }

  // -------------------------------------------------------------------------
  // 14. Scenic Spawn Point & Real-Time World Animation Loop
  // -------------------------------------------------------------------------
  const spawnX = 0;
  const spawnZ = -168;
  const spawnPoint = new THREE.Vector3(spawnX, getTerrainHeight(spawnX, spawnZ) + 1.15, spawnZ);
  const spawnYaw = 0; // +Z straight down the boulevard toward plaza, rails & Golden Gate Bridge!

  function updateWorld(dt, elapsedTime) {
    // 1. Animate glistening bay ocean waves
    const posAttr = waterGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i);
      const wave =
        Math.sin(wx * 0.028 + elapsedTime * 1.35) * 0.55 +
        Math.cos(wz * 0.032 + elapsedTime * 1.1) * 0.45;
      posAttr.setY(i, waterBaseY[i] + wave);
    }
    posAttr.needsUpdate = true;

    // Shimmer pulse on water
    shimmerMat.opacity = 0.22 + Math.sin(elapsedTime * 2.1) * 0.06;

    // 2. Animate San Francisco Cable Cars gliding along brass tracks
    for (let i = 0; i < cableCars.length; i++) {
      const cc = cableCars[i];
      cc.z += cc.dir * cc.speed * dt;
      if (cc.z > cc.maxZ) {
        cc.z = cc.maxZ;
        cc.dir = -1;
      } else if (cc.z < cc.minZ) {
        cc.z = cc.minZ;
        cc.dir = 1;
      }
      const y = getTerrainHeight(cc.x, cc.z);
      const yAhead = getTerrainHeight(cc.x, cc.z + cc.dir * 2.0);
      const pitch = Math.atan2(yAhead - y, 2.0);
      cc.mesh.position.set(cc.x, y, cc.z);
      cc.mesh.rotation.set(-pitch, cc.dir > 0 ? 0 : Math.PI, 0);
    }

    // 3. Animate drifting sailboats
    for (let i = 0; i < sailboats.length; i++) {
      const sb = sailboats[i];
      sb.mesh.position.x += sb.dir * sb.speed * dt;
      if (sb.mesh.position.x > 260) sb.mesh.position.x = -260;
      if (sb.mesh.position.x < -260) sb.mesh.position.x = 260;
      sb.mesh.position.y = 0.25 + Math.sin(elapsedTime * 1.5 + sb.phase) * 0.28;
      sb.mesh.rotation.z = Math.sin(elapsedTime * 1.2 + sb.phase) * 0.06;
    }

    // 4. Animate drifting clouds
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 360) c.mesh.position.x = -360;
    }

    // 5. Animate floating Sunshine Orbs & handle 15s auto-respawn
    for (let i = 0; i < orbs.length; i++) {
      const orb = orbs[i];
      if (orb.collected) {
        orb.mesh.visible = false;
        if (orb.respawnTimer <= 0) {
          orb.respawnTimer = 15.0;
        }
        orb.respawnTimer -= dt;
        if (orb.respawnTimer <= 0) {
          orb.collected = false;
          orb.respawnTimer = 0;
          orb.mesh.visible = true;
        }
      } else {
        orb.mesh.visible = true;
        const bob = Math.sin(elapsedTime * 2.6 + i * 0.7) * 0.35;
        orb.pos.set(orb.basePos.x, orb.basePos.y + bob, orb.basePos.z);
        orb.mesh.position.copy(orb.pos);
        orb.mesh.rotation.y = elapsedTime * 1.8 + i * 0.5;
        if (orb.mesh.children[1]) {
          orb.mesh.children[1].rotation.x = elapsedTime * 2.2 + i;
        }
      }
    }
  }

  return {
    getTerrainHeight,
    getSurfaceInfo,
    rails,
    wallRides,
    orbs,
    spawnPoint,
    spawnYaw,
    updateWorld,
  };
}
