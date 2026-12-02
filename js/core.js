// Socle commun : rendu, scene, textures procedurales, materiaux, petites animations, sons.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MAX_DPR = 1.5;
export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_DPR));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0705);
scene.fog = new THREE.Fog(0x120a06, 18, 46);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;
scene.add(new THREE.HemisphereLight(0xffe0bc, 0x2a160a, 0.28));

export const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.02, 120);
export const EYE = 1.65;

// etat partage entre les modules
export const G = {
  DATA: null, rooms: [], stations: [], colliders: [], dyn: [], portals: [],
  parent: scene, dirty: true, ui: null, busy: false, active: null,
  shadowsDirty: true, currentRoom: null,
};

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_DPR));
  renderer.setSize(innerWidth, innerHeight);
  G.dirty = true;
});

// ------------------------------------------------------------------ outils
export const rnd = (a, b) => a + Math.random() * (b - a);
export const hex3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb = (c, k = 1) => `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
export const put = (...o) => G.parent.add(...o);

export function canvasTex(w, h, draw, repeat = [1, 1], srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function addBox(w, h, d, mat, x, y, z, { cast = true, receive = true, collide = false, ry = 0 } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.y = ry;
  m.castShadow = cast; m.receiveShadow = receive;
  put(m);
  if (collide) addCollider(x, z, ry ? d : w, ry ? w : d);
  return m;
}
// boite dont les UV sont en metres (les textures gardent la meme echelle quelle que soit la taille)
export function mbox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]);
  }
  return g;
}
export function addCollider(x, z, w, d) {
  G.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

// fusionne les maillages statiques d'un groupe (1 appel de dessin par materiau)
export function mergeStatic(group, { cast = false } = {}) {
  group.updateMatrixWorld(true);
  const byMat = new Map();
  group.traverse(o => {
    if (!o.isMesh) return;
    let g = o.geometry.index ? o.geometry : null;
    g = (o.geometry.index ? o.geometry.clone() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    if (!g.index) { const idx = []; for (let i = 0; i < g.attributes.position.count; i++) idx.push(i); g.setIndex(idx); }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.receiveShadow = true; m.castShadow = cast;
    out.add(m);
  }
  return out;
}

// ------------------------------------------------------------------ textures procedurales
function speckle(ctx, w, h, n = 9000, a = 0.05) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,240,220'},${rnd(0.01, a)})`;
    const s = rnd(1, 6);
    ctx.fillRect(rnd(0, w), rnd(0, h), s, s);
  }
}
function planks(base, plankW = 6, gloss = 0.0, vary = [0.82, 1.12]) {
  return (ctx, w, h) => {
    const cols = plankW, pw = w / cols;
    for (let c = 0; c < cols; c++) {
      let y = -rnd(0, h / 2);
      while (y < h) {
        const len = rnd(h * 0.45, h * 0.9);
        ctx.fillStyle = rgb(base, rnd(...vary));
        ctx.fillRect(c * pw, y, pw, len);
        for (let i = 0; i < 30; i++) { // veines
          ctx.strokeStyle = `rgba(40,18,4,${rnd(0.04, 0.16)})`;
          ctx.lineWidth = rnd(0.5, 2.2);
          const x = c * pw + rnd(2, pw - 2);
          ctx.beginPath(); ctx.moveTo(x, y);
          ctx.bezierCurveTo(x + rnd(-5, 5), y + len * 0.3, x + rnd(-5, 5), y + len * 0.6, x + rnd(-3, 3), y + len);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(20,8,2,0.55)'; ctx.fillRect(c * pw, y, pw, 2);
        y += len;
      }
      ctx.fillStyle = 'rgba(20,8,2,0.7)'; ctx.fillRect(c * pw, 0, 2, h);
    }
    if (gloss) { const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, `rgba(255,220,170,${gloss})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
  };
}
function plaster(col, amount = 0.04) {
  return (ctx, w, h) => { ctx.fillStyle = col; ctx.fillRect(0, 0, w, h); speckle(ctx, w, h, 12000, amount); };
}
// mosaique : petits carreaux de verre ambre/or, quelques paillettes
function mosaic(palette, n = 32) {
  const pal = palette.map(hex3);
  return (ctx, w, h) => {
    ctx.fillStyle = '#2a1c10'; ctx.fillRect(0, 0, w, h);
    const s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const c = pal[Math.floor(Math.random() * pal.length)];
      ctx.fillStyle = rgb(c, rnd(0.8, 1.2));
      ctx.fillRect(i * s + 1.2, j * s + 1.2, s - 2.4, s - 2.4);
      if (Math.random() < 0.05) { ctx.fillStyle = 'rgba(255,240,190,0.6)'; ctx.fillRect(i * s + 2, j * s + 2, s * 0.35, s * 0.35); }
    }
  };
}
function stoneFlags(ctx, w, h) {
  ctx.fillStyle = '#6a6258'; ctx.fillRect(0, 0, w, h);
  const n = 4, s = w / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    ctx.fillStyle = rgb([196, 186, 168], rnd(0.85, 1.08));
    ctx.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
  }
  speckle(ctx, w, h, 9000, 0.07);
}
function travertine(ctx, w, h) {
  ctx.fillStyle = '#c9bca6'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = `rgba(${Math.random() < 0.5 ? '120,100,80' : '235,225,205'},${rnd(0.08, 0.3)})`;
    ctx.lineWidth = rnd(1, 4); const y = rnd(0, h);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + rnd(-6, 6), w * 0.6, y + rnd(-6, 6), w, y + rnd(-4, 4)); ctx.stroke();
  }
  speckle(ctx, w, h, 4000, 0.06);
}
function terracotta(ctx, w, h) {
  ctx.fillStyle = '#c9a888'; ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, 14000, 0.09);
  for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(90,60,40,${rnd(0.04, 0.12)})`; ctx.beginPath(); ctx.ellipse(rnd(0, w), rnd(0, h), rnd(10, 60), rnd(4, 20), 0, 0, 7); ctx.fill(); }
}

const cache = new Map();
export function tex(key, draw, size = 512) {
  if (!cache.has(key)) cache.set(key, canvasTex(size, size, draw));
  return cache.get(key);
}
function repeated(key, draw, rx, ry, size) {
  const t = tex(key, draw, size).clone(); t.repeat.set(rx, ry); t.needsUpdate = true; return t;
}

// textures en "metres" : 1 repetition = taille indiquee (pour les murs extrudes dont les UV sont en metres)
export const MAT = {};
export function initMaterials() {
  const m = (o) => new THREE.MeshStandardMaterial(o);
  MAT.walnut = m({ map: repeated('noyer', planks([96, 56, 30], 5), 1, 1), roughness: 0.45 });
  MAT.walnutDark = m({ map: repeated('noyerf', planks([62, 36, 20], 5), 1, 1), roughness: 0.5 });
  MAT.lacquer = new THREE.MeshPhysicalMaterial({ color: 0x0c0a09, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 });
  MAT.brass = m({ color: 0xc8a052, metalness: 1, roughness: 0.28 });
  MAT.gold = m({ color: 0xd8b060, metalness: 1, roughness: 0.2 });
  MAT.iron = m({ color: 0x1e1e1e, metalness: 0.8, roughness: 0.45 });
  MAT.black = m({ color: 0x0e0e0e, roughness: 0.5 });
  MAT.travertine = m({ map: repeated('travertin', travertine, 1, 1), roughness: 0.55 });
  MAT.terracotta = m({ map: repeated('terre', terracotta, 1, 1), roughness: 0.85 });
  MAT.glassCase = m({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.12, envMapIntensity: 2.5, depthWrite: false });
  MAT.glassGreen = m({ color: 0x8ac0a0, roughness: 0.05, transparent: true, opacity: 0.55, envMapIntensity: 2, depthWrite: false });
  MAT.fridgeGlass = m({ color: 0xbcd0e0, roughness: 0.02, transparent: true, opacity: 0.18, envMapIntensity: 2.5, depthWrite: false });
  MAT.fridgeLight = new THREE.MeshBasicMaterial({ color: 0xeef4ff });
  MAT.fridgeBack = m({ color: 0x9aa4ae, emissive: 0x8090a0, emissiveIntensity: 0.55, roughness: 0.6 });
  MAT.lampShade = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 1.6, side: THREE.DoubleSide });
  MAT.cove = new THREE.MeshBasicMaterial({ color: 0xffe0b0 });
  MAT.daylight = new THREE.MeshBasicMaterial({ color: 0xdfe9f2 });
  MAT.plaqueSilver = m({ color: 0xb8bcc0, metalness: 0.7, roughness: 0.35 });
}
export function roomMaterials(r) {
  const key = r.id;
  // parquet : lames etroites et longues, teinte miel chaude et peu contrastee (comme la photo)
  const floorDraw = { bois: planks([128, 62, 26], 8, 0.03, [0.9, 1.06]), bois_fonce: planks([96, 48, 22], 8, 0.02, [0.9, 1.06]), pierre: stoneFlags }[r.sol];
  const floorRep = r.sol === 'pierre' ? 1 / 2.4 : 1 / 1.8;
  const voute = r.voute;
  // la voute recoit la lumiere des corniches : texture plus claire pres des retombees
  const vaultTex = canvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = voute; ctx.fillRect(0, 0, w, h); speckle(ctx, w, h, 5000, 0.035);
  });
  const glowTex = canvasTex(8, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgb(255,200,130)'); g.addColorStop(0.18, 'rgb(120,80,44)'); g.addColorStop(0.5, 'rgb(14,10,8)');
    g.addColorStop(0.82, 'rgb(120,80,44)'); g.addColorStop(1, 'rgb(255,200,130)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, [1, 1], true);
  glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;
  return {
    floor: new THREE.MeshStandardMaterial({ map: repeated('sol-' + key, floorDraw, floorRep, floorRep, 1024), roughness: r.sol === 'pierre' ? 0.7 : 0.3, envMapIntensity: 0.8 }),
    wall: new THREE.MeshStandardMaterial({ map: repeated('mur-' + key, plaster(r.mur), 1 / 2.5, 1 / 2.5), roughness: 0.92 }),
    vault: new THREE.MeshStandardMaterial({ map: vaultTex, emissiveMap: glowTex, emissive: 0xffffff, emissiveIntensity: 0.38, roughness: 0.95, side: THREE.DoubleSide }),
    rib: new THREE.MeshStandardMaterial({ color: new THREE.Color(voute).multiplyScalar(0.92), roughness: 0.9, side: THREE.DoubleSide }),
    mosaic: new THREE.MeshStandardMaterial({ map: repeated('mosaique-' + key, mosaic(r.mosaique), 1 / 0.8, 1 / 0.8), roughness: 0.32, metalness: 0.25, envMapIntensity: 1.4 }),
  };
}

// ------------------------------------------------------------------ animations (tweens)
export const tweens = new Set();
export const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const linear = t => t;
export const anim = (dur, fn, easing = ease, cancel = null) => new Promise(res => tweens.add({ t: 0, dur, fn, easing, res, cancel }));
export function tickTweens(dt) {
  for (const tw of tweens) {
    tw.t = tw.cancel && tw.cancel() ? 1 : Math.min(1, tw.t + dt / tw.dur);
    tw.fn(tw.easing(tw.t), tw.t);
    if (tw.t >= 1) { tweens.delete(tw); tw.res(); }
  }
}
export function moveTo(obj, pos, quat, dur) {
  const p0 = obj.position.clone(), q0 = obj.quaternion.clone();
  return anim(dur, k => { obj.position.lerpVectors(p0, pos, k); if (quat) obj.quaternion.slerpQuaternions(q0, quat, k); });
}
export const qEuler = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
export const wait = s => anim(s, () => {});

// ------------------------------------------------------------------ sons synthetises (aucun fichier)
let actx = null;
export const audio = () => (actx ??= new AudioContext());
function noise(dur) {
  const a = audio(), b = a.createBuffer(1, Math.max(1, a.sampleRate * dur | 0), a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(); s.buffer = b; return s;
}
function env(g, t, peak, at, dc) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + at); g.gain.linearRampToValueAtTime(0, t + at + dc); }
function chain(src, filterType, freq, gainFn, q = 1) {
  const a = audio(), f = a.createBiquadFilter(), g = a.createGain();
  f.type = filterType; f.frequency.value = freq; f.Q.value = q; gainFn(g, a.currentTime, f);
  src.connect(f).connect(g).connect(a.destination); src.start(); return { f, g };
}
// bruitages enregistres (ElevenLabs) ; si un fichier manque, on retombe sur le son synthetise
const samples = {};
export function preloadSamples(names) {
  for (const n of names) { const a = new Audio(`models/sons/${n}.mp3`); a.preload = 'auto'; a.load(); samples[n] = a; }
}
export const sampleDuration = n => (samples[n] && samples[n].readyState >= 1 && isFinite(samples[n].duration)) ? samples[n].duration : 0;
export function playSample(n, { vol = 1, maxDur = 0 } = {}) {
  const base = samples[n];
  if (!base || base.error || base.readyState < 1) return false;
  const a = base.cloneNode(); a.volume = vol; a.play().catch(() => {});
  if (maxDur && maxDur < base.duration) { // coupe en fondu si l'action est plus courte que le son
    setTimeout(() => { const t0 = performance.now(); const f = () => { const k = (performance.now() - t0) / 400; a.volume = Math.max(0, vol * (1 - k)); if (k < 1) requestAnimationFrame(f); else a.pause(); }; f(); }, Math.max(0, maxDur * 1000 - 400));
  }
  return true;
}

export const SND = {
  pop(big) {
    const a = audio(), t = a.currentTime, o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(big ? 300 : 420, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.12);
    g.gain.setValueAtTime(big ? 1 : 0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.16);
    chain(noise(big ? 0.25 : 0.08), 'bandpass', big ? 900 : 1200, (gn, t0) => { gn.gain.setValueAtTime(big ? 0.9 : 0.5, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + (big ? 0.25 : 0.08)); });
    if (big) SND.fizz(1.2, 0.08);
  },
  foil() { chain(noise(0.35), 'highpass', 3500, (g, t) => env(g, t, 0.18, 0.05, 0.3)); },
  twist(d) { chain(noise(d), 'bandpass', 2200, g => { g.gain.value = 0.08; }, 4); },
  pour(d) {
    const a = audio(), t = a.currentTime, lfo = a.createOscillator(), lg = a.createGain();
    const { g } = chain(noise(d), 'lowpass', 900, (gg, t0, f) => {
      f.frequency.setValueAtTime(700, t0); f.frequency.linearRampToValueAtTime(1500, t0 + d);
      gg.gain.setValueAtTime(0, t0); gg.gain.linearRampToValueAtTime(0.3, t0 + 0.2); gg.gain.setValueAtTime(0.3, t0 + d - 0.3); gg.gain.linearRampToValueAtTime(0, t0 + d);
    });
    lfo.frequency.value = 7; lg.gain.value = 0.12; lfo.connect(lg).connect(g.gain); lfo.start(t); lfo.stop(t + d);
  },
  fizz(d, v = 0.05) { chain(noise(d), 'highpass', 5000, (g, t) => { g.gain.setValueAtTime(v, t); g.gain.linearRampToValueAtTime(0, t + d); }); },
  sip() { chain(noise(0.9), 'bandpass', 700, (g, t, f) => { f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(500, t + 0.9); env(g, t, 0.25, 0.15, 0.75); }, 1.5); },
  sniff() { // inspiration par le nez
    chain(noise(1.3), 'bandpass', 2600, (g, t, f) => { f.frequency.setValueAtTime(1800, t); f.frequency.linearRampToValueAtTime(3400, t + 1.2); env(g, t, 0.16, 1.0, 0.3); }, 0.8);
  },
  clink() { // bouteille posee sur le plateau : petit choc de verre
    const a = audio(), t = a.currentTime;
    [[2350, 0.09, 0.35], [3520, 0.05, 0.25], [180, 0.25, 0.08]].forEach(([fq, vol, d]) => {
      const o = a.createOscillator(), g = a.createGain(); o.frequency.value = fq; o.type = fq < 500 ? 'triangle' : 'sine';
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + d); o.connect(g).connect(a.destination); o.start(t); o.stop(t + d);
    });
  },
  whoosh() { chain(noise(0.7), 'bandpass', 900, (g, t, f) => { f.frequency.setValueAtTime(400, t); f.frequency.linearRampToValueAtTime(2200, t + 0.6); env(g, t, 0.12, 0.25, 0.45); }, 0.7); },
  chime() { // petite note (achat, arrivee du guide)
    const a = audio(), t = a.currentTime;
    [880, 1318.5].forEach((fq, i) => {
      const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = fq;
      env(g, t + i * 0.12, 0.12, 0.01, 0.9); o.connect(g).connect(a.destination); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 1);
    });
  },
};
