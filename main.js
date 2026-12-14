import * as THREE from './assets/three.module.js';
import { GLTFLoader } from './assets/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from './assets/BufferGeometryUtils.js';
import * as SkeletonUtils from './assets/SkeletonUtils.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
let _s = 20261214;
const rnd = () => { _s |= 0; _s = _s + 0x6D2B79F5 | 0; let t = Math.imul(_s ^ _s >>> 15, 1 | _s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();
const pick = a => a[Math.floor(rnd() * a.length)];
const FX = { jets: [], wheel: null, carousel: null };
const BLD = [];
const TEST = location.hash.startsWith('#test');
const MOBILE = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;

/* ---------------- renderer ---------------- */
const canvas = $('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance', preserveDrawingBuffer: TEST }); }
catch (e) { $('ltxt').textContent = 'Браузер не дал включить 3D-графику (WebGL). Откройте игру в Chrome, Edge или Safari с включённым аппаратным ускорением.'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.25 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb4c3d2, MOBILE ? 90 : 140, MOBILE ? 380 : 700);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, MOBILE ? 600 : 2500);
const onResize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', onResize); addEventListener('orientationchange', () => setTimeout(onResize, 300));

/* sky + light */
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(52), THREE.MathUtils.degToRad(215));
function skyMat() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: sunDir } },
    vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
    fragmentShader: `varying vec3 vD;uniform vec3 sun;void main(){vec3 d=normalize(vD);float h=max(d.y,0.);
      vec3 zen=vec3(.20,.42,.78),hor=vec3(.72,.80,.88),gr=vec3(.42,.45,.44);
      vec3 c=mix(hor,zen,pow(h,.45));c=d.y<0.?mix(hor,gr,min(1.,-d.y*6.)):c;
      float s=max(dot(d,normalize(sun)),0.);c+=vec3(1.,.85,.6)*(pow(s,800.)*6.+pow(s,12.)*.25);
      float cl=sin(d.x*9.+d.z*3.)*sin(d.z*11.-d.x*2.)*.5+.5;cl=smoothstep(.55,.9,cl)*smoothstep(.05,.3,h)*(1.-smoothstep(.5,.9,h));c=mix(c,vec3(.95,.96,.98),cl*.55);
      gl_FragColor=vec4(c,1.);}`
  });
}
const sky = new THREE.Mesh(new THREE.SphereGeometry(MOBILE ? 500 : 2000, 32, 16), skyMat()); sky.frustumCulled = false; scene.add(sky);
{
  const pm = new THREE.PMREMGenerator(renderer);
  const ss = new THREE.Scene(); ss.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat()));
  scene.environment = pm.fromScene(ss).texture; scene.environmentIntensity = 0.6;
}
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x5a5444, 0.75));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
const sc = sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

/* ---------------- canvas textures ---------------- */
const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
function ctex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t;
}
function noise(g, w, h, base, amp, mono = true) {
  const id = g.createImageData(w, h), d = id.data;
  for (let i = 0; i < w * h; i++) { const n = (Math.random() - .5) * amp; d[i * 4] = base[0] + (mono ? n : (Math.random() - .5) * amp); d[i * 4 + 1] = base[1] + n; d[i * 4 + 2] = base[2] + (mono ? n : (Math.random() - .5) * amp); d[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0);
}
function blobs(g, w, h, n, col, rmin, rmax, a) {
  g.globalAlpha = a; g.fillStyle = col;
  for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rr(rmin, rmax), rr(rmin, rmax), Math.random() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}
const T = {};
T.grass = ctex(512, 512, (g, w, h) => {
  noise(g, w, h, [72, 98, 44], 34, false); blobs(g, w, h, 70, '#2f4a1c', 10, 40, .18); blobs(g, w, h, 60, '#8aa04a', 8, 30, .12);
  g.lineWidth = 1; for (let i = 0; i < 5000; i++) { const x = Math.random() * w, y = Math.random() * h; g.strokeStyle = Math.random() < .5 ? '#3a5a22' : '#7f9a48'; g.globalAlpha = .5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(-2, 2), y - rr(3, 7)); g.stroke(); } g.globalAlpha = 1;
});
T.asphalt = ctex(512, 512, (g, w, h) => { const _f = 1;
  noise(g, w, h, [62, 64, 67], 30); blobs(g, w, h, 40, '#2c2d30', 10, 50, .15); blobs(g, w, h, 30, '#6d6e70', 6, 30, .08);
  for (let i = 0; i < 1500; i++) { g.fillStyle = Math.random() < .5 ? "#77787a" : "#232426"; g.fillRect(Math.random() * w, Math.random() * h, 1.2, 1.2); }
  g.strokeStyle = '#1f2022'; g.lineWidth = 1.2; g.globalAlpha = .6;
  for (let k = 0; k < 6; k++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 12; j++) { x += rr(-14, 14); y += rr(-14, 14); g.lineTo(x, y); } g.stroke(); } g.globalAlpha = 1;
});
function paving(base, joint, tw, th, var_) {
  return ctex(512, 512, (g, w, h) => {
    g.fillStyle = joint; g.fillRect(0, 0, w, h);
    const rows = h / th;
    for (let r = 0; r < rows; r++) for (let c = -1; c < w / tw + 1; c++) {
      const x = c * tw + (r % 2 ? tw / 2 : 0), y = r * th; const v = rr(-var_, var_);
      g.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`; g.fillRect(x + 2, y + 2, tw - 4, th - 4);
    }
    const id = g.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(id, 0, 0);
    blobs(g, w, h, 25, '#000', 10, 40, .05);
  });
}
T.pave = paving([168, 162, 152], '#6f6a62', 64, 32, 14);
T.walk = paving([150, 112, 98], '#5a4840', 64, 32, 12);
T.gravel = ctex(512, 512, (g, w, h) => { noise(g, w, h, [176, 160, 128], 40); for (let i = 0; i < 6000; i++) { g.fillStyle = pick(['#8c7b5c', '#d6c6a2', '#6e624c', '#c2b08a']); g.beginPath(); g.arc(Math.random() * w, Math.random() * h, rr(.6, 2), 0, 7); g.fill(); } });
T.bark = ctex(128, 256, (g, w, h) => { noise(g, w, h, [78, 64, 52], 30); g.strokeStyle = '#2e241c'; for (let i = 0; i < 60; i++) { g.lineWidth = rr(1, 3); g.globalAlpha = .6; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rr(-8, 8), h / 3, x + rr(-8, 8), h * 2 / 3, x + rr(-6, 6), h); g.stroke(); } g.globalAlpha = 1; });
T.leaf = ctex(256, 256, (g, w, h) => { noise(g, w, h, [200, 200, 200], 40); for (let i = 0; i < 1800; i++) { const v = rr(90, 255) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.globalAlpha = .7; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rr(2, 5), rr(1, 2.5), Math.random() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; });
T.leafN = ctex(256, 256, (g, w, h) => { g.fillStyle = '#8080ff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1600; i++) { g.fillStyle = `rgb(${rr(60, 196) | 0},${rr(60, 196) | 0},255)`; g.globalAlpha = .8; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rr(2, 5), rr(1, 2.5), Math.random() * 3, 0, 7); g.fill(); } }, false);
T.concrete = ctex(256, 256, (g, w, h) => { noise(g, w, h, [176, 172, 164], 26); blobs(g, w, h, 30, '#6a665e', 6, 30, .08); });
T.water = ctex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#3d6f86'); gr.addColorStop(1, '#2a5468'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = '#a8d4e6'; g.globalAlpha = .35; for (let i = 0; i < 90; i++) { g.lineWidth = rr(.5, 2); const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.ellipse(x, y, rr(6, 22), rr(2, 5), 0, 0, 7); g.stroke(); } });

/* building facades */
function facadeTex(o) {
  const F = o.floors, fh = 112, W = 512, top = 48, H = F * fh + top;
  return ctex(W, H, (g) => {
    noise(g, W, H, o.wall, 16);
    // rustication on ground floor
    const gy = H - fh;
    g.fillStyle = `rgba(0,0,0,.08)`; g.fillRect(0, gy, W, fh);
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (let y = gy + 14; y < H; y += 18) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // cornice + floor belts
    g.fillStyle = o.trim; g.fillRect(0, 0, W, top - 8); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, top - 8, W, 8);
    for (let x = 4; x < W; x += 14) { g.fillStyle = o.trim; g.fillRect(x, top - 18, 8, 10); }
    g.fillStyle = o.trim; g.fillRect(0, gy - 10, W, 10); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, gy, W, 4);
    const bays = 4, bw = W / bays;
    for (let f = 0; f < F; f++) for (let b = 0; b < bays; b++) {
      const ground = f === F - 1; const y0 = top + f * fh; const cx = b * bw + bw / 2;
      let ww = bw * (ground ? .56 : .42), wh = fh * (ground ? .66 : .56), wy = y0 + fh * (ground ? .14 : .2);
      if (o.modern) { ww = bw * .8; wh = fh * .62; }
      // frame
      g.fillStyle = o.frame; g.fillRect(cx - ww / 2 - 5, wy - 5, ww + 10, wh + 10);
      // glass
      const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, '#5d7487'); gr.addColorStop(.5, '#22303c'); gr.addColorStop(1, '#1a232c');
      g.fillStyle = gr; g.fillRect(cx - ww / 2, wy, ww, wh);
      if (Math.random() < .25 && !ground) { g.fillStyle = 'rgba(235,225,200,.55)'; g.fillRect(cx - ww / 2 + 3, wy + 3, ww / 2 - 4, wh - 6); }
      g.fillStyle = o.frame; g.fillRect(cx - 2, wy, 4, wh); g.fillRect(cx - ww / 2, wy + wh * .3, ww, 3);
      if (o.modern) { for (let k = 1; k < 4; k++) g.fillRect(cx - ww / 2 + ww * k / 4 - 1, wy, 2, wh); }
      if (!ground && !o.modern) {
        g.fillStyle = o.trim; g.fillRect(cx - ww / 2 - 10, wy + wh + 5, ww + 20, 7); // sill
        if (o.ped && f % 2 === 0) { g.beginPath(); g.moveTo(cx - ww / 2 - 10, wy - 8); g.lineTo(cx, wy - 24); g.lineTo(cx + ww / 2 + 10, wy - 8); g.closePath(); g.fill(); }
        else { g.fillRect(cx - ww / 2 - 8, wy - 14, ww + 16, 8); }
      }
      if (ground && o.shop && b % 2 === 0) { g.fillStyle = o.shop; g.fillRect(cx - ww / 2 - 6, wy - 16, ww + 12, 12); }
    }
    // weathering
    g.globalAlpha = .07; for (let i = 0; i < 40; i++) { const x = Math.random() * W; g.fillStyle = '#000'; g.fillRect(x, top, rr(2, 10), H); } g.globalAlpha = 1;
  });
}
const FAC = [
  { floors: 5, wall: [214, 196, 160], trim: '#efe6d2', frame: '#f2efe6', ped: 1, shop: '#7a1f1f' },
  { floors: 4, wall: [196, 150, 120], trim: '#efe2cf', frame: '#f4efe6', ped: 0, shop: '#203a5c' },
  { floors: 6, wall: [222, 210, 170], trim: '#fbf5e4', frame: '#ffffff', ped: 1 },
  { floors: 5, wall: [180, 178, 170], trim: '#e2e0da', frame: '#d9d7d0', ped: 0, shop: '#2d5a2d' },
  { floors: 7, wall: [226, 186, 150], trim: '#f6eadc', frame: '#fffaf2', ped: 1 },
  { floors: 4, wall: [160, 172, 160], trim: '#e9eee6', frame: '#f6f6f2', ped: 0 },
].map(o => ({ o, tex: facadeTex(o) }));
const FAC_DP = { o: { floors: 12, wall: [196, 192, 182], trim: '#cfcbc0', frame: '#8b8f92', modern: 1 }, tex: null }; FAC_DP.tex = facadeTex(FAC_DP.o);
const FAC_UNI = { o: { floors: 10, wall: [208, 204, 196], trim: '#f2efe8', frame: '#e8e4dc', ped: 0 }, tex: null }; FAC_UNI.tex = facadeTex(FAC_UNI.o);

/* materials */
function uvScale(geo, su, sv) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return geo; }
const M = {
  grass: new THREE.MeshStandardMaterial({ map: T.grass, roughness: 1 }),
  asphalt: new THREE.MeshStandardMaterial({ map: T.asphalt, roughness: .92 }),
  pave: new THREE.MeshStandardMaterial({ map: T.pave, roughness: .85, color: 0xa29d95 }),
  walk: new THREE.MeshStandardMaterial({ map: T.walk, roughness: .85, color: 0xcfc6c0 }),
  gravel: new THREE.MeshStandardMaterial({ map: T.gravel, roughness: 1 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: .7 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x5a5f63, roughness: .6, metalness: .3 }),
  roofR: new THREE.MeshStandardMaterial({ color: 0x7c4636, roughness: .7, metalness: .1 }),
  concrete: new THREE.MeshStandardMaterial({ map: T.concrete, roughness: .9 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x8f8a84, roughness: .8, map: T.concrete }),
  granite: new THREE.MeshStandardMaterial({ color: 0x5a4a48, roughness: .45, metalness: .1 }),
  bronze: new THREE.MeshStandardMaterial({ color: 0x3d3a2c, roughness: .45, metalness: .85 }),
  vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }),
  vcMetal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .5 }),
  water: new THREE.MeshStandardMaterial({ map: T.water, roughness: .08, metalness: .2, color: 0xbfe0ee }),
  bark: new THREE.MeshStandardMaterial({ map: T.bark, roughness: 1 }),
  leaf: new THREE.MeshStandardMaterial({ map: T.leaf, normalMap: T.leafN, vertexColors: true, roughness: .9, envMapIntensity: .35 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x1b252d, roughness: .05, metalness: .9 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x161616, roughness: .9 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: .3, metalness: .9 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1f2124, roughness: .6 }),
  head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 1.2 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xaa0000, emissiveIntensity: .8 }),
  mark: new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: .8, polygonOffset: true, polygonOffsetFactor: -4 }),
};
T.leaf.repeat.set(3, 3); T.leafN.repeat.set(3, 3);
M.leaf.normalScale.set(1.2, 1.2);

/* ---------------- collision world ---------------- */
const CELL = 10, grid = new Map(); let qid = 0; const qbuf = [];
const gk = (ix, iz) => ix * 73856093 ^ iz * 19349663;
function addCol(c) {
  let a, b, d, e;
  if (c.t === 'c') { a = c.x - c.r; b = c.x + c.r; d = c.z - c.r; e = c.z + c.r; } else { a = c.x1; b = c.x2; d = c.z1; e = c.z2; }
  for (let ix = Math.floor(a / CELL); ix <= Math.floor(b / CELL); ix++) for (let iz = Math.floor(d / CELL); iz <= Math.floor(e / CELL); iz++) { const k = gk(ix, iz); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(c); }
  return c;
}
const circ = (x, z, r, h = 99) => addCol({ t: 'c', x, z, r, h, q: 0 });
const boxC = (x1, z1, x2, z2, h = 99) => addCol({ t: 'b', x1: Math.min(x1, x2), z1: Math.min(z1, z2), x2: Math.max(x1, x2), z2: Math.max(z1, z2), h, q: 0 });
function query(x, z, r) {
  qid++; qbuf.length = 0;
  for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++) for (let iz = Math.floor((z - r) / CELL); iz <= Math.floor((z + r) / CELL); iz++) {
    const l = grid.get(gk(ix, iz)); if (!l) continue; for (const c of l) if (c.q !== qid) { c.q = qid; qbuf.push(c); }
  }
  return qbuf;
}
function resolve(p, r, y) {
  let hit = null;
  for (const c of query(p.x, p.z, r + 1)) {
    if (y > c.h - 0.05) continue;
    if (c.t === 'c') {
      const dx = p.x - c.x, dz = p.z - c.z, d2 = dx * dx + dz * dz, R = r + c.r;
      if (d2 < R * R) { const d = Math.sqrt(d2) || 1e-4, nx = dx / d, nz = dz / d; p.x = c.x + nx * R; p.z = c.z + nz * R; hit = { nx, nz, c }; }
    } else {
      const cx = clamp(p.x, c.x1, c.x2), cz = clamp(p.z, c.z1, c.z2), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        let nx, nz;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; p.x = cx + nx * r; p.z = cz + nz * r; }
        else { const l = p.x - c.x1, ri = c.x2 - p.x, t = p.z - c.z1, bo = c.z2 - p.z, m = Math.min(l, ri, t, bo);
          if (m === l) { p.x = c.x1 - r; nx = -1; nz = 0; } else if (m === ri) { p.x = c.x2 + r; nx = 1; nz = 0; } else if (m === t) { p.z = c.z1 - r; nx = 0; nz = -1; } else { p.z = c.z2 + r; nx = 0; nz = 1; } }
        hit = { nx, nz, c };
      }
    }
  }
  return hit;
}
function blocked(x, z, r, minH = 0.2) {
  for (const c of query(x, z, r + 1)) {
    if (c.h < minH) continue;
    if (c.t === 'c') { const dx = x - c.x, dz = z - c.z, R = r + c.r; if (dx * dx + dz * dz < R * R) return true; }
    else { const cx = clamp(x, c.x1, c.x2), cz = clamp(z, c.z1, c.z2); if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true; }
  }
  return false;
}

/* ---------------- map layout (метры, север = -Z) ---------------- */
const B = { x1: -600, x2: 260, z1: -770, z2: 370 };
const ROADS = [ // asphalt rects  x1,z1,x2,z2, dir 'z' or 'x'
  { x1: -8, z1: -298, x2: 8, z2: 370, d: 'z', name: 'Сумская' },
  { x1: -480, z1: 64, x2: 260, z2: 80, d: 'x' },
  { x1: -480, z1: -176, x2: 260, z2: -160, d: 'x' },
  { x1: -330, z1: -298, x2: 260, z2: -284, d: 'x' },
  { x1: -300, z1: 306, x2: 8, z2: 318, d: 'x' },
];
const onRoad = (x, z) => ROADS.some(r => x > r.x1 - 3 && x < r.x2 + 3 && z > r.z1 - 3 && z < r.z2 + 3);
const ZONES = {
  garden: { x1: -270, z1: 88, x2: -16, z2: 300 },
  square: { x1: -330, z1: -152, x2: -16, z2: 56 },
  park: { x1: -230, z1: -700, x2: 230, z2: -306 },
};
const ROUND = { x: -380, z: -48, r: 100 }; // круглая часть площади перед Госпромом
const GOAL = { x: 0, z: -735 };
const START = { x: -120, z: 270 };

const world = new THREE.Group(); scene.add(world);
function plane(x1, z1, x2, z2, mat, tile, y = 0) {
  const w = x2 - x1, d = z2 - z1; const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); uvScale(g, w / tile, d / tile);
  const m = new THREE.Mesh(g, mat); m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2); m.receiveShadow = true; overlay(m, y); world.add(m); return m;
}
function seg(ax, az, bx, bz, wd, mat, tile, y) {
  const L = Math.hypot(bx - ax, bz - az); const g = new THREE.PlaneGeometry(wd, L); g.rotateX(-Math.PI / 2); uvScale(g, wd / tile, L / tile);
  const m = new THREE.Mesh(g, mat); m.position.set((ax + bx) / 2, y, (az + bz) / 2); m.rotation.y = Math.atan2(bx - ax, bz - az); m.receiveShadow = true; overlay(m, y); world.add(m);
}
function disc(x, z, r, mat, tile, y) { const g = new THREE.CircleGeometry(r, 48); g.rotateX(-Math.PI / 2); uvScale(g, 2 * r / tile, 2 * r / tile); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.receiveShadow = true; overlay(m, y); world.add(m); }
M.grassO = M.grass.clone();
for (const m of [M.pave, M.walk, M.gravel, M.asphalt, M.grassO, M.mark]) { m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4; }
const overlay = (m, y) => { if (y > 0) { if (m.material === M.grass) m.material = M.grassO; m.renderOrder = 1 + Math.round(y * 1000); } return m; };

// ground
plane(B.x1 - 400, B.z1 - 400, B.x2 + 400, B.z2 + 400, M.grass, 9, 0);
// roads + sidewalks
const PATHS = []; // for tree avoidance: segments {ax,az,bx,bz,w}
for (const r of ROADS) {
  if (r.d === 'z') { plane(r.x1 - 7, r.z1, r.x1, r.z2, M.walk, 4, 0.02); plane(r.x2, r.z1, r.x2 + 7, r.z2, M.walk, 4, 0.02); }
  else { plane(r.x1, r.z1 - 6, r.x2, r.z1, M.walk, 4, 0.02); plane(r.x1, r.z2, r.x2, r.z2 + 6, M.walk, 4, 0.02); }
  plane(r.x1, r.z1, r.x2, r.z2, M.asphalt, 8, 0.03);
  // centre dashes
  const dash = new THREE.PlaneGeometry(0.15, 3); dash.rotateX(-Math.PI / 2);
  const n = Math.floor((r.d === 'z' ? r.z2 - r.z1 : r.x2 - r.x1) / 8);
  const im = new THREE.InstancedMesh(dash, M.mark, n); const mm = new THREE.Matrix4(); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.d === 'z' ? 0 : Math.PI / 2, 0));
  for (let i = 0; i < n; i++) { const t = i * 8 + 4; mm.compose(r.d === 'z' ? new THREE.Vector3((r.x1 + r.x2) / 2, 0.04, r.z1 + t) : new THREE.Vector3(r.x1 + t, 0.04, (r.z1 + r.z2) / 2), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, mm); }
  im.receiveShadow = true; im.renderOrder = 60; world.add(im);
  PATHS.push(r.d === 'z' ? { ax: (r.x1 + r.x2) / 2, az: r.z1, bx: (r.x1 + r.x2) / 2, bz: r.z2, w: r.x2 - r.x1 + 16 } : { ax: r.x1, az: (r.z1 + r.z2) / 2, bx: r.x2, bz: (r.z1 + r.z2) / 2, w: r.z2 - r.z1 + 14 });
}
// zebra crossings
{
  const zg = new THREE.PlaneGeometry(0.6, 6); zg.rotateX(-Math.PI / 2);
  const spots = [[0, 90, 'x'], [0, 55, 'x'], [0, -150, 'x'], [0, -184, 'x'], [-30, 72, 'z'], [-30, -168, 'z'], [0, -277, 'x'], [-20, 312, 'z']];
  const im = new THREE.InstancedMesh(zg, M.mark, spots.length * 12); let k = 0; const mm = new THREE.Matrix4();
  for (const [x, z, d] of spots) for (let i = 0; i < 12; i++) {
    const o = (i - 5.5) * 1.3; const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d === 'x' ? Math.PI / 2 : 0, 0));
    mm.compose(new THREE.Vector3(d === 'x' ? x + o : x, 0.045, d === 'x' ? z : z + o), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k++, mm);
  }
  im.renderOrder = 60; world.add(im);
}
const pathAdd = (ax, az, bx, bz, w, mat = M.gravel) => { seg(ax, az, bx, bz, w, mat, 4, 0.025); PATHS.push({ ax, az, bx, bz, w }); };
const plazaAdd = (x, z, r, mat = M.pave) => { disc(x, z, r, mat, 4, 0.03); PATHS.push({ ax: x, az: z, bx: x, bz: z, w: r * 2 }); };
function distSeg(px, pz, s) { const vx = s.bx - s.ax, vz = s.bz - s.az, L2 = vx * vx + vz * vz; let t = L2 ? ((px - s.ax) * vx + (pz - s.az) * vz) / L2 : 0; t = clamp(t, 0, 1); return Math.hypot(px - s.ax - vx * t, pz - s.az - vz * t); }
const nearPath = (x, z, m) => PATHS.some(s => distSeg(x, z, s) < s.w / 2 + m);

/* ---------------- instancing system ---------------- */
const INST = {}; // kind -> {parts:[{geo,mat}], items:[]}
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
function kind(name, parts, shadow = true) { INST[name] = { parts, items: [], shadow }; }
function place(name, x, z, ry = 0, s = 1, y = 0) { INST[name].items.push([x, y, z, ry, s]); }
function buildInstances() {
  for (const k in INST) {
    const K = INST[k]; const chunks = new Map();
    for (const it of K.items) { const ck = Math.floor(it[0] / 160) + ',' + Math.floor(it[2] / 160); if (!chunks.has(ck)) chunks.set(ck, []); chunks.get(ck).push(it); }
    for (const list of chunks.values()) for (const p of K.parts) {
      const im = new THREE.InstancedMesh(p.geo, p.mat, list.length);
      list.forEach((it, i) => { tmpE.set(0, it[3], 0); tmpQ.setFromEuler(tmpE); tmpS.setScalar(it[4]); tmpV.set(it[0], it[1], it[2]); tmpM.compose(tmpV, tmpQ, tmpS); im.setMatrixAt(i, tmpM); });
      im.castShadow = K.shadow; im.receiveShadow = true; im.computeBoundingSphere(); world.add(im);
    }
  }
}
function col(geo, hex) { geo = geo.index ? geo.toNonIndexed() : geo; const c = new THREE.Color(hex); const n = geo.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return geo; }
const bx = (w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return col(g, hex); };
const cy = (r1, r2, h, x, y, z, hex, seg = 10, rz = 0, rx = 0) => { const g = new THREE.CylinderGeometry(r1, r2, h, seg); g.rotateZ(rz); g.rotateX(rx); g.translate(x, y, z); return col(g, hex); };

// trees
function crownGeo(blobsN, R, H, hueShift) {
  const parts = [];
  for (let i = 0; i < blobsN; i++) {
    const r = rr(R * .42, R * .62); let g = new THREE.IcosahedronGeometry(r, MOBILE ? 1 : 2); g.deleteAttribute('normal'); g = mergeVertices(g);
    const p = g.attributes.position; const a = rnd() * 6.28, rad = i === 0 ? 0 : rr(R * .25, R * .62); const ox = Math.cos(a) * rad, oy = H + rr(-R * .15, R * .7) - rad * .3, oz = Math.sin(a) * rad;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); const n = 1 + .2 * Math.sin(x * 2.1 + z * 1.7 + i) * Math.cos(y * 1.9 + x) + .12 * Math.sin(z * 5 + y * 4 + i); p.setXYZ(k, x * n + ox, y * n * .85 + oy, z * n + oz); }
    g.computeVertexNormals();
    const c = new THREE.Color().setHSL(.24 + hueShift + rr(-.025, .025), rr(.42, .6), rr(.13, .21) + (oy - H) / R * .03);
    parts.push(col(g, c));
  }
  return mergeGeometries(parts);
}
function trunkGeo(H, r) {
  const g = new THREE.CylinderGeometry(r * .6, r, H, 9, 3); g.translate(0, H / 2, 0);
  const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k); p.setX(k, p.getX(k) + Math.sin(y * 1.3) * .06); }
  g.computeVertexNormals(); return g.toNonIndexed();
}
for (let v = 0; v < 4; v++) {
  const H = [4.2, 4.6, 3.6, 5.4][v], R = [4.4, 3.9, 3.2, 3.0][v];
  kind('tree' + v, [{ geo: trunkGeo(H + R * .4, [.3, .27, .22, .22][v]), mat: M.bark }, { geo: crownGeo(MOBILE ? [7, 6, 5, 6][v] : [11, 9, 8, 10][v], R, H + R * .5, [0, .02, -.02, .035][v]), mat: M.leaf }]);
}
kind('bush', [{ geo: crownGeo(4, 1.2, .55, .03), mat: M.leaf }]);
// bench (along local X, seat facing +Z)
{
  const wood = 0x8a5a32, iron = 0x1d2120, parts = [];
  for (let i = 0; i < 4; i++) parts.push(bx(1.9, .04, .1, 0, .46, -.18 + i * .11, wood));
  for (let i = 0; i < 3; i++) parts.push(bx(1.9, .1, .03, 0, .62 + i * .13, -.29 - i * .025, wood, -.2));
  for (const x of [-.8, .8]) { parts.push(bx(.06, .46, .06, x, .23, .1, iron)); parts.push(bx(.06, .95, .06, x, .47, -.25, iron, -.15)); parts.push(bx(.06, .05, .5, x, .44, -.06, iron)); parts.push(bx(.06, .05, .3, x, .66, .05, iron)); }
  kind('bench', [{ geo: mergeGeometries(parts), mat: M.vc }]);
}
// classic lamp
{
  const g = 0x232826, parts = [cy(.16, .2, .6, 0, .3, 0, g, 10), cy(.06, .09, 4.2, 0, 2.6, 0, g, 8), cy(.1, .1, .15, 0, 4.7, 0, g)];
  for (const s of [-1, 1]) { parts.push(bx(.7, .05, .05, s * .35, 4.75, 0, g)); parts.push(cy(.16, .1, .45, s * .7, 4.95, 0, 0xf4ecd0, 8)); parts.push(cy(.2, .2, .05, s * .7, 5.2, 0, g, 8)); parts.push(cy(.01, .18, .18, s * .7, 5.3, 0, g, 8)); }
  kind('lamp', [{ geo: mergeGeometries(parts), mat: M.vcMetal }]);
}
// park fence segment 3m along local X
{
  const g = 0x1a1d1c, parts = [bx(.18, 2.4, .18, -1.5, 1.2, 0, g), cy(.12, .02, .25, -1.5, 2.5, 0, g, 6), bx(3, .05, .05, 0, .3, 0, g), bx(3, .05, .05, 0, 2, 0, g)];
  for (let i = 0; i < 12; i++) { parts.push(bx(.03, 2, .03, -1.375 + i * .25, 1.15, 0, g)); parts.push(cy(.03, .0, .12, -1.375 + i * .25, 2.2, 0, g, 4)); }
  kind('fence', [{ geo: mergeGeometries(parts), mat: M.vcMetal }]);
  const lp = [bx(2, .04, .04, 0, .45, 0, 0x2c3a2e), bx(2, .04, .04, 0, .25, 0, 0x2c3a2e), bx(.05, .5, .05, -1, .25, 0, 0x2c3a2e)];
  kind('lowfence', [{ geo: mergeGeometries(lp), mat: M.vcMetal }], false);
  kind('bin', [{ geo: mergeGeometries([cy(.25, .22, .7, 0, .35, 0, 0x2b3a2b, 10), cy(.27, .27, .05, 0, .72, 0, 0x1a1a1a, 10)]), mat: M.vcMetal }]);
}
function tree(x, z, s = 1, v) { v = v ?? Math.floor(rnd() * 4); place('tree' + v, x, z, rnd() * 6.28, s * rr(.85, 1.15)); circ(x, z, .35 * s, 99); }
function bench(x, z, ry) { place('bench', x, z, ry); const a = Math.abs(Math.sin(ry)) > .5; a ? boxC(x - .3, z - 1, x + .3, z + 1, .85) : boxC(x - 1, z - .3, x + 1, z + .3, .85); }
function lamp(x, z) { place('lamp', x, z, 0); circ(x, z, .22, 99); }
function fenceLine(ax, az, bx2, bz, gaps = [], high = true) {
  const L = Math.hypot(bx2 - ax, bz - az), n = Math.round(L / (high ? 3 : 2)), dx = (bx2 - ax) / n, dz = (bz - az) / n, ry = -Math.atan2(bz - az, bx2 - ax);
  for (let i = 0; i < n; i++) {
    const x = ax + dx * (i + .5), z = az + dz * (i + .5);
    if (gaps.some(g => Math.hypot(x - g[0], z - g[1]) < g[2])) continue;
    place(high ? 'fence' : 'lowfence', x, z, ry);
  }
  // colliders in pieces (skip gaps)
  const step = high ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const x = ax + dx * (i + .5), z = az + dz * (i + .5);
    if (gaps.some(g => Math.hypot(x - g[0], z - g[1]) < g[2])) continue;
    const hw = Math.abs(dx) / 2 + .15, hd = Math.abs(dz) / 2 + .15; boxC(x - hw, z - hd, x + hw, z + hd, high ? 99 : .55);
  }
}

/* ---------------- buildings ---------------- */
function building(x1, z1, x2, z2, fac, floorsOverride, roofMat = M.roof) {
  const f = fac.o.floors, H = (floorsOverride || f) * 3.5 + 1.4; const w = x2 - x1, d = z2 - z1, bayW = 14;
  const g = new THREE.BoxGeometry(w, H, d); const uv = g.attributes.uv;
  // faces order: +x,-x,+y,-y,+z,-z ; each 4 verts
  for (let fi = 0; fi < 6; fi++) { const len = (fi < 2) ? d : w; for (let k = 0; k < 4; k++) { const i = fi * 4 + k; uv.setXY(i, uv.getX(i) * len / bayW, fi === 2 || fi === 3 ? uv.getY(i) : uv.getY(i)); } }
  const fm = new THREE.MeshStandardMaterial({ map: fac.tex, roughness: .85 });
  const mesh = new THREE.Mesh(g, [fm, fm, roofMat, roofMat, fm, fm]); mesh.position.set((x1 + x2) / 2, H / 2, (z1 + z2) / 2); mesh.castShadow = mesh.receiveShadow = true; world.add(mesh);
  // roof cap
  const r = new THREE.Mesh(new THREE.BoxGeometry(w + .6, .5, d + .6), M.white); r.position.set(mesh.position.x, H + .1, mesh.position.z); r.material = new THREE.MeshStandardMaterial({ color: new THREE.Color(fac.o.trim), roughness: .8 }); world.add(r);
  if (w > 12 && d > 12) { const hip = new THREE.Mesh(new THREE.CylinderGeometry(0.01, Math.min(w, d) * .5, 3, 4, 1), roofMat); hip.rotation.y = Math.PI / 4; hip.scale.set(w / Math.min(w, d) * 1.0, 1, d / Math.min(w, d)); hip.position.set(mesh.position.x, H + 1.8, mesh.position.z); hip.castShadow = true; world.add(hip); }
  boxC(x1, z1, x2, z2, 99); BLD.push([x1, z1, x2, z2]);
  return mesh;
}
function streetRow(axis, fixed1, fixed2, from, to, gaps) {
  // builds a row of buildings along axis ('z' : x from fixed1..fixed2, along z from..to)
  let p = from;
  while (p < to - 8) {
    let len = rr(22, 46); if (p + len > to) len = to - p;
    const g = gaps.find(g => p < g[1] && p + len > g[0]); if (g) { if (g[0] - p > 8) len = g[0] - p - 1; else { p = g[1] + 1; continue; } }
    const fac = pick(FAC);
    if (axis === 'z') building(fixed1, p, fixed2, p + len, fac); else building(p, fixed1, p + len, fixed2, fac);
    p += len + rr(0, 1.2);
  }
}
// East side of Sumska
streetRow('z', 16, 42, -282, 365, [[54, 90], [-186, -150]]);
streetRow('z', 60, 90, -282, 365, [[54, 90], [-186, -150]]);
// south of garden road, west of Sumska between roads B and C
streetRow('x', 326, 355, -300, -14, []);
streetRow('z', -42, -14, -278, -184, []);
// north side of the square: Karazin university (stepped tower with spire) + blocks
building(-300, -262, -180, -184, FAC_UNI, 8);
{
  building(-262, -245, -218, -201, FAC_UNI, 17); const H = 17 * 3.5 + 1.4;
  const t2 = new THREE.Mesh(new THREE.BoxGeometry(22, 18, 22), new THREE.MeshStandardMaterial({ map: FAC_UNI.tex, roughness: .85 })); t2.position.set(-240, H + 9, -223); t2.castShadow = true; world.add(t2);
  const sp = new THREE.Mesh(new THREE.ConeGeometry(4, 26, 8), M.stone); sp.position.set(-240, H + 18 + 13, -223); sp.castShadow = true; world.add(sp);
  const st = new THREE.Mesh(new THREE.OctahedronGeometry(2), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: .3 })); st.position.set(-240, H + 18 + 27, -223); world.add(st);
}
streetRow('x', -262, -184, -480, -310, []); streetRow('x', -262, -184, -170, -60, []);
// south of road A, west of the garden
streetRow('x', 86, 130, -480, -285, []);
streetRow('z', -320, -285, 136, 300, []);

// Derzhprom: constructivist complex wrapped around the round part of the square
function dpBlock(x1, z1, x2, z2, fl) { return building(x1, z1, x2, z2, FAC_DP, fl, M.concrete); }
dpBlock(-565, -100, -505, 4, 16); dpBlock(-560, -90, -512, -6, 20);
dpBlock(-545, -205, -485, -145, 11); dpBlock(-545, 50, -485, 110, 11);
dpBlock(-506, -200, -482, -178, 13); dpBlock(-506, 84, -482, 106, 13);
dpBlock(-470, -230, -430, -195, 9); dpBlock(-470, 99, -430, 134, 9);
for (const z of [-122.5, 27]) { const br = new THREE.Mesh(new THREE.BoxGeometry(18, 7, 46), new THREE.MeshStandardMaterial({ map: FAC_DP.tex, roughness: .9 })); br.position.set(-528, 30, z); br.castShadow = true; world.add(br); }
// boundary walls
boxC(B.x1 - 50, B.z1 - 50, B.x1, B.z2 + 50); boxC(B.x2, B.z1 - 50, B.x2 + 50, B.z2 + 50); boxC(B.x1, B.z2, B.x2, B.z2 + 50);
boxC(B.x1, B.z1 - 50, -16, B.z1); boxC(16, B.z1 - 50, B.x2, B.z1);
// far skyline (just visual)
for (let i = 0; i < 70; i++) { const a = rnd() * 6.28, R = rr(700, 1200); const w = rr(30, 70), h = rr(18, 60); const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({ map: pick(FAC).tex, roughness: .9 })); m.position.set(-150 + Math.cos(a) * R, h / 2, -200 + Math.sin(a) * R); world.add(m); }

const FOUNTAINS = [];
const nearFountain = (x, z, m) => FOUNTAINS.some(f => Math.hypot(x - f[0], z - f[1]) < f[2] + m);
/* ---------------- Shevchenko garden ---------------- */
{
  const Z = ZONES.garden, FZ = 194;
  plane(Z.x1, Z.z1, Z.x2, Z.z2, M.grass, 9, 0.01);
  pathAdd(Z.x1 + 4, Z.z1 + 4, Z.x2 - 4, Z.z1 + 4, 6); pathAdd(Z.x1 + 4, Z.z2 - 4, Z.x2 - 4, Z.z2 - 4, 6);
  pathAdd(Z.x1 + 4, Z.z1 + 4, Z.x1 + 4, Z.z2 - 4, 6); pathAdd(Z.x2 - 4, Z.z1 + 4, Z.x2 - 4, Z.z2 - 4, 6);
  pathAdd(-140, Z.z1 + 4, -140, Z.z2 - 4, 10, M.pave); pathAdd(Z.x1 + 4, FZ, Z.x2 - 4, FZ, 8, M.pave);
  pathAdd(Z.x1 + 4, Z.z1 + 4, -140, FZ, 4); pathAdd(Z.x2 - 4, Z.z2 - 4, -140, FZ, 4); pathAdd(Z.x2 - 4, Z.z1 + 4, -140, FZ, 4); pathAdd(Z.x1 + 4, Z.z2 - 4, -140, FZ, 4);
  plazaAdd(-140, FZ, 22);
  fountain(-140, FZ, 9);
  plazaAdd(-40, 118, 20);
  shevchenko(-40, 118);
  for (let z = Z.z1 + 14; z < Z.z2 - 10; z += 16) { if (nearFountain(-140, z, 16) || Math.abs(z - FZ) < 26) continue; bench(-146.5, z, Math.PI / 2); bench(-133.5, z, -Math.PI / 2); lamp(-146, z + 8); lamp(-134, z + 8); }
  for (let x = Z.x1 + 16; x < Z.x2 - 10; x += 16) if (Math.abs(x + 140) > 30) { bench(x, FZ - 5, 0); bench(x, FZ + 5, Math.PI); }
  for (let i = 0; i < 400; i++) { const x = rr(Z.x1 + 6, Z.x2 - 6), z = rr(Z.z1 + 6, Z.z2 - 6); if (nearPath(x, z, 2.5) || blocked(x, z, 3.5, 50)) continue; tree(x, z, rr(.9, 1.3)); }
  for (let i = 0; i < 90; i++) { const x = rr(Z.x1 + 6, Z.x2 - 6), z = rr(Z.z1 + 6, Z.z2 - 6); if (nearPath(x, z, 1.5) || blocked(x, z, 1.5)) continue; place('bush', x, z, rnd() * 6, rr(.7, 1.3)); circ(x, z, .9, .9); }
  fenceLine(Z.x1, Z.z1, Z.x1, Z.z2, [], false); fenceLine(Z.x1, Z.z2, Z.x2, Z.z2, [[-140, Z.z2, 8], [Z.x1 + 4, Z.z2, 5], [Z.x2 - 4, Z.z2, 5]], false);
}
/* ---------------- Freedom square (rectangle + round part in front of Derzhprom) ---------------- */
{
  const Z = ZONES.square, R = ROUND;
  plane(Z.x1, Z.z1, Z.x2, Z.z2, M.pave, 4, 0.02);
  disc(R.x, R.z, R.r, M.pave, 4, 0.021);
  // long lawns along both sides of the rectangle, with tree rows
  for (const [z1, z2, face] of [[-140, -116, 0], [20, 44, Math.PI]]) {
    plane(-320, z1, -40, z2, M.grass, 9, 0.035);
    fenceLine(-320, z1, -40, z1, [[-180, z1, 4]], false); fenceLine(-320, z2, -40, z2, [[-180, z2, 4]], false);
    fenceLine(-320, z1, -320, z2, [], false); fenceLine(-40, z1, -40, z2, [], false);
    for (let x = -310; x < -45; x += 14) { if (Math.abs(x + 180) < 8) continue; tree(x, (z1 + z2) / 2, 1, 1); }
    const inner = face === 0 ? z2 + 3 : z1 - 3;
    for (let x = -310; x < -45; x += 24) { lamp(x, inner); if (Math.abs(x + 168) > 10) bench(x + 12, inner + (face === 0 ? -1 : 1), face); }
  }
  // round part: central round lawn with flowerbed ring, lamps around
  disc(R.x, R.z, 34, M.grass, 9, 0.036);
  const flow = new THREE.Mesh(new THREE.RingGeometry(26, 30, 64), new THREE.MeshStandardMaterial({ color: 0xb33a3a, roughness: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); flow.rotation.x = -Math.PI / 2; flow.position.set(R.x, .04, R.z); flow.renderOrder = 41; world.add(flow);
  for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; const x = R.x + Math.cos(a) * 34, z = R.z + Math.sin(a) * 34; place('lowfence', x, z, -a + Math.PI / 2); }
  circ(R.x, R.z, 34.5, .55);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; lamp(R.x + Math.cos(a) * 52, R.z + Math.sin(a) * 52); }
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; if (Math.abs(Math.cos(a)) > .92) continue; tree(R.x + Math.cos(a) * 92, R.z + Math.sin(a) * 92, .9, 0); }
  // edge tree rows of the rectangle
  for (let x = -320; x < -30; x += 14) { tree(x, Z.z1 + 5, .9, 0); tree(x + 7, Z.z2 - 5, .9, 0); }
  // flagpoles at the Sumska end
  for (let i = 0; i < 6; i++) { const z = -60 + i * 16; const m = new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, 14, 8), M.rim); m.position.set(-28, 7, z); world.add(m); circ(-28, z, .2); }
}
/* ---------------- Gorky park ---------------- */
{
  const Z = ZONES.park, FZ = -400;
  plane(Z.x1, Z.z1, Z.x2, Z.z2, M.grass, 9, 0.01);
  pathAdd(0, Z.z2, 0, Z.z1, 12, M.pave);
  pathAdd(Z.x1 + 6, FZ, Z.x2 - 6, FZ, 8, M.pave); pathAdd(Z.x1 + 6, -580, Z.x2 - 6, -580, 6);
  pathAdd(-170, Z.z2 - 6, -170, Z.z1 + 6, 6); pathAdd(170, Z.z2 - 6, 170, Z.z1 + 6, 6);
  pathAdd(0, -340, -170, -480, 5); pathAdd(0, -340, 170, -480, 5); pathAdd(-170, -500, 0, -660, 5); pathAdd(170, -500, 0, -660, 5);
  plazaAdd(0, FZ, 24); fountain(0, FZ, 12);
  plazaAdd(100, -500, 34, M.pave); ferris(100, -500);
  plazaAdd(-100, -490, 18, M.pave); carousel(-100, -490);
  plazaAdd(-95, -640, 16, M.pave); flyer(-95, -640);
  // cafes / kiosks along the main alley
  for (const [x, z] of [[18, -460], [-26, -540], [18, -620]]) { const w = 12, d = 8; building(x, z, x + w, z + d, pick(FAC), 1, M.roofR); }
  gate(0, -304);
  fenceLine(Z.x1, Z.z2, -7, Z.z2, []); fenceLine(7, Z.z2, Z.x2, Z.z2, []);
  fenceLine(Z.x1, Z.z2, Z.x1, Z.z1, []); fenceLine(Z.x2, Z.z2, Z.x2, Z.z1, []);
  fenceLine(Z.x1, Z.z1, -8, Z.z1, []); fenceLine(8, Z.z1, Z.x2, Z.z1, []);
  for (let z = Z.z2 - 14; z > Z.z1 + 10; z -= 15) { if (Math.abs(z - FZ) < 32 || blocked(-7, z, 1.2) || blocked(7, z, 1.2)) continue; bench(-7, z, Math.PI / 2); bench(7, z, -Math.PI / 2); lamp(-7.5, z - 7); lamp(7.5, z - 7); }
  for (let x = Z.x1 + 20; x < Z.x2 - 10; x += 18) if (Math.abs(x) > 32) { bench(x, FZ - 5, 0); bench(x, FZ + 5, Math.PI); lamp(x + 9, FZ - 5); }
  for (let i = 0; i < 800; i++) { const x = rr(Z.x1 + 4, Z.x2 - 4), z = rr(Z.z1 + 4, Z.z2 - 4); if (nearPath(x, z, 2.5) || blocked(x, z, 3.2, 50)) continue; tree(x, z, rr(.9, 1.35)); }
  for (let i = 0; i < 180; i++) { const x = rr(Z.x1 + 4, Z.x2 - 4), z = rr(Z.z1 + 4, Z.z2 - 4); if (nearPath(x, z, 1.5) || blocked(x, z, 1.5)) continue; place('bush', x, z, rnd() * 6, rr(.7, 1.4)); circ(x, z, .9, .9); }
  // forest beyond the north exit (лесопарк)
  plane(-40, -770, 40, Z.z1, M.gravel, 4, 0.02);
  for (let i = 0; i < 420; i++) { const x = rr(-300, 300), z = rr(-830, Z.z1 - 2); if (Math.abs(x) < 10 && z > -770) continue; tree(x, z, rr(1.1, 1.6), 3); }
}
// street trees and lamps along Sumska
for (let z = -280; z < 365; z += 11) {
  for (const x of [-11.5, 11.5]) { if (ROADS.slice(1).some(r => z > r.z1 - 8 && z < r.z2 + 8)) continue; if (Math.abs(z % 33) < 11) lamp(x, z); else tree(x, z, .9, 0); }
}
// goal marker (light column + sign)
{
  const g = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 120, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x5dff9a, transparent: true, opacity: .14, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  g.position.set(GOAL.x, 60, GOAL.z); world.add(g);
  const sign = ctex(512, 128, (c, w, h) => { c.fillStyle = '#1e5d34'; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 6; c.strokeRect(6, 6, w - 12, h - 12); c.fillStyle = '#fff'; c.font = 'bold 54px sans-serif'; c.textAlign = 'center'; c.fillText('ЛІСОПАРК', w / 2, 84); });
  const s = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshStandardMaterial({ map: sign })); s.position.set(0, 4.5, ZONES.park.z1 + .2); world.add(s);
  for (const x of [-4.2, 4.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.3, 5, .3), M.dark); p.position.set(x, 2.5, ZONES.park.z1); world.add(p); circ(x, ZONES.park.z1, .3); }
}

function flyer(x, z) { // цепочная карусель
  const g = new THREE.Group(); g.position.set(x, 0, z); world.add(g);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.5, .7, 12, 12), M.rim); pole.position.y = 6; g.add(pole);
  const top = new THREE.Group(); top.position.y = 11; g.add(top);
  const capT = ctex(256, 64, (c, w, h) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#2f6fd0' : '#f2b630'; c.fillRect(i * 16, 0, 16, h); } });
  const cap = new THREE.Mesh(new THREE.ConeGeometry(6, 2.5, 16), new THREE.MeshStandardMaterial({ map: capT })); cap.position.y = 1; top.add(cap);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; const ch = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 5, 4), M.rim); ch.position.set(Math.cos(a) * 6.5, -2.5, Math.sin(a) * 6.5); ch.rotation.z = Math.cos(a) * .35; ch.rotation.x = -Math.sin(a) * .35; top.add(ch); const seat = new THREE.Mesh(new THREE.BoxGeometry(.5, .1, .5), new THREE.MeshStandardMaterial({ color: 0xd23b3b })); seat.position.set(Math.cos(a) * 7.4, -5, Math.sin(a) * 7.4); top.add(seat); }
  FX.flyer = top; circ(x, z, 8.5, 99);
}
function fountain(x, z, r) {
  FOUNTAINS.push([x, z, r]);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, .45, 10, 48), M.stone); ring.rotation.x = Math.PI / 2; ring.position.set(x, .4, z); ring.castShadow = true; world.add(ring);
  const w = new THREE.Mesh(new THREE.CircleGeometry(r, 48), M.water); w.rotation.x = -Math.PI / 2; w.position.set(x, .45, z); world.add(w);
  const c = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [1.6, 0], [1.4, .6], [.5, .9], [.4, 2.2], [1.6, 2.5], [1.6, 2.7], [.3, 2.8], [.25, 3.6], [0, 3.8]].map(p => new THREE.Vector2(p[0], p[1])), 24), M.stone); c.position.set(x, .3, z); c.castShadow = true; world.add(c);
  const jet = new THREE.Mesh(new THREE.ConeGeometry(.9, 5, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xe8f6ff, transparent: true, opacity: .45, roughness: .1, depthWrite: false })); jet.position.set(x, 6, z); jet.rotation.x = Math.PI; world.add(jet); FX.jets.push(jet);
  circ(x, z, r + .5, .95);
}
function figure(h) { // human-ish bronze silhouette via lathe
  return new THREE.LatheGeometry([[0, 0], [.32, 0], [.36, .1], [.3, .5], [.26, .9], [.34, 1.0], [.4, 1.3], [.42, 1.45], [.22, 1.55], [.12, 1.6], [.14, 1.72], [.13, 1.85], [0, 1.9]].map(p => new THREE.Vector2(p[0] * h / 1.9, p[1] * h / 1.9)), 12);
}
function shevchenko(x, z) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 1.2, 40), M.granite); base.position.set(x, .6, z); base.receiveShadow = base.castShadow = true; world.add(base);
  const ped = new THREE.Mesh(new THREE.LatheGeometry([[5.5, 0], [5.2, 1.5], [3.6, 3], [3.0, 7], [2.2, 10.5], [2.6, 11], [2.0, 11.4], [0, 11.4]].map(p => new THREE.Vector2(p[0], p[1])), 36), M.granite); ped.position.set(x, 1.2, z); ped.castShadow = true; world.add(ped);
  const fg = figure(2.1);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 * 1.1 + 1, y = 1.2 + 1.5 + i * .48, R = lerp(5.0, 3.2, i / 16); const m = new THREE.Mesh(fg, M.bronze); m.position.set(x + Math.cos(a) * R, y, z + Math.sin(a) * R); m.rotation.z = rr(-.1, .1); m.castShadow = true; world.add(m); }
  const top = new THREE.Mesh(figure(4.2), M.bronze); top.position.set(x, 12.6, z); top.castShadow = true; world.add(top);
  circ(x, z, 9.5, 99);
}
function ferris(x, z) {
  const g = new THREE.Group(); g.position.set(x, 31, z); world.add(g);
  const ringM = new THREE.MeshStandardMaterial({ color: 0xe8e8ea, metalness: .6, roughness: .35 });
  for (const s of [-1.6, 1.6]) { const t = new THREE.Mesh(new THREE.TorusGeometry(27, .3, 8, 96), ringM); t.position.z = s; g.add(t); const t2 = new THREE.Mesh(new THREE.TorusGeometry(20, .2, 6, 64), ringM); t2.position.z = s; g.add(t2); }
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const sp = new THREE.Mesh(new THREE.BoxGeometry(.18, 27, .18), ringM); sp.position.set(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 0); sp.rotation.z = a - Math.PI / 2; g.add(sp); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 4, 16), M.rim); hub.rotation.x = Math.PI / 2; g.add(hub);
  const gonds = [];
  const cols = [0xd23b3b, 0x2f6fd0, 0xf2b630, 0x2fa05a];
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const go = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.8, 12), new THREE.MeshStandardMaterial({ color: cols[i % 4], roughness: .4, metalness: .3 })); go.position.set(Math.cos(a) * 27, Math.sin(a) * 27 - 1.4, 0); go.castShadow = true; g.add(go); gonds.push(go); }
  for (const s of [-1, 1]) for (const zz of [-4, 4]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.5, .7, 34, 8), ringM); l.position.set(x + s * 8, 15.5, z + zz); l.rotation.z = s * .26; l.castShadow = true; world.add(l); circ(x + s * 15, z + zz, .9); }
  FX.wheel = { g, gonds };
  const base = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 8), M.stone); base.position.set(x, 1.5, z + 0); world.add(base); boxC(x - 8, z - 4, x + 8, z + 4, 3);
}
function carousel(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); world.add(g);
  const roofT = ctex(256, 64, (c, w, h) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#c62d2d' : '#f3efe6'; c.fillRect(i * 16, 0, 16, h); } });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(9, 4, 16), new THREE.MeshStandardMaterial({ map: roofT })); roof.position.y = 7; roof.castShadow = true; g.add(roof);
  const pl = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, .6, 32), M.stone); pl.position.y = .3; g.add(pl);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, 6, 12), M.rim); pole.position.y = 3.3; g.add(pole);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; const p = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 5, 6), M.rim); p.position.set(Math.cos(a) * 6.5, 3, Math.sin(a) * 6.5); g.add(p); const h = new THREE.Mesh(new THREE.BoxGeometry(.4, .8, 1.4), new THREE.MeshStandardMaterial({ color: pick([0xf2f2f2, 0x8b5a2b, 0x222222]), roughness: .5 })); h.position.set(Math.cos(a) * 6.5, 1.6, Math.sin(a) * 6.5); h.rotation.y = -a; g.add(h); }
  FX.carousel = g; circ(x, z, 9, 99);
}
function gate(x, z) {
  const colM = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: .6 });
  const xs = [-21, -15, -6.5, 6.5, 15, 21];
  for (const cx of xs) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.7, .8, 9, 20), colM); c.position.set(x + cx, 4.5, z); c.castShadow = true; world.add(c); const cap = new THREE.Mesh(new THREE.BoxGeometry(2, .6, 2), colM); cap.position.set(x + cx, 9.2, z); world.add(cap); circ(x + cx, z, .9); }
  const ent = new THREE.Mesh(new THREE.BoxGeometry(46, 2.2, 3), colM); ent.position.set(x, 10.6, z); ent.castShadow = true; world.add(ent);
  const signT = ctex(1024, 128, (c, w, h) => { c.fillStyle = '#f1ede4'; c.fillRect(0, 0, w, h); c.fillStyle = '#2b4d7a'; c.font = 'bold 76px serif'; c.textAlign = 'center'; c.fillText('ПАРК ГОРЬКОГО', w / 2, 92); });
  const s = new THREE.Mesh(new THREE.PlaneGeometry(26, 2.2), new THREE.MeshStandardMaterial({ map: signT })); s.position.set(x, 10.6, z + 1.52); world.add(s);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(.01, 12, 3, 3), colM); ped.rotation.z = Math.PI / 2; ped.rotation.y = Math.PI / 2; ped.scale.set(1, 1, .25); ped.position.set(x, 13, z); world.add(ped);
  for (const s2 of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(18, 2.6, .8), colM); w.position.set(x + s2 * 33, 1.3, z); world.add(w); boxC(x + s2 * 33 - 9, z - .5, x + s2 * 33 + 9, z + .5); }
}

/* ---------------- vehicles ---------------- */
function extr(pts, width, mat, bevel = .06) {
  const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(width - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
const quad = (grp, w, h, x, y, z, ry, rx = 0, mat = M.glass) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); grp.add(m); return m; };
const boxM = (grp, w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; grp.add(m); return m; };
const wheelGeo = r => { const t = new THREE.CylinderGeometry(r, r, .24, 22); t.rotateZ(Math.PI / 2); const rim = new THREE.CylinderGeometry(r * .62, r * .62, .26, 14); rim.rotateZ(Math.PI / 2); return [t, rim]; };
function addWheels(g, r, xs, zs) {
  const [tg, rg] = wheelGeo(r); const wheels = [];
  for (const x of xs) for (const z of zs) { const w = new THREE.Group(); w.position.set(x, r, z); const a = new THREE.Mesh(tg, M.tire); a.castShadow = true; w.add(a); const b = new THREE.Mesh(rg, M.rim); b.position.x = x > 0 ? .01 : -.01; w.add(b); const sp = new THREE.Mesh(new THREE.BoxGeometry(.27, r * 1.1, .07), M.rim); w.add(sp); g.add(w); wheels.push(w); }
  return wheels;
}
function makeVan(color) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = new THREE.MeshPhysicalMaterial({ color, roughness: .28, metalness: .25, clearcoat: .8, clearcoatRoughness: .2 });
  inner.add(extr([[-2.95, .45], [2.9, .45], [2.96, .95], [2.88, 1.25], [2.4, 1.42], [1.78, 2.28], [1.55, 2.5], [-2.88, 2.56], [-2.96, 2.45]], 2.0, body));
  const a = -Math.atan2(.62, .86), nY = -Math.sin(a), nZ = Math.cos(a);
  quad(inner, 1.78, 1.0, 0, 1.85 + nY * .07, 2.09 + nZ * .07, 0, a);
  for (const s of [-1, 1]) {
    const X = s * 1.07, ry = s * Math.PI / 2;
    quad(inner, .72, .62, X, 1.95, 1.3, ry);
    for (const z of [-2.2, -1.1, 0]) quad(inner, .95, .6, X, 1.95, z, ry);
    quad(inner, .02, 1.7, X, 1.3, .6, ry, 0, M.dark);
    boxM(inner, .1, .26, .22, s * 1.14, 1.9, 1.7, M.dark);
    boxM(inner, .42, .16, .1, s * .72, 1.12, 2.94, M.head);
    boxM(inner, .12, .5, .06, s * .93, 1.25, -2.99, M.tail);
    quad(inner, .78, .6, s * .45, 1.95, -3.03, Math.PI);
  }
  boxM(inner, 1.0, .32, .06, 0, 1.0, 2.98, M.dark); boxM(inner, 2.06, .3, .26, 0, .58, 2.9, M.dark); boxM(inner, 2.06, .28, .2, 0, .55, -2.96, M.dark); boxM(inner, 1.8, .35, 5.4, 0, .45, 0, M.dark);
  const plate = ctex(256, 56, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.strokeStyle = '#000'; c.lineWidth = 4; c.strokeRect(2, 2, w - 4, h - 4); c.fillStyle = '#0057b7'; c.fillRect(4, 4, 30, h - 8); c.fillStyle = '#000'; c.font = 'bold 38px monospace'; c.fillText('AX' + (1000 + Math.random() * 8999 | 0) + 'KT', 42, 42); });
  quad(inner, .52, .12, 0, .62, 3.04, 0, 0, new THREE.MeshStandardMaterial({ map: plate }));
  const wheels = addWheels(inner, .37, [-.9, .9], [1.95, -1.75]);
  return { g, inner, wheels, len: 2.95, wid: 1.0 };
}
const CAR_COLS = [0x1d1f22, 0xe9e9e6, 0x8d9196, 0x7a1c1c, 0x1f3c66, 0x2d4a3a, 0xb8a27a, 0x4a4f55, 0xc0c4c8];
function makeCar(color) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = new THREE.MeshPhysicalMaterial({ color, roughness: .25, metalness: .45, clearcoat: 1, clearcoatRoughness: .15 });
  const L = rr(.94, 1.06);
  inner.add(extr([[-2.25, .34], [2.25, .34], [2.3, .62], [2.18, .84], [1.1, .96], [-1.25, .99], [-2.2, .96], [-2.3, .7]], 1.8, body));
  inner.add(extr([[1.12, .95], [.38, 1.38], [-.9, 1.40], [-1.6, .98]], 1.6, M.glass, .03));
  inner.add(extr([[.5, 1.33], [.36, 1.44], [-.9, 1.46], [-1.08, 1.33]], 1.64, body, .03));
  for (const s of [-1, 1]) { boxM(inner, .38, .12, .08, s * .62, .75, 2.27, M.head); boxM(inner, .4, .12, .06, s * .6, .82, -2.29, M.tail); boxM(inner, .08, .14, .16, s * .95, 1.0, .95, body); }
  boxM(inner, 1.86, .22, .2, 0, .42, 2.22, M.dark); boxM(inner, 1.86, .22, .2, 0, .42, -2.24, M.dark);
  const wheels = addWheels(inner, .32, [-.8, .8], [1.4, -1.35]);
  inner.scale.set(1, 1, L);
  return { g, inner, wheels, len: 2.3 * L, wid: .92 };
}

/* parked cars */
for (const r of ROADS) {
  const along = r.d === 'z';
  const from = along ? r.z1 : r.x1, to = along ? r.z2 : r.x2;
  for (const side of [-1, 1]) {
    let p = from + rr(6, 20);
    while (p < to - 6) {
      const c = along ? (side > 0 ? r.x2 - 1.4 : r.x1 + 1.4) : (side > 0 ? r.z2 - 1.4 : r.z1 + 1.4);
      const x = along ? c : p, z = along ? p : c;
      const nearX = ROADS.some(o => o !== r && x > o.x1 - 10 && x < o.x2 + 10 && z > o.z1 - 10 && z < o.z2 + 10);
      if (!nearX && rnd() < .55) {
        const car = makeCar(pick(CAR_COLS)); car.g.position.set(x, 0, z); car.g.rotation.y = along ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2); world.add(car.g);
        along ? boxC(x - 1, z - 2.35, x + 1, z + 2.35, 1.5) : boxC(x - 2.35, z - 1, x + 2.35, z + 1, 1.5);
      }
      p += rr(5.4, 7);
    }
  }
}
buildInstances();


/* ---------------- navigation grid for vans ---------------- */
const NC = 3, NW = Math.ceil((B.x2 - B.x1) / NC), NH = Math.ceil((B.z2 - B.z1) / NC);
const navBlk = new Uint8Array(NW * NH), navD = new Int32Array(NW * NH), navQ = new Int32Array(NW * NH);
for (let j = 0; j < NH; j++) for (let i = 0; i < NW; i++) navBlk[j * NW + i] = blocked(B.x1 + (i + .5) * NC, B.z1 + (j + .5) * NC, 2.0) ? 1 : 0;
const cellOf = (x, z) => [clamp(Math.floor((x - B.x1) / NC), 0, NW - 1), clamp(Math.floor((z - B.z1) / NC), 0, NH - 1)];
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function buildFlow(x, z) {
  navD.fill(1e9); let [ci, cj] = cellOf(x, z);
  if (navBlk[cj * NW + ci]) { let found = false; for (let r = 1; r < 6 && !found; r++) for (let dj = -r; dj <= r && !found; dj++) for (let di = -r; di <= r; di++) { const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < NW && j < NH && !navBlk[j * NW + i]) { ci = i; cj = j; found = true; break; } } }
  let h = 0, tl = 0; const s0 = cj * NW + ci; navD[s0] = 0; navQ[tl++] = s0;
  while (h < tl) {
    const c = navQ[h++], i = c % NW, j = (c / NW) | 0, d = navD[c] + 1;
    for (const [di, dj] of NB) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NW || b >= NH) continue; const n = b * NW + a; if (navBlk[n] || navD[n] <= d) continue; if (di && dj && (navBlk[j * NW + a] || navBlk[b * NW + i])) continue; navD[n] = d; navQ[tl++] = n; }
  }
}
function flowTarget(x, z, steps) {
  let [i, j] = cellOf(x, z);
  for (let s = 0; s < steps; s++) {
    let best = navD[j * NW + i], bi = i, bj = j;
    for (const [di, dj] of NB) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NW || b >= NH) continue; const d = navD[b * NW + a]; if (d < best) { best = d; bi = a; bj = b; } }
    if (bi === i && bj === j) break; i = bi; j = bj;
  }
  return [B.x1 + (i + .5) * NC, B.z1 + (j + .5) * NC, navD[j * NW + i]];
}
function clearLine(ax, az, bx, bz) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 2); for (let k = 1; k < n; k++) { const f = k / n; if (blocked(ax + (bx - ax) * f, az + (bz - az) * f, 1.3)) return false; } return true; }
let flowT = 0;

/* ---------------- traffic ---------------- */
const LANES = [];
for (const r of ROADS) {
  if (r.d === 'z') { const c = (r.x1 + r.x2) / 2; LANES.push({ d: 'z', c: c + 3.3, from: r.z2, to: r.z1, sgn: -1 }, { d: 'z', c: c - 3.3, from: r.z1, to: r.z2, sgn: 1 }); }
  else { const c = (r.z1 + r.z2) / 2; LANES.push({ d: 'x', c: c + 3, from: r.x1, to: r.x2, sgn: 1 }, { d: 'x', c: c - 3, from: r.x2, to: r.x1, sgn: -1 }); }
}
const traffic = [];
for (let i = 0; i < 16; i++) {
  const L = LANES[i % LANES.length]; const car = makeCar(pick(CAR_COLS)); scene.add(car.g);
  traffic.push({ ...car, L, s: rr(0, 1), v: 10, vmax: rr(9, 13), x: 0, z: 0, h: 0 });
}
function laneXZ(t) { const L = t.L, p = lerp(L.from, L.to, t.s); if (L.d === 'z') { t.x = L.c; t.z = p; t.h = L.sgn > 0 ? 0 : Math.PI; } else { t.x = p; t.z = L.c; t.h = L.sgn > 0 ? Math.PI / 2 : -Math.PI / 2; } }

/* ---------------- loading ---------------- */
async function fetchBuf(url, onp) {
  if (window.__A && window.__A[url]) { const b = atob(window.__A[url]); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); onp(u.length); return u.buffer; }
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  if (!r.body) return r.arrayBuffer();
  const rd = r.body.getReader(); const parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onp(n); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out.buffer;
}
const SIZES = { k: 125370,  v: 2441259, a: 2763029, h: 85078 }; const got = { v: 0, a: 0, h: 0, k: 0 };
const prog = () => { const t = (got.v + got.a + got.h + got.k) / (SIZES.v + SIZES.a + SIZES.h + SIZES.k); $('lbar').style.width = Math.min(100, t * 100).toFixed(0) + '%'; $('ltxt').textContent = 'Загрузка Валеры… ' + ((got.v + got.a + got.h + got.k) / 1048576).toFixed(1) + ' / ' + ((SIZES.v + SIZES.a + SIZES.h + SIZES.k) / 1048576).toFixed(1) + ' МБ'; };
const loader = new GLTFLoader();
const [bufV, bufA, bufH, bufK] = await Promise.all([
  fetchBuf('./assets/valera.json', n => { got.v = n; prog(); }),
  fetchBuf('./assets/anims.json', n => { got.a = n; prog(); }),
  fetchBuf('./assets/valera_head.jpg', n => { got.h = n; prog(); }),
  fetchBuf('./assets/katya_head.jpg', n => { got.k = n; prog(); }),
]);
function toGLB(ab) { // embedded-glTF JSON -> GLB in memory (no data: fetches)
  if (new DataView(ab).getUint32(0, true) === 0x46546C67) return ab;
  const j = JSON.parse(new TextDecoder().decode(ab)); const b64 = j.buffers[0].uri.split(',')[1]; delete j.buffers[0].uri;
  const bs = atob(b64); let bl = bs.length; const pad = (4 - bl % 4) % 4; const bin = new Uint8Array(bl + pad); for (let i = 0; i < bl; i++) bin[i] = bs.charCodeAt(i);
  let js = new TextEncoder().encode(JSON.stringify(j)); const jp = (4 - js.length % 4) % 4; const jsP = new Uint8Array(js.length + jp).fill(32); jsP.set(js);
  const total = 12 + 8 + jsP.length + 8 + bin.length, out = new ArrayBuffer(total), dv = new DataView(out), u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsP.length, true); dv.setUint32(16, 0x4E4F534A, true); u8.set(jsP, 20);
  const o = 20 + jsP.length; dv.setUint32(o, bin.length, true); dv.setUint32(o + 4, 0x004E4942, true); u8.set(bin, o + 8); return out;
}
$('ltxt').textContent = 'Собираю Валеру…';
const gltfV = await loader.parseAsync(toGLB(bufV), './assets/'); const gltfA = await loader.parseAsync(toGLB(bufA), './assets/');
const headBmp = await createImageBitmap(new Blob([bufH], { type: 'image/jpeg' }));
const kHeadBmp = await createImageBitmap(new Blob([bufK], { type: 'image/jpeg' }));
const kHeadTex = new THREE.Texture(kHeadBmp); kHeadTex.flipY = false; kHeadTex.colorSpace = THREE.SRGBColorSpace; kHeadTex.needsUpdate = true;
const headTex = new THREE.Texture(headBmp); headTex.flipY = false; headTex.colorSpace = THREE.SRGBColorSpace; headTex.needsUpdate = true;

/* ---------------- Valera ---------------- */
function tracksuit(top) { // тёмный спортивный костюм с белыми лампасами
  const m = new THREE.MeshStandardMaterial({ color: 0x1c1f26, roughness: .55, metalness: .05 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying vec3 vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vN0=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying vec3 vN0;')
      .replace('#include <map_fragment>', top ? `if(vP.y<0.97)discard;
        float side=vN0.x*sign(vP.x);
        float st=step(0.24,abs(vP.x))*smoothstep(0.80,0.9,side);
        float zip=(1.0-smoothstep(0.004,0.008,abs(vP.x)))*step(0.6,vN0.z)*step(1.0,vP.y);
        float cuff=step(0.24,abs(vP.x))*step(abs(vP.x),0.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.92),max(st,zip*0.6));`
      : `float side=vN0.x*sign(vP.x);
        float st=smoothstep(0.84,0.92,side)*step(vP.y,1.0);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.92),st);`);
  };
  return m;
}
const valera = gltfV.scene; valera.scale.setScalar(1.02);
let headMesh;
valera.traverse(o => {
  if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
  if (o.name === 'Wolf3D_Head') { o.userData.origMat = o.material.clone(); o.material.map = headTex; o.material.needsUpdate = true; headMesh = o; }
  if (o.name === 'Wolf3D_Beard' || o.material.name === 'Wolf3D_Headwear') o.visible = false;
  if (o.name === 'Wolf3D_Outfit_Top' || o.name === 'Wolf3D_Outfit_Bottom') o.material = tracksuit(o.name === 'Wolf3D_Outfit_Top');
});
{ // short hair with fade, as a shell over the head
  const hb = (headMesh.geometry.computeBoundingBox(), headMesh.geometry.boundingBox);
  const hm = new THREE.MeshStandardMaterial({ color: 0x2b2119, roughness: .8, transparent: true });
  hm.onBeforeCompile = sh => {
    sh.uniforms.hbMin = { value: hb.min }; sh.uniforms.hbMax = { value: hb.max };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;').replace('#include <begin_vertex>', 'vec3 transformed=position+normal*0.005;vB=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;uniform vec3 hbMin;uniform vec3 hbMax;float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}')
      .replace('#include <map_fragment>', `vec3 q=(vB-hbMin)/(hbMax-hbMin);
      float front=smoothstep(0.45,0.95,q.z);
      float line=mix(0.6,0.765,front);
      float sideFade=smoothstep(0.30,0.47,abs(q.x-0.5));
      float lineS=line+sideFade*0.07;
      float a=smoothstep(lineS-0.012,lineS+0.025,q.y);
      float fadeA=mix(1.0,0.45,sideFade*(1.0-smoothstep(lineS+0.05,lineS+0.13,q.y)));
      float n=hh(floor(vB.xz*1100.0)+floor(vB.y*400.0));
      diffuseColor.rgb*=0.7+0.6*n;
      diffuseColor.a=a*fadeA*(0.85+0.15*n);
      if(diffuseColor.a<0.05)discard;`);
  };
  var hairMesh = new THREE.SkinnedMesh(headMesh.geometry, hm); hairMesh.bind(headMesh.skeleton, headMesh.bindMatrix); hairMesh.frustumCulled = false; hairMesh.castShadow = true; hairMesh.name = 'ValeraHair'; headMesh.parent.add(hairMesh);
}
scene.add(valera);
let srcHips, tgtHips; gltfA.scene.traverse(o => { if (o.name === 'mixamorigHips') srcHips = o; }); valera.traverse(o => { if (o.name === 'Hips') tgtHips = o; });
const corr = tgtHips.quaternion.clone().multiply(srcHips.quaternion.clone().invert());
const CL = {};
for (const a0 of gltfA.animations) {
  const a = a0.clone(); a.tracks = a.tracks.filter(t => t.name.endsWith('.quaternion')).map(t => {
    t = t.clone(); t.name = t.name.replace('mixamorig', '');
    if (t.name === 'Hips.quaternion') { const v = t.values, q = new THREE.Quaternion(); for (let i = 0; i < v.length; i += 4) { q.fromArray(v, i); q.premultiply(corr); q.toArray(v, i); } }
    return t;
  }); CL[a.name] = a;
}
const mixer = new THREE.AnimationMixer(valera);
const A = { idle: mixer.clipAction(CL.Idle), run: mixer.clipAction(CL.Run), walk: mixer.clipAction(CL.Walk) };
for (const k in A) { A[k].play(); A[k].setEffectiveWeight(0); }
A.idle.setEffectiveWeight(1);


/* ---------------- officers (выбегают из бусика) ---------------- */
const camo = ctex(256, 256, (g, w, h) => {
  g.fillStyle = '#5b6340'; g.fillRect(0, 0, w, h);
  const cols = ['#3f4a2c', '#7a7550', '#2e3324', '#6b7048'];
  for (let i = 0; i < 260; i++) { g.fillStyle = cols[i % 4]; const x = Math.random() * w, y = Math.random() * h; for (let k = 0; k < 4; k++) g.fillRect((x + rr(-8, 8)) | 0, (y + rr(-8, 8)) | 0, rr(4, 12) | 0, rr(4, 10) | 0); }
});
camo.repeat.set(2, 2);
const camoM = new THREE.MeshStandardMaterial({ map: camo, roughness: .9 });
const officerBase = (() => {
  const o = SkeletonUtils.clone(valera); o.scale.setScalar(1.0);
  let head = null;
  o.traverse(m => {
    if (!m.isMesh) return; m.frustumCulled = false; m.castShadow = true;
    if (m.name === 'ValeraHair') m.visible = false;
    if (m.name === 'Wolf3D_Head') { m.material = headMesh.userData.origMat; }
    if (m.name === 'Wolf3D_Outfit_Top' || m.name === 'Wolf3D_Outfit_Bottom') m.material = camoM;
    if (m.name === 'Wolf3D_Outfit_Footwear') { m.material = m.material.clone(); m.material.color.setHex(0x1b1b1b); }
  });
  o.traverse(b => { if (b.isBone && b.name === 'Head') head = b; });
  if (head) { // кепка
    const cap = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(.105, .118, .085, 18), camoM); crown.position.y = .175; cap.add(crown);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(.17, .012, .09), camoM); brim.position.set(0, .14, .11); cap.add(brim);
    head.add(cap);
  }
  return o;
})();
const officers = [];
function spawnOfficer(v, k) {
  const m = SkeletonUtils.clone(officerBase); m.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; } });
  scene.add(m);
  const mx = new THREE.AnimationMixer(m); const run = mx.clipAction(CL.Run), idle = mx.clipAction(CL.Idle); run.play(); idle.play(); idle.setEffectiveWeight(0); run.time = rnd();
  const fx = Math.sin(v.h), fz = Math.cos(v.h), rx = -fz, rz = fx;
  const o = { hits: 0, down: 0, fall: 0, grab: 0, conf: 0, m, mx, run, idle, van: v, x: v.x + rx * 1.7 + fx * (k ? -.9 : .6), z: v.z + rz * 1.7 + fz * (k ? -.9 : .6), face: Math.atan2(rx, rz), sp: 0, life: 0, mode: 'run', delay: k * .45 };
  m.position.set(o.x, 0, o.z); m.visible = o.delay <= 0; officers.push(o); return o;
}
function removeOfficer(o) { scene.remove(o.m); o.mx.stopAllAction(); officers.splice(officers.indexOf(o), 1); }
function shout() {
  noiseHit(.35, 260, .5);
  try { const u = new SpeechSynthesisUtterance(pick(['Стоять!', 'Стой!', 'Мужчина, стоять!'])); u.lang = 'ru-RU'; u.rate = 1.2; u.pitch = .7; u.volume = .9; speechSynthesis.speak(u); } catch (e) {}
}

function punch() {
  if (state !== 'play' || P.punchCD > 0 || P.stun > 0) return;
  P.punchT = .34; P.punchCD = .42; P.hitDone = false; P.st = Math.max(0, P.st - 4);
  noiseHit(.08, 1400, .18);
}
function resolvePunch() {
  P.hitDone = true; let hit = false;
  const fx = Math.sin(P.face), fz = Math.cos(P.face);
  for (const o of officers) {
    if (o.down > 0 || o.delay > 0) continue;
    const dx = o.x - P.x, dz = o.z - P.z, d = Math.hypot(dx, dz); if (d > 1.9) continue;
    if ((dx * fx + dz * fz) / (d || 1) < .35) continue;
    o.hits++; o.down = o.hits >= 3 ? 6 : 2.6; o.fall = 0; o.grab = 0; o.face = Math.atan2(-dx, -dz);
    tmpP.x = o.x + dx / (d || 1) * 1.4; tmpP.z = o.z + dz / (d || 1) * 1.4; resolve(tmpP, .36, 0); o.x = tmpP.x; o.z = tmpP.z; o.m.position.set(o.x, 0, o.z);
    hit = true;
  }
  if (hit) { noiseHit(.18, 160, .9, 'lowpass'); noiseHit(.06, 2500, .3); toast(pick(['БАЦ!', 'ХРЯСЬ!', 'ПОЛУЧАЙ!', 'НОКДАУН!']), 600); }
}
let sayT = 0;
function sayPhrase() {
  if (state !== 'play' || P.sayCD > 0) return;
  P.sayCD = 2.2; sayT = 2.2;
  const b = $('bubble'); b.classList.remove('hide');
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance('Ану поставь назад!'); u.lang = 'ru-RU'; u.rate = 1.05; u.pitch = .75; u.volume = 1; const v = speechSynthesis.getVoices().find(v => /^ru/i.test(v.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } catch (e) {}
  for (const o of officers) if (Math.hypot(o.x - P.x, o.z - P.z) < 12 && o.down <= 0) { o.conf = 1.3; o.grab = 0; }
}
const headV = new THREE.Vector3();
function updateBubble(dt) {
  const b = $('bubble'); if (sayT <= 0) { b.classList.add('hide'); return; }
  sayT -= dt; headV.set(P.x, P.y + 2.25, P.z).project(camera);
  if (headV.z > 1) { b.classList.add('hide'); return; }
  b.style.left = ((headV.x * .5 + .5) * innerWidth) + 'px'; b.style.top = ((-headV.y * .5 + .5) * innerHeight) + 'px';
}
const BN = {}; valera.traverse(o => { if (o.isBone) BN[o.name] = o; });
const pq = new THREE.Quaternion(), aimQ = new THREE.Quaternion(), aimD = new THREE.Vector3(), YUP = new THREE.Vector3(0, 1, 0), QI = new THREE.Quaternion();
function applyPunchPose() {
  if (!(P.punchT > 0) || !BN.RightArm) return;
  const k = 1 - P.punchT / .34, w = Math.sin(Math.min(1, k * 1.6) * Math.PI * .5) * (k < .7 ? 1 : 1 - (k - .7) / .3);
  valera.updateMatrixWorld(true);
  aimD.set(Math.sin(P.face) - Math.cos(P.face) * .12, .22, Math.cos(P.face) + Math.sin(P.face) * .12).normalize();
  BN.RightArm.parent.getWorldQuaternion(pq); aimQ.setFromUnitVectors(YUP, aimD); pq.invert().multiply(aimQ);
  BN.RightArm.quaternion.slerp(pq, w); BN.RightForeArm.quaternion.slerp(QI, w * .9);
  if (BN.Spine2) { BN.Spine2.rotateY(-.35 * w); }
}

function updateOfficers(dt) {
  for (const o of [...officers]) {
    if (o.delay > 0) { o.delay -= dt; if (o.delay <= 0) o.m.visible = true; else continue; }
    o.life += dt;
    if (o.down > 0) { // лежит после удара
      o.down -= dt; o.fall = Math.min(1, o.fall + dt * 5); if (o.down <= 0 && o.hits >= 3) { removeOfficer(o); continue; }
      o.run.setEffectiveWeight(0); o.idle.setEffectiveWeight(1); o.mx.update(dt); o.m.rotation.set(-1.45 * o.fall, o.face, 0, 'YXZ'); o.m.position.y = .12 * o.fall; o.sp = 0; o.grab = 0; continue;
    }
    if (o.fall > 0) { o.fall = Math.max(0, o.fall - dt * 2.5); o.m.rotation.set(-1.45 * o.fall, o.face, 0, 'YXZ'); o.m.position.y = .12 * o.fall; o.mx.update(dt); continue; }
    if (o.conf > 0) o.conf -= dt;
    const dx = P.x - o.x, dz = P.z - o.z, dist = Math.hypot(dx, dz);
    let tx = P.x, tz = P.z, want = Math.min(6.5 + t * .012, 8.7);
    if (state !== 'play' || o.conf > 0) want = 0;
    if (o.mode === 'run' && dist < 1.3) want = Math.min(want, 2);
    if (o.mode === 'run' && (o.life > 16 || dist > 55)) { o.mode = 'back'; }
    if (o.mode === 'back') { tx = o.van.x; tz = o.van.z; want = 4.2; if (Math.hypot(tx - o.x, tz - o.z) < 2.6) { removeOfficer(o); continue; } }
    if (o.mode === 'run' && !(dist < 30 && clearLine(o.x, o.z, P.x, P.z))) { const ft = flowTarget(o.x, o.z, 2); if (ft[2] < 1e9) { tx = ft[0]; tz = ft[1]; } }
    if (o.mode === 'back' && !clearLine(o.x, o.z, tx, tz)) { want = 0; removeOfficer(o); continue; }
    const a = Math.atan2(tx - o.x, tz - o.z); o.face += wrapA(a - o.face) * Math.min(1, dt * 10);
    o.sp += clamp(want - o.sp, -14 * dt, 7 * dt);
    tmpP.x = o.x + Math.sin(o.face) * o.sp * dt; tmpP.z = o.z + Math.cos(o.face) * o.sp * dt;
    resolve(tmpP, .36, 0); resolve(tmpP, .36, 0);
    for (const w of officers) if (w !== o) { const ex = tmpP.x - w.x, ez = tmpP.z - w.z, d = Math.hypot(ex, ez); if (d < .8 && d > 0) { tmpP.x += ex / d * (.8 - d) * .5; tmpP.z += ez / d * (.8 - d) * .5; } }
    for (const v of vans) pushOBB(tmpP, .36, v, v.len, v.wid);
    o.x = tmpP.x; o.z = tmpP.z;
    o.m.position.set(o.x, 0, o.z); o.m.rotation.y = o.face;
    const wR = clamp(o.sp / 2, 0, 1); o.run.setEffectiveWeight(wR); o.idle.setEffectiveWeight(1 - wR); o.run.timeScale = clamp(o.sp / 6.4, .6, 1.4);
    o.mx.update(dt);
    if (state === 'play' && !P.car && o.mode === 'run' && dist < 1.15 && P.y < 1.2 && o.conf <= 0) { o.grab += dt; if (o.grab > .1 && o.grab - dt <= .1) toast('СХВАТИЛИ! БЕЙ! (ЛКМ)', 900); if (o.grab > .75) { caughtBy = o; endGame(false); } } else o.grab = Math.max(0, o.grab - dt * 2);
  }
  // van leaves again once its team is back
  for (const v of vans) if (v.mode === 'parked' && v.deployed && !officers.some(o => o.van === v)) { v.mode = 'drive'; v.deployed = false; v.cool = 14; }
}


/* ---------------- угон машины ---------------- */
function nearCar() { let best = null, bd = 4.2; for (const c of traffic) { if (c.player) continue; const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } } return best; }
function toggleCar() {
  if (state !== 'play') return;
  if (P.car) { exitCar(); return; }
  const c = nearCar(); if (!c || P.stun > 0) return;
  c.player = true; c.abandoned = false; c.hp = c.hp ?? 100; P.car = c; valera.visible = false; P.st = Math.min(100, P.st + 20);
  noiseHit(.2, 300, .5); toast('УГНАЛ! (E — выйти)', 1400); honk();
}
function exitCar(forced) {
  const c = P.car; if (!c) return; P.car = null; c.player = false; c.abandoned = true; c.v = 0;
  const fx = Math.sin(c.h), fz = Math.cos(c.h); tmpP.x = c.x + fz * 2.3; tmpP.z = c.z - fx * 2.3; resolve(tmpP, .38, 0); resolve(tmpP, .38, 0);
  P.x = tmpP.x; P.z = tmpP.z; P.vx = P.vz = 0; P.face = c.h; valera.visible = true;
  if (forced) toast('МАШИНА РАЗБИТА!', 1400);
}
function updateDrive(dt) {
  const c = P.car; let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz += 1; if (keys.KeyS || keys.ArrowDown) iz -= 1; if (keys.KeyA || keys.ArrowLeft) ix -= 1; if (keys.KeyD || keys.ArrowRight) ix += 1;
  ix += touchMove.x; iz -= touchMove.y; jumpQ = false;
  const max = (keys.ShiftLeft || keys.ShiftRight || touchRun) ? 26 : 19;
  if (iz > .1) c.v += (c.v < 0 ? 18 : 9) * iz * dt; else if (iz < -.1) c.v += (c.v > .5 ? 18 : 6) * iz * dt; else c.v -= c.v * 1.2 * dt;
  if (keys.Space) c.v -= c.v * 3 * dt;
  c.v = clamp(c.v, -7, max);
  c.h = wrapA(c.h - ix * 1.6 * clamp(Math.abs(c.v) / 5, 0, 1) * Math.sign(c.v) * dt);
  const ox = c.x, oz = c.z; c.x += Math.sin(c.h) * c.v * dt; c.z += Math.cos(c.h) * c.v * dt;
  let hit = false;
  for (const o of [-1.4, 0, 1.4]) { tmpP.x = c.x + Math.sin(c.h) * o; tmpP.z = c.z + Math.cos(c.h) * o; const bx0 = tmpP.x, bz0 = tmpP.z; if (resolve(tmpP, .95, 0)) { hit = true; c.x += tmpP.x - bx0; c.z += tmpP.z - bz0; } }
  for (const o of traffic) if (o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 4.2) { const d = Math.hypot(o.x - c.x, o.z - c.z) || 1; c.x += (c.x - o.x) / d * (4.2 - d) * .5; c.z += (c.z - o.z) / d * (4.2 - d) * .5; if (Math.abs(c.v) > 6) hit = true; o.v = 0; }
  for (const v of vans) { const d = Math.hypot(v.x - c.x, v.z - c.z); if (d < 4.6) { c.x += (c.x - v.x) / (d || 1) * (4.6 - d) * .6; c.z += (c.z - v.z) / (d || 1) * (4.6 - d) * .6; if (!c.ramT) { c.hp -= 18; c.ramT = .8; v.stun = Math.max(v.stun, .8); noiseHit(.3, 120, .9, 'lowpass'); } if (Math.abs(c.v) < 2.5 && d < 4.4 && state === 'play') { caughtBy = v; toast('БЛОКИРОВАЛИ!', 1500); endGame(false); return; } } }
  if (c.ramT > 0) c.ramT = Math.max(0, c.ramT - dt);
  if (hit && Math.abs(c.v) > 4) { c.hp -= Math.abs(c.v) * 1.6; noiseHit(.3, 140, .8, 'lowpass'); c.v *= -.25; }
  for (const o of officers) if (o.down <= 0 && Math.abs(c.v) > 3.5) { const dx = o.x - c.x, dz = o.z - c.z; const lz = dx * Math.sin(c.h) + dz * Math.cos(c.h), lx = dx * Math.cos(c.h) - dz * Math.sin(c.h); if (Math.abs(lx) < 1.3 && Math.abs(lz) < 2.7) { o.hits = 3; o.down = 6; o.fall = 0; o.face = c.h + Math.PI; noiseHit(.2, 180, .8, 'lowpass'); } }
  c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.h; for (const w of c.wheels) w.rotation.x += c.v * dt / .32;
  P.ran += Math.hypot(c.x - ox, c.z - oz); P.vx = Math.sin(c.h) * c.v; P.vz = Math.cos(c.h) * c.v; P.x = c.x; P.z = c.z; P.y = 0; P.face = c.h;
  P.st = clamp(P.st + 12 * dt, 0, 100);
  if (c.eng0 === undefined && AC) { const o = AC.createOscillator(); o.type = 'sawtooth'; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; const g = AC.createGain(); g.gain.value = 0; o.connect(f); f.connect(g); g.connect(master); o.start(); c.eng0 = { o, g }; }
  if (c.eng0) { c.eng0.o.frequency.value = 55 + Math.abs(c.v) * 6; c.eng0.g.gain.value = .07; }
  if (c.hp <= 0) { if (c.eng0) c.eng0.g.gain.value = 0; exitCar(true); }
}

/* ---------------- Катя-барабанщица ---------------- */
// Катя: та же реалистичная основа, лицо с фото, длинные волосы, чёрная футболка, клетчатая рубашка на поясе, джинсы
const KS = .93;
const katya = SkeletonUtils.clone(valera); katya.scale.set(KS * .95, KS, KS * .95); katya.visible = true;
const hairT = ctex(256, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5a4031'); gr.addColorStop(1, '#8a6a4e'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1600; i++) { const x = Math.random() * w, len = h * rr(.6, 1); const v = rr(60, 170) | 0; g.strokeStyle = `rgb(${v + 30},${v + 8},${v - 20})`; g.globalAlpha = rr(.3, .8); g.lineWidth = rr(.8, 2); g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rr(-5, 5), len * .4, x + rr(-7, 7), len * .7, x + rr(-5, 5), len); g.stroke(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) g.lineTo(x, h - rr(4, 34)); g.lineTo(w, h); g.closePath(); g.fill(); g.globalCompositeOperation = 'source-over';
});
hairT.wrapS = THREE.RepeatWrapping; hairT.repeat.set(3, 1);
const hairM = new THREE.MeshStandardMaterial({ map: hairT, color: 0x4a3c34, roughness: .7, side: THREE.DoubleSide, alphaTest: .35, transparent: false });
const tshirt = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: .85 }); tshirt.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <map_fragment>', 'if(vP.y<0.97)discard;'); };
const denim = ctex(128, 128, (g, w, h) => { noise(g, w, h, [70, 82, 104], 30); for (let i = 0; i < 400; i++) { g.strokeStyle = 'rgba(200,210,230,.12)'; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); g.lineTo(x + 6, y + 6); g.stroke(); } });
const jeansM = new THREE.MeshStandardMaterial({ map: denim, roughness: .9 });
const plaid = ctex(128, 128, (g, w, h) => { g.fillStyle = '#a3161d'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.55)'; for (let i = 0; i < 4; i++) { g.fillRect(i * 32 + 8, 0, 12, h); g.fillRect(0, i * 32 + 8, w, 12); } g.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 4; i++) { g.fillRect(i * 32 + 24, 0, 3, h); g.fillRect(0, i * 32 + 24, w, 3); } });
plaid.repeat.set(4, 1);
katya.traverse(m => {
  if (!m.isMesh) return; m.frustumCulled = false; m.castShadow = true;
  if (m.name === 'ValeraHair') m.visible = false;
  if (m.name === 'Wolf3D_Head') { m.material = headMesh.userData.origMat.clone(); m.material.map = kHeadTex; }
  if (m.name === 'Wolf3D_Outfit_Top') m.material = tshirt;
  if (m.name === 'Wolf3D_Outfit_Bottom') m.material = jeansM;
});
{
  let hb = null, hip = null; katya.traverse(b => { if (b.isBone && b.name === 'Head') hb = b; if (b.isBone && b.name === 'Hips') hip = b; });
  if (hb) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.108, 24, 14, 0, Math.PI * 2, 0, 1.5), hairM); cap.scale.set(1.04, 1.08, 1.12); cap.rotation.x = -.42; cap.position.set(0, .095, -.02); hb.add(cap);
    const cur = new THREE.Mesh(new THREE.CylinderGeometry(.112, .17, .52, 28, 6, true, Math.PI - 2.25, 4.5), hairM); cur.position.set(0, -.1, -.012); hb.add(cur);
    const capT = ctex(128, 128, (g, w, h) => { g.fillStyle = '#8c7a58'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { const x = Math.random() * w, y = Math.random() * h, r = rr(4, 9); g.fillStyle = '#3b3122'; g.beginPath(); g.ellipse(x, y, r, r * .7, Math.random() * 3, 0, 7); g.fill(); g.fillStyle = '#a8936a'; g.beginPath(); g.ellipse(x, y, r * .45, r * .3, 0, 0, 7); g.fill(); } });
    capT.repeat.set(3, 2);
    const capM = new THREE.MeshStandardMaterial({ map: capT, roughness: .85, side: THREE.DoubleSide });
    const crown = new THREE.Mesh(new THREE.SphereGeometry(.118, 24, 12, 0, Math.PI * 2, 0, 1.3), capM); crown.scale.set(1.02, .95, 1.1); crown.rotation.x = -.18; crown.position.set(0, .11, -.005); hb.add(crown);
    const brim = new THREE.Mesh(new THREE.CircleGeometry(.1, 20, 0, Math.PI), capM); brim.rotation.x = -Math.PI / 2 + .25; brim.scale.set(1, .85, 1); brim.position.set(0, .135, .085); hb.add(brim);
    for (const s2 of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(.045, .4), hairM); f.position.set(s2 * .092, -.1, .045); f.rotation.y = s2 * .65; hb.add(f); }
  }
  if (hip) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(.165, .2, .24, 26, 1, true), new THREE.MeshStandardMaterial({ map: plaid, roughness: .9, side: THREE.DoubleSide })); ring.position.set(0, -.02, -.01); ring.scale.set(1, 1, .82); hip.add(ring);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), ring.material); knot.position.set(0, .06, .15); hip.add(knot);
  }
}
const kMixer = new THREE.AnimationMixer(katya);
const KA = { run: kMixer.clipAction(CL.Run), idle: kMixer.clipAction(CL.Idle) };
KA.run.play(); KA.idle.play();
const KB = {}; katya.traverse(o => { if (o.isBone) KB[o.name] = o; });
const stickGeo = (() => { const a = new THREE.CylinderGeometry(.012, .016, .41, 8); return a; })();
const stickM = new THREE.MeshStandardMaterial({ color: 0xd9b27c, roughness: .5 });
const K = { on: false, x: 0, z: 0, face: 0, sp: 0, life: 0, throwCD: 0, throwT: 0, callT: 0, cool: 0 };
const sticks = [];
function callKatya() {
  if (state !== 'play' || K.on || K.callT > 0) return;
  if (K.cool > 0) { toast('КАТЯ НА РЕПЕТИЦИИ, ПОЗВОНИ ЧЕРЕЗ ' + Math.ceil(K.cool) + ' С', 1300); return; }
  K.callT = 3.2; toast('ЗВОНЮ КАТЕ…', 1600);
  if (AC) for (let i = 0; i < 3; i++) setTimeout(() => { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = 440; o.type = 'sine'; g.gain.value = .08; o.connect(g); g.connect(master); o.start(); o.stop(AC.currentTime + .35); }, i * 900);
}
function katyaArrive() {
  const a = P.face + Math.PI + rr(-.8, .8); let x = P.x + Math.sin(a) * 22, z = P.z + Math.cos(a) * 22;
  for (let k = 0; k < 20 && blocked(x, z, .6); k++) { x = P.x + Math.sin(a + k * .4) * 18; z = P.z + Math.cos(a + k * .4) * 18; }
  Object.assign(K, { on: true, x, z, face: Math.atan2(P.x - x, P.z - z), sp: 0, life: 45, throwCD: 1.5 });
  katya.position.set(x, 0, z); scene.add(katya);
  toast('КАТЯ ПРИБЕЖАЛА НА ПОМОЩЬ!', 1800);
  try { const u = new SpeechSynthesisUtterance('Валера, беги! Я их задержу!'); u.lang = 'ru-RU'; u.pitch = 1.3; speechSynthesis.speak(u); } catch (e) {}
}
function katyaLeave() { K.on = false; scene.remove(katya); K.cool = 60; toast('КАТЕ ПОРА НА РЕПЕТИЦИЮ', 1500); }
function throwStick(tx, ty, tz, tgt) {
  const hx = K.x + Math.sin(K.face) * .3 + Math.cos(K.face) * .25, hz = K.z + Math.cos(K.face) * .3 - Math.sin(K.face) * .25, hy = 1.55;
  const d = Math.hypot(tx - hx, tz - hz), T = clamp(d / 20, .25, 1.1), g = 12;
  const m = new THREE.Mesh(stickGeo, stickM); m.castShadow = true; scene.add(m);
  sticks.push({ m, x: hx, y: hy, z: hz, vx: (tx - hx) / T, vz: (tz - hz) / T, vy: (ty - hy + .5 * g * T * T) / T, life: T + .6, tgt, spin: rr(14, 20) });
  K.throwT = .3; noiseHit(.06, 3000, .15); window.__thr = (window.__thr || 0) + 1;
}
function updateKatya(dt) {
  if (K.cool > 0 && !K.on) K.cool -= dt;
  if (K.callT > 0) { K.callT -= dt; if (K.callT <= 0) katyaArrive(); }
  for (const st of [...sticks]) {
    st.life -= dt; st.vy -= 12 * dt; st.x += st.vx * dt; st.y += st.vy * dt; st.z += st.vz * dt;
    st.m.position.set(st.x, st.y, st.z); st.m.rotation.set(st.spin * st.life, K.face, st.spin * .3 * st.life);
    let done = st.life <= 0 || st.y < .02;
    for (const o of officers) if (!done && o.down <= 0 && o.delay <= 0 && Math.hypot(o.x - st.x, o.z - st.z) < .9 && st.y > .2 && st.y < 2.1) {
      o.hits++; o.down = o.hits >= 3 ? 6 : 3.2; o.fall = 0; o.grab = 0; done = true; noiseHit(.12, 900, .5); noiseHit(.2, 200, .6, 'lowpass'); toast(pick(['ПАЛОЧКОЙ ПО КЕПКЕ!', 'КАТЯ ПОПАЛА!', 'БАРАБАННАЯ ДРОБЬ!']), 700);
    }
    for (const v of vans) if (!done && Math.hypot(v.x - st.x, v.z - st.z) < 3 && st.y < 2.7) { v.stun = Math.max(v.stun, 1.6); v.sp *= .3; done = true; noiseHit(.15, 2200, .4); toast('ПРЯМО В ЛОБОВОЕ!', 700); }
    if (done) { scene.remove(st.m); sticks.splice(sticks.indexOf(st), 1); }
  }
  if (!K.on) return;
  K.life -= dt; if (K.life <= 0 || state === 'end' && caughtBy) { if (K.life <= 0) katyaLeave(); }
  if (!K.on) return;
  // follow Valera, keep a few metres to the side
  const tx = P.x - Math.sin(P.face) * 3 + Math.cos(P.face) * 2.2, tz = P.z - Math.cos(P.face) * 3 - Math.sin(P.face) * 2.2;
  let dx = tx - K.x, dz = tz - K.z, d = Math.hypot(dx, dz);
  if (d > 70) { K.x = tx - Math.sin(P.face) * 15; K.z = tz - Math.cos(P.face) * 15; d = 15; }
  let want = state === 'play' ? clamp(d * 2, 0, 11) : 0; if (d < 1) want = 0;
  if (want > .5) { const a = Math.atan2(dx, dz); K.face += wrapA(a - K.face) * Math.min(1, dt * 8); }
  K.sp += clamp(want - K.sp, -16 * dt, 10 * dt);
  tmpP.x = K.x + Math.sin(K.face) * K.sp * dt; tmpP.z = K.z + Math.cos(K.face) * K.sp * dt; resolve(tmpP, .32, 0); K.x = tmpP.x; K.z = tmpP.z;
  // throw drumsticks
  K.throwCD -= dt; if (K.throwT > 0) K.throwT -= dt;
  if (K.throwCD <= 0 && state === 'play') {
    let best = null, bd = 22;
    for (const o of officers) if (o.down <= 0 && o.delay <= 0 && o.mode === 'run') { const dd = Math.hypot(o.x - K.x, o.z - K.z); if (dd < bd) { bd = dd; best = o; } }
    if (best) { K.face = Math.atan2(best.x - K.x, best.z - K.z); const T = clamp(bd / 20, .25, 1.1); throwStick(best.x + Math.sin(best.face) * best.sp * T, 1.3, best.z + Math.cos(best.face) * best.sp * T, best); K.throwCD = .9; }
    else { let bv = null, bvd = 26; for (const v of vans) { const dd = Math.hypot(v.x - K.x, v.z - K.z); if (dd < bvd && v.stun <= 0) { bvd = dd; bv = v; } } if (bv) { K.face = Math.atan2(bv.x - K.x, bv.z - K.z); throwStick(bv.x, 1.8, bv.z, bv); K.throwCD = 2.2; } else K.throwCD = .4; }
  }
  katya.position.set(K.x, 0, K.z); katya.rotation.y = K.face;
  const wR = clamp(K.sp / 2, 0, 1); KA.run.setEffectiveWeight(wR); KA.idle.setEffectiveWeight(1 - wR); KA.run.timeScale = clamp(K.sp / 6.4, .6, 1.6);
  kMixer.update(dt);
  if (K.throwT > 0 && KB.RightArm) { const w = Math.sin((1 - K.throwT / .3) * Math.PI); katya.updateMatrixWorld(true); aimD.set(Math.sin(K.face), .9, Math.cos(K.face)).normalize(); KB.RightArm.parent.getWorldQuaternion(pq); aimQ.setFromUnitVectors(YUP, aimD); pq.invert().multiply(aimQ); KB.RightArm.quaternion.slerp(pq, w); }
}

/* ---------------- state ---------------- */
const P = { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, ground: true, face: 0, st: 100, exh: false, stun: 0, tilt: 0, ran: 0 };
let camYaw = 0, camPitch = .28, camDist = 4.6;
let state = 'load', t = 0, vans = [], nextVan = 0, caughtBy = null, endT = 0;
const keys = {}; let jumpQ = false;
const touchMove = { x: 0, y: 0 }; let touchRun = false;
const camPos = new THREE.Vector3();
const SPAWNS = [];
for (const r of ROADS) { if (r.d === 'z') for (let z = r.z1 + 10; z < r.z2; z += 20) SPAWNS.push([(r.x1 + r.x2) / 2 + 3, z, r]); else for (let x = r.x1 + 10; x < r.x2; x += 20) SPAWNS.push([x, (r.z1 + r.z2) / 2, r]); }
const gdist = (x, z) => Math.hypot(x - GOAL.x, z - GOAL.z);

function spawnVan(x, z, h) {
  const v = makeVan(pick([0xf2f2ef, 0xf2f2ef, 0xf2f2ef, 0xc9ccd0, 0x26344a, 0x3d4a3c, 0xe8e2d0]));
  scene.add(v.g); Object.assign(v, { x, z, h, sp: 0, stun: 0, stuck: 0, rev: 0, side: rnd() < .5 ? 1 : -1, lean: 0, eng: null });
  v.g.position.set(x, 0, z); v.g.rotation.y = h; vans.push(v); audioVan(v); return v;
}
function spawnNear() {
  // выбираем точку на дороге в стороне, где бусиков ещё нет
  const bear = vans.map(v => Math.atan2(v.x - P.x, v.z - P.z));
  let best = null, bs = -1e9;
  for (const s of SPAWNS) {
    const d = Math.hypot(s[0] - P.x, s[1] - P.z); if (d < 55 || d > 150) continue;
    if (vans.some(v => Math.hypot(v.x - s[0], v.z - s[1]) < 30)) continue;
    const a = Math.atan2(s[0] - P.x, s[1] - P.z);
    let sep = Math.PI; for (const b of bear) sep = Math.min(sep, Math.abs(wrapA(a - b)));
    const sc = sep * 40 - Math.abs(d - 90) * .5 + rnd() * 25;
    if (sc > bs) { bs = sc; best = s; }
  }
  if (!best) { const a = rnd() * 6.28; for (let k = 0; k < 40; k++) { const x = P.x + Math.cos(a + k) * 80, z = P.z + Math.sin(a + k) * 80; if (!blocked(x, z, 3)) { best = [x, z]; break; } } }
  if (!best) return null;
  return [best[0], best[1], Math.atan2(P.x - best[0], P.z - best[1])];
}

function reset() {
  for (const v of vans) { scene.remove(v.g); if (v.eng) v.eng.g.gain.value = 0; } vans = [];
  while (officers.length) removeOfficer(officers[0]);
  if (typeof K !== 'undefined') { if (K.on) scene.remove(katya); Object.assign(K, { on: false, callT: 0, cool: 0 }); for (const st of sticks) scene.remove(st.m); sticks.length = 0; }
  if (P.car) { P.car.player = false; P.car.abandoned = false; P.car = null; } valera.visible = true;
  for (const tr of traffic) { tr.abandoned = false; tr.hp = 100; if (tr.eng0) tr.eng0.g.gain.value = 0; }
  Object.assign(P, { x: START.x, z: START.z, y: 0, vx: 0, vz: 0, vy: 0, ground: true, face: Math.PI, st: 100, exh: false, stun: 0, tilt: 0, ran: 0 });
  camYaw = 0; camPitch = .28; t = 0; nextVan = 7; caughtBy = null; P.punchT = 0; P.punchCD = 0; P.sayCD = 0; P.hitDone = true;
  spawnVan(-235, 312, Math.PI / 2);
  for (const tr of traffic) { tr.s = rnd(); tr.v = tr.vmax; }
  valera.rotation.set(0, Math.PI, 0);
  camPos.set(P.x, 3, P.z + 6);
  toast('БЕГИ, ВАЛЕРА!', 2200);
}

/* ---------------- audio ---------------- */
let AC = null, master = null;
function audioInit() {
  if (AC) { AC.resume?.(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = .8; master.connect(AC.destination); for (const v of vans) audioVan(v); } catch (e) { AC = null; }
}
function audioVan(v) {
  if (!AC || v.eng) return;
  const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50; const o2 = AC.createOscillator(); o2.type = 'square'; o2.frequency.value = 25;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; const g = AC.createGain(); g.gain.value = 0;
  o.connect(f); o2.connect(f); f.connect(g); g.connect(master); o.start(); o2.start(); v.eng = { o, o2, f, g };
}
function noiseHit(dur, freq, vol, type = 'bandpass') {
  if (!AC) return; const n = AC.sampleRate * dur | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = AC.createBufferSource(); s.buffer = b; const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = AC.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(master); s.start();
}
function honk() { if (!AC) return; const g = AC.createGain(); g.gain.setValueAtTime(.12, AC.currentTime); g.gain.exponentialRampToValueAtTime(.001, AC.currentTime + .45); g.connect(master); for (const fq of [392, 494]) { const o = AC.createOscillator(); o.type = 'square'; o.frequency.value = fq; o.connect(g); o.start(); o.stop(AC.currentTime + .45); } }

/* ---------------- input ---------------- */
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space') { jumpQ = true; e.preventDefault(); }
  if (e.code === 'KeyR' && (state === 'play' || state === 'end' || state === 'pause')) startGame();
  if ((e.code === 'KeyP' || e.code === 'Escape') && state === 'play') setPause(true); else if (e.code === 'KeyP' && state === 'pause') setPause(false);
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
let hadLock = false;
canvas.addEventListener('click', () => { if (state === 'play' && !MOBILE) { try { const r = canvas.requestPointerLock(); r && r.catch && r.catch(() => {}); } catch (e) {} } });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) hadLock = true; else if (hadLock && state === 'play') setPause(true); });
addEventListener('mousemove', e => {
  if (state !== 'play') return;
  if (document.pointerLockElement === canvas) { camYaw -= e.movementX * .0026; camPitch = clamp(camPitch + e.movementY * .0022, -.15, 1.1); }
  else if (e.buttons & 1 || e.buttons & 2) { camYaw -= e.movementX * .005; camPitch = clamp(camPitch + e.movementY * .004, -.15, 1.1); }
});
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousedown', e => { if (state !== 'play' || e.target.closest('button')) return; if (P.car) return; if (e.button === 0) punch(); else if (e.button === 2) sayPhrase(); });
addEventListener('keydown', e => { if (e.repeat) return; if (e.code === 'KeyF') punch(); if (e.code === 'KeyQ') sayPhrase(); if (e.code === 'KeyE') toggleCar(); if (e.code === 'KeyC') callKatya(); });
addEventListener('wheel', e => { camDist = clamp(camDist + e.deltaY * .003, 3, 8); }, { passive: true });
// touch
if (MOBILE) {
  document.body.classList.add('mob');
  const joy = $('joy'), knob = joy.firstElementChild; let jid = null, jx = 0, jy = 0, cid = null, lx = 0, ly = 0;
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || state !== 'play' || e.target.closest('.tb,button')) return;
    if (e.clientX < innerWidth * .45 && jid === null) { jid = e.pointerId; jx = e.clientX; jy = e.clientY; joy.style.display = 'block'; joy.style.left = jx + 'px'; joy.style.top = jy + 'px'; }
    else if (cid === null) { cid = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  addEventListener('pointermove', e => {
    if (e.pointerId === jid) { let dx = e.clientX - jx, dy = e.clientY - jy; const d = Math.hypot(dx, dy), m = 55; if (d > m) { dx *= m / d; dy *= m / d; } knob.style.transform = `translate(${dx}px,${dy}px)`; touchMove.x = dx / m; touchMove.y = dy / m; }
    else if (e.pointerId === cid) { camYaw -= (e.clientX - lx) * .007; camPitch = clamp(camPitch + (e.clientY - ly) * .005, -.15, 1.1); lx = e.clientX; ly = e.clientY; }
  });
  const up = e => { if (e.pointerId === jid) { jid = null; joy.style.display = 'none'; knob.style.transform = ''; touchMove.x = touchMove.y = 0; } if (e.pointerId === cid) cid = null; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  $('tCar').addEventListener('pointerdown', e => { e.preventDefault(); toggleCar(); });
  $('tCall').addEventListener('pointerdown', e => { e.preventDefault(); callKatya(); });
  $('tHit').addEventListener('pointerdown', e => { e.preventDefault(); punch(); });
  $('tSay').addEventListener('pointerdown', e => { e.preventDefault(); sayPhrase(); });
  const tr = $('tRun'), tj = $('tJump');
  tr.addEventListener('pointerdown', e => { e.preventDefault(); touchRun = !touchRun; tr.classList.toggle('on', touchRun); });
  tj.addEventListener('pointerdown', e => { e.preventDefault(); jumpQ = true; tj.classList.add('on'); setTimeout(() => tj.classList.remove('on'), 150); });
  $('keys').innerHTML = '<div><b>Левый палец</b>бег</div><div><b>Правый палец</b>камера</div><div><b>УДАР</b>отбиться от ТЦК</div><div><b>ФРАЗА</b>«Ану поставь назад!»</div><div><b>СЕСТЬ</b>угнать машину</div><div><b>КАТЯ</b>позвонить жене</div><div><b>БЕГ</b>ускорение</div><div><b>ПРЫЖОК</b>через лавки</div>';
}

/* ---------------- UI ---------------- */
let toastT = 0;
function toast(s, ms = 1800) { const el = $('toast'); el.textContent = s; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), ms); }
function show(id, on) { $(id).classList.toggle('hide', !on); }
function best() { try { return JSON.parse(localStorage.getItem('valera_best') || 'null'); } catch (e) { return null; } }
function saveBest(o) { try { localStorage.setItem('valera_best', JSON.stringify(o)); } catch (e) {} }
function fmtT(s) { s = Math.max(0, s | 0); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); }
function showBest() { const b = best(); $('best').textContent = b ? `Рекорд: ${b.win ? 'сбежал за ' + fmtT(b.time) : 'пробежал ' + b.ran + ' м'}` : ''; }
function startGame() {
  audioInit(); reset(); state = 'play';
  show('menu', false); show('end', false); show('pause', false); show('hud', true); show('touch', MOBILE);
  if (!MOBILE) { try { const r = canvas.requestPointerLock(); r && r.catch && r.catch(() => {}); } catch (e) {} }
}
function setPause(on) {
  if (on && state === 'play') { state = 'pause'; show('pause', true); if (document.pointerLockElement) { hadLock = false; document.exitPointerLock(); } AC && AC.suspend(); }
  else if (!on && state === 'pause') { state = 'play'; show('pause', false); AC && AC.resume(); if (!MOBILE) { try { const r = canvas.requestPointerLock(); r && r.catch && r.catch(() => {}); } catch (e) {} } }
}
function endGame(win) {
  state = 'end'; endT = 0; if (document.pointerLockElement) { hadLock = false; document.exitPointerLock(); }
  const ran = Math.round(P.ran);
  $('end').className = win ? 'win' : 'lose';
  $('endT').textContent = win ? 'ВАЛЕРА СВОБОДЕН!' : 'ВАЛЕРА, ТЕБЯ ДОГНАЛИ!';
  if (!win && caughtBy && caughtBy.m) { caughtBy.sp = 0; }
  $('endP').textContent = win ? `Добежал до лесопарка за ${fmtT(t)}. Пробежал ${ran} м.` : `Пробежал ${ran} м за ${fmtT(t)}. До лесопарка оставалось ${Math.round(gdist(P.x, P.z))} м.`;
  const b = best(); const cur = { win, time: t, ran };
  if (!b || (win && (!b.win || t < b.time)) || (!win && !b.win && ran > b.ran)) saveBest(cur);
  setTimeout(() => { if (state === 'end') show('end', true); }, win ? 600 : 1400);
  if (!win) { noiseHit(.25, 120, .8, 'lowpass'); setTimeout(() => noiseHit(.2, 200, .6, 'lowpass'), 450); }
}
$('play').onclick = startGame; $('again').onclick = startGame; $('restart2').onclick = startGame;
$('resume').onclick = () => setPause(false); $('pauseBtn').onclick = () => setPause(true);

/* ---------------- minimap ---------------- */
const MS = .5, mapC = document.createElement('canvas'); mapC.width = (B.x2 - B.x1 + 200) * MS; mapC.height = (B.z2 - B.z1 + 200) * MS;
{
  const g = mapC.getContext('2d'), X = x => (x - B.x1 + 100) * MS, Z = z => (z - B.z1 + 100) * MS;
  g.fillStyle = '#3d5236'; g.fillRect(0, 0, mapC.width, mapC.height);
  g.fillStyle = '#b8ad98'; const s = ZONES.square; g.fillRect(X(s.x1), Z(s.z1), (s.x2 - s.x1) * MS, (s.z2 - s.z1) * MS); g.beginPath(); g.arc(X(ROUND.x), Z(ROUND.z), ROUND.r * MS, 0, 7); g.fill();
  g.fillStyle = '#2f6b33'; for (const k of ['garden', 'park']) { const z = ZONES[k]; g.fillRect(X(z.x1), Z(z.z1), (z.x2 - z.x1) * MS, (z.z2 - z.z1) * MS); }
  g.fillStyle = '#8d8d8d'; for (const r of ROADS) g.fillRect(X(r.x1 - 6), Z(r.z1 - 6), (r.x2 - r.x1 + 12) * MS, (r.z2 - r.z1 + 12) * MS);
  g.fillStyle = '#c9b48a'; for (const p of PATHS) { if (p.w > 18 && p.ax === p.bx && p.az === p.bz) { g.beginPath(); g.arc(X(p.ax), Z(p.az), p.w / 2 * MS, 0, 7); g.fill(); } }
  g.strokeStyle = '#c9b48a'; for (const p of PATHS) { if (p.w < 20 && !(p.ax === p.bx && p.az === p.bz)) { g.lineWidth = Math.max(1.5, p.w * MS); g.beginPath(); g.moveTo(X(p.ax), Z(p.az)); g.lineTo(X(p.bx), Z(p.bz)); g.stroke(); } }
  g.fillStyle = '#5d5550'; for (const b of BLD) g.fillRect(X(b[0]), Z(b[1]), (b[2] - b[0]) * MS, (b[3] - b[1]) * MS);
  g.fillStyle = '#fff'; g.font = 'bold 11px Manrope,sans-serif'; g.textAlign = 'center';
  g.fillText('САД ШЕВЧЕНКО', X(-140), Z(240)); g.fillText('ПЛ. СВОБОДЫ', X(-220), Z(-45)); g.fillText('ПАРК ГОРЬКОГО', X(0), Z(-470)); g.fillText('ДЕРЖПРОМ', X(-535), Z(-48));
  g.fillStyle = '#3ddc84'; g.beginPath(); g.arc(X(GOAL.x), Z(GOAL.z), 9, 0, 7); g.fill();
}
const mm = $('mm'), mg = mm.getContext('2d');
function drawMini() {
  const W = mm.width, s = 1.0 / MS * 1.0; mg.save(); mg.fillStyle = '#26331f'; mg.fillRect(0, 0, W, W);
  mg.translate(W / 2, W / 2); mg.rotate(camYaw); const k = 1.4; mg.scale(k, k);
  mg.drawImage(mapC, -(P.x - B.x1 + 100) * MS, -(P.z - B.z1 + 100) * MS);
  for (const o of officers) { mg.fillStyle = '#ff9500'; mg.beginPath(); mg.arc((o.x - P.x) * MS, (o.z - P.z) * MS, 2.5, 0, 7); mg.fill(); }
  for (const v of vans) { mg.fillStyle = '#ff3b30'; mg.beginPath(); mg.arc((v.x - P.x) * MS, (v.z - P.z) * MS, 4, 0, 7); mg.fill(); }
  mg.restore();
  mg.fillStyle = '#ffd400'; mg.beginPath(); mg.moveTo(W / 2, W / 2 - 9); mg.lineTo(W / 2 + 6, W / 2 + 7); mg.lineTo(W / 2 - 6, W / 2 + 7); mg.closePath(); mg.fill();
}

/* ---------------- update ---------------- */
const tmpP = { x: 0, z: 0 };
function pushOBB(p, r, o, len, wid) { // oriented rect vs circle; returns true if pushed
  const fx = Math.sin(o.h), fz = Math.cos(o.h); const dx = p.x - o.x, dz = p.z - o.z;
  let lz = dx * fx + dz * fz, lx = dx * fz - dz * fx;
  const cx = clamp(lx, -wid, wid), cz = clamp(lz, -len, len); let ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez);
  if (d >= r) return false;
  if (d < 1e-4) { const px = wid - Math.abs(lx), pz = len - Math.abs(lz); if (px < pz) { lx = Math.sign(lx || 1) * (wid + r); } else { lz = Math.sign(lz || 1) * (len + r); } }
  else { lx = cx + ex / d * r; lz = cz + ez / d * r; }
  p.x = o.x + lx * fz + lz * fx; p.z = o.z - lx * fx + lz * fz; return true;
}
let stepPhase = 0;
function updatePlayer(dt) {
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz += 1; if (keys.KeyS || keys.ArrowDown) iz -= 1; if (keys.KeyA || keys.ArrowLeft) ix -= 1; if (keys.KeyD || keys.ArrowRight) ix += 1;
  ix += touchMove.x; iz -= touchMove.y;
  if (TEST && TEST_BOT) { const a = Math.atan2(TEST_BOT.x - P.x, TEST_BOT.z - P.z); camYaw = lerp(camYaw, Math.atan2(-(TEST_BOT.x - P.x), -(TEST_BOT.z - P.z)), .1); iz = 1; }
  let m = Math.hypot(ix, iz); if (m > 1) { ix /= m; iz /= m; m = 1; }
  const fwx = -Math.sin(camYaw), fwz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  const dx = fwx * iz + rx * ix, dz = fwz * iz + rz * ix;
  const wantRun = (keys.ShiftLeft || keys.ShiftRight || touchRun || Math.hypot(touchMove.x, touchMove.y) > .96 || (TEST && TEST_BOT)) && m > .2;
  if (P.st <= 0) P.exh = true; if (P.exh && P.st > 30) P.exh = false;
  const sprint = wantRun && !P.exh && P.stun <= 0;
  const target = P.stun > 0 ? 0 : m * (sprint ? 9.4 : 6.0) * (P.punchT > 0 ? .55 : 1);
  P.st = clamp(P.st + (sprint ? -19 : (m > .2 ? 9 : 16)) * dt, 0, 100);
  const acc = P.ground ? 22 : 5;
  P.vx = lerp(P.vx, dx * target, 1 - Math.exp(-acc * dt / Math.max(1, target) * 2));
  P.vz = lerp(P.vz, dz * target, 1 - Math.exp(-acc * dt / Math.max(1, target) * 2));
  if (jumpQ && P.ground && P.stun <= 0 && P.st >= 6) { P.vy = 5.4; P.ground = false; P.st -= 6; noiseHit(.12, 900, .25); }
  jumpQ = false;
  P.vy -= 16 * dt; P.y += P.vy * dt; if (P.y <= 0) { if (!P.ground) noiseHit(.08, 300, .35); P.y = 0; P.vy = 0; P.ground = true; }
  const ox = P.x, oz = P.z; tmpP.x = P.x + P.vx * dt; tmpP.z = P.z + P.vz * dt;
  for (let i = 0; i < 2; i++) resolve(tmpP, .38, P.y);
  for (const c of traffic) if (Math.abs(c.x - tmpP.x) < 6 && Math.abs(c.z - tmpP.z) < 6) { if (pushOBB(tmpP, .38, c, c.len + .05, c.wid + .05) && c.v > 4 && P.stun <= 0) { P.stun = 1.1; P.tilt = 1; const fx = Math.sin(c.h), fz = Math.cos(c.h); P.vx = fx * c.v * .7; P.vz = fz * c.v * .7; honk(); noiseHit(.2, 150, .7, 'lowpass'); toast('ОСТОРОЖНО, МАШИНА!'); } }
  for (const v of vans) if (Math.abs(v.x - tmpP.x) < 7 && Math.abs(v.z - tmpP.z) < 7 && v.mode === 'parked') pushOBB(tmpP, .38, v, v.len, v.wid);
  P.x = tmpP.x; P.z = tmpP.z;
  const realV = Math.hypot(P.x - ox, P.z - oz) / dt; P.ran += Math.hypot(P.x - ox, P.z - oz);
  if (P.stun > 0) P.stun -= dt;
  if (P.punchCD > 0) P.punchCD -= dt; if (P.sayCD > 0) P.sayCD -= dt;
  if (P.punchT > 0) { P.punchT -= dt; if (!P.hitDone && P.punchT < .22) resolvePunch(); }
  P.tilt = Math.max(0, P.tilt - dt * 1.1);
  if (Math.hypot(P.vx, P.vz) > .5 && P.stun <= 0) { const a = Math.atan2(P.vx, P.vz); P.face += wrapA(a - P.face) * Math.min(1, dt * 12); }
  valera.position.set(P.x, P.y, P.z); valera.rotation.set(-P.tilt * .9, P.face, 0, 'YXZ');
  // anim weights
  const sp = Math.min(realV, 10);
  const wR = clamp((sp - .8) / 2.2, 0, 1), wW = clamp(sp / .8, 0, 1) * (1 - wR);
  A.idle.setEffectiveWeight(1 - wR - wW); A.walk.setEffectiveWeight(wW); A.run.setEffectiveWeight(wR);
  A.run.timeScale = P.ground ? clamp(sp / 6.4, .6, 1.55) : .2; A.walk.timeScale = clamp(sp / 1.6, .5, 1.3);
  if (P.ground && wR > .5) { const ph = (A.run.time / CL.Run.duration) * 2 % 1; if (ph < stepPhase) noiseHit(.05, 500 + rnd() * 300, sprint ? .22 : .15); stepPhase = ph; }
  return sprint;
}
function updateVans(dt) {
  const base = Math.min(7.4 + t * .034, 14.5);
  for (const v of vans) {
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const dxp = P.x - v.x, dzp = P.z - v.z, dist = Math.hypot(dxp, dzp);
    if (v.cool > 0) v.cool -= dt;
    if (state === 'play' && !P.car && v.mode !== 'parked' && !(v.cool > 0) && t > 3 && (dist < 15 || (dist < 32 && (v.stuck > .6 || v.stun > 0))) && clearLine(v.x, v.z, P.x, P.z)) { v.mode = 'parked'; v.deployed = false; }
    if (v.mode === 'parked') {
      v.sp += clamp(0 - v.sp, -14 * dt, 14 * dt);
      if (!v.deployed && Math.abs(v.sp) < 1) { v.deployed = true; spawnOfficer(v, 0); spawnOfficer(v, 1); noiseHit(.5, 180, .6, 'lowpass'); if (dist < 70) { shout(); toast('ИЗ БУСИКА ВЫБЕГАЮТ!'); } }
      v.x += Math.sin(v.h) * v.sp * dt; v.z += Math.cos(v.h) * v.sp * dt;
      v.g.position.set(v.x, 0, v.z); v.g.rotation.y = v.h; v.inner.rotation.set(0, 0, 0);
      if (v.eng && AC) v.eng.g.gain.value = lerp(v.eng.g.gain.value, clamp(1 - dist / 90, 0, 1) ** 2 * .08, .1);
      if (state === 'play' && !P.car) { const lz = dxp * Math.sin(v.h) + dzp * Math.cos(v.h), lx = dxp * Math.cos(v.h) - dzp * Math.sin(v.h); if (Math.abs(lx) < v.wid + .4 && Math.abs(lz) < v.len + .4 && P.y < 1.8 && Math.abs(v.sp) > 2) { caughtBy = v; endGame(false); } }
      continue;
    }
    const lead = Math.min(dist / Math.max(v.sp, 6), 1.2);
    let tx = P.x + P.vx * lead, tz = P.z + P.vz * lead;
    const direct = dist < 26 && clearLine(v.x, v.z, P.x, P.z);
    if (!direct) { const ft = flowTarget(v.x, v.z, 3); if (ft[2] < 1e9) { tx = ft[0]; tz = ft[1]; } }
    let diff = wrapA(Math.atan2(tx - v.x, tz - v.z) - v.h);
    let steer = clamp(diff * 2, -1, 1);
    const look = 3 + Math.max(0, v.sp) * .35;
    let brake = false;
    if (v.rev <= 0 && blocked(v.x + fx * look, v.z + fz * look, 1.2)) {
      const l = blocked(v.x + Math.sin(v.h + .6) * look, v.z + Math.cos(v.h + .6) * look, 1.2), r = blocked(v.x + Math.sin(v.h - .6) * look, v.z + Math.cos(v.h - .6) * look, 1.2);
      if (!l && r) steer = 1; else if (l && !r) steer = -1; else if (l && r) { brake = true; }
      if (Math.abs(diff) > .5) brake = true;
    }
    const road = onRoad(v.x, v.z);
    let vmax = base * (road ? 1 : .8) * (1 - .7 * Math.min(1, Math.abs(diff) / 1.4));
    if (brake) vmax = Math.min(vmax, 2.5);
    if (v.stun > 0) { v.stun -= dt; vmax = 0; }
    if (state === 'end') vmax = 0;
    if (v.rev > 0) { v.rev -= dt; v.sp = lerp(v.sp, -3.5, 1 - Math.exp(-4 * dt)); steer = -v.side; }
    else v.sp += clamp(vmax - v.sp, -10 * dt, 4.5 * dt);
    const rate = 2.1 * clamp(Math.abs(v.sp) / 4, .3, 1);
    v.h = wrapA(v.h + steer * rate * dt * Math.sign(v.sp || 1));
    v.lean = lerp(v.lean, -steer * Math.min(1, Math.abs(v.sp) / 10) * .06, 1 - Math.exp(-5 * dt));
    v.x += Math.sin(v.h) * v.sp * dt; v.z += Math.cos(v.h) * v.sp * dt;
    // collisions with world
    let hit = false;
    for (const o of [-1.9, 0, 1.9]) {
      tmpP.x = v.x + Math.sin(v.h) * o; tmpP.z = v.z + Math.cos(v.h) * o; const bx0 = tmpP.x, bz0 = tmpP.z;
      if (resolve(tmpP, 1.05, 0)) { hit = true; v.x += tmpP.x - bx0; v.z += tmpP.z - bz0; }
    }
    for (const c of traffic) {
      if (Math.abs(c.x - v.x) > 8 || Math.abs(c.z - v.z) > 8) continue;
      const cfx = Math.sin(c.h), cfz = Math.cos(c.h);
      for (const a of [-1.9, 0, 1.9]) for (const b of [-1.3, 1.3]) {
        const ax = v.x + Math.sin(v.h) * a, az = v.z + Math.cos(v.h) * a, bx2 = c.x + cfx * b, bz = c.z + cfz * b, d = Math.hypot(ax - bx2, az - bz);
        if (d < 2.0) { const nx = (ax - bx2) / (d || 1), nz = (az - bz) / (d || 1); v.x += nx * (2 - d) * .6; v.z += nz * (2 - d) * .6; c.v = 0; if (Math.abs(v.sp) > 5 && !v.hornT) { honk(); v.hornT = 1; } v.sp *= .9; }
      }
    }
    if (v.hornT) v.hornT = Math.max(0, v.hornT - dt);
    for (const w of vans) if (w !== v) { const d = Math.hypot(w.x - v.x, w.z - v.z); if (d < 4) { const nx = (v.x - w.x) / (d || 1), nz = (v.z - w.z) / (d || 1); v.x += nx * (4 - d) * .5; v.z += nz * (4 - d) * .5; } }
    if (hit && Math.abs(v.sp) > 3.5) { if (dist < 60) noiseHit(.3, 110, Math.min(1, 30 / dist) * .9, 'lowpass'); v.sp *= -.25; v.stun = .5; }
    if (Math.abs(v.sp) < 1.2 && v.stun <= 0 && v.rev <= 0 && state === 'play') v.stuck += dt; else v.stuck = Math.max(0, v.stuck - dt * .5);
    if (v.stuck > 1.2) { v.rev = 1.1; v.stuck = 0; v.side = -v.side; v.stuckN = (v.stuckN || 0) + 1; } if (v.sp > 4) v.stuckN = 0;
    if ((v.stuckN || 0) > 4 && dist > 45 && state === 'play') { const s2 = spawnNear(); if (s2) { v.x = s2[0]; v.z = s2[1]; v.h = s2[2]; v.sp = 5; v.stuckN = 0; } }
    if (dist > 200 && state === 'play') { const s = spawnNear(); if (s) { v.x = s[0]; v.z = s[1]; v.h = s[2]; v.sp = 6; } }
    // catch
    if (state === 'play') {
      const lz = dxp * Math.sin(v.h) + dzp * Math.cos(v.h), lx = dxp * Math.cos(v.h) - dzp * Math.sin(v.h);
      if (!P.car && Math.abs(lx) < v.wid + .5 && Math.abs(lz) < v.len + .5 && P.y < 1.8) { caughtBy = v; endGame(false); }
    }
    v.g.position.set(v.x, 0, v.z); v.g.rotation.y = v.h; v.inner.rotation.z = v.lean; v.inner.rotation.x = clamp(-(v.sp - (v.psp || 0)) / dt * .004, -.05, .05); v.psp = v.sp;
    for (const w of v.wheels) w.rotation.x += v.sp * dt / .37;
    if (v.eng && AC) { const g = clamp(1 - dist / 90, 0, 1); v.eng.g.gain.value = lerp(v.eng.g.gain.value, g * g * .22, .1); v.eng.o.frequency.value = 42 + Math.abs(v.sp) * 5; v.eng.o2.frequency.value = 21 + Math.abs(v.sp) * 2.5; }
  }
}
function updateTraffic(dt) {
  for (const c of traffic) {
    if (c.player || c.abandoned) continue;
    const L = c.L, len = Math.abs(L.to - L.from);
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    let want = c.vmax;
    const check = (x, z, R) => { const dx = x - c.x, dz = z - c.z; const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); return f > 0 && f < R && l < 2.4; };
    if (check(P.x, P.z, 14)) want = 0;
    for (const o of traffic) if (o !== c && check(o.x, o.z, 10)) want = 0;
    for (const v of vans) if (check(v.x, v.z, 11)) want = 0;
    c.v += clamp(want - c.v, -14 * dt, 3 * dt);
    c.s += c.v * dt / len; if (c.s > 1) { c.s = 0; }
    laneXZ(c); c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.h;
    for (const w of c.wheels) w.rotation.x += c.v * dt / .32;
  }
}
const camT = new THREE.Vector3(), want = new THREE.Vector3(), tv = new THREE.Vector3();
function updateCamera(dt, sprint) {
  if (P.car && !document.pointerLockElement) camYaw += wrapA(P.car.h + Math.PI - camYaw) * Math.min(1, dt * 2.2);
  if (P.car && document.pointerLockElement) camYaw += wrapA(P.car.h + Math.PI - camYaw) * Math.min(1, dt * .8);
  const dd = P.car ? 8.5 : camDist + (sprint ? .7 : 0);
  camT.set(P.x, (P.car ? 1.9 : 1.55) + P.y * .5, P.z);
  const cp = Math.cos(camPitch), spch = Math.sin(camPitch);
  want.set(P.x + Math.sin(camYaw) * dd * cp, camT.y + spch * dd + .25, P.z + Math.cos(camYaw) * dd * cp);
  // collide with buildings
  let k = 1;
  for (let i = 1; i <= 12; i++) { const f = i / 12; tv.lerpVectors(camT, want, f); for (const c of query(tv.x, tv.z, .5)) { if (c.h < 50 || c.t !== 'b') continue; if (tv.x > c.x1 - .3 && tv.x < c.x2 + .3 && tv.z > c.z1 - .3 && tv.z < c.z2 + .3) { k = Math.min(k, (i - 1) / 12); } } if (k < 1) break; }
  want.lerpVectors(camT, want, Math.max(k, .15)); want.y = Math.max(want.y, .4);
  camPos.lerp(want, 1 - Math.exp(-14 * dt));
  camera.position.copy(camPos); camera.lookAt(camT.x, camT.y + .15, camT.z);
  const f = sprint ? 70 : 62; camera.fov = lerp(camera.fov, f, 1 - Math.exp(-4 * dt)); camera.updateProjectionMatrix();
}
let hudT = 0;
function updateHUD(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = .08;
  let nd = 1e9; for (const v of vans) nd = Math.min(nd, Math.hypot(v.x - P.x, v.z - P.z) - 3);
  for (const o of officers) if (o.mode === 'run' && o.m.visible) nd = Math.min(nd, Math.hypot(o.x - P.x, o.z - P.z) - .5);
  nd = Math.max(0, nd);
  const vd = $('vanDist'); vd.textContent = Math.round(nd) + ' м'; vd.classList.toggle('near', nd < 15);
  $('vig').style.boxShadow = `inset 0 0 160px 40px rgba(255,0,0,${clamp((25 - nd) / 25, 0, 1) * .45})`;
  if (P.car) { $('stLab').textContent = 'Машина'; $('stBar').style.width = Math.max(0, P.car.hp) + '%'; $('stTxt').textContent = Math.max(0, Math.round(P.car.hp)) + '%'; } else { $('stLab').textContent = 'Выносливость'; $('stBar').style.width = P.st + '%'; $('stTxt').textContent = Math.round(P.st); }
  const nc = !P.car && nearCar(); $('carHint').classList.toggle('hide', !nc); if (MOBILE) { $('tCar').classList.toggle('hide', !nc && !P.car); $('tCar').textContent = P.car ? 'ВЫЙТИ' : 'СЕСТЬ'; }
  $('tCall') && $('tCall').classList.toggle('dim', K.on || K.cool > 0 || K.callT > 0); $('sbar').classList.toggle('low', P.exh || P.st < 25);
  $('ran').textContent = Math.round(P.ran) + ' м'; $('goalD').textContent = Math.round(gdist(P.x, P.z)) + ' м'; $('time').textContent = fmtT(t);
  const gx = GOAL.x - P.x, gz = GOAL.z - P.z; const ax = gx * Math.cos(camYaw) - gz * Math.sin(camYaw), ay = gx * Math.sin(camYaw) + gz * Math.cos(camYaw);
  $('arrow').style.transform = `rotate(${Math.atan2(ax, -ay) * 180 / Math.PI}deg)`;
  drawMini();
}
function updateFX(dt, time) {
  for (const j of FX.jets) { j.scale.y = 1 + Math.sin(time * 9 + j.position.x) * .06; j.material.opacity = .38 + Math.sin(time * 13) * .06; }
  T.water.offset.set(time * .02, time * .013);
  if (FX.wheel) { FX.wheel.g.rotation.z += dt * .06; for (const go of FX.wheel.gonds) go.rotation.z = -FX.wheel.g.rotation.z; }
  if (FX.carousel) FX.carousel.rotation.y += dt * .5;
  if (FX.flyer) FX.flyer.rotation.y += dt * .9;
}

/* ---------------- main loop ---------------- */
const clock = new THREE.Clock(); let TEST_BOT = null;
function frame(dt, draw = true) {
  const time = clock.elapsedTime;
  let sprint = false;
  if (state === 'play') {
    t += dt;
    if (P.car) updateDrive(dt); else sprint = updatePlayer(dt);
    flowT -= dt; if (flowT <= 0) { buildFlow(P.x, P.z); flowT = .35; }
    if (t > 1.2) updateVans(dt);
    updateOfficers(dt);
    updateKatya(dt);
    if (state === 'play' && t > nextVan && vans.length < 6) { const s = spawnNear(); if (s) { spawnVan(...s); if (t > 10) toast(pick(['ЕЩЁ ОДИН БУСИК!', 'ПОДКРЕПЛЕНИЕ ТЦК!', 'БУСИК С ДРУГОЙ СТОРОНЫ!'])); } nextVan = t + Math.max(12, 22 - t * .03); }
    if (gdist(P.x, P.z) < 10 && state === 'play') endGame(true);
  } else if (state === 'end') {
    endT += dt; updateVans(dt); updateOfficers(dt);
    if (caughtBy) { camYaw += dt * .3; A.run.setEffectiveWeight(0); A.walk.setEffectiveWeight(0); A.idle.setEffectiveWeight(1); }
    else { P.vx *= .9; P.vz *= .9; }
  } else if (state === 'menu') { camYaw += dt * .05; }
  if (state !== 'pause') { updateTraffic(dt); mixer.update(dt); applyPunchPose(); updateFX(dt, time); updateBubble(dt); }
  if (state === 'menu') { camT.set(P.x, 1.5, P.z); camera.position.set(P.x + Math.sin(camYaw) * 7, 2.6, P.z + Math.cos(camYaw) * 7); camera.lookAt(P.x, 1.4, P.z); }
  else if (state !== 'pause') updateCamera(dt, sprint);
  if (state === 'play' || state === 'end') updateHUD(dt);
  sun.position.set(P.x + sunDir.x * 160, sunDir.y * 160, P.z + sunDir.z * 160); sun.target.position.set(P.x, 0, P.z);
  sky.position.copy(camera.position);
  if (draw) renderer.render(scene, camera);
}
function loop() { requestAnimationFrame(loop); const dt = Math.min(clock.getDelta(), 1 / 20); frame(dt); }

// boot
show('load', false);
reset(); state = 'menu'; valera.rotation.y = Math.PI; showBest();
if (TEST) {
  const p = new URLSearchParams(location.hash.slice(5));
  startGame();
  if (p.get('x')) { P.x = +p.get('x'); P.z = +p.get('z'); }
  if (p.get('yaw')) camYaw = +p.get('yaw');
  if (p.get('bot')) TEST_BOT = GOAL;
  if (p.get('katya')) katyaArrive();
  const secs = +(p.get('t') || 0.5), steps = Math.round(secs * 30);
  const tr = []; for (let i = 0; i < steps; i++) { clock.elapsedTime += 1 / 30; frame(1 / 30, false); if (i % 15 === 0 && vans[0]) tr.push([+t.toFixed(1), vans[0].x | 0, vans[0].z | 0, +vans[0].sp.toFixed(1), +vans[0].h.toFixed(2), vans[0].rev > 0 ? 'R' : '', vans[0].stun > 0 ? 'S' : '']); }
  window.trace = tr;
  if (p.get('punch')) { punch(); for (let i = 0; i < 5; i++) frame(1 / 30, false); }
  if (p.get('say')) sayPhrase();
  if (p.get('car')) { const c = traffic[0]; P.x = c.x + 2; P.z = c.z; toggleCar(); for (let i = 0; i < 60; i++) { keys.KeyW = true; frame(1 / 30, false); } keys.KeyW = false; }
  if (p.get('pitch')) { camPitch = +p.get('pitch'); for (let i = 0; i < 20; i++) frame(1 / 30, false); }
  frame(1 / 30, !p.get('kview'));
  if (p.get('kview')) { camera.position.set(K.x + Math.sin(K.face) * (+p.get('kd') || 3.5), 1.6, K.z + Math.cos(K.face) * (+p.get('kd') || 3.5)); camera.lookAt(K.x, p.get('kd') ? 1.55 : 1.0, K.z); renderer.render(scene, camera); }
  if (p.get('offview') && officers[0]) { const o = officers[0]; camera.position.set(o.x + 3.5, 1.8, o.z + 3.5); camera.lookAt(o.x, 1.2, o.z); renderer.render(scene, camera); }
  if (p.get('vanview') && vans[0]) { const v = vans[0]; camera.position.set(v.x + Math.sin(v.h + .7) * 9, 2.2, v.z + Math.cos(v.h + .7) * 9); camera.lookAt(v.x, 1.2, v.z); renderer.render(scene, camera); }
  window.info = JSON.stringify({ K: [K.on, K.x | 0, K.z | 0, sticks.length], off: officers.map(o => [o.x | 0, o.z | 0, o.mode, o.hits, +o.down.toFixed(1)]), thrown: window.__thr || 0, state, P: [P.x | 0, P.z | 0], vans: vans.map(v => [v.x | 0, v.z | 0, v.sp.toFixed(1)]), t: t.toFixed(1), ran: P.ran | 0 });
  window.shot = canvas.toDataURL('image/jpeg', .85); window.done = true;
} else { show('menu', true); loop(); }
