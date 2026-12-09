// ============================================================
// MATHCRAFT 3D PERFORMANCE & WORLD ENHANCEMENT ENGINE
// - Hardware & Software-WebGL detection + Auto/Bajo/Medio/Alto presets
// - Chunked Face-Culled Voxel Mesher (16x16) with Baked 4-Corner AO
// - Natural per-block biome tinting & recessed animated water
// - Pooled dynamic Torch PointLights (zero shader recompiles)
// - Rich 3D atmosphere: Sun/Moon glow halos, fireflies/pollen motes,
//   Notebook beacons & interactive 3D "Obelisco de la Academia"
// ============================================================

const GFX_STORAGE_KEY = 'mathcraft_gfx_preset_v1';

export const GFX_PRESETS = {
  low: {
    id: 'low',
    label: 'Bajo (Eco)',
    desc: 'Máximo rendimiento para equipos o móviles de bajos recursos.',
    maxDpr: 0.9,
    viewDist: 62,
    fogScale: 0.56,
    maxTorchLights: 1,
    maxParticles: 45,
    motesCount: 0,
    waterAnim: false,
    cloudStride: 2,
    hudInterval: 0.24,
    minimapInterval: 0.34,
    anisotropy: 1,
    rainRatio: 0.35,
    chunkBudgetPerFrame: 2,
    entityDistScale: 0.72,
  },
  medium: {
    id: 'medium',
    label: 'Medio',
    desc: 'Equilibrio fluido entre distancia visual, agua animada y luz.',
    maxDpr: 1.25,
    viewDist: 96,
    fogScale: 0.82,
    maxTorchLights: 2,
    maxParticles: 90,
    motesCount: 70,
    waterAnim: true,
    cloudStride: 1,
    hudInterval: 0.16,
    minimapInterval: 0.22,
    anisotropy: 2,
    rainRatio: 0.65,
    chunkBudgetPerFrame: 3,
    entityDistScale: 0.92,
  },
  high: {
    id: 'high',
    label: 'Alto',
    desc: 'Máxima distancia de visión, luciérnagas, reflejos y luces cálidas.',
    maxDpr: 1.7,
    viewDist: 142,
    fogScale: 1.05,
    maxTorchLights: 4,
    maxParticles: 140,
    motesCount: 150,
    waterAnim: true,
    cloudStride: 1,
    hudInterval: 0.12,
    minimapInterval: 0.16,
    anisotropy: 4,
    rainRatio: 1.0,
    chunkBudgetPerFrame: 5,
    entityDistScale: 1.15,
  },
};

export function detectHardwareProfile() {
  let isSoftwareGl = false;
  let glRenderer = '';
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      glRenderer = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
        : String(gl.getParameter(gl.RENDERER) || '');
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|ANGLE.*WARP/i.test(glRenderer);
    }
  } catch (_) {}

  const cores = Number(navigator.hardwareConcurrency) || 4;
  const mem = Number(navigator.deviceMemory) || 4;
  const isMobile = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

  let recommendedTier = 'high';
  if (isSoftwareGl || cores <= 2 || mem <= 2) {
    recommendedTier = 'low';
  } else if (isMobile || cores <= 4 || mem <= 4) {
    recommendedTier = 'medium';
  }
  return { isSoftwareGl, glRenderer, cores, mem, isMobile, recommendedTier };
}

export function createGfxManager({ THREE, renderer, textures = [], onApply = null }) {
  const hw = detectHardwareProfile();
  let savedMode = 'auto';
  try {
    const v = localStorage.getItem(GFX_STORAGE_KEY);
    if (v === 'auto' || GFX_PRESETS[v]) savedMode = v;
  } catch (_) {}

  let mode = savedMode; // 'auto' | 'low' | 'medium' | 'high'
  let activeTier = mode === 'auto' ? hw.recommendedTier : mode;
  let dynamicDprScale = hw.isSoftwareGl ? 0.78 : 1.0;

  // Rolling FPS tracker for 'auto' adaptation
  let fpsAccum = 0;
  let fpsFrames = 0;
  let lowFpsStreak = 0;
  let highFpsStreak = 0;
  let currentFps = 60;

  function computeEffectiveConfig() {
    const base = GFX_PRESETS[activeTier] || GFX_PRESETS.medium;
    const dprCap = hw.isSoftwareGl
      ? Math.min(0.78, base.maxDpr)
      : Math.max(0.65, base.maxDpr * dynamicDprScale);
    return {
      ...base,
      mode,
      activeTier,
      isSoftwareGl: hw.isSoftwareGl,
      maxDpr: dprCap,
      maxTorchLights: hw.isSoftwareGl ? 0 : base.maxTorchLights,
    };
  }

  let config = computeEffectiveConfig();

  function apply() {
    config = computeEffectiveConfig();
    const dpr = Math.min(window.devicePixelRatio || 1, config.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy
      ? renderer.capabilities.getMaxAnisotropy()
      : 1;
    const targetAniso = Math.min(config.anisotropy, maxAniso);
    for (const tex of textures) {
      if (tex && tex.anisotropy !== targetAniso) {
        tex.anisotropy = targetAniso;
        tex.needsUpdate = true;
      }
    }

    if (typeof onApply === 'function') onApply(config);
    return config;
  }

  function setMode(nextMode) {
    if (nextMode !== 'auto' && !GFX_PRESETS[nextMode]) return config;
    mode = nextMode;
    dynamicDprScale = hw.isSoftwareGl ? 0.78 : 1.0;
    activeTier = mode === 'auto' ? hw.recommendedTier : mode;
    lowFpsStreak = 0;
    highFpsStreak = 0;
    try { localStorage.setItem(GFX_STORAGE_KEY, mode); } catch (_) {}
    return apply();
  }

  function tickFps(dt) {
    if (dt <= 0 || dt > 0.25) return;
    fpsAccum += dt;
    fpsFrames += 1;
    if (fpsAccum >= 1.5) {
      currentFps = fpsFrames / fpsAccum;
      fpsAccum = 0;
      fpsFrames = 0;

      if (mode === 'auto') {
        if (currentFps < 27) {
          lowFpsStreak += 1;
          highFpsStreak = 0;
          if (lowFpsStreak >= 2) {
            lowFpsStreak = 0;
            if (activeTier === 'high') {
              activeTier = 'medium';
              apply();
            } else if (activeTier === 'medium') {
              activeTier = 'low';
              apply();
            } else if (dynamicDprScale > 0.72) {
              dynamicDprScale = Math.max(0.68, dynamicDprScale - 0.12);
              apply();
            }
          }
        } else if (currentFps > 54) {
          highFpsStreak += 1;
          lowFpsStreak = 0;
          if (highFpsStreak >= 4) {
            highFpsStreak = 0;
            if (dynamicDprScale < 1.0 && !hw.isSoftwareGl) {
              dynamicDprScale = Math.min(1.0, dynamicDprScale + 0.12);
              apply();
            } else if (activeTier === 'low' && hw.recommendedTier !== 'low') {
              activeTier = 'medium';
              apply();
            } else if (activeTier === 'medium' && hw.recommendedTier === 'high') {
              activeTier = 'high';
              apply();
            }
          }
        } else {
          lowFpsStreak = 0;
          highFpsStreak = 0;
        }
      }
    }
  }

  apply();

  return {
    hw,
    get config() { return config; },
    get mode() { return mode; },
    get fps() { return currentFps; },
    apply,
    setMode,
    tickFps,
  };
}

// ============================================================
// CHUNKED FACE-CULLED VOXEL MESHER WITH 4-CORNER BAKED AO
// ============================================================

const CHUNK_SIZE = 16;
const AO_CURVE = [0.54, 0.72, 0.87, 1.0];

// 6 faces verified CCW outward normals & upright UVs
const FACES = [
  { // +Y Top
    dir: [0, 1, 0],
    t1: [1, 0, 0],
    t2: [0, 0, 1],
    shade: 1.0,
    corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  },
  { // -Y Bottom
    dir: [0, -1, 0],
    t1: [1, 0, 0],
    t2: [0, 0, 1],
    shade: 0.70,
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  },
  { // +X Right
    dir: [1, 0, 0],
    t1: [0, 1, 0],
    t2: [0, 0, 1],
    shade: 0.88,
    corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  },
  { // -X Left
    dir: [-1, 0, 0],
    t1: [0, 1, 0],
    t2: [0, 0, 1],
    shade: 0.84,
    corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  },
  { // +Z Front
    dir: [0, 0, 1],
    t1: [1, 0, 0],
    t2: [0, 1, 0],
    shade: 0.93,
    corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  },
  { // -Z Back
    dir: [0, 0, -1],
    t1: [1, 0, 0],
    t2: [0, 1, 0],
    shade: 0.89,
    corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
  },
];

const FACE_UVS = [0, 0, 1, 0, 1, 1, 0, 1];

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function createChunkedWorld({
  THREE,
  scene,
  world,
  PACK,
  UNP_X,
  UNP_Y,
  UNP_Z,
  BLOCKS,
  ids,
}) {
  const { B_GRASS, B_DIRT, B_STONE, B_LEAF, B_SAND, B_SNOW, B_GLASS, B_WATER } = ids;

  // Shared materials array with vertexColors enabled for AO + subtle biome variation
  const materials = BLOCKS.map((b, idx) => {
    const isGlass = idx === B_GLASS;
    const isWater = idx === B_WATER;
    const mat = new THREE.MeshLambertMaterial({
      map: b.tex,
      vertexColors: true,
      transparent: isGlass || isWater,
      depthWrite: !(isGlass || isWater),
      opacity: isGlass ? 0.56 : isWater ? 0.72 : 1.0,
    });
    if (isWater) {
      mat.emissive = new THREE.Color(0x092438);
      mat.emissiveIntensity = 0.35;
    }
    return mat;
  });

  const isTransparent = (t) => t === B_GLASS || t === B_WATER;
  const isOpaqueSolid = (x, y, z) => {
    const t = world.get(PACK(x, y, z));
    return t !== undefined && t !== B_GLASS && t !== B_WATER;
  };

  // Chunk storage: chunkKey -> { cx, cz, keys: Set<number>, opaqueMesh, transMesh, dirty, built, centerX, centerZ, sphere }
  const chunks = new Map();
  const dirtyQueue = new Set();
  const rootGroup = new THREE.Group();
  rootGroup.name = 'ChunkedVoxelWorld';
  scene.add(rootGroup);

  const chunkCoord = (v) => Math.floor(v / CHUNK_SIZE);
  const chunkKey = (cx, cz) => `${cx},${cz}`;

  function getOrCreateChunk(cx, cz) {
    const key = chunkKey(cx, cz);
    let ch = chunks.get(key);
    if (!ch) {
      ch = {
        key,
        cx,
        cz,
        centerX: cx * CHUNK_SIZE + CHUNK_SIZE * 0.5,
        centerZ: cz * CHUNK_SIZE + CHUNK_SIZE * 0.5,
        keys: new Set(),
        opaqueMesh: null,
        transMesh: null,
        dirty: true,
        built: false,
        sphere: new THREE.Sphere(
          new THREE.Vector3(cx * CHUNK_SIZE + CHUNK_SIZE * 0.5, 4, cz * CHUNK_SIZE + CHUNK_SIZE * 0.5),
          22
        ),
      };
      chunks.set(key, ch);
    }
    return ch;
  }

  function tintForBlock(t, x, y, z, faceIdx, out) {
    const n = hash3(x, y, z) - 0.5;
    let r = 1, g = 1, b = 1;
    if (t === B_GRASS) {
      // Subtle lush meadow vs warm sunlit variation; slightly cooler/richer on top
      const biomeWave = Math.sin(x * 0.045) * Math.cos(z * 0.045) * 0.06;
      r = 1.0 + n * 0.08 - biomeWave * 0.6;
      g = 1.02 + n * 0.10 + biomeWave;
      b = 0.96 + n * 0.06;
      if (faceIdx >= 2) { r *= 0.95; g *= 0.95; b *= 0.94; }
    } else if (t === B_LEAF) {
      const canopy = Math.sin(x * 0.18 + z * 0.18) * 0.07;
      r = 0.95 + n * 0.14 + canopy;
      g = 1.03 + n * 0.16 + canopy;
      b = 0.92 + n * 0.10;
    } else if (t === B_STONE) {
      const v = 0.97 + n * 0.12;
      r = v; g = v; b = v * 1.02;
    } else if (t === B_DIRT) {
      const v = 0.98 + n * 0.08;
      r = v * 1.02; g = v; b = v * 0.96;
    } else if (t === B_SAND) {
      const v = 1.0 + n * 0.06;
      r = v * 1.02; g = v * 1.01; b = v * 0.96;
    } else if (t === B_SNOW) {
      const v = 0.99 + n * 0.04;
      r = v * 0.98; g = v; b = Math.min(1.04, v * 1.03);
    } else if (t === B_WATER) {
      // Shallow shoreline turquoise vs deeper ocean blue
      const deep = world.get(PACK(x, y - 1, z)) === B_WATER;
      if (deep) { r = 0.80; g = 0.92; b = 1.12; }
      else { r = 0.92; g = 1.08; b = 1.08; }
    }
    out[0] = r; out[1] = g; out[2] = b;
  }

  function buildGeometryFromBuckets(buckets) {
    let totalVerts = 0;
    let totalIndices = 0;
    for (let t = 0; t < buckets.length; t++) {
      const b = buckets[t];
      if (!b || b.pos.length === 0) continue;
      totalVerts += b.pos.length / 3;
      totalIndices += b.idx.length;
    }
    if (totalVerts === 0) return null;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const colors = new Float32Array(totalVerts * 3);
    const indices = totalVerts > 65535
      ? new Uint32Array(totalIndices)
      : new Uint16Array(totalIndices);

    const geo = new THREE.BufferGeometry();
    let vOff = 0;
    let iOff = 0;

    for (let t = 0; t < buckets.length; t++) {
      const b = buckets[t];
      if (!b || b.pos.length === 0) continue;
      const vCount = b.pos.length / 3;
      positions.set(b.pos, vOff * 3);
      normals.set(b.norm, vOff * 3);
      uvs.set(b.uv, vOff * 2);
      colors.set(b.col, vOff * 3);

      const startIdx = iOff;
      for (let k = 0; k < b.idx.length; k++) {
        indices[iOff++] = b.idx[k] + vOff;
      }
      geo.addGroup(startIdx, b.idx.length, t);
      vOff += vCount;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    return geo;
  }

  const _tint = [1, 1, 1];
  const _aoVals = [3, 3, 3, 3];

  function buildChunk(ch) {
    ch.dirty = false;
    ch.built = true;
    dirtyQueue.delete(ch.key);

    // Clear previous meshes cleanly
    if (ch.opaqueMesh) {
      rootGroup.remove(ch.opaqueMesh);
      ch.opaqueMesh.geometry.dispose();
      ch.opaqueMesh = null;
    }
    if (ch.transMesh) {
      rootGroup.remove(ch.transMesh);
      ch.transMesh.geometry.dispose();
      ch.transMesh = null;
    }

    if (ch.keys.size === 0) return;

    const opaqueBuckets = new Array(BLOCKS.length);
    const transBuckets = new Array(BLOCKS.length);
    let minY = 999, maxY = -999;

    const getBucket = (arr, t) => {
      let b = arr[t];
      if (!b) {
        b = { pos: [], norm: [], uv: [], col: [], idx: [] };
        arr[t] = b;
      }
      return b;
    };

    for (const k of ch.keys) {
      const t = world.get(k);
      if (t === undefined) continue;
      const x = UNP_X(k), y = UNP_Y(k), z = UNP_Z(k);
      const trans = isTransparent(t);
      const isWater = t === B_WATER;
      const waterRecessed = isWater && world.get(PACK(x, y + 1, z)) !== B_WATER;

      if (y < minY) minY = y;
      if (y + 1 > maxY) maxY = y + 1;

      for (let f = 0; f < 6; f++) {
        const face = FACES[f];
        const nx = x + face.dir[0];
        const ny = y + face.dir[1];
        const nz = z + face.dir[2];
        const nb = world.get(PACK(nx, ny, nz));

        // Face culling rules:
        // - Opaque blocks hide faces touching another opaque block
        // - Transparent blocks (water/glass) hide faces touching the same type or an opaque solid block
        if (!trans) {
          if (nb !== undefined && !isTransparent(nb)) continue;
        } else {
          if (nb === t) continue;
          if (isWater && nb !== undefined && !isTransparent(nb)) continue;
        }

        const bucket = getBucket(trans ? transBuckets : opaqueBuckets, t);
        const baseVert = bucket.pos.length / 3;
        tintForBlock(t, x, y, z, f, _tint);

        const [dx, dy, dz] = face.dir;
        const [t1x, t1y, t1z] = face.t1;
        const [t2x, t2y, t2z] = face.t2;

        for (let c = 0; c < 4; c++) {
          const corner = face.corners[c];
          const cx = corner[0];
          const cy = corner[1];
          const cz = corner[2];
          const wy = (waterRecessed && cy === 1) ? y + 0.86 : y + cy;

          bucket.pos.push(x + cx, wy, z + cz);
          bucket.norm.push(dx, dy, dz);
          bucket.uv.push(FACE_UVS[c * 2], FACE_UVS[c * 2 + 1]);

          // Compute 4-corner Ambient Occlusion for opaque faces
          let aoIdx = 3;
          if (!trans) {
            const s1 = ((t1x ? cx : t1y ? cy : cz) === 1) ? 1 : -1;
            const s2 = ((t2x ? cx : t2y ? cy : cz) === 1) ? 1 : -1;
            const o1 = isOpaqueSolid(nx + t1x * s1, ny + t1y * s1, nz + t1z * s1) ? 1 : 0;
            const o2 = isOpaqueSolid(nx + t2x * s2, ny + t2y * s2, nz + t2z * s2) ? 1 : 0;
            if (o1 && o2) {
              aoIdx = 0;
            } else {
              const oc = isOpaqueSolid(
                nx + t1x * s1 + t2x * s2,
                ny + t1y * s1 + t2y * s2,
                nz + t1z * s1 + t2z * s2
              ) ? 1 : 0;
              aoIdx = 3 - (o1 + o2 + oc);
            }
          }
          _aoVals[c] = aoIdx;
          const light = face.shade * AO_CURVE[aoIdx];
          bucket.col.push(_tint[0] * light, _tint[1] * light, _tint[2] * light);
        }

        // Flip quad diagonal when needed to avoid AO interpolation artifacts
        if (_aoVals[0] + _aoVals[2] > _aoVals[1] + _aoVals[3]) {
          bucket.idx.push(
            baseVert, baseVert + 1, baseVert + 2,
            baseVert, baseVert + 2, baseVert + 3
          );
        } else {
          bucket.idx.push(
            baseVert + 1, baseVert + 2, baseVert + 3,
            baseVert + 1, baseVert + 3, baseVert
          );
        }
      }
    }

    const midY = minY <= maxY ? (minY + maxY) * 0.5 : 4;
    const halfY = minY <= maxY ? Math.max(8, (maxY - minY) * 0.5 + 2) : 12;
    ch.sphere.center.set(ch.centerX, midY, ch.centerZ);
    ch.sphere.radius = Math.hypot(CHUNK_SIZE * 0.72, halfY);

    const opaqueGeo = buildGeometryFromBuckets(opaqueBuckets);
    if (opaqueGeo) {
      ch.opaqueMesh = new THREE.Mesh(opaqueGeo, materials);
      ch.opaqueMesh.frustumCulled = true;
      rootGroup.add(ch.opaqueMesh);
    }

    const transGeo = buildGeometryFromBuckets(transBuckets);
    if (transGeo) {
      ch.transMesh = new THREE.Mesh(transGeo, materials);
      ch.transMesh.renderOrder = 2;
      ch.transMesh.frustumCulled = true;
      rootGroup.add(ch.transMesh);
    }
  }

  // Full index rebuild (called once after initWorld, meshes spawn chunks immediately & streams the rest)
  function indexWorld(originX = 0, originZ = 0, immediateRadius = 72) {
    for (const ch of chunks.values()) {
      if (ch.opaqueMesh) { rootGroup.remove(ch.opaqueMesh); ch.opaqueMesh.geometry.dispose(); }
      if (ch.transMesh) { rootGroup.remove(ch.transMesh); ch.transMesh.geometry.dispose(); }
    }
    chunks.clear();
    dirtyQueue.clear();

    for (const [k] of world) {
      const x = UNP_X(k), z = UNP_Z(k);
      const ch = getOrCreateChunk(chunkCoord(x), chunkCoord(z));
      ch.keys.add(k);
    }

    const immR2 = immediateRadius * immediateRadius;
    for (const ch of chunks.values()) {
      const dx = ch.centerX - originX;
      const dz = ch.centerZ - originZ;
      if (dx * dx + dz * dz <= immR2) {
        buildChunk(ch);
      } else {
        ch.dirty = true;
        ch.built = false;
      }
    }
  }

  function markChunkDirty(cx, cz) {
    const ch = chunks.get(chunkKey(cx, cz));
    if (ch) {
      ch.dirty = true;
      dirtyQueue.add(ch.key);
    }
  }

  // Called whenever a single block is placed or broken at (x, y, z)
  function onBlockChanged(x, y, z) {
    const cx = chunkCoord(x), cz = chunkCoord(z);
    const ch = getOrCreateChunk(cx, cz);
    const k = PACK(x, y, z);
    if (world.has(k)) ch.keys.add(k);
    else ch.keys.delete(k);

    // Immediately mark this chunk + adjacent neighbor chunks (for border culling & AO)
    ch.dirty = true;
    dirtyQueue.add(ch.key);
    const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    if (lx === 0) markChunkDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) markChunkDirty(cx + 1, cz);
    if (lz === 0) markChunkDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) markChunkDirty(cx, cz + 1);
    // Corner AO check
    if (lx === 0 && lz === 0) markChunkDirty(cx - 1, cz - 1);
    if (lx === 0 && lz === CHUNK_SIZE - 1) markChunkDirty(cx - 1, cz + 1);
    if (lx === CHUNK_SIZE - 1 && lz === 0) markChunkDirty(cx + 1, cz - 1);
    if (lx === CHUNK_SIZE - 1 && lz === CHUNK_SIZE - 1) markChunkDirty(cx + 1, cz + 1);
  }

  // Rebuilds immediately dirty chunks (from mining/placing) and streams unbuilt chunks inside viewDist
  function update(playerX, playerZ, viewDist, frustum, budget = 3) {
    // 1. Always rebuild player-edited chunks immediately (typically 1-2 chunks, <1ms)
    if (dirtyQueue.size > 0) {
      let edited = 0;
      for (const key of Array.from(dirtyQueue)) {
        const ch = chunks.get(key);
        if (ch && ch.dirty) {
          buildChunk(ch);
          edited++;
          if (edited >= 6) break;
        } else {
          dirtyQueue.delete(key);
        }
      }
    }

    // 2. Distance + frustum visibility culling & lazy streaming of nearby unbuilt chunks
    const maxR = viewDist + CHUNK_SIZE * 0.85;
    const maxR2 = maxR * maxR;
    let builtThisFrame = 0;
    let nearestUnbuilt = null;
    let nearestD2 = Infinity;

    for (const ch of chunks.values()) {
      const dx = ch.centerX - playerX;
      const dz = ch.centerZ - playerZ;
      const d2 = dx * dx + dz * dz;
      const inRange = d2 <= maxR2;

      if (!inRange) {
        if (ch.opaqueMesh) ch.opaqueMesh.visible = false;
        if (ch.transMesh) ch.transMesh.visible = false;
        continue;
      }

      if (!ch.built || ch.dirty) {
        if (builtThisFrame < budget && d2 < 45 * 45) {
          buildChunk(ch);
          builtThisFrame++;
        } else if (d2 < nearestD2) {
          nearestD2 = d2;
          nearestUnbuilt = ch;
        }
      }

      const inFrustum = d2 < 24 * 24 || !frustum || frustum.intersectsSphere(ch.sphere);
      if (ch.opaqueMesh) ch.opaqueMesh.visible = inFrustum;
      if (ch.transMesh) ch.transMesh.visible = inFrustum;
    }

    if (nearestUnbuilt && builtThisFrame < budget) {
      buildChunk(nearestUnbuilt);
    }
  }

  return {
    materials,
    chunks,
    indexWorld,
    onBlockChanged,
    update,
  };
}

// ============================================================
// POOLED TORCH POINT LIGHTS (ZERO SHADER RECOMPILES)
// ============================================================

export function createTorchLightPool({ THREE, scene, maxPool = 4 }) {
  const pool = [];
  for (let i = 0; i < maxPool; i++) {
    const light = new THREE.PointLight(0xffa43c, 0, 15, 1.45);
    light.position.set(0, -999, 0);
    scene.add(light);
    pool.push(light);
  }

  // Shared warm radial glow texture for distant torch sprites
  const glowTex = makeRadialGlowTex(THREE, [
    [0.0, 'rgba(255,245,190,0.95)'],
    [0.32, 'rgba(255,170,60,0.55)'],
    [0.7, 'rgba(255,100,20,0.16)'],
    [1.0, 'rgba(255,80,0,0.0)'],
  ]);

  const nearest = [];
  let accum = 0;

  function update(dt, torches, playerPos, maxActive) {
    const activeCount = Math.max(0, Math.min(pool.length, maxActive));
    const now = performance.now() * 0.006;

    // Gentle sprite pulse on nearby torches + collect closest torches for PointLights
    accum += dt;
    if (accum >= 0.08) {
      accum = 0;
      nearest.length = 0;
      if (activeCount > 0 && torches.length > 0) {
        const maxD2 = 30 * 30;
        for (let i = 0; i < torches.length; i++) {
          const t = torches[i];
          const dx = t.x + 0.5 - playerPos.x;
          const dz = t.z + 0.5 - playerPos.z;
          const dy = t.y - playerPos.y;
          const d2 = dx * dx + dz * dz + dy * dy * 0.5;
          if (d2 < maxD2) nearest.push({ t, d2 });
        }
        nearest.sort((a, b) => a.d2 - b.d2);
      }
    }

    for (let i = 0; i < pool.length; i++) {
      const light = pool[i];
      if (i < activeCount && i < nearest.length) {
        const t = nearest[i].t;
        light.position.set(t.x + 0.5, t.y + 0.65, t.z + 0.5);
        light.intensity = 1.9 + Math.sin(now + t.x * 2.3 + t.z * 1.7) * 0.25;
      } else {
        light.intensity = 0;
      }
    }
  }

  return { glowTex, update };
}

// ============================================================
// 3D ATMOSPHERE, WATER SHIMMER, FIREFLIES & ACADEMY OBELISK
// ============================================================

export function makeRadialGlowTex(THREE, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createWorldEnhancements({
  THREE,
  scene,
  skyGroup,
  sunMesh,
  moonMesh,
  waterTex,
  topSolid,
}) {
  // 1. Sun & Moon atmospheric additive glow halos
  const sunGlowTex = makeRadialGlowTex(THREE, [
    [0.0, 'rgba(255,250,210,0.95)'],
    [0.25, 'rgba(255,215,120,0.55)'],
    [0.65, 'rgba(255,150,60,0.16)'],
    [1.0, 'rgba(255,120,30,0.0)'],
  ]);
  const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sunGlowTex,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  }));
  sunHalo.scale.set(66, 66, 1);
  sunMesh.add(sunHalo);

  const moonGlowTex = makeRadialGlowTex(THREE, [
    [0.0, 'rgba(220,238,255,0.75)'],
    [0.35, 'rgba(140,185,255,0.28)'],
    [1.0, 'rgba(80,120,220,0.0)'],
  ]);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: moonGlowTex,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  }));
  moonHalo.scale.set(42, 42, 1);
  moonMesh.add(moonHalo);

  // 2. Ambient Floating Motes / Fireflies around the player
  const MAX_MOTES = 150;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(MAX_MOTES * 3);
  const moteSeed = new Float32Array(MAX_MOTES * 3);
  for (let i = 0; i < MAX_MOTES; i++) {
    motePos[i * 3 + 0] = (Math.random() - 0.5) * 34;
    motePos[i * 3 + 1] = Math.random() * 7 + 0.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    moteSeed[i * 3 + 0] = Math.random() * Math.PI * 2;
    moteSeed[i * 3 + 1] = 0.6 + Math.random() * 1.1;
    moteSeed[i * 3 + 2] = 0.3 + Math.random() * 0.7;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteTex = makeRadialGlowTex(THREE, [
    [0.0, 'rgba(255,255,255,1.0)'],
    [0.4, 'rgba(220,255,170,0.65)'],
    [1.0, 'rgba(180,255,120,0.0)'],
  ]);
  const moteMat = new THREE.PointsMaterial({
    map: moteTex,
    color: 0xffe97a,
    size: 0.42,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motePoints = new THREE.Points(moteGeo, moteMat);
  motePoints.frustumCulled = false;
  scene.add(motePoints);

  // 3. Interactive 3D Landmark: "Obelisco de la Academia" near Spawn
  const obeliskPos = new THREE.Vector3(7.5, 2, 7.5);
  const obeliskGroup = new THREE.Group();
  let obeliskCrystal = null;
  let obeliskRing1 = null;
  let obeliskRing2 = null;
  let obeliskBeam = null;

  function buildAcademyObelisk() {
    const bx = 7, bz = 7;
    const gy = typeof topSolid === 'function' ? Math.max(0, topSolid(bx, bz)) : 0;
    obeliskPos.set(bx + 0.5, gy + 1, bz + 0.5);
    obeliskGroup.position.copy(obeliskPos);

    const addPart = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      obeliskGroup.add(m);
      return m;
    };

    const matStone = new THREE.MeshLambertMaterial({ color: 0x263248 });
    const matTrim = new THREE.MeshLambertMaterial({ color: 0x38bdf8, emissive: 0x0c4a6e, emissiveIntensity: 0.7 });
    const matGold = new THREE.MeshLambertMaterial({ color: 0xfacc15, emissive: 0x854d0e, emissiveIntensity: 0.6 });
    const matCrystal = new THREE.MeshLambertMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.9 });

    // Stepped plaza pedestal
    addPart(new THREE.BoxGeometry(2.6, 0.35, 2.6), matStone, 0, 0.175, 0);
    addPart(new THREE.BoxGeometry(1.9, 0.35, 1.9), matStone, 0, 0.52, 0);
    addPart(new THREE.BoxGeometry(2.0, 0.08, 2.0), matTrim, 0, 0.70, 0);

    // Central carved pillar with corner ribs
    addPart(new THREE.BoxGeometry(0.92, 2.3, 0.92), matStone, 0, 1.88, 0);
    addPart(new THREE.BoxGeometry(1.04, 0.14, 1.04), matGold, 0, 1.35, 0);
    addPart(new THREE.BoxGeometry(1.04, 0.14, 1.04), matGold, 0, 2.45, 0);
    addPart(new THREE.BoxGeometry(1.18, 0.24, 1.18), matStone, 0, 3.08, 0);

    // Floating rotating Math Crystal + dual gyroscopic rings
    obeliskCrystal = addPart(new THREE.OctahedronGeometry(0.56, 0), matCrystal, 0, 4.15, 0);
    obeliskRing1 = addPart(new THREE.TorusGeometry(0.92, 0.06, 8, 24), matTrim, 0, 4.15, 0);
    obeliskRing2 = addPart(new THREE.TorusGeometry(1.16, 0.045, 8, 24), matGold, 0, 4.15, 0);
    obeliskRing2.rotation.x = Math.PI * 0.35;

    // Soft translucent beacon column visible from afar so player always finds Spawn/Academia
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    obeliskBeam = addPart(new THREE.CylinderGeometry(0.18, 0.42, 42, 8, 1, true), beamMat, 0, 24, 0);

    // Floating holographic emblem above crystal
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 256;
    labelCanvas.height = 64;
    const lctx = labelCanvas.getContext('2d');
    lctx.fillStyle = 'rgba(10, 22, 38, 0.85)';
    lctx.fillRect(6, 8, 244, 48);
    lctx.strokeStyle = '#38bdf8';
    lctx.lineWidth = 3;
    lctx.strokeRect(6, 8, 244, 48);
    lctx.fillStyle = '#86efac';
    lctx.font = 'bold 24px monospace';
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    lctx.fillText('🧭 ACADEMIA [E]', 128, 33);
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false }));
    labelSprite.scale.set(2.8, 0.7, 1);
    labelSprite.position.set(0, 5.45, 0);
    obeliskGroup.add(labelSprite);

    scene.add(obeliskGroup);
  }

  // 4. Shared Notebook Aura Ring geometry/material (attaches to 3D notebooks)
  const nbRingGeo = new THREE.RingGeometry(0.32, 0.46, 16);
  nbRingGeo.rotateX(-Math.PI / 2);
  const nbRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe14d,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  function attachNotebookAura(nbMesh) {
    const ring = new THREE.Mesh(nbRingGeo, nbRingMat);
    ring.position.y = -0.38;
    nbMesh.add(ring);
    return ring;
  }

  let animT = 0;
  const _dayMoteCol = new THREE.Color(0xfff5c0);
  const _nightMoteCol = new THREE.Color(0x86efac);

  function update(dt, playerPos, nightF, gfxConfig) {
    animT += dt;

    // Animated water shimmer (zero-cost UV scroll)
    if (waterTex && gfxConfig.waterAnim) {
      waterTex.offset.x = (animT * 0.045) % 1;
      waterTex.offset.y = Math.sin(animT * 0.7) * 0.04;
    }

    // Academy Obelisk animation
    if (obeliskCrystal) {
      obeliskCrystal.rotation.y += dt * 1.4;
      obeliskCrystal.position.y = 4.15 + Math.sin(animT * 2.4) * 0.18;
      obeliskRing1.rotation.x = animT * 0.9;
      obeliskRing1.rotation.y = animT * 1.1;
      obeliskRing2.rotation.z = -animT * 0.85;
      obeliskRing2.rotation.y = animT * 0.7;
      if (obeliskBeam) {
        obeliskBeam.material.opacity = 0.11 + nightF * 0.14 + Math.sin(animT * 2.0) * 0.03;
      }
    }

    // Notebook aura gentle pulse
    nbRingMat.opacity = 0.45 + nightF * 0.25 + Math.sin(animT * 3.5) * 0.14;

    // Ambient Fireflies / Pollen Motes
    const targetMotes = Math.min(MAX_MOTES, gfxConfig.motesCount || 0);
    motePoints.visible = targetMotes > 0;
    if (targetMotes > 0) {
      moteGeo.setDrawRange(0, targetMotes);
      motePoints.position.set(playerPos.x, Math.max(0, playerPos.y - 1.0), playerPos.z);
      moteMat.color.copy(_dayMoteCol).lerp(_nightMoteCol, nightF);
      moteMat.opacity = 0.35 + nightF * 0.55;
      moteMat.size = 0.32 + nightF * 0.22;

      const arr = moteGeo.attributes.position.array;
      for (let i = 0; i < targetMotes; i++) {
        const i3 = i * 3;
        const ph = moteSeed[i3];
        const spd = moteSeed[i3 + 1];
        const amp = moteSeed[i3 + 2];
        arr[i3 + 0] += Math.cos(animT * spd + ph) * dt * 0.55;
        arr[i3 + 1] += Math.sin(animT * spd * 1.3 + ph) * dt * 0.35 * amp;
        arr[i3 + 2] += Math.sin(animT * spd * 0.9 + ph) * dt * 0.55;
        if (arr[i3 + 0] > 17) arr[i3 + 0] -= 34;
        else if (arr[i3 + 0] < -17) arr[i3 + 0] += 34;
        if (arr[i3 + 2] > 17) arr[i3 + 2] -= 34;
        else if (arr[i3 + 2] < -17) arr[i3 + 2] += 34;
        if (arr[i3 + 1] > 8.5) arr[i3 + 1] = 0.8;
        else if (arr[i3 + 1] < 0.4) arr[i3 + 1] = 7.5;
      }
      moteGeo.attributes.position.needsUpdate = true;
    }
  }

  function isNearObelisk(playerPos, radius = 4.2) {
    const dx = playerPos.x - obeliskPos.x;
    const dz = playerPos.z - obeliskPos.z;
    return (dx * dx + dz * dz) <= radius * radius && Math.abs(playerPos.y - obeliskPos.y) < 4.5;
  }

  return {
    obeliskPos,
    buildAcademyObelisk,
    attachNotebookAura,
    isNearObelisk,
    update,
  };
}
