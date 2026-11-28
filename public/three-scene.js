// 3D: hero scene, product viewer, and card thumbnails. Loaded as a module; if it fails, the shop still works with SVG images.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const { PRODUCTS, money } = window.SHOP;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Phones/tablets and low-core machines get a lighter scene: fewer needles, hairs and flakes,
// no shadows or antialiasing, and a lower pixel ratio that adapts further if frames run slow.
const LOW = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4;
const DETAIL = LOW ? 0.35 : 1;
const MAX_DPR = LOW ? 1.25 : 2;
const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const LIGHT_COLORS = ['#ff4040', '#ffc94d', '#46e07a', '#5cb3ff', '#ff7ad9'];

// Seeded random so each product looks the same on every visit.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

const GLOW = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

// ---------- Shared builders ----------
const tmp = { m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), d: new THREE.Vector3(), c: new THREE.Color() };

function needleMesh(count) {
  const geo = new THREE.ConeGeometry(0.02, 0.17, 4, 1, true); // open-ended: the base is never seen, half the triangles
  geo.translate(0, 0.085, 0); // pivot at the needle base
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.78 }), count);
  mesh.castShadow = true;
  return mesh;
}
function placeNeedle(mesh, i, pos, dir, scale, depth, rnd) {
  tmp.q.setFromUnitVectors(UP, dir);
  tmp.s.set(scale, scale * (0.8 + 0.5 * depth), scale);
  mesh.setMatrixAt(i, tmp.m.compose(pos, tmp.q, tmp.s));
  mesh.setColorAt(i, tmp.c.setHSL(0.35 + 0.04 * (rnd() - 0.5), 0.55 + 0.25 * rnd(), 0.025 + 0.07 * depth * rnd() + 0.015));
}
function snowClumps(points, rnd) {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#f6f9ff', roughness: 0.92 }), points.length);
  points.forEach((p, i) => {
    const s = 0.022 + 0.03 * rnd();
    tmp.q.setFromAxisAngle(UP, rnd() * TAU);
    mesh.setMatrixAt(i, tmp.m.compose(p, tmp.q, tmp.s.set(s, s * 0.45, s)));
  });
  mesh.castShadow = true;
  return mesh;
}
const shiny = (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
function bulb(group, lights, pos, i, order, size = 0.028) {
  const color = LIGHT_COLORS[i % LIGHT_COLORS.length];
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8), mat);
  b.position.copy(pos);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  glow.scale.setScalar(size * 10);
  glow.position.copy(pos);
  group.add(b, glow);
  lights.push({ mat, glow, phase: i * 1.7, order });
}

// ---------- Tree ----------
// Built like a real fir: whorls of drooping branches with side twigs, each covered in short needles
// that are darker near the trunk and lighter at the fresh tips.
function makeTree(m, rnd, detail = DETAIL) {
  const g = new THREE.Group();
  const lights = [];
  const H = 1.7, Y0 = 0.67, R = 0.62;
  const V = THREE.Vector3;
  const reach = (yN) => R * (1 - yN) + 0.05; // branch length at a height (yN: 0 bottom → 1 top)
  const droopAt = (yN) => -0.45 + 0.35 * yN; // lower branches hang more

  const potMat = new THREE.MeshPhysicalMaterial({ color: m.pot || '#a8102a', roughness: 0.42, clearcoat: 0.35 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.23, 0.38, 40), potMat);
  pot.position.y = 0.19;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.028, 12, 48), potMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.38;
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.29, 32), new THREE.MeshStandardMaterial({ color: '#3b2717', roughness: 1 }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.37;
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3020', roughness: 0.95 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.06, H + 0.25, 10), bark);
  trunk.position.y = 0.37 + (H + 0.25) / 2;
  // dark core so gaps between branches read as dense foliage, not background
  const core = new THREE.Mesh(new THREE.ConeGeometry(R * 0.5, H * 0.9, 24), new THREE.MeshStandardMaterial({ color: '#12301b', roughness: 1 }));
  core.position.y = Y0 + H * 0.46;
  for (const o of [pot, rim, trunk]) o.castShadow = true;
  g.add(pot, rim, soil, trunk, core);

  const needleGeo = new THREE.ConeGeometry(0.0065, 0.08, 3, 1, true); // open-ended: base never seen
  needleGeo.translate(0, 0.04, 0); // pivot at the needle base
  const MAX = Math.round(64000 * detail);
  const needles = new THREE.InstancedMesh(needleGeo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), MAX);
  needles.castShadow = true;
  let n = 0;
  const axis = new V(), side = new V(), up2 = new V(), base = new V(), radial = new V();
  // Walk a stem from → to, sprouting needles that splay out and curl a little upward (bottle-brush).
  const sprout = (from, to, shade) => {
    axis.subVectors(to, from);
    const len = axis.length();
    axis.normalize();
    side.crossVectors(axis, UP);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    up2.crossVectors(side, axis);
    const steps = Math.max(2, Math.round(len / 0.018));
    for (let s = 0; s <= steps && n < MAX; s++) {
      const f = s / steps;
      base.copy(from).addScaledVector(axis, len * f);
      for (let k = 0; k < (detail < 1 ? 1 : 3) && n < MAX; k++) {
        const ang = rnd() * TAU;
        radial.copy(side).multiplyScalar(Math.cos(ang)).addScaledVector(up2, Math.sin(ang));
        tmp.d.copy(axis).multiplyScalar(0.5).addScaledVector(radial, 0.9).addScaledVector(UP, 0.1).normalize();
        tmp.q.setFromUnitVectors(UP, tmp.d);
        const sc = (0.75 + 0.5 * rnd()) * (1 - 0.35 * f);
        needles.setMatrixAt(n, tmp.m.compose(base, tmp.q, tmp.s.set(sc, sc, sc)));
        const tip = Math.min(1, shade + f * 0.45);
        needles.setColorAt(n, tmp.c.setHSL(0.37 + 0.035 * (rnd() - 0.5), 0.4 + 0.18 * rnd(), 0.045 + 0.1 * tip + 0.035 * rnd()));
        n++;
      }
    }
  };

  const branches = [];
  const at = (br, t, out) => out.copy(br.start).addScaledVector(br.h, br.len * t).addScaledVector(UP, br.len * (br.droop * t + 0.3 * t * t)); // tip lifts
  const WHORLS = detail < 1 ? 13 : 18;
  for (let w = 0; w < WHORLS; w++) {
    const yN = (w + 0.6 * rnd()) / WHORLS;
    const count = Math.round(11 - yN * 6);
    const twist = rnd() * TAU;
    for (let k = 0; k < count; k++) {
      const a = twist + (k / count) * TAU + (rnd() - 0.5) * 0.4;
      const br = { a, yN, start: new V(0, Y0 + 0.04 + yN * (H - 0.1), 0), h: new V(Math.cos(a), 0, Math.sin(a)), len: reach(yN) * (0.85 + 0.25 * rnd()), droop: droopAt(yN) + 0.25 * (rnd() - 0.5) };
      branches.push(br);
      sprout(at(br, 0.12, new V()), at(br, 1, new V()), 0.15);
      for (let t = 0.2; t < 0.92; t += 0.13) {
        const from = at(br, t, new V());
        for (const sgn of [-1, 1]) {
          const dir = br.h.clone().applyAxisAngle(UP, sgn * (0.8 + 0.3 * rnd()));
          dir.y = br.droop * 0.6 - 0.05; // twigs hang so the tiers overlap
          sprout(from, from.clone().addScaledVector(dir.normalize(), br.len * (0.42 * (1 - t) + 0.06)), t * 0.6);
        }
      }
    }
  }
  sprout(new V(0, Y0 + H - 0.14, 0), new V(0, Y0 + H + 0.02, 0), 0.6); // top leader
  needles.count = n;

  // branch wood, mostly hidden but visible through gaps up close
  const wood = new THREE.InstancedMesh((() => { const c = new THREE.CylinderGeometry(0.004, 0.011, 1, 5); c.translate(0, 0.5, 0); return c; })(), bark, branches.length);
  branches.forEach((br, i) => {
    const tip = at(br, 0.9, new V());
    tmp.d.subVectors(tip, br.start);
    const l = tmp.d.length();
    tmp.q.setFromUnitVectors(UP, tmp.d.normalize());
    wood.setMatrixAt(i, tmp.m.compose(br.start, tmp.q, tmp.s.set(1, l, 1)));
  });
  g.add(needles, wood);

  // snow lies along the top of branches, stretched in the branch direction
  const snow = [];
  if (m.snow) for (const br of branches) for (let t = 0.2; t < 0.95; t += 0.16) if (rnd() < m.snow * 1.5) snow.push({ p: at(br, t, new V()).add(new V(0, 0.026, 0)), a: br.a, s: br.len * (0.08 + 0.06 * rnd()) });
  // `drift`: extra snow the scroll story reveals clump by clump (mesh.count grows with progress)
  let drift = null;
  if (m.drift) {
    const pts = [];
    for (const br of branches) for (let t = 0.15; t < 0.95; t += 0.1) if (rnd() < m.drift) pts.push({ p: at(br, t, new V()).add(new V(0, 0.03, 0)), a: br.a, s: br.len * (0.07 + 0.07 * rnd()) });
    pts.sort(() => rnd() - 0.5);
    drift = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#f3f7fc', roughness: 0.95 }), pts.length);
    pts.forEach(({ p, a, s }, i) => {
      tmp.q.setFromAxisAngle(UP, -a);
      drift.setMatrixAt(i, tmp.m.compose(p, tmp.q, tmp.s.set(s, 0.02, s * 0.5)));
    });
    drift.castShadow = true;
    drift.userData.max = pts.length;
    drift.count = 0;
    g.add(drift);
  }
  if (snow.length) {
    const sm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#f3f7fc', roughness: 0.95 }), snow.length);
    snow.forEach(({ p, a, s }, i) => {
      tmp.q.setFromAxisAngle(UP, -a); // long axis along the branch
      sm.setMatrixAt(i, tmp.m.compose(p, tmp.q, tmp.s.set(s, 0.016, s * 0.45)));
    });
    sm.castShadow = true;
    g.add(sm);
  }

  // ornaments hang just under branch tips, each with a little metal cap
  const colors = m.colors || ['#c8102e', '#ffd166'];
  const capMat = new THREE.MeshStandardMaterial({ color: '#d9b45a', metalness: 1, roughness: 0.3 });
  const balls = [];
  const picks = branches.filter((br) => br.yN < 0.85).sort(() => rnd() - 0.5).slice(0, 16);
  picks.forEach((br, i) => {
    const r = 0.034 + 0.016 * rnd();
    const orn = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), shiny(colors[i % colors.length]));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.012, 10), capMat);
    cap.position.y = r;
    ball.castShadow = true;
    orn.add(ball, cap);
    orn.position.copy(at(br, 0.78 + 0.12 * rnd(), new V())).add(new V(0, -r - 0.02, 0));
    g.add(orn);
    balls.push(orn);
  });

  let star = null;
  if (m.lights !== false) {
    const L = 60;
    for (let i = 0; i < L; i++) {
      const t = i / L;
      const yN = t * 0.94;
      const len = reach(yN) * 0.8;
      const a = t * TAU * 6;
      tmp.p.set(Math.cos(a) * len, Y0 + 0.04 + yN * (H - 0.1) + len * (droopAt(yN) * 0.8 + 0.19), Math.sin(a) * len);
      bulb(g, lights, tmp.p, i, t, 0.022);
    }
  }

  if (m.star) {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.055 : 0.13;
      const a = (i / 10) * TAU + Math.PI / 2;
      shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
    geo.center();
    const mat = new THREE.MeshStandardMaterial({ color: '#ffcc4d', metalness: 1, roughness: 0.25, emissive: '#ffb000', emissiveIntensity: 0 });
    star = new THREE.Mesh(geo, mat);
    star.position.y = Y0 + H + 0.08;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#ffd25e', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    glow.scale.setScalar(0.7);
    glow.position.copy(star.position);
    g.add(star, glow);
    star.userData.glow = glow;
    lights.push({ mat, glow, phase: 0, order: 1, star: true });
  }

  g.userData = { lights, balls, star, drift, ground: true };
  return g;
}

// ---------- Wreath ----------
function makeWreath(m, rnd, detail = DETAIL) {
  const g = new THREE.Group();
  const lights = [];
  const RR = 0.62, TR = 0.17;
  g.add(new THREE.Mesh(new THREE.TorusGeometry(RR, TR * 0.72, 16, 64), new THREE.MeshStandardMaterial({ color: '#0d2614', roughness: 1 })));

  const N = Math.round(3400 * Math.max(detail, 0.5));
  const needles = needleMesh(N);
  const snow = [];
  const n = new THREE.Vector3(), t = new THREE.Vector3();
  let i = 0;
  while (i < N) {
    const u = rnd() * TAU, v = (rnd() * 2 - 1) * Math.PI;
    if (Math.sin(v) < -0.4 && rnd() < 0.85) continue; // the back faces the door
    n.set(Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v));
    t.set(-Math.sin(u), Math.cos(u), 0); // needles sweep around the ring, like a real wreath
    const depth = 0.5 + 0.5 * rnd();
    tmp.p.set(RR * Math.cos(u), RR * Math.sin(u), 0).addScaledVector(n, TR * depth);
    tmp.d.copy(n).multiplyScalar(0.6).addScaledVector(t, 0.85).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.5)).normalize();
    placeNeedle(needles, i++, tmp.p, tmp.d, 0.65 + 0.6 * rnd(), depth, rnd);
    if (depth > 0.85 && n.y > 0.25 && n.z > -0.2 && rnd() < m.snow) snow.push(tmp.p.clone().add(new THREE.Vector3(0, 0.03, 0)));
  }
  g.add(needles, snowClumps(snow, rnd));

  const onFront = (u, lift = 0.95) => new THREE.Vector3(RR * Math.cos(u), RR * Math.sin(u), 0).add(new THREE.Vector3(0.45 * Math.cos(u), 0.45 * Math.sin(u), 1).normalize().multiplyScalar(TR * lift));
  const berryMat = shiny('#c8102e');
  for (let k = 0; k < (m.berries ?? 8); k++) {
    const c = onFront(-Math.PI / 2 + 0.6 + (k / 8) * (TAU - 1.2) + 0.2 * rnd());
    for (let j = 0; j < 3; j++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.027, 16, 12), berryMat);
      b.position.copy(c).add(new THREE.Vector3(Math.cos(j * 2.1) * 0.035, Math.sin(j * 2.1) * 0.035, 0.01));
      b.castShadow = true;
      g.add(b);
    }
  }
  const coneMat = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.85, flatShading: true });
  for (let k = 0; k < (m.cones ?? 4); k++) {
    const u = -Math.PI / 2 + 1 + (k / (m.cones ?? 4)) * (TAU - 2) + 0.3;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 9, 4), coneMat);
    cone.position.copy(onFront(u, 1.05));
    cone.rotation.set(Math.PI / 2 - 0.4, 0, u + 0.6);
    g.add(cone);
  }
  if (m.colors) m.colors.forEach((col, k) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 16), shiny(col));
    ball.position.copy(onFront(0.3 + k * 1.3, 1.05));
    g.add(ball);
  });
  if (m.lights) for (let k = 0; k < 22; k++) bulb(g, lights, onFront((k / 22) * TAU, 1.08), k, k / 22, 0.022);

  // bow
  const bowMat = new THREE.MeshPhysicalMaterial({ color: m.bow || '#b3122b', roughness: 0.38, sheen: 1, sheenColor: '#ff7a8c', sheenRoughness: 0.45 });
  const bow = new THREE.Group();
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.034, 12, 32), bowMat);
    loop.scale.set(1.3, 0.75, 0.6);
    loop.position.x = side * 0.12;
    loop.rotation.z = side * 0.35;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.012), bowMat);
    tail.position.set(side * 0.07, -0.19, -0.01);
    tail.rotation.z = side * 0.3;
    bow.add(loop, tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), bowMat);
  knot.scale.set(1, 0.9, 0.7);
  bow.add(knot);
  if (m.bell) {
    const pts = [[0, 0.1], [0.03, 0.1], [0.04, 0.07], [0.05, 0.02], [0.075, -0.04], [0.088, -0.065], [0, -0.065]].map(([x, y]) => new THREE.Vector2(x, y));
    const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), new THREE.MeshStandardMaterial({ color: '#e8b64a', metalness: 1, roughness: 0.22, side: THREE.DoubleSide }));
    bell.position.set(0, -0.14, 0.04);
    bow.add(bell);
  }
  bow.position.set(0, -RR - 0.04, TR * 1.3); // in front of the needle tips
  bow.traverse((o) => (o.castShadow = true));
  g.add(bow);

  g.userData = { lights, ground: false };
  return g;
}

function buildModel(p, detail) {
  const rnd = seeded(hash(p.id));
  return p.model.type === 'wreath' ? makeWreath(p.model, rnd, detail) : makeTree(p.model, rnd, detail);
}

function loadGlb(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, (gltf) => {
    const o = gltf.scene;
    const box = new THREE.Box3().setFromObject(o);
    o.scale.setScalar(2.4 / box.getSize(new THREE.Vector3()).y);
    box.setFromObject(o);
    const c = box.getCenter(new THREE.Vector3());
    o.position.set(-c.x, -box.min.y, -c.z);
    o.traverse((n) => { if (n.isMesh) n.castShadow = true; });
    const g = new THREE.Group().add(o);
    g.userData = { lights: [], ground: true };
    resolve(g);
  }, undefined, reject));
}

function dispose(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    [].concat(o.material || []).forEach((m) => m.dispose());
  });
}

// Lights cascade on from the bottom, then twinkle. Reduced motion: on at once, slow gentle pulse.
// `reveal` (0..1) says how far up the string is lit; by default it follows time since load.
function updateLights(model, t, reveal = (t - 0.3) / 1.6) {
  for (const l of model.userData.lights) {
    const on = reduced || reveal > l.order;
    const b = reduced ? 0.85 + 0.15 * Math.sin(t * 0.8 + l.phase)
      : l.star ? 0.8 + 0.2 * Math.sin(t * 2) : 0.5 + 0.5 * Math.max(0, Math.sin(t * 2.4 + l.phase));
    l.mat.emissiveIntensity = on ? (l.star ? 0.8 : 3) * b : 0;
    l.glow.material.opacity = on ? 0.85 * b : 0;
  }
}

// ---------- Renderer + stage ----------
function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: !LOW, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio, MAX_DPR));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = !LOW;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}
function makeStage(renderer) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  scene.add(new THREE.HemisphereLight('#fff6e8', '#1b3a26', 0.5));
  const key = new THREE.DirectionalLight('#fff1dc', 2);
  key.position.set(3, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 });
  key.shadow.bias = -0.0005;
  const rim = new THREE.DirectionalLight('#a9c8ff', 1.1);
  rim.position.set(-4, 2, -3);
  scene.add(key, rim);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.22 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  return { scene, ground };
}
function frame(camera, model, controls) {
  const box = new THREE.Box3().setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const dist = (radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 0.82;
  camera.position.set(c.x, c.y + radius * 0.25, c.z + dist);
  camera.near = dist / 50;
  camera.far = dist * 10;
  camera.updateProjectionMatrix();
  camera.lookAt(c);
  if (controls) {
    controls.target.copy(c);
    controls.minDistance = dist * 0.45;
    controls.maxDistance = dist * 1.6;
    controls.update();
  }
}
function fitOnResize(renderer, camera, el) {
  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = el;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }).observe(el);
}

// ---------- Reindeer ----------
// Body, neck and head are lofted from elliptical rings and then covered in instanced hair strands,
// so the coat reads as fur rather than a smooth sculpted surface. Faces +X, hooves at y=0.
const lerp = THREE.MathUtils.lerp;
const ringPoint = (r, v, out) => out.copy(r.c).addScaledVector(r.N, Math.cos(v) * r.ry).addScaledVector(r.B, Math.sin(v) * r.rz);

// stations: [[x, y, ry, rz]] along the part; v=0 is the top of each ring, v=π the underside.
function loft(stations, coat, rnd, segs = 28) {
  const V = THREE.Vector3;
  const rings = stations.map(([x, y, ry, rz]) => ({ c: new V(x, y, 0), ry, rz }));
  rings.forEach((r, i) => {
    r.T = new V().subVectors(rings[Math.min(rings.length - 1, i + 1)].c, rings[Math.max(0, i - 1)].c).normalize();
    r.N = new V(0, 1, 0).addScaledVector(r.T, -r.T.y).normalize();
    r.B = new V().crossVectors(r.T, r.N);
  });
  const pos = [], col = [], idx = [], p = new V();
  rings.forEach((r, i) => {
    for (let j = 0; j <= segs; j++) {
      const v = (j / segs) * TAU;
      pos.push(...ringPoint(r, v, p).toArray());
      col.push(...coat(i / (rings.length - 1), v, rnd).multiplyScalar(0.75).toArray()); // under-fur, a shade darker
    }
  });
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segs; j++) {
    const a0 = i * (segs + 1) + j, b0 = a0 + segs + 1;
    idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const skin = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  skin.castShadow = true;

  // area-weighted random point on the surface, with its outward normal and the part's direction
  const cum = [];
  let total = 0;
  for (let i = 0; i < rings.length - 1; i++) {
    total += rings[i].c.distanceTo(rings[i + 1].c) * (rings[i].ry + rings[i].rz + rings[i + 1].ry + rings[i + 1].rz);
    cum.push(total);
  }
  const sample = () => {
    const x = rnd() * total;
    const i = Math.max(0, cum.findIndex((c) => c >= x));
    const f = rnd(), v = rnd() * TAU, a = rings[i], b = rings[i + 1];
    const r = { c: a.c.clone().lerp(b.c, f), ry: lerp(a.ry, b.ry, f), rz: lerp(a.rz, b.rz, f), N: a.N.clone().lerp(b.N, f).normalize(), B: a.B.clone().lerp(b.B, f).normalize() };
    const T = a.T.clone().lerp(b.T, f).normalize();
    const n = new V().addScaledVector(r.N, Math.cos(v) / r.ry).addScaledVector(r.B, Math.sin(v) / r.rz).normalize();
    return { p: ringPoint(r, v, new V()), n, T, v, s: (i + f) / (rings.length - 1) };
  };
  return { skin, sample };
}

// Hair strands lie back along the part (toward the rump) and droop a little; length and colour come from the region.
function fur(part, count, coat, hair, rnd) {
  const geo = new THREE.ConeGeometry(0.0042, 1, 3, 1, true); // open-ended hair strand
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 1 }), count);
  const jit = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const { p, n, T, v, s } = part.sample();
    const len = hair(s, v) * (0.7 + 0.6 * rnd());
    jit.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.35);
    tmp.d.copy(n).multiplyScalar(0.45).addScaledVector(T, -0.85).add(jit);
    tmp.d.y -= len > 0.06 ? 0.9 : 0.15; // long mane hair hangs
    tmp.q.setFromUnitVectors(UP, tmp.d.normalize());
    mesh.setMatrixAt(i, tmp.m.compose(p, tmp.q, tmp.s.set(1, len, 1)));
    mesh.setColorAt(i, coat(s, v, rnd));
  }
  mesh.castShadow = true;
  return mesh;
}

// Tapered tube: thick at the antler base, fine at the tip.
function taperTube(points, r0, r1, mat) {
  const curve = new THREE.CatmullRomCurve3(points);
  const N = 16, R = 6;
  const geo = new THREE.TubeGeometry(curve, N, 1, R);
  const pos = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    curve.getPointAt(i / N, c);
    const r = lerp(r0, r1, i / N);
    for (let j = 0; j <= R; j++) {
      const k = i * (R + 1) + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

function makeReindeer() {
  const rnd = seeded(7);
  const C = (h, s, l) => new THREE.Color().setHSL(h, s, Math.min(1, Math.max(0, l + (rnd() - 0.5) * 0.06)));
  const deer = new THREE.Group();
  const body = new THREE.Group(); // bobs and rocks while galloping
  deer.add(body);

  // dark back, brown flanks, pale belly, white rump
  const bodyCoat = (s, v) => Math.cos(v) < -0.45 ? C(0.09, 0.15, 0.6) : s < 0.12 && Math.cos(v) < 0.5 ? C(0.1, 0.08, 0.8) : Math.cos(v) > 0.5 ? C(0.065, 0.42, 0.11) : C(0.07, 0.38, 0.19);
  const torso = loft([[-0.45, 0.66, 0.02, 0.02], [-0.43, 0.67, 0.1, 0.09], [-0.36, 0.67, 0.14, 0.12], [-0.24, 0.65, 0.15, 0.135], [-0.1, 0.64, 0.155, 0.14], [0.04, 0.66, 0.165, 0.14], [0.18, 0.69, 0.17, 0.135], [0.3, 0.68, 0.15, 0.12], [0.38, 0.66, 0.11, 0.09], [0.41, 0.66, 0.02, 0.02]], bodyCoat, rnd);
  body.add(torso.skin, fur(torso, Math.round(12000 * DETAIL), bodyCoat, (s, v) => (s < 0.1 ? 0.04 : 0.022), rnd));

  // pale neck with a long cream mane hanging underneath
  const neckCoat = (s, v) => (Math.cos(v) < 0.1 ? C(0.1, 0.12, 0.74) : C(0.075, 0.24, 0.36));
  const neck = loft([[0.24, 0.7, 0.12, 0.1], [0.33, 0.8, 0.1, 0.085], [0.41, 0.9, 0.085, 0.072], [0.47, 0.98, 0.072, 0.062], [0.5, 1.01, 0.02, 0.02]], neckCoat, rnd);
  body.add(neck.skin, fur(neck, Math.round(3500 * DETAIL), neckCoat, (s, v) => (Math.cos(v) < 0 ? 0.085 * (1 - s * 0.5) : 0.035), rnd));

  const head = new THREE.Group();
  head.position.set(0.47, 1.0, 0);
  const headCoat = (s) => (s > 0.75 ? C(0.07, 0.18, 0.32) : C(0.07, 0.3, 0.23));
  const skull = loft([[-0.03, 0.03, 0.02, 0.02], [-0.01, 0.03, 0.068, 0.064], [0.05, 0.02, 0.074, 0.07], [0.12, -0.01, 0.06, 0.055], [0.18, -0.05, 0.045, 0.042], [0.22, -0.07, 0.035, 0.033], [0.235, -0.075, 0.01, 0.01]], headCoat, rnd);
  head.add(skull.skin, fur(skull, Math.round(1500 * DETAIL), headCoat, () => 0.013, rnd));
  const dark = new THREE.MeshPhysicalMaterial({ color: '#141010', roughness: 0.35, clearcoat: 0.6 });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), dark);
  nose.position.set(0.228, -0.068, 0);
  nose.scale.set(0.7, 0.8, 1);
  head.add(nose);
  const velvet = new THREE.MeshStandardMaterial({ color: '#5e4634', roughness: 1 });
  const P = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), dark);
    eye.position.set(0.075, 0.035, 0.058 * side);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshStandardMaterial({ color: '#5b3d26', roughness: 1 }));
    ear.scale.set(0.022, 0.06, 0.012);
    ear.position.set(-0.01, 0.07, 0.07 * side);
    ear.rotation.x = 0.9 * side;
    head.add(eye, ear);
    // antler: main beam sweeps back, up, then forward; tines taper to points. Only the left has a brow tine, like real reindeer.
    const k = side < 0 ? 1 : 0.94;
    const beam = [P(0, 0, 0), P(-0.05, 0.1 * k, 0.04), P(-0.12, 0.22 * k, 0.08), P(-0.12, 0.34 * k, 0.1), P(-0.06, 0.44 * k, 0.1), P(0.02, 0.5 * k, 0.08)].map((q) => q.setZ(q.z * side));
    const antler = new THREE.Group();
    antler.add(taperTube(beam, 0.016, 0.005, velvet));
    const tines = [[beam[2], P(0, 0.3 * k, 0.12 * side), P(0.04, 0.36 * k, 0.11 * side)], [beam[4], P(-0.12, 0.53 * k, 0.13 * side)], [beam[4], P(0, 0.52 * k, 0.04 * side), P(0.06, 0.57 * k, 0.03 * side)]];
    if (side < 0) tines.push([beam[1], P(0.03, 0.13, 0.04 * side), P(0.1, 0.14, 0.02 * side)]);
    for (const pts of tines) antler.add(taperTube(pts.map((q) => q.clone()), 0.009, 0.003, velvet));
    antler.position.set(0, 0.06, 0.035 * side);
    head.add(antler);
  }
  body.add(head);

  // legs: brown upper, dark lower, a white band above split hooves
  const legBrown = new THREE.MeshStandardMaterial({ color: '#4b3221', roughness: 1 });
  const legDark = new THREE.MeshStandardMaterial({ color: '#2e2017', roughness: 1 });
  const sock = new THREE.MeshStandardMaterial({ color: '#e7dfd2', roughness: 1 });
  const hoof = new THREE.MeshStandardMaterial({ color: '#16110d', roughness: 0.55 });
  const cyl = (rt, rb, h, mat, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 10), mat); m.position.y = y; m.castShadow = true; return m; };
  const legs = [];
  for (const [x, y, z, offset, hind] of [[0.24, 0.6, 0.075, 0, false], [0.24, 0.6, -0.075, 0.25, false], [-0.3, 0.62, 0.075, 0.55, true], [-0.3, 0.62, -0.075, 0.75, true]]) {
    const hip = new THREE.Group();
    hip.position.set(x, y, z);
    hip.add(cyl(0.064, 0.036, 0.3, legBrown, -0.15));
    const knee = new THREE.Group();
    knee.position.y = -0.3;
    knee.add(cyl(0.03, 0.023, 0.24, legDark, -0.12), cyl(0.026, 0.026, 0.045, sock, -0.215));
    for (const sz of [-1, 1]) { // cloven hoof
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.04, 8, 1, false, 0, Math.PI), hoof);
      h.position.set(0.004, -0.26, 0.004 * sz);
      h.rotation.y = sz > 0 ? 0 : Math.PI;
      h.castShadow = true;
      knee.add(h);
    }
    hip.add(knee);
    body.add(hip);
    legs.push({ hip, knee, offset: offset * TAU, hind });
  }
  deer.userData = { body, head, legs };
  return deer;
}

// Rotary gallop: legs swing in sequence, knees tuck on the forward swing, body rocks, head nods.
// `amount` blends between standing (0) and full stride (1).
function gallop(deer, phase, amount) {
  const { body, head, legs } = deer.userData;
  for (const { hip, knee, offset, hind } of legs) {
    const ph = phase + offset;
    hip.rotation.z = amount * 0.65 * Math.sin(ph);
    knee.rotation.z = amount * (hind ? 0.9 : -0.9) * Math.max(0, Math.sin(ph + 1.3));
  }
  body.position.y = amount * 0.05 * Math.abs(Math.sin(phase));
  body.rotation.z = amount * 0.08 * Math.sin(phase);
  head.rotation.z = amount * 0.1 * Math.sin(phase + 0.8);
}

function makeGift(s, box, ribbon) {
  const gift = new THREE.Group();
  gift.add(new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.85, s), new THREE.MeshPhysicalMaterial({ color: box, roughness: 0.45, clearcoat: 0.4 })));
  const rib = new THREE.MeshStandardMaterial({ color: ribbon, metalness: 0.4, roughness: 0.3 });
  gift.add(new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, s * 0.87, s * 0.16), rib), new THREE.Mesh(new THREE.BoxGeometry(s * 0.16, s * 0.87, s * 1.02), rib));
  gift.traverse((o) => (o.castShadow = true));
  return gift;
}

// Red wooden sled on curled gold runners, loaded with presents. Faces +X like the reindeer.
function makeSled() {
  const sled = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: '#a3122a', roughness: 0.4, clearcoat: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d9b45a', metalness: 1, roughness: 0.3 });
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; return m; };
  for (const side of [-1, 1]) {
    const z = 0.17 * side;
    const runner = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.45, 0.02], [0.25, 0.02], [0.42, 0.07], [0.47, 0.18], [0.4, 0.25], [0.34, 0.2]].map(([x, y]) => new THREE.Vector3(x, y, z))), 32, 0.013, 8), gold);
    runner.castShadow = true;
    sled.add(runner);
    for (const x of [-0.3, 0.12]) sled.add(box(0.025, 0.12, 0.025, gold, x, 0.08, z));
  }
  sled.add(box(0.72, 0.16, 0.38, paint, -0.05, 0.2, 0), box(0.07, 0.3, 0.38, paint, -0.38, 0.33, 0), box(0.74, 0.02, 0.4, gold, -0.05, 0.285, 0));
  for (const [s, c, r, x, y, z] of [[0.2, '#1f6b3a', '#c8102e', -0.18, 0.37, 0.06], [0.16, '#f4f1ea', '#c8102e', 0.08, 0.35, -0.08], [0.13, '#ffcc4d', '#b3122b', -0.08, 0.53, 0.02]]) {
    const gift = makeGift(s, c, r);
    gift.position.set(x, y, z);
    gift.rotation.y = x * 3;
    sled.add(gift);
  }
  return sled;
}

// ---------- Hero: scroll to decorate the tree ----------
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const backOut = (x) => (x <= 0 ? 0 : 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2); // small overshoot as ornaments pop on

function hero() {
  const story = document.getElementById('story');
  const chapters = [...story.querySelectorAll('.chapter')];
  const cue = story.querySelector('.scroll-cue');
  const canvas = document.getElementById('heroCanvas');
  const renderer = makeRenderer(canvas);
  const { scene, ground } = makeStage(renderer);
  ground.visible = false;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const world = new THREE.Group();
  const tree = makeTree({ star: true, snow: 0.12, drift: 0.55, colors: ['#c8102e', '#ffd166', '#e9eef5'], pot: '#f4efe6' }, seeded(42));
  tree.scale.setScalar(1.15);
  world.add(tree);
  const { balls, star, drift } = tree.userData;
  const starY = star.position.y;

  // Snowy ground that fades out at its edge, so it melts into the page background.
  const fade = document.createElement('canvas');
  fade.width = fade.height = 128;
  const fx = fade.getContext('2d');
  const fg = fx.createRadialGradient(64, 64, 10, 64, 64, 64);
  fg.addColorStop(0, '#fff');
  fg.addColorStop(0.55, '#fff');
  fg.addColorStop(1, '#000');
  fx.fillStyle = fg;
  fx.fillRect(0, 0, 128, 128);
  const snowGround = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshStandardMaterial({ color: '#f4f7fb', roughness: 1, transparent: true, alphaMap: new THREE.CanvasTexture(fade), depthWrite: false }));
  snowGround.rotation.x = -Math.PI / 2;
  snowGround.receiveShadow = true;
  world.add(snowGround);

  for (const [x, z, s, box, ribbon] of [[0.85, 0.5, 0.38, '#b3122b', '#ffcc4d'], [-0.8, 0.55, 0.32, '#1f6b3a', '#c8102e'], [-0.2, 0.95, 0.24, '#f4f1ea', '#c8102e']]) {
    const gift = makeGift(s, box, ribbon);
    gift.position.set(x, s * 0.425, z);
    gift.rotation.y = x;
    world.add(gift);
  }
  // A reindeer gallops around the tree, but only while the visitor scrolls.
  const deer = makeReindeer();
  deer.scale.setScalar(1.1);
  world.add(deer);
  const RUN_R = 1.95, STRIDE = 0.85;
  let lastAng = null, gait = 0, moving = 0;
  // ...pulling a sled of presents a little way behind it on the same circle
  const sled = makeSled();
  world.add(sled);
  const SLED_GAP = 0.95 / RUN_R; // radians behind the reindeer
  const reinMat = new THREE.MeshStandardMaterial({ color: '#7a1020', roughness: 0.6 });
  const reins = [-1, 1].map((side) => {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 5), reinMat);
    r.userData = { from: new THREE.Vector3(0.28, 0.66, 0.09 * side), to: new THREE.Vector3(0.44, 0.24, 0.15 * side) };
    world.add(r);
    return r;
  });
  const ra = new THREE.Vector3(), rb = new THREE.Vector3();

  // Snow drifts that pile up on the ground as the story scrolls
  const driftRnd = seeded(11);
  const mounds = Array.from({ length: 12 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 10, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#f4f7fb', roughness: 1 }));
    const a = driftRnd() * TAU, r = 0.75 + driftRnd() * 2.6;
    m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    m.userData.size = [0.25 + driftRnd() * 0.35, 0.05 + driftRnd() * 0.09];
    m.receiveShadow = true;
    world.add(m);
    return m;
  });

  // A door wreath hangs from a little wooden post beside the tree, facing where the camera is mid-story.
  const AZ_MID = -0.5 + 0.5 * TAU * 0.55;
  const toCam = new THREE.Vector3(Math.sin(AZ_MID), 0, Math.cos(AZ_MID)), right = new THREE.Vector3(Math.cos(AZ_MID), 0, -Math.sin(AZ_MID));
  const post = new THREE.Group();
  post.position.copy(right.multiplyScalar(-0.95).addScaledVector(toCam, 0.5)); // left of the tree on screen, clear of later camera angles
  post.rotation.y = AZ_MID;
  const timber = new THREE.MeshStandardMaterial({ color: '#5a3a24', roughness: 0.9 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.9, 10), timber);
  pole.position.set(-0.32, 0.95, -0.05);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.06), timber);
  arm.position.set(-0.1, 1.82, -0.05);
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.008), new THREE.MeshStandardMaterial({ color: '#b3122b', roughness: 0.4 }));
  ribbon.position.set(0, 1.7, 0);
  for (const o of [pole, arm, ribbon]) o.castShadow = true;
  const wreath = makeWreath({ snow: 0.15, bell: true, berries: 10, cones: 3, lights: true }, seeded(5));
  const wreathHolder = new THREE.Group();
  wreathHolder.position.y = 1.31;
  wreath.position.y = 0;
  wreath.scale.setScalar(0.42);
  wreathHolder.add(wreath);
  post.add(pole, arm, ribbon, wreathHolder);
  world.add(post);
  scene.add(world);

  const FLAKES = Math.round(900 * DETAIL);
  const pos = new Float32Array(FLAKES * 3), speed = new Float32Array(FLAKES);
  for (let i = 0; i < FLAKES; i++) {
    pos.set([(Math.random() - 0.5) * 12, Math.random() * 6, (Math.random() - 0.5) * 12], i * 3);
    speed[i] = 0.2 + Math.random() * 0.35;
  }
  const flakeGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(flakeGeo, new THREE.PointsMaterial({ size: 0.05, map: GLOW, transparent: true, depthWrite: false, color: '#ffffff' })));

  // Wide screens: tree sits right of the text. Tall screens: tree sits below it.
  new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    portrait = w < h;
    if (w > h * 1.1) camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    else camera.setViewOffset(w, h, 0, -h * 0.14, w, h);
  }).observe(canvas);

  let portrait = false;
  const scrolly = !reduced;
  if (scrolly) document.documentElement.classList.add('scrolly');
  const progress = () => {
    const r = story.getBoundingClientRect();
    return THREE.MathUtils.clamp(-r.top / (r.height - innerHeight), 0, 1);
  };
  let p = scrolly ? progress() : 1;

  // Text chapters cross-fade as the story scrolls; the sky turns to night when the lights come on.
  const layout = () => {
    const n = chapters.length - 1;
    chapters.forEach((c, i) => {
      const d = p * n - i;
      const o = THREE.MathUtils.clamp(1 - Math.abs(d) * 1.8, 0, 1);
      c.style.opacity = o;
      c.style.transform = `translateY(${(-d * 60).toFixed(1)}px)`;
      c.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    });
    story.style.setProperty('--night', smooth(0.5, 0.62, p).toFixed(3)); // quick, so red and night never mix into brown for long
    if (cue) cue.style.opacity = Math.max(0, 1 - p * 12);
  };
  if (scrolly) layout();

  const clock = new THREE.Clock();
  let slow = 1 / 60, frames = 0;
  const tick = () => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (scrolly) {
      const target = progress();
      if (Math.abs(target - p) > 1e-4) {
        p += (target - p) * Math.min(1, dt * 7); // ease toward the scroll position so wheel steps glide
        layout();
      }
      for (let i = 0; i < FLAKES; i++) {
        let y = pos[i * 3 + 1] - speed[i] * dt;
        if (y < 0) y += 6;
        pos[i * 3 + 1] = y;
        pos[i * 3] += Math.sin(t + i) * dt * 0.08;
      }
      flakeGeo.attributes.position.needsUpdate = true;
    }
    // Story beats: .1–.35 ornaments pop on · .36–.48 the wreath swings in · .55–.75 lights climb the tree
    // · .76–.88 the star drops in · then pull back. Snow piles up the whole way.
    balls.forEach((b, i) => b.scale.setScalar(backOut(smooth(0.1 + i * 0.01, 0.2 + i * 0.01, p))));
    const w = smooth(0.36, 0.48, p);
    wreathHolder.scale.setScalar(backOut(w));
    wreathHolder.rotation.y = (1 - w) * TAU;
    wreathHolder.rotation.z = scrolly ? Math.sin(t * 1.3) * 0.04 * w : 0; // sways on its ribbon
    ribbon.visible = w > 0.02;
    updateLights(wreath, t, (p - 0.55) / 0.2);
    star.position.y = starY + (1 - smooth(0.76, 0.88, p)) * 1.6;
    star.userData.glow.position.y = star.position.y;
    star.visible = star.userData.glow.visible = p > 0.74; // hidden until it starts to drop
    star.rotation.y = (1 - smooth(0.76, 0.88, p)) * TAU;
    updateLights(tree, t, (p - 0.55) / 0.2);
    const snowfall = smooth(0.03, 0.95, p);
    drift.count = Math.floor(drift.userData.max * snowfall);
    for (const m of mounds) {
      const [r, h] = m.userData.size, k = 0.15 + 0.85 * snowfall;
      m.scale.set(r * k, h * k, r * k);
      m.position.y = -0.45 * h * k; // half-buried so the drift's edge melts into the ground
    }

    const ang = 1.5 - p * TAU * 1.6; // starts in front of the tree, then laps it against the camera's orbit
    deer.position.set(Math.cos(ang) * RUN_R, 0, Math.sin(ang) * RUN_R);
    deer.rotation.y = Math.PI / 2 - ang; // face along the path
    const step = lastAng === null ? 0 : Math.abs(ang - lastAng);
    lastAng = ang;
    gait += (step * RUN_R / STRIDE) * TAU; // legs advance with distance run, so they stop when scrolling stops
    moving += ((step > 1e-4 ? 1 : 0) - moving) * Math.min(1, dt * 6);
    gallop(deer, gait, moving);
    const sa = ang + SLED_GAP;
    sled.position.set(Math.cos(sa) * RUN_R, 0, Math.sin(sa) * RUN_R);
    sled.rotation.y = Math.PI / 2 - sa;
    sled.rotation.z = moving * 0.03 * Math.sin(gait * 0.5); // rocks over the snow
    deer.updateMatrixWorld();
    sled.updateMatrixWorld();
    for (const r of reins) {
      deer.localToWorld(ra.copy(r.userData.from));
      sled.localToWorld(rb.copy(r.userData.to));
      r.position.copy(ra).add(rb).multiplyScalar(0.5);
      r.scale.y = ra.distanceTo(rb);
      r.quaternion.setFromUnitVectors(UP, rb.sub(ra).normalize());
    }

    const az = -0.5 + p * TAU * 0.55 + (scrolly ? t * 0.03 : 0);
    const dist = (THREE.MathUtils.lerp(8.2, 5.6, smooth(0, 0.5, p)) + smooth(0.88, 1, p) * 1.6) * (portrait ? 1.55 : 1);
    const lift = smooth(0.74, 0.88, p) - smooth(0.88, 1, p);
    camera.position.set(Math.sin(az) * dist, THREE.MathUtils.lerp(2.5, 1.7, smooth(0, 0.5, p)) + lift * 0.5, Math.cos(az) * dist);
    camera.lookAt(0, 1.35 + lift * 0.4, 0);
    renderer.render(scene, camera);
    // Adaptive resolution: if frames average slower than ~40fps, step the pixel ratio down (never back up).
    slow = slow * 0.95 + dt * 0.05;
    if (++frames % 60 === 0 && slow > 0.025 && renderer.getPixelRatio() > 0.75) renderer.setPixelRatio(Math.max(0.75, renderer.getPixelRatio() - 0.25));
  };
  // Only animate while the story is on screen and no dialog covers it.
  let visible = true;
  const sync = () => renderer.setAnimationLoop(visible && !document.querySelector('dialog[open]') ? tick : null);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }).observe(canvas);
  const mo = new MutationObserver(sync);
  document.querySelectorAll('dialog').forEach((d) => mo.observe(d, { attributes: true, attributeFilter: ['open'] }));
}

// ---------- Card thumbnails rendered from the 3D models ----------
async function thumbnails() {
  const todo = PRODUCTS.filter((p) => !p.images?.length && !p.img && p.model); // products with photos keep them
  if (!todo.length) return;
  const canvas = document.createElement('canvas');
  const renderer = makeRenderer(canvas);
  renderer.setPixelRatio(1);
  renderer.setSize(520, 520, false);
  const { scene, ground } = makeStage(renderer);
  const camera = new THREE.PerspectiveCamera(28, 1);
  for (const p of todo) {
    const model = buildModel(p, 0.35); // card thumbnails are small, so a light model looks the same
    updateLights(model, 99);
    ground.visible = model.userData.ground;
    scene.add(model);
    frame(camera, model);
    renderer.render(scene, camera);
    p.img = canvas.toDataURL('image/webp', 0.9);
    document.querySelectorAll(`img[data-thumb="${p.id}"]`).forEach((img) => (img.src = p.img));
    scene.remove(model);
    dispose(model);
    await new Promise((r) => setTimeout(r)); // let the page breathe between renders
  }
  renderer.dispose();
  renderer.forceContextLoss();
  document.dispatchEvent(new Event('thumbs')); // cart re-renders with the new images
}

// ---------- Product viewer ----------
let viewer;
function makeViewer() {
  const canvas = document.getElementById('vCanvas');
  const renderer = makeRenderer(canvas);
  const { scene, ground } = makeStage(renderer);
  const camera = new THREE.PerspectiveCamera(32, 1);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, enablePan: false, autoRotate: !reduced, autoRotateSpeed: 1.4 });
  controls.addEventListener('start', () => (controls.autoRotate = false));
  fitOnResize(renderer, camera, canvas.parentElement);
  const clock = new THREE.Clock();
  const v = {
    model: null,
    show(model) {
      if (v.model) { scene.remove(v.model); dispose(v.model); }
      v.model = model;
      ground.visible = model.userData.ground;
      scene.add(model);
      frame(camera, model, controls);
    },
    start() { clock.start(); controls.autoRotate = !reduced; renderer.setAnimationLoop(() => { controls.update(); updateLights(v.model, clock.getElapsedTime()); renderer.render(scene, camera); }); },
    stop() { renderer.setAnimationLoop(null); },
  };
  return v;
}

function openViewer(id, src) {
  const p = PRODUCTS.find((x) => x.id === id);
  const dlg = document.getElementById('viewer');
  document.getElementById('vName').textContent = p.name;
  document.getElementById('vDesc').textContent = p.desc;
  document.getElementById('vPrice').textContent = money(p.price);
  document.getElementById('vAdd').dataset.add = p.id;
  dlg.showModal();
  viewer ||= makeViewer();
  viewer.show(buildModel(p));
  if (p.glb) loadGlb(p.glb).then((m) => dlg.open && viewer.show(m)).catch(() => {}); // keep the drawn model if the scan fails to load
  viewer.start();
  // Grow the dialog out of the card it was opened from.
  if (!reduced && src) {
    const a = src.getBoundingClientRect(), b = dlg.getBoundingClientRect();
    dlg.animate([
      { transform: `translate(${a.left + a.width / 2 - (b.left + b.width / 2)}px, ${a.top + a.height / 2 - (b.top + b.height / 2)}px) scale(${a.width / b.width})`, opacity: 0.4 },
      { transform: 'none', opacity: 1 },
    ], { duration: 480, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }
}

try {
  hero();
  document.documentElement.classList.add('has-3d');
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) openViewer(b.dataset.view, b.closest('.card')?.querySelector('img'));
  });
  document.getElementById('viewer').addEventListener('close', () => viewer?.stop());
  window.SHOP.ready.then(() => (window.requestIdleCallback || setTimeout)(thumbnails)); // after the product list loads
} catch (err) {
  console.warn('3D unavailable, using images', err);
}
