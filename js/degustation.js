// Vitrines de degustation : tourner, ouvrir, servir, SENTIR, gouter.
import * as THREE from 'three';
import { G, MAT, put, addBox, camera, canvasTex, anim, linear, moveTo, qEuler, SND, rnd, tweens, playSample, sampleDuration } from './core.js';
import { createLiquid, updateLiquid, liquidEvent, setLiquidRich, liquidPourAt } from './liquide.js';

export const TOP = 1.1;
export const hooks = { onTaste: null, glassesInfo: null };   // branche par main.js (ivresse)
const $ = id => document.getElementById(id);
const spin = { y: 0, x: 0, vy: 0, drag: false, lx: 0, ly: 0 };
export const view = { dist: 0.62, override: null };
const rel = (s, x, y, z) => new THREE.Vector3(s.origin.x + x, y, s.origin.z + z);

function fresnelGlass() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0, metalness: 0, transparent: true, opacity: 0.05,
    specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 3, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float frs = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.2);
      diffuseColor.a = mix(0.04, 0.62, frs);
      outgoingLight += vec3(0.06) * frs;
      #include <opaque_fragment>`);
  };
  return m;
}
export const M = {
  crystal: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0, transmission: 1, ior: 1.5, thickness: 0.003, specularIntensity: 1, envMapIntensity: 2, depthWrite: false }),
  crystalCheap: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0, transparent: true, opacity: 0.12, envMapIntensity: 2.5, depthWrite: false }),
  // cristal du verre examine : transparent au centre, brillant sur les bords (effet de Fresnel) ; laisse voir le vin refractif
  crystalShow: fresnelGlass(),
};

function textPlaque(def) {
  return canvasTex(768, 440, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#d9dcdf'); g.addColorStop(1, '#9ea3a8');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(40,40,40,0.5)'; c.lineWidth = 3; c.strokeRect(10, 10, w - 20, h - 20);
    c.fillStyle = '#1c1c1c'; c.textAlign = 'left';
    const line = (t, size, y, style = '') => { let s = size; do { c.font = `${style}${s}px Georgia, serif`; s -= 2; } while (c.measureText(t).width > w - 70 && s > 10); c.fillText(t, 36, y); };
    line(def.nom, 50, 80, 'bold ');
    line(`${def.appellation} · ${def.millesime}`, 34, 130, 'italic ');
    line(`${def.type} · 75 cl`, 28, 175);
    c.fillStyle = '#3a3a3a'; c.font = '22px Georgia, serif';
    const words = def.notes.robe.split(' '); let l = '', y = 235;
    for (const wd of words) { if (c.measureText(l + wd).width > w - 80) { c.fillText(l, 36, y); l = ''; y += 30; } l += wd + ' '; }
    c.fillText(l, 36, y);
    c.fillStyle = '#5a1420'; c.font = 'bold 26px Georgia, serif'; c.fillText('E : déguster · sentir · goûter', 36, h - 40);
  });
}

function bottleMaterials(root, def) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const n = o.material.name;
    if (n === 'Verre_Bouteille') {
      o.userData.rich = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, roughness: 0.03, transmission: 1, ior: 1.52, thickness: 0.006,
        attenuationColor: new THREE.Color(def.verreCouleur), attenuationDistance: def.verreDensite, specularIntensity: 1, envMapIntensity: 1.6,
      });
      const dark = def.verreDensite < 0.05;
      o.userData.cheap = new THREE.MeshStandardMaterial({
        color: dark ? new THREE.Color(def.verreCouleur).multiplyScalar(0.35) : new THREE.Color(0xffffff),
        transparent: true, opacity: dark ? 0.78 : 0.14, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.8, depthWrite: false,
      });
      o.material = o.userData.cheap;
    } else if (n === 'Verre_LOD') o.material = new THREE.MeshPhysicalMaterial({ color: def.lodCouleur, roughness: 0.12, clearcoat: 1, envMapIntensity: 1.5 });
    else if (n === 'Vin') o.material = new THREE.MeshPhysicalMaterial({ color: def.vin, roughness: 0.05, clearcoat: 1, envMapIntensity: 0.6 });
    else if (n.startsWith('Etiquette')) { o.material.roughness = 0.85; if (o.material.map) o.material.map.anisotropy = 8; }
    else if (n.startsWith('Capsule')) o.material.envMapIntensity = 1.5;
  });
}
export { bottleMaterials };

function recenter(mesh) {
  mesh.geometry.computeBoundingBox();
  const c = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
  mesh.geometry.translate(-c.x, -c.y, -c.z);
  mesh.position.add(c);
  mesh.userData.home = { pos: mesh.position.clone(), quat: mesh.quaternion.clone(), parent: mesh.parent };
}

export function buildStation(def, bottle, glassModel, origin, room) {
  const s = { def, origin, room, opened: false, fill: 0, group: G.parent };
  const { x, z } = origin;
  // socle laque noir + plateau en noyer (comme sur la photo)
  addBox(0.62, 0.08, 0.62, MAT.walnut, x, 0.04, z, { collide: true });
  addBox(0.55, 0.92, 0.55, MAT.lacquer, x, 0.54, z);
  addBox(0.68, 0.1, 0.68, MAT.walnut, x, 1.05, z);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.25), new THREE.MeshStandardMaterial({ map: textPlaque(def), metalness: 0.4, roughness: 0.35 }));
  plaque.position.set(x, 0.84, z + 0.285); plaque.rotation.x = -0.28; put(plaque);
  room.spots.push({ pos: new THREE.Vector3(x, 3.75, z + 1.3), target: new THREE.Vector3(x + 0.03, 1.2, z), angle: 0.17, intensity: 42 });

  bottleMaterials(bottle, def);
  s.home = new THREE.Vector3(x - 0.06, TOP, z);
  s.pivot = new THREE.Group(); s.pivot.position.copy(s.home); s.pivot.add(bottle); put(s.pivot);
  s.bottle = bottle;
  bottle.traverse(o => {
    if (!o.isMesh) return;
    if (o.material.name === 'Vin' || o.name.startsWith('Vin')) s.wine = o;
    if (o.name.startsWith('Bouchon')) s.cork = o;
    if (o.name.startsWith('Capsule_Haut')) s.capTop = o;
    if (o.name.startsWith('Verre')) s.glassMesh = o;
  });
  s.plane = new THREE.Plane();
  s.wine.material.side = THREE.DoubleSide;
  s.wine.material.clippingPlanes = [s.plane];
  s.wine.geometry.computeBoundingBox(); s.glassMesh.geometry.computeBoundingBox();
  s.full = s.wine.geometry.boundingBox.max.y; s.empty = 0.045; s.perGlass = (s.full - s.empty) / 6;
  s.level = s.full; s.height = s.glassMesh.geometry.boundingBox.max.y;
  recenter(s.cork); recenter(s.capTop);

  const vdef = G.DATA.verres[def.verre];
  s.glassPos = new THREE.Vector3(x + 0.14, TOP, z + 0.02);
  s.glass = new THREE.Group();
  const gm = glassModel.clone();
  s.crystalMeshes = [];
  gm.traverse(o => { if (o.isMesh) { o.material = M.crystalCheap; o.castShadow = true; s.crystalMeshes.push(o); } });
  s.glass.add(gm);
  s.rim = Math.max(...vdef.outer.map(p => p[1]));
  s.bottom = vdef.inner[vdef.inner.length - 1][1] + 0.0006;
  s.target = vdef.remplissage;
  s.bowl = new THREE.CatmullRomCurve3(vdef.inner.slice().reverse().map(([r, y]) => new THREE.Vector3(Math.max(r - 0.0004, 0), y + 0.0006, 0)), false, 'centripetal').getPoints(60);
  s.liq = createLiquid(s, def, G.parent);   // vin fluide (surface, robe, larmes, mousse)
  if (def.bulles) {
    const N = 70, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    s.bubbles = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff6dc, size: 0.0028, transparent: true, opacity: 0.9, depthTest: false }));
    s.bubbles.renderOrder = 10; s.bubbles.visible = false; s.bubbles.frustumCulled = false;
    s.bubbleSeeds = Array.from({ length: N }, () => ({ a: rnd(0, 6.28), r: Math.sqrt(Math.random()), y: Math.random(), v: rnd(0.02, 0.05) }));
    s.glass.add(s.bubbles);
  }
  s.glass.position.copy(s.glassPos); put(s.glass);
  setGlassFill(s, 0);
  updateWinePlane(s);
  G.stations.push(s);
  return s;
}

export function setRich(s, on) {
  s.glassMesh.material = on ? s.glassMesh.userData.rich : s.glassMesh.userData.cheap;
  for (const m of s.crystalMeshes) m.material = on ? M.crystalShow : M.crystalCheap;
  setLiquidRich(s, on);
}
function setGlassFill(s, h) { s.fill = h; }   // le niveau est rendu par liquide.js (plan de coupe horizontal)
const bowlRadius = (s, y) => { for (let i = 1; i < s.bowl.length; i++) if (s.bowl[i].y >= y) return s.bowl[i].x; return 0.02; };
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(), _p = new THREE.Vector3();
function updateWinePlane(s) {
  s.bottle.updateWorldMatrix(true, false);
  _up.set(0, 1, 0).applyQuaternion(s.bottle.getWorldQuaternion(_q)).negate();
  s.plane.setFromNormalAndCoplanarPoint(_up, s.bottle.localToWorld(_p.set(0, s.level, 0)));
}

// ================================================================== vitrine regardee
export function lookedStation() {
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  let best = null, bestA = 0.45;
  for (const s of G.stations) {
    if (!s.room.group.visible) continue;
    const c = rel(s, 0, 1.25, 0);
    if (camera.position.distanceTo(c) > 2.6) continue;
    const a = dir.angleTo(c.sub(camera.position));
    if (a < bestA) { bestA = a; best = s; }
  }
  return best;
}

export function enterInspect(s) {
  G.active = s; view.dist = 0.62; view.override = null; spin.y = spin.x = spin.vy = 0;
  setRich(s, true);
  $('i-title').textContent = `${s.def.nom} ${/^\d/.test(s.def.millesime) ? s.def.millesime : ''}`;
  $('i-sub').textContent = `${s.def.appellation} · ${s.def.type} · 75 cl`;
  $('info').style.display = 'block';
  refreshUI();
}
export function exitInspect() {
  const s = G.active; if (!s) return;
  G.active = null; setRich(s, false); s.bottle.rotation.set(0, 0, 0); updateWinePlane(s);
  $('info').style.display = 'none'; $('notes').style.display = 'none'; $('aromes').style.display = 'none';
}

async function straighten() {
  const y0 = spin.y, x0 = spin.x, ty = Math.round(y0 / (Math.PI * 2)) * Math.PI * 2;
  spin.vy = 0;
  await anim(0.6, k => { spin.y = y0 + (ty - y0) * k; spin.x = x0 * (1 - k); });
  spin.y = 0;
}
const begin = () => { if (G.busy || !G.active) return null; G.busy = true; refreshUI(); return G.active; };
const end = () => { G.busy = false; refreshUI(); };

export async function openBottle() {
  const s = G.active; if (!s || s.opened) return;
  if (!begin()) return;
  await straighten();
  const champ = s.def.forme === 'champagne';
  SND.foil();
  const c0 = s.capTop.position.clone();
  await anim(champ ? 0.8 : 0.5, k => { s.capTop.position.y = c0.y + 0.025 * k; s.capTop.rotation.y = k * 1.2; });
  s.group.attach(s.capTop);
  await moveTo(s.capTop, rel(s, -0.22, TOP + 0.017, 0.18), qEuler(Math.PI / 2, 0, 0.4), 0.7);
  const k0 = s.cork.position.clone();
  if (champ) {
    SND.twist(0.9);
    await anim(0.9, k => { s.cork.position.y = k0.y + 0.012 * k; s.cork.rotation.y = k * 1.5; });
    SND.pop(true);
    s.group.attach(s.cork);
    const st = s.cork.position.clone();
    await anim(0.7, k => {
      s.cork.position.set(st.x - 0.25 * k, st.y + 0.35 * Math.sin(Math.PI * k) + (TOP + 0.016 - st.y) * k, st.z + 0.12 * k);
      s.cork.rotation.x = k * 9;
    }, linear);
    s.cork.quaternion.copy(qEuler(0, 0.4, Math.PI / 2));
  } else {
    SND.twist(1.3);
    await anim(1.3, k => { s.cork.position.y = k0.y + 0.036 * k; s.cork.rotation.y = k * Math.PI * 4; });
    SND.pop(false);
    await anim(0.15, k => { s.cork.position.y = k0.y + 0.036 + 0.012 * k; }, linear);
    s.group.attach(s.cork);
    await moveTo(s.cork, rel(s, -0.2, TOP + 0.0111, 0.06), qEuler(0, 0.6, Math.PI / 2), 0.7);
  }
  s.opened = true; end();
}

export async function pourGlass() {
  const s = G.active;
  if (!s || !s.opened || s.level - s.perGlass < s.empty || s.fill > s.bottom + 0.002) return;
  if (!begin()) return;
  await straighten();
  const theta = THREE.MathUtils.degToRad(112), qPour = qEuler(0, 0, -theta);
  const tipTarget = s.glassPos.clone().add(new THREE.Vector3(-0.012, s.rim + 0.02, 0));
  const pourPos = tipTarget.clone().sub(new THREE.Vector3(0, s.height, 0).applyQuaternion(qPour));
  const lift = s.home.clone().add(new THREE.Vector3(0, 0.12, 0));
  await moveTo(s.pivot, lift, qEuler(0, 0, -0.4), 0.7);
  await moveTo(s.pivot, pourPos, qPour, 0.9);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0026, 1, 16, 8, true), new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, thickness: 0.006, attenuationColor: s.def.vinVerre, attenuationDistance: 0.004, ior: 1.345, roughness: 0.02, specularIntensity: 1, envMapIntensity: 1.5 }));
  const sp = stream.geometry.attributes.position, sp0 = sp.array.slice();   // pour faire onduler le filet
  s.group.add(stream);
  const tipW = new THREE.Vector3(0, s.height, 0).applyQuaternion(s.pivot.quaternion).add(s.pivot.position);
  const snd = s.def.bulles ? 'verser_champagne' : 'verser_vin';
  const D = Math.min(4.2, Math.max(2.4, sampleDuration(snd) - 0.4 || 2.6)), l0 = s.level;
  if (!playSample(snd, { vol: 0.95, maxDur: D + 0.6 })) { SND.pour(D); if (s.def.bulles) SND.fizz(D + 2); }
  liquidEvent(s, 'pour');
  await anim(D, (k, raw) => {
    s.level = l0 - s.perGlass * raw;
    setGlassFill(s, s.bottom + (s.target - s.bottom) * raw);
    const bottom = s.glassPos.y + Math.max(s.fill, s.bottom + 0.004), len = Math.max(0.001, tipW.y - bottom - 0.004);
    stream.scale.set(1, len, 1); stream.position.set(tipW.x + 0.003, bottom + len / 2, tipW.z); stream.visible = raw < 0.97;
    const tt = performance.now() / 1000;
    for (let i = 0; i < sp.count; i++) {   // ondulation : le filet se tortille et s'amincit en tombant
      const y = sp0[i * 3 + 1], w = 1 + 0.18 * Math.sin(tt * 38 + y * 22) - 0.25 * (0.5 - y);
      sp.setXYZ(i, sp0[i * 3] * w + Math.sin(tt * 9 + y * 6) * 0.0006 / len, y, sp0[i * 3 + 2] * w);
    }
    sp.needsUpdate = true;
    s.liq.ripple = Math.max(s.liq.ripple, 1);
    liquidPourAt(s, raw < 0.97 ? new THREE.Vector3(tipW.x + 0.003, bottom, tipW.z) : null);
  }, linear);
  s.group.remove(stream); stream.geometry.dispose(); stream.material.dispose(); liquidPourAt(s, null);
  await moveTo(s.pivot, lift, qEuler(0, 0, -0.4), 0.9);
  await moveTo(s.pivot, s.home.clone(), new THREE.Quaternion(), 0.7);
  end();
}

// ------------------------------------------------------------------ porter le verre au nez / aux levres
async function bringGlass(s, { tilt, near }) {
  const g = s.glass, home = g.position.clone();
  // pour sentir : le pied du verre reste au-dessus du plateau, on regarde dans le verre depuis le nez
  const nearBase = TOP + 0.07, rimY = nearBase + s.rim;
  const camStart = camera.position.clone(), camClose = near ? rel(s, 0.14, rimY + 0.13, 0.27) : rel(s, 0.14, 1.36, 0.30);
  view.override = { pos: camStart.clone(), look: rel(s, 0.14, 1.27, 0) };
  const look0 = view.override.look.clone(), lookClose = near ? rel(s, 0.14, rimY - 0.03, 0.08) : rel(s, 0.14, 1.33, 0);
  await anim(1.0, k => {
    view.override.pos.lerpVectors(camStart, camClose, k); view.override.look.lerpVectors(look0, lookClose, k);
    g.position.lerpVectors(home, rel(s, 0.14, TOP + 0.06, 0.12), k);
  });
  const base = g.position.clone();
  liquidEvent(s, 'swirl');
  await anim(1.6, (k, raw) => { // on fait tourner le vin pour liberer les aromes
    const a = raw * Math.PI * 6, r = 0.008 * Math.sin(raw * Math.PI);
    g.position.set(base.x + Math.cos(a) * r, base.y, base.z + Math.sin(a) * r);
  }, linear);
  await moveTo(g, near ? rel(s, 0.14, nearBase, 0.1) : rel(s, 0.14, Math.max(TOP + 0.03, 1.37 - s.rim), 0.22), qEuler(tilt, 0, 0), 0.8);
  return async () => {
    await moveTo(g, home, new THREE.Quaternion(), 0.9);
    const ov = view.override;
    await anim(0.8, k => { ov.pos.lerpVectors(camClose, camStart, k); ov.look.lerpVectors(lookClose, look0, k); });
    view.override = null;
  };
}

export async function taste() {
  const s = G.active; if (!s || s.fill < s.bottom + 0.002) return;
  if (!begin()) return;
  $('notes').style.display = 'none'; $('aromes').style.display = 'none';
  const back = await bringGlass(s, { tilt: 0.55 });
  const f0 = s.fill;
  if (!playSample('boire', { vol: 0.95 })) SND.sip();
  await anim(Math.max(1.1, Math.min(2.2, sampleDuration('boire') * 0.55)), k => setGlassFill(s, f0 - (f0 - s.bottom) * k));
  await back();
  showNotes(s);
  if (hooks.onTaste) hooks.onTaste(s);
  end();
}

// SENTIR : le verre monte au nez, les aromes s'echappent en volutes colorees
const aromaSprites = [];
let aromaTex = null;
function aromaTexture() {
  aromaTex ??= canvasTex(64, 64, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.4, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, w);
  });
  return aromaTex;
}
export async function smell() {
  const s = G.active; if (!s || s.fill < s.bottom + 0.002) return;
  if (!begin()) return;
  $('notes').style.display = 'none'; $('aromes').style.display = 'none';
  const back = await bringGlass(s, { tilt: 0.22, near: true });
  // volutes d'aromes
  const fam = G.DATA.familles, cols = s.def.aromes.map(([, f]) => new THREE.Color(fam[f] || '#ffffff'));
  const origin = s.glass.localToWorld(new THREE.Vector3(0, s.rim, 0));
  for (let i = 0; i < 46; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: aromaTexture(), color: cols[i % cols.length], transparent: true, opacity: 0, depthWrite: false }));
    m.scale.setScalar(0.02); m.position.copy(origin); m.renderOrder = 5;
    m.userData = { t: -i * 0.06, a: rnd(0, 6.28), sp: rnd(0.6, 1.2) };
    G.active.group.add(m); aromaSprites.push(m);
  }
  if (!playSample('humer', { vol: 1 })) { SND.sniff(); setTimeout(() => SND.sniff(), 1500); }
  await anim(Math.max(3.2, Math.min(5, sampleDuration('humer') + 0.3)), () => {}, linear);
  await back();
  for (const m of aromaSprites.splice(0)) { m.parent.remove(m); m.material.dispose(); }
  showAromas(s); end();
}
function updateAromas(dt) {
  if (!aromaSprites.length) return;
  for (const m of aromaSprites) {
    const u = m.userData; u.t += dt * u.sp;
    if (u.t < 0) continue;
    const k = Math.min(u.t / 1.6, 1);
    const p = m.parent.worldToLocal(camera.position.clone());
    const start = m.parent.worldToLocal(G.active.glass.localToWorld(new THREE.Vector3(0, G.active.rim, 0)));
    m.position.lerpVectors(start, p, k * 0.7);
    m.position.x += Math.cos(u.a + u.t * 3) * 0.03 * k; m.position.y += Math.sin(u.t * 2 + u.a) * 0.015 * k + 0.03 * k;
    m.scale.setScalar(0.02 + 0.06 * k);
    m.material.opacity = Math.sin(Math.PI * k) * 0.8;
    if (u.t > 1.6) u.t = -0.2;
  }
}

export async function resetAll() {
  const s = G.active; if (!s) return;
  if (!begin()) return;
  $('notes').style.display = 'none'; $('aromes').style.display = 'none';
  await straighten();
  // 1. on emporte la bouteille entamee (avec bouchon et capsule) ; le verre servi glisse sur le cote
  const UP = new THREE.Vector3(0, 0.95, 0), SIDE = new THREE.Vector3(0.75, 0, 0);
  const loose = [s.capTop, s.cork].filter(p => p.parent !== p.userData.home.parent), starts = loose.map(p => p.position.clone());
  const p0 = s.pivot.position.clone(), g0 = s.glassPos.clone(), dirty = s.fill > s.bottom + 0.002;
  SND.whoosh();
  await anim(0.75, k => {
    const e = k * k;
    s.pivot.position.copy(p0).addScaledVector(UP, e);
    loose.forEach((p, i) => p.position.copy(starts[i]).addScaledVector(UP, e));
    if (dirty) s.glass.position.copy(g0).addScaledVector(SIDE, e);
  }, linear);
  // 2. hors champ : bouteille neuve, scellee et pleine ; verre propre
  for (const part of [s.capTop, s.cork]) { const h = part.userData.home; h.parent.attach(part); part.position.copy(h.pos); part.quaternion.copy(h.quat); }
  s.level = s.full; s.opened = false; setGlassFill(s, 0); liquidEvent(s, 'reset');
  s.pivot.quaternion.identity(); updateWinePlane(s);
  // 3. la nouvelle bouteille descend et se pose, le verre revient
  await anim(0.85, k => {
    const e = 1 - Math.pow(1 - k, 3);
    s.pivot.position.copy(s.home).addScaledVector(UP, 1 - e);
    if (dirty) s.glass.position.copy(g0).addScaledVector(SIDE, 1 - e);
  }, linear);
  SND.clink();
  await anim(0.28, k => { s.pivot.position.y = s.home.y + Math.sin(k * Math.PI) * 0.006; }, linear);
  s.pivot.position.copy(s.home); s.glass.position.copy(g0);
  end();
}

// ------------------------------------------------------------------ interface
export function refreshUI() {
  const s = G.active; if (!s) return;
  const full = s.fill > s.bottom + 0.002, b = G.busy;
  $('b-open').disabled = b || s.opened;
  $('b-pour').disabled = b || !s.opened || full || s.level - s.perGlass < s.empty;
  $('b-smell').disabled = b || !full;
  $('b-taste').disabled = b || !full;
  $('b-reset').disabled = b || (!s.opened && !full);
  $('b-exit').disabled = b;
  const pct = Math.max(0, Math.round((s.level - s.empty) / (s.full - s.empty) * 100));
  $('state').textContent = !s.opened ? 'Bouteille fermée' : `Bouteille ouverte · reste ${pct} %` + (full ? ' · verre servi' : '');
  const n = hooks.glassesInfo ? hooks.glassesInfo() : 0;
  $('verres').textContent = n ? `🍷 ${n} verre${n > 1 ? 's' : ''} bu${n > 1 ? 's' : ''} dans la dernière minute` + (n >= 2 ? ' — attention !' : '') : '';
  $('b-open').textContent = s.def.forme === 'champagne' ? 'Faire sauter le bouchon' : 'Ouvrir la bouteille';
}
function showNotes(s) {
  const n = s.def.notes;
  $('notes').innerHTML = `<h2>Note de dégustation</h2><p><b>Robe</b> — ${n.robe}</p><p><b>Nez</b> — ${n.nez}</p>
    <p><b>Bouche</b> — ${n.bouche}</p><p><b>Accords</b> — ${n.accords}</p><small>${n.service}</small>`;
  $('notes').style.display = 'block';
}
function showAromas(s) {
  const fam = G.DATA.familles;
  const chips = s.def.aromes.map(([a, f]) => `<span class="chip" style="--c:${fam[f]}"><i></i>${a}<em>${f}</em></span>`).join('');
  $('aromes').innerHTML = `<h2>Au nez</h2><div class="chips">${chips}</div><p>${s.def.notes.nez}</p>
    <small>Astuce : faites tourner le vin avant de sentir, les arômes se libèrent. Puis goûtez !</small>`;
  $('aromes').style.display = 'block';
}

// ------------------------------------------------------------------ par image
export function bindInspectInput(canvas) {
  canvas.addEventListener('pointerdown', e => { if (G.active && !G.busy) { spin.drag = true; spin.lx = e.clientX; spin.ly = e.clientY; spin.vy = 0; } });
  addEventListener('pointerup', () => spin.drag = false);
  addEventListener('pointermove', e => {
    if (!G.active || !spin.drag || G.busy) return;
    const dx = (e.clientX - spin.lx) * 0.01;
    spin.y += dx; spin.vy = dx * 60;
    spin.x = THREE.MathUtils.clamp(spin.x + (e.clientY - spin.ly) * 0.006, -0.7, 0.7);
    spin.lx = e.clientX; spin.ly = e.clientY;
  });
  addEventListener('wheel', e => { if (G.active) view.dist = THREE.MathUtils.clamp(view.dist * (1 + Math.sign(e.deltaY) * 0.1), 0.3, 1.3); });
}
export function inspectMoving() { return spin.drag || Math.abs(spin.vy) > 0.01 || tweens.size > 0; }
export function updateInspect(dt) {
  const s = G.active;
  if (s) {
    if (!spin.drag && !G.busy) { spin.y += spin.vy * dt; spin.vy *= Math.exp(-dt * 2.5); }
    s.bottle.rotation.set(spin.x, spin.y, 0, 'XYZ');
    updateWinePlane(s);
    const o = view.override;
    if (o) { camera.position.copy(o.pos); camera.lookAt(o.look); }
    else { const t = rel(s, 0.13, 1.26, 0); camera.position.set(t.x, t.y + 0.06 * view.dist, t.z + view.dist); camera.lookAt(t); }
    updateAromas(dt);
  }
  for (const st of G.stations) if (st.room.group.visible) updateLiquid(st, dt, bowlRadius);
  for (const st of G.stations) {
    if (!st.bubbles || !st.room.group.visible) continue;
    const on = st.fill > st.bottom + 0.004; st.bubbles.visible = on;
    if (!on) continue;
    const arr = st.bubbles.geometry.attributes.position.array, h = st.fill - st.bottom;
    st.bubbleSeeds.forEach((b, i) => {
      b.y += b.v * dt / h; if (b.y > 1) b.y = 0;
      const y = st.bottom + b.y * h, r = bowlRadius(st, y) * 0.8 * b.r;
      arr[i * 3] = Math.cos(b.a) * r; arr[i * 3 + 1] = y; arr[i * 3 + 2] = Math.sin(b.a) * r;
    });
    st.bubbles.geometry.attributes.position.needsUpdate = true;
  }
}
