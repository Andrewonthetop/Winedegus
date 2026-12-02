// Architecture du musee : salles voutees, murs a portes en arc, mosaique, casiers, caves, eclairage, portails.
import * as THREE from 'three';
import { G, MAT, put, addBox, addCollider, mbox, mergeStatic, roomMaterials, canvasTex, rnd, scene, camera } from './core.js';

export const SPRING = 3.8;          // naissance de la voute
export const T = 0.15;              // epaisseur d'un demi-mur (chaque salle a le sien)
export const DOOR = { w: 2.8, spring: 2.3 };

// ================================================================== geometrie de base
export function roomAt(x, z) {
  const rs = G.rooms;
  for (const r of rs) if (x >= r.x0 - 0.01 && x <= r.x1 + 0.01 && z >= r.z0 - 0.01 && z <= r.z1 + 0.01) return r;
  return rs.reduce((a, r) => (Math.hypot(r.cx - x, r.cz - z) < Math.hypot(a.cx - x, a.cz - z) ? r : a));
}

// place un objet extrude (profondeur D) contre un mur, entre a et a+D vers l'interieur
function placeExtruded(mesh, r, side, a, D) {
  if (side === 'N') { mesh.position.set(r.cx, 0, r.z0 + a); }
  if (side === 'S') { mesh.position.set(r.cx, 0, r.z1 - a - D); }
  if (side === 'W') { mesh.rotation.y = -Math.PI / 2; mesh.position.set(r.x0 + a + D, 0, r.cz); }
  if (side === 'E') { mesh.rotation.y = -Math.PI / 2; mesh.position.set(r.x1 - a, 0, r.cz); }
}
// repere d'un module mural : x local = le long du mur, +z local = vers la salle
function wallFrame(r, side, u, a = T) {
  const o = new THREE.Object3D();
  if (side === 'N') { o.position.set(r.cx + u, 0, r.z0 + a); }
  if (side === 'S') { o.position.set(r.cx + u, 0, r.z1 - a); o.rotation.y = Math.PI; }
  if (side === 'W') { o.position.set(r.x0 + a, 0, r.cz + u); o.rotation.y = Math.PI / 2; }
  if (side === 'E') { o.position.set(r.x1 - a, 0, r.cz + u); o.rotation.y = -Math.PI / 2; }
  return o;
}
const wallLen = (r, side) => (side === 'N' || side === 'S' ? r.w : r.d);
function wallCollider(r, side, u0, u1, a0, a1) {
  const um = (u0 + u1) / 2, ul = u1 - u0, am = (a0 + a1) / 2, al = a1 - a0;
  if (side === 'N') addCollider(r.cx + um, r.z0 + am, ul, al);
  if (side === 'S') addCollider(r.cx + um, r.z1 - am, ul, al);
  if (side === 'W') addCollider(r.x0 + am, r.cz + um, al, ul);
  if (side === 'E') addCollider(r.x1 - am, r.cz + um, al, ul);
}

function doorsOn(r, side) {
  const out = [];
  for (const p of G.DATA.portes) {
    if (p.axe === 'z' && side === 'N' && Math.abs(p.z - r.z0) < 0.01 && p.x > r.x0 && p.x < r.x1) out.push(p.x - r.cx);
    if (p.axe === 'z' && side === 'S' && Math.abs(p.z - r.z1) < 0.01 && p.x > r.x0 && p.x < r.x1) out.push(p.x - r.cx);
    if (p.axe === 'x' && side === 'W' && Math.abs(p.x - r.x0) < 0.01 && p.z > r.z0 && p.z < r.z1) out.push(p.z - r.cz);
    if (p.axe === 'x' && side === 'E' && Math.abs(p.x - r.x1) < 0.01 && p.z > r.z0 && p.z < r.z1) out.push(p.z - r.cz);
  }
  return out.sort((a, b) => a - b);
}

// mur plein avec encoches de portes en arc (polygone simple, pas de trous)
function wallShape(L, lunetteRise, doors) {
  const s = new THREE.Shape();
  s.moveTo(-L / 2, 0);
  for (const c of doors) {
    s.lineTo(c - DOOR.w / 2, 0);
    s.lineTo(c - DOOR.w / 2, DOOR.spring);
    s.absarc(c, DOOR.spring, DOOR.w / 2, Math.PI, 0, true);
    s.lineTo(c + DOOR.w / 2, 0);
  }
  s.lineTo(L / 2, 0);
  s.lineTo(L / 2, SPRING);
  if (lunetteRise) s.absellipse(0, SPRING, L / 2, lunetteRise, 0, Math.PI, false);
  else s.lineTo(-L / 2, SPRING);
  s.lineTo(-L / 2, 0);
  return s;
}
function archFrameShape(c, b = 0.32) {
  const s = new THREE.Shape(), hw = DOOR.w / 2;
  s.moveTo(c - hw - b, 0);
  s.lineTo(c - hw - b, DOOR.spring);
  s.absarc(c, DOOR.spring, hw + b, Math.PI, 0, true);
  s.lineTo(c + hw + b, 0);
  s.lineTo(c + hw, 0);
  s.lineTo(c + hw, DOOR.spring);
  s.absarc(c, DOOR.spring, hw, 0, Math.PI, false);
  s.lineTo(c - hw, 0);
  s.lineTo(c - hw - b, 0);
  return s;
}

// ================================================================== bouteilles couchees tres legeres (casiers)
let lyingGeo = null, lyingCapGeo = null;
function lyingGeometries() {
  if (lyingGeo) return;
  const body = [[0, 0], [0.036, 0], [0.0375, 0.006], [0.0375, 0.2], [0.034, 0.222], [0.02, 0.245], [0.0146, 0.262], [0.0146, 0.262]];
  const cap = [[0.0152, 0.262], [0.0152, 0.3], [0, 0.302]];
  const v = a => a.map(([r, y]) => new THREE.Vector2(r, y));
  lyingGeo = new THREE.LatheGeometry(v(body), 9).rotateX(Math.PI / 2);   // goulot vers +z
  lyingCapGeo = new THREE.LatheGeometry(v(cap), 9).rotateX(Math.PI / 2);
}
const lyingMats = new Map();
function lyingMat(hex, metal = 0) {
  const k = hex + metal;
  if (!lyingMats.has(k)) lyingMats.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: metal ? 0.35 : 0.12, metalness: metal, envMapIntensity: 1.6 }));
  return lyingMats.get(k);
}
function lyingBottle(group, x, y, z, wine) {
  lyingGeometries();
  const b = new THREE.Mesh(lyingGeo, lyingMat(wine.lodCouleur));
  const c = new THREE.Mesh(lyingCapGeo, lyingMat(wine.capsule, wine.capsuleMetal > 0.5 ? 0.8 : 0));
  b.position.set(x, y, z); c.position.set(x, y, z);
  group.add(b, c);
}

// ================================================================== modules muraux
function frameBox(g, mat, w, h, d, x, y, z) {
  const m = new THREE.Mesh(mbox(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m;
}
function moduleEtagere(W, wines) {
  const g = new THREE.Group(), H = 2.5, D = 0.42;
  frameBox(g, MAT.walnut, W, 0.06, D, 0, H - 0.03, D / 2);
  frameBox(g, MAT.walnut, W, 0.1, D, 0, 0.05, D / 2);
  frameBox(g, MAT.walnutDark, W, H, 0.02, 0, H / 2, 0.01);
  for (const x of [-W / 2 + 0.03, W / 2 - 0.03]) frameBox(g, MAT.walnut, 0.06, H, D, x, H / 2, D / 2);
  const shelves = [0.1, 0.55, 1.0, 1.45, 1.9];
  shelves.forEach((y, i) => {
    if (i) frameBox(g, MAT.walnut, W - 0.06, 0.03, D, 0, y, D / 2);
    const n = Math.floor((W - 0.16) / 0.085);
    for (let k = 0; k < n; k++) {
      const wine = wines[(k + i * 3) % wines.length];
      lyingBottle(g, -W / 2 + 0.11 + k * 0.085, y + 0.055, 0.04, wine);
      if (k < n - 1 && i < 4) lyingBottle(g, -W / 2 + 0.1525 + k * 0.085, y + 0.128, 0.04, wines[(k + i) % wines.length]);
    }
  });
  return g;
}
function moduleLosanges(W, wines) {
  const g = new THREE.Group(), H = 2.4, D = 0.42, s = 0.42;
  frameBox(g, MAT.walnut, W, 0.06, D, 0, H - 0.03, D / 2);
  frameBox(g, MAT.walnut, W, 0.08, D, 0, 0.04, D / 2);
  frameBox(g, MAT.walnutDark, W, H, 0.02, 0, H / 2, 0.01);
  for (const x of [-W / 2 + 0.03, W / 2 - 0.03]) frameBox(g, MAT.walnut, 0.06, H, D, x, H / 2, D / 2);
  // diagonales (lignes x - y = k et x + y = k), decoupees au cadre
  const x0 = -W / 2 + 0.06, x1 = W / 2 - 0.06, y0 = 0.08, y1 = H - 0.06;
  const clip = (dir, k) => { // points de la droite y = dir*x + k dans le rectangle
    const pts = [];
    for (const x of [x0, x1]) { const y = dir * x + k; if (y >= y0 && y <= y1) pts.push([x, y]); }
    for (const y of [y0, y1]) { const x = (y - k) / dir; if (x > x0 && x < x1) pts.push([x, y]); }
    return pts.length >= 2 ? pts.slice(0, 2) : null;
  };
  for (const dir of [1, -1]) for (let k = -W * 2; k < W * 2 + H; k += s) {
    const seg = clip(dir, k);
    if (!seg) continue;
    const [[ax, ay], [bx, by]] = seg, len = Math.hypot(bx - ax, by - ay);
    if (len < 0.05) continue;
    const b = frameBox(g, MAT.walnut, len, 0.025, D - 0.02, (ax + bx) / 2, (ay + by) / 2, D / 2);
    b.rotation.z = Math.atan2(by - ay, bx - ax);
  }
  // bouteilles dans les losanges (3 par case, en pyramide)
  const cell = s / Math.SQRT2 * 1.0;
  let n = 0;
  for (let cx = x0 + cell; cx < x1 - 0.08; cx += s / 2 * Math.SQRT2 / Math.SQRT2 * 1.0) {
    for (let cy = y0 + 0.12; cy < y1 - 0.12; cy += s) {
      const yy = cy + ((Math.round((cx - x0) / (s / 2)) % 2) ? s / 2 : 0);
      if (yy > y1 - 0.12) continue;
      const w = wines[n++ % wines.length];
      lyingBottle(g, cx - 0.042, yy - 0.05, 0.03, w);
      lyingBottle(g, cx + 0.042, yy - 0.05, 0.03, w);
      lyingBottle(g, cx, yy + 0.02, 0.03, w);
    }
  }
  return g;
}
function moduleCave(W, wines) { // cave a vin vitree eclairee
  const g = new THREE.Group(), H = 2.5, D = 0.6;
  frameBox(g, MAT.iron, W, 0.1, D, 0, H - 0.05, D / 2);
  frameBox(g, MAT.iron, W, 0.12, D, 0, 0.06, D / 2);
  for (const x of [-W / 2 + 0.04, W / 2 - 0.04, 0]) frameBox(g, MAT.iron, 0.07, H, 0.06, x, H / 2, D - 0.03);
  for (const x of [-W / 2 + 0.03, W / 2 - 0.03]) frameBox(g, MAT.iron, 0.06, H, D, x, H / 2, D / 2);
  frameBox(g, MAT.fridgeBack, W - 0.1, H - 0.2, 0.02, 0, H / 2, 0.02);
  const light = new THREE.Mesh(new THREE.BoxGeometry(W - 0.12, 0.02, 0.03), MAT.fridgeLight); light.position.set(0, H - 0.13, D - 0.1); g.add(light);
  for (let i = 0; i < 9; i++) {
    const y = 0.2 + i * 0.245;
    frameBox(g, MAT.iron, W - 0.1, 0.015, D - 0.1, 0, y, D / 2);
    const n = Math.floor((W - 0.2) / 0.085);
    for (let k = 0; k < n; k++) lyingBottle(g, -W / 2 + 0.14 + k * 0.085, y + 0.045, 0.12, wines[(k + i) % wines.length]);
  }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, H - 0.2), MAT.fridgeGlass); glass.position.set(0, H / 2, D - 0.02); g.add(glass);
  return g;
}
function moduleBoutique(W, wines, lods, priceMat) {
  const g = new THREE.Group(), H = 2.3, D = 0.4;
  frameBox(g, MAT.walnut, W, 0.06, D, 0, H - 0.03, D / 2);
  frameBox(g, MAT.walnut, W, 0.12, D, 0, 0.06, D / 2);
  frameBox(g, MAT.walnutDark, W, H, 0.02, 0, H / 2, 0.01);
  for (const x of [-W / 2 + 0.03, W / 2 - 0.03]) frameBox(g, MAT.walnut, 0.06, H, D, x, H / 2, D / 2);
  [0.12, 0.62, 1.12, 1.62].forEach((y, i) => {
    if (i) frameBox(g, MAT.walnut, W - 0.06, 0.03, D, 0, y, D / 2);
    const wi = (i + g.id) % wines.length, w = wines[wi];
    const n = Math.floor((W - 0.2) / 0.15);
    for (let k = 0; k < n; k++) {
      const b = lods[w.id].clone(); b.position.set(-W / 2 + 0.17 + k * 0.15, y + 0.015, 0.2); b.rotation.y = rnd(-0.12, 0.12); g.add(b);
    }
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.06), priceMat[w.id]); tag.position.set(0, y - 0.005, D + 0.001); g.add(tag);
  });
  return g;
}

// ================================================================== objets
function amphora() {
  const pts = [[0, 0], [0.04, 0.0], [0.06, 0.05], [0.14, 0.18], [0.17, 0.3], [0.16, 0.42], [0.1, 0.52], [0.06, 0.56], [0.055, 0.64], [0.075, 0.66], [0.07, 0.68], [0.05, 0.68]];
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 28), MAT.terracotta);
  g.add(body);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 16, Math.PI), MAT.terracotta);
    h.position.set(s * 0.1, 0.55, 0); h.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(h);
  }
  return g;
}
function flask() {
  const pts = [[0, 0], [0.08, 0], [0.12, 0.06], [0.13, 0.14], [0.1, 0.22], [0.04, 0.27], [0.03, 0.36], [0.045, 0.38], [0, 0.38]];
  return new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 28), MAT.glassGreen);
}
function bowl() {
  const pts = [[0, 0.0], [0.08, 0.0], [0.16, 0.04], [0.2, 0.1], [0.195, 0.1], [0.15, 0.045], [0.0, 0.01]];
  return new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 32), MAT.gold);
}
function displayCase(x, z, item) { // vitrine sur socle en travertin (comme sur la photo)
  addBox(0.95, 0.9, 0.95, MAT.travertine, x, 0.45, z, { collide: true });
  addBox(1.0, 0.12, 1.0, MAT.walnut, x, 0.96, z);
  item.position.set(x, 1.02, z); item.traverse(o => { if (o.isMesh) o.castShadow = true; }); put(item);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), MAT.glassCase); glass.position.set(x, 1.47, z); put(glass);
}

function textCanvas(lines, w, h, { bg = null, color = '#e8cf9a', top = 0.3, font = 'Georgia, serif' } = {}) {
  return canvasTex(w, h, (c, cw, ch) => {
    if (bg) { c.fillStyle = bg; c.fillRect(0, 0, cw, ch); }
    c.textAlign = 'center';
    let y = ch * top;
    for (const [txt, size, col, sp] of lines) {
      let s = size;
      do { c.font = `${s}px ${font}`; s -= 2; } while (c.measureText(txt).width > cw * 0.92 && s > 8);
      c.fillStyle = col || color;
      if (sp) c.letterSpacing = sp + 'px';
      c.fillText(txt, cw / 2, y); c.letterSpacing = '0px';
      y += size * 1.4;
    }
  });
}

// niche eclairee au fond de la salle (comme le mur central de la photo)
function centerpiece(r, mats, title, sub) {
  const zIn = r.z0 + T, W = 7.6;
  const panel = new THREE.Mesh(mbox(W, SPRING, 0.12), mats.mosaic); panel.position.set(r.cx, SPRING / 2, zIn + 0.06); put(panel);
  const nw = 3.8, ns = 1.85;
  const shape = new THREE.Shape();
  shape.moveTo(-nw / 2, 0); shape.lineTo(nw / 2, 0); shape.lineTo(nw / 2, ns); shape.absarc(0, ns, nw / 2, 0, Math.PI, false); shape.lineTo(-nw / 2, 0);
  const geo = new THREE.ShapeGeometry(shape, 32);
  // UV 0..1 pour la texture de lumiere
  const pos = geo.attributes.position, uv = geo.attributes.uv, top = ns + nw / 2;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / nw + 0.5, pos.getY(i) / top);
  const glow = canvasTex(512, 640, (c, w, h) => {
    const base = c.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#6a4a26'); base.addColorStop(0.5, '#b88a4e'); base.addColorStop(1, '#6a4826');
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (const fx of [0.25, 0.5, 0.75]) { // halos des spots
      const g = c.createRadialGradient(w * fx, h * 0.2, 4, w * fx, h * 0.42, h * 0.42);
      g.addColorStop(0, 'rgba(255,236,190,0.95)'); g.addColorStop(0.4, 'rgba(255,200,130,0.45)'); g.addColorStop(1, 'rgba(255,190,120,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 6000; i++) { c.fillStyle = `rgba(0,0,0,${rnd(0.01, 0.05)})`; c.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
    const v = c.createLinearGradient(0, 0, w, 0); // ombre sur les bords (effet de profondeur)
    v.addColorStop(0, 'rgba(0,0,0,0.45)'); v.addColorStop(0.12, 'rgba(0,0,0,0)'); v.addColorStop(0.88, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
    c.fillStyle = v; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.fillStyle = 'rgba(70,40,14,0.85)';
    c.font = '30px Georgia, serif'; c.letterSpacing = '6px'; c.fillText(title.toUpperCase(), w / 2, h * 0.12); c.letterSpacing = '0px';
    c.font = 'italic 22px Georgia, serif'; c.fillText(sub, w / 2, h * 0.17);
  }, [1, 1]);
  glow.wrapS = glow.wrapT = THREE.ClampToEdgeWrapping;
  const niche = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: glow, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.9 }));
  niche.position.set(r.cx, 0.02, zIn + 0.125); put(niche);
  // encadrement en mosaique plus epais autour de la niche
  const ring = new THREE.Shape(), b = 0.22;
  ring.moveTo(-nw / 2 - b, 0); ring.lineTo(-nw / 2 - b, ns); ring.absarc(0, ns, nw / 2 + b, Math.PI, 0, true); ring.lineTo(nw / 2 + b, 0);
  ring.lineTo(nw / 2, 0); ring.lineTo(nw / 2, ns); ring.absarc(0, ns, nw / 2, 0, Math.PI, false); ring.lineTo(-nw / 2, 0);
  const rm = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: 0.08, bevelEnabled: false, curveSegments: 32 }), mats.mosaic);
  rm.position.set(r.cx, 0, zIn + 0.12); put(rm);
  return { zIn, nw };
}
function counter(x, z, w, { doors = 3 } = {}) {
  addBox(w, 0.92, 0.6, MAT.lacquer, x, 0.46, z, { collide: true });
  addBox(w + 0.06, 0.06, 0.66, MAT.walnut, x, 0.95, z);
  addBox(w, 0.08, 0.62, MAT.walnut, x, 0.04, z);
  for (let i = 0; i < doors; i++) { // portes vitrees fumees
    const dw = (w - 0.2) / doors;
    addBox(dw - 0.06, 0.62, 0.02, MAT.walnutDark, x - w / 2 + 0.1 + dw * (i + 0.5), 0.48, z + 0.305, { cast: false });
  }
}

// ================================================================== construction d'une salle
export function buildRoom(r, ctx) {
  const mats = roomMaterials(r);
  r.mats = mats;
  r.x0 = r.cx - r.w / 2; r.x1 = r.cx + r.w / 2; r.z0 = r.cz - r.d / 2; r.z1 = r.cz + r.d / 2;
  r.rise = 0.12 * r.d;
  r.blocks = r.type === 'accueil' ? { S: [{ c: 0, w: 3.2 }], W: [{ c: 0, w: 3.4 }], E: [{ c: 0, w: 3.4 }] }
                                  : { N: [{ c: 0, w: 7.6 }] };
  r.group = new THREE.Group(); r.group.name = 'salle-' + r.id; scene.add(r.group);
  G.parent = r.group;
  r.spots = []; r.points = [new THREE.Vector3(r.cx - r.w / 4, 3.3, r.cz + 1), new THREE.Vector3(r.cx + r.w / 4, 3.3, r.cz + 1)];

  // sol
  mats.floor.map.repeat.multiply(new THREE.Vector2(r.w, r.d));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), mats.floor);
  floor.rotation.x = -Math.PI / 2; floor.position.set(r.cx, 0, r.cz); floor.receiveShadow = true; put(floor);

  // voute en berceau (axe x), nervures, corniches lumineuses, rails de spots
  const vg = new THREE.PlaneGeometry(r.w, 1, 24, 48), vp = vg.attributes.position;
  for (let i = 0; i < vp.count; i++) {
    const t = (vp.getY(i) + 0.5) * Math.PI;
    vp.setXYZ(i, vp.getX(i), SPRING + Math.sin(t) * r.rise, Math.cos(t) * r.d / 2);
  }
  vg.computeVertexNormals();
  mats.vault.map.repeat.set(r.w / 4, 3);
  const vault = new THREE.Mesh(vg, mats.vault); vault.position.set(r.cx, 0, r.cz); put(vault);
  const nb = Math.round(r.w / 4), ribXs = [];
  for (let i = 1; i < nb; i++) ribXs.push(-r.w / 2 + i * r.w / nb);
  for (const x of ribXs) {
    const rg = new THREE.PlaneGeometry(0.42, 1, 1, 40), rp = rg.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const t = (rp.getY(i) + 0.5) * Math.PI, k = 0.985;
      rp.setXYZ(i, rp.getX(i), SPRING + Math.sin(t) * r.rise * k - 0.06 * Math.sin(t), Math.cos(t) * (r.d / 2 - 0.08));
    }
    rg.computeVertexNormals();
    const rib = new THREE.Mesh(rg, mats.rib); rib.position.set(r.cx + x, 0, r.cz); put(rib);
  }
  for (const side of ['N', 'S']) { // corniche lumineuse (eclairage indirect de la voute)
    const z = side === 'N' ? r.z0 + T + 0.08 : r.z1 - T - 0.08;
    addBox(r.w - 0.3, 0.05, 0.16, MAT.cove, r.cx, SPRING - 0.02, z, { cast: false, receive: false });
    addBox(r.w - 0.3, 0.12, 0.22, mats.rib, r.cx, SPRING - 0.1, z + (side === 'N' ? 0.02 : -0.02), { cast: false });
  }
  for (const s of [-1, 1]) { // rails de spots au plafond
    const dz = s * r.d * 0.17, t = Math.acos(dz / (r.d / 2)), y = SPRING + Math.sin(t) * r.rise - 0.05;
    addBox(r.w - 3, 0.04, 0.06, MAT.black, r.cx, y, r.cz + dz, { cast: false });
    for (let x = -r.w / 2 + 2.5; x < r.w / 2 - 2; x += 3) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 10), MAT.black);
      can.position.set(r.cx + x, y - 0.09, r.cz + dz); can.rotation.x = s * 0.5; put(can);
    }
  }

  // murs, portes, pilastres en mosaique, appliques
  for (const side of ['N', 'S', 'W', 'E']) {
    const L = wallLen(r, side), doors = doorsOn(r, side), lunette = side === 'W' || side === 'E';
    const geo = new THREE.ExtrudeGeometry(wallShape(L, lunette ? r.rise : 0, doors), { depth: T, bevelEnabled: false, curveSegments: 24 });
    const wall = new THREE.Mesh(geo, mats.wall); wall.receiveShadow = true;
    placeExtruded(wall, r, side, 0, T); put(wall);
    // collisions : morceaux de mur entre les portes
    let u = -L / 2;
    for (const c of doors) { wallCollider(r, side, u, c - DOOR.w / 2, -0.2, T); u = c + DOOR.w / 2; }
    wallCollider(r, side, u, L / 2, -0.2, T);
    for (const c of doors) {
      const fr = new THREE.Mesh(new THREE.ExtrudeGeometry(archFrameShape(c), { depth: 0.06, bevelEnabled: false, curveSegments: 24 }), mats.mosaic);
      placeExtruded(fr, r, side, T, 0.06); put(fr);
    }
    // pilastres + appliques, et baies libres pour les modules
    // zones reservees : portes + elements decoratifs (niche centrale, panneaux du hall…)
    const blocks = [...doors.map(c => ({ c, w: DOOR.w })), ...((r.blocks || {})[side] || [])];
    const step = L / Math.round(L / 4), pil = [];
    for (let x = -L / 2 + step; x < L / 2 - 0.1; x += step) if (!blocks.some(b => Math.abs(b.c - x) < b.w / 2 + 0.7)) pil.push(x);
    for (const x of pil) {
      const f = wallFrame(r, side, x);
      const p = new THREE.Mesh(mbox(0.5, SPRING - 0.15, 0.12), mats.mosaic); p.position.set(0, (SPRING - 0.15) / 2, 0.06); f.add(p);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.2), MAT.brass); arm.position.set(0, 2.35, 0.2); f.add(arm);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.17, 16, 1, true), MAT.lampShade); shade.position.set(0, 2.42, 0.3); f.add(shade);
      put(f);
    }
    // baies entre pilastres, amputees des zones reservees (on garde les morceaux assez larges)
    const edges = [-L / 2, ...pil, L / 2], bays = [];
    for (let i = 0; i < edges.length - 1; i++) {
      let segs = [[edges[i] + (i ? 0.25 : 0.05), edges[i + 1] - (i < edges.length - 2 ? 0.25 : 0.05)]];
      for (const k of blocks) {
        const lo = k.c - k.w / 2 - 0.35, hi = k.c + k.w / 2 + 0.35;
        segs = segs.flatMap(([a, b]) => (hi <= a || lo >= b) ? [[a, b]] : [[a, Math.min(b, lo)], [Math.max(a, hi), b]].filter(([x, y]) => y - x > 0.01));
      }
      for (const s of segs) if (s[1] - s[0] >= 1.0) bays.push(s);
    }
    r['bays' + side] = bays;
  }
  return r;
}

// remplit les baies murales selon le type de salle
export function furnishWalls(r, wines, lods, priceMat) {
  G.parent = r.group;
  let k = 0;
  for (const side of ['N', 'S', 'W', 'E']) {
    for (const [a, b] of r['bays' + side]) {
      const W = Math.min(b - a, 3.4), u = (a + b) / 2;
      if (W < 1.0) continue;
      let mod, depth;
      if (r.type === 'boutique') { mod = moduleBoutique(W, wines, lods, priceMat); depth = 0.42; }
      else {
        const kind = ['etagere', 'cave', 'losanges'][k++ % 3];
        if (kind === 'cave') { mod = moduleCave(Math.min(W, 1.8), wines); depth = 0.62; }
        else if (kind === 'losanges') { mod = moduleLosanges(Math.min(W, 2.6), wines); depth = 0.44; }
        else { mod = moduleEtagere(W, wines); depth = 0.44; }
      }
      const f = wallFrame(r, side, u);
      f.add(mod);
      const merged = mergeStatic(f);
      put(merged);
      const mw = side === 'N' || side === 'S' ? W : W;
      wallCollider(r, side, u - mw / 2, u + mw / 2, T, T + depth);
    }
  }
}

export function furnishRoom(r, ctx) {
  G.parent = r.group;
  const { lods, wines } = ctx;
  if (r.type === 'degustation') {
    centerpiece(r, r.mats, r.nom, r.sous);
    const zc = r.z0 + T + 0.6;
    counter(r.cx, zc, 3.2);
    const a = amphora(); a.position.set(r.cx - 0.9, 0.98, zc); a.scale.setScalar(0.9); put(a);
    const bw = bowl(); bw.position.set(r.cx, 0.98, zc); put(bw);
    wines.slice(0, 2).forEach((w, i) => { const b = lods[w.id].clone(); b.position.set(r.cx + 0.7 + i * 0.3, 0.98, zc); b.scale.setScalar(1.25); put(b); });
    for (const s of [-1, 1]) {
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.42), MAT.glassCase);
      g.position.set(r.cx + s * 2.35, 1.26, zc); put(g);
      addBox(0.5, 0.06, 0.5, MAT.walnut, r.cx + s * 2.35, 1.01, zc);
      const b = lods[wines[(s + 2) % wines.length].id].clone(); b.position.set(r.cx + s * 2.35, 1.04, zc); put(b);
    }
    displayCase(r.cx - r.w / 2 + 2.2, r.z0 + 2.4, amphora());
    displayCase(r.cx + r.w / 2 - 2.2, r.z0 + 2.4, flask());
    r.spots.push({ pos: new THREE.Vector3(r.cx, 3.7, zc + 1.6), target: new THREE.Vector3(r.cx, 1.1, zc) });
  }
  if (r.type === 'accueil') buildHall(r, ctx);
  if (r.type === 'boutique') buildShop(r, ctx);
}

// ------------------------------------------------------------------ hall d'accueil
function buildHall(r, { lods, wines }) {
  // portes d'entree vitrees (lumiere du jour) sur le mur sud
  const zS = r.z1 - T;
  addBox(3.2, 3.2, 0.1, MAT.walnutDark, r.cx, 1.6, zS - 0.05, { cast: false });
  for (const s of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 2.9), MAT.daylight); pane.position.set(r.cx + s * 0.72, 1.5, zS - 0.11); pane.rotation.y = Math.PI; put(pane);
    addBox(0.04, 0.6, 0.06, MAT.brass, r.cx + s * 0.12, 1.15, zS - 0.15, { cast: false });
  }
  const entree = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.4), new THREE.MeshBasicMaterial({ map: textCanvas([['ENTRÉE · SORTIE', 52, '#e8cf9a', 8]], 1024, 170, { bg: '#16100a', top: 0.62 }) }));
  entree.position.set(r.cx, 3.45, zS - 0.12); entree.rotation.y = Math.PI; put(entree);
  // tapis
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshStandardMaterial({ color: 0x3a1418, roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(r.cx, 0.005, r.z1 - 1.8); put(rug);
  // banque d'accueil
  addBox(0.7, 1.05, 2.8, MAT.lacquer, r.cx - 5, 0.525, r.cz + 1, { collide: true });
  addBox(0.82, 0.06, 2.92, MAT.walnut, r.cx - 5, 1.08, r.cz + 1);
  const logoDesk = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.5), new THREE.MeshBasicMaterial({ map: textCanvas([['MUSÉE DU VIN', 70, '#d8b060', 10]], 1024, 230, { bg: '#0c0a09', top: 0.6 }) }));
  logoDesk.position.set(r.cx - 4.64, 0.7, r.cz + 1); logoDesk.rotation.y = Math.PI / 2; put(logoDesk);
  // grand panneau du musee (mur ouest) et plan (mur est)
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.0), new THREE.MeshStandardMaterial({
    map: textCanvas([['MUSÉE', 120, '#e2bf72', 24], ['DU VIN', 120, '#e2bf72', 24], ['· Collection permanente ·', 40, '#cdb88f'], ['Bordeaux · Bourgogne · Rhône · Provence', 34, '#a8977a'], ['Champagne · Alsace · Loire', 34, '#a8977a']], 1024, 600, { bg: '#120c08', top: 0.24 }),
    roughness: 0.6 }));
  logo.position.set(r.x0 + T + 0.02, 2.0, r.cz); logo.rotation.y = Math.PI / 2; put(logo);
  const plan = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.0), new THREE.MeshStandardMaterial({ map: museumMap(), roughness: 0.6 }));
  plan.position.set(r.x1 - T - 0.02, 1.9, r.cz); plan.rotation.y = -Math.PI / 2; put(plan);
  // deux magnums de part et d'autre de l'entree des salles
  for (const s of [-1, 1]) {
    const x = r.cx + s * 2.6, z = r.z0 + 1.4;
    addBox(0.5, 1.0, 0.5, MAT.lacquer, x, 0.5, z, { collide: true });
    addBox(0.58, 0.08, 0.58, MAT.walnut, x, 1.04, z);
    const b = lods[wines[s < 0 ? 0 : 8].id].clone(); b.scale.setScalar(1.75); b.position.set(x, 1.08, z); b.rotation.y = -s * 0.3; put(b);
    r.spots.push({ pos: new THREE.Vector3(x, 3.6, z + 1.8), target: new THREE.Vector3(x, 1.4, z) });
  }
  r.spots.push({ pos: new THREE.Vector3(r.cx - 3, 3.6, r.cz + 1), target: new THREE.Vector3(r.cx - 5, 1.1, r.cz + 1) });
  r.spots.push({ pos: new THREE.Vector3(r.cx - 6, 3.4, r.cz - 1.5), target: new THREE.Vector3(r.x0, 2, r.cz) });
  displayCase(r.cx + 5.2, r.cz + 3.2, amphora());
}
function museumMap() {
  return canvasTex(1024, 600, (c, w, h) => {
    c.fillStyle = '#120c08'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#b8914a'; c.lineWidth = 4; c.strokeRect(12, 12, w - 24, h - 24);
    c.fillStyle = '#e2bf72'; c.textAlign = 'center'; c.font = '44px Georgia, serif'; c.fillText('PLAN DU MUSÉE', w / 2, 70);
    const rs = G.rooms, minX = Math.min(...rs.map(r => r.cx - r.w / 2)), maxX = Math.max(...rs.map(r => r.cx + r.w / 2));
    const minZ = Math.min(...rs.map(r => r.cz - r.d / 2)), maxZ = Math.max(...rs.map(r => r.cz + r.d / 2));
    const sc = Math.min((w - 80) / (maxX - minX), (h - 140) / (maxZ - minZ)), ox = (w - (maxX - minX) * sc) / 2, oz = 100;
    for (const r of rs) {
      const x = ox + (r.cx - r.w / 2 - minX) * sc, y = oz + (r.cz - r.d / 2 - minZ) * sc;
      c.fillStyle = r.type === 'boutique' ? '#24402a' : r.type === 'accueil' ? '#4a3216' : '#3a1a14';
      c.fillRect(x + 2, y + 2, r.w * sc - 4, r.d * sc - 4);
      c.fillStyle = '#f0e0b8'; c.font = '22px Georgia, serif';
      c.fillText(r.titre, x + r.w * sc / 2, y + r.d * sc / 2 - 6);
      c.font = 'italic 16px Georgia, serif'; c.fillStyle = '#cdb88f';
      const words = r.nom.length > 26 ? r.nom.split(', ') : [r.nom];
      words.forEach((t, i) => c.fillText(t, x + r.w * sc / 2, y + r.d * sc / 2 + 18 + i * 18));
    }
    const hall = rs.find(r => r.type === 'accueil');
    c.fillStyle = '#e04040'; c.beginPath(); c.arc(ox + (hall.cx - minX) * sc, oz + (hall.cz + 3 - minZ) * sc, 9, 0, 7); c.fill();
    c.fillStyle = '#f0e0b8'; c.font = '18px Georgia, serif'; c.fillText('Vous êtes ici', ox + (hall.cx - minX) * sc, oz + (hall.cz + 3 - minZ) * sc + 30);
  });
}

// ------------------------------------------------------------------ boutique
function buildShop(r, { lods, wines }) {
  centerpiece(r, r.mats, 'La Boutique', 'Emportez vos vins préférés');
  const zc = r.z0 + T + 2.4;
  counter(r.cx, zc, 4.2, { doors: 4 });
  addBox(0.4, 0.28, 0.32, MAT.black, r.cx - 1.2, 1.12, zc, {});
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.16), new THREE.MeshBasicMaterial({ color: 0x5a8a6a })); screen.position.set(r.cx - 1.2, 1.36, zc + 0.05); screen.rotation.x = -0.4; put(screen);
  // caisse de vos achats (remplie par la boutique)
  const crate = new THREE.Group();
  const cm = MAT.walnut;
  for (const [w, h, d, x, y, z] of [[0.62, 0.02, 0.32, 0, 0.01, 0], [0.62, 0.22, 0.02, 0, 0.11, -0.15], [0.62, 0.22, 0.02, 0, 0.11, 0.15], [0.02, 0.22, 0.32, -0.3, 0.11, 0], [0.02, 0.22, 0.32, 0.3, 0.11, 0]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cm); m.position.set(x, y, z); m.castShadow = true; crate.add(m);
  }
  crate.position.set(r.cx + 1.0, 0.98, zc); put(crate);
  r.crate = crate; r.counterPos = new THREE.Vector3(r.cx, 0, zc);
  addCollider(r.cx, zc - 1.0, 4.4, 1.2); // derriere le comptoir (vendeur)
  // tables de presentation
  r.tables = [];
  [-4, 4].forEach((dx, ti) => {
    const x = r.cx + dx, z = r.cz + 0.8;
    addBox(2.4, 0.08, 1.1, MAT.walnut, x, 0.86, z, { collide: true });
    for (const s of [-1, 1]) addBox(0.08, 0.82, 1.0, MAT.walnutDark, x + s * 1.1, 0.41, z);
    const list = wines.slice(ti * 6, ti * 6 + 6);
    list.forEach((w, i) => {
      for (let k = 0; k < 3; k++) {
        const b = lods[w.id].clone();
        b.position.set(x - 1.0 + i * 0.4 + (k === 2 ? 0.07 : k * 0.14 - 0.07), 0.9, z + (k === 2 ? 0.2 : -0.05)); b.rotation.y = rnd(-0.2, 0.2); put(b);
      }
    });
    r.tables.push(new THREE.Vector3(x, 0.9, z));
    r.spots.push({ pos: new THREE.Vector3(x, 3.7, z + 1.5), target: new THREE.Vector3(x, 0.9, z) });
  });
  r.spots.unshift({ pos: new THREE.Vector3(r.cx, 3.7, zc + 2), target: new THREE.Vector3(r.cx, 1, zc) });
  r.spots.push({ pos: new THREE.Vector3(r.cx + 1, 3.6, zc + 1.2), target: new THREE.Vector3(r.cx + 1, 1, zc) });
}

// ================================================================== eclairage : un petit "pool" de lumieres deplacees de salle en salle
// (nombre de lumieres constant -> aucun shader a recompiler, et on n'en calcule que ~10 au lieu de ~30)
const POINTS = 6, SPOTS = 4;
export const lightPool = { points: [], spots: [] };
export function initLights() {
  for (let i = 0; i < POINTS; i++) { const p = new THREE.PointLight(0xffc58a, 0, 14, 2); scene.add(p); lightPool.points.push(p); }
  for (let i = 0; i < SPOTS; i++) {
    const s = new THREE.SpotLight(0xffd9a8, 0, 0, 0.3, 0.5, 2);
    s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0002; s.shadow.normalBias = 0.01;
    scene.add(s, s.target); lightPool.spots.push(s);
  }
}
let lastKey = '';
export function assignLights(visible, here) {
  const key = here.id + '|' + [...visible].map(r => r.id).join(',');
  if (key === lastKey) return false;
  lastKey = key;
  const order = [here, ...[...visible].filter(r => r !== here)];
  let pi = 0;
  for (const r of order) for (const p of r.points) {
    if (pi >= POINTS) break;
    const L = lightPool.points[pi++]; L.position.copy(p); L.color.set(r.lumiere); L.intensity = 11;
  }
  for (; pi < POINTS; pi++) lightPool.points[pi].intensity = 0;
  const spots = here.spots;
  lightPool.spots.forEach((s, i) => {
    const a = spots[i];
    if (!a) { s.intensity = 0; return; }
    s.position.copy(a.pos); s.target.position.copy(a.target); s.target.updateMatrixWorld();
    s.angle = a.angle ?? 0.2; s.intensity = a.intensity ?? 40;
  });
  return true;
}

// ================================================================== portails (on ne dessine que les salles visibles)
export function buildPortals() {
  for (const p of G.DATA.portes) {
    const a = G.rooms.find(r => r.id === p.a), b = G.rooms.find(r => r.id === p.b);
    const top = DOOR.spring + DOOR.w / 2, hw = DOOR.w / 2 + 0.1;
    const box = p.axe === 'x'
      ? new THREE.Box3(new THREE.Vector3(p.x - 0.8, 0, p.z - hw), new THREE.Vector3(p.x + 0.8, top, p.z + hw))
      : new THREE.Box3(new THREE.Vector3(p.x - hw, 0, p.z - 0.8), new THREE.Vector3(p.x + hw, top, p.z + 0.8));
    G.portals.push({ a, b, box });
  }
}
// Culling par portails : une salle n'est dessinee que si on la voit A TRAVERS l'ouverture de la porte
// (rectangle ecran de la porte, retreci a chaque porte traversee).
const _v = new THREE.Vector4(), _m = new THREE.Matrix4();
function portalRect(box, clip) {
  if (box.distanceToPoint(camera.position) < 1.2) return clip;   // on est dans l'embrasure : tout est possible
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, front = 0;
  for (let i = 0; i < 8; i++) {
    _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z, 1).applyMatrix4(_m);
    if (_v.w <= 0.05) continue;      // coin derriere la camera : on l'ignore
    front++;
    const x = _v.x / _v.w, y = _v.y / _v.w;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (!front) return null;           // porte entierement derriere nous
  const r = [Math.max(x0, clip[0]), Math.max(y0, clip[1]), Math.min(x1, clip[2]), Math.min(y1, clip[3])];
  return r[0] < r[2] && r[1] < r[3] ? r : null;
}
export function visibleRooms() {
  camera.updateMatrixWorld();
  _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const here = roomAt(camera.position.x, camera.position.z), seen = new Set([here]);
  const q = [[here, [-1, -1, 1, 1], null]];
  while (q.length) {
    const [r, clip, via] = q.shift();
    for (const p of G.portals) {
      if (p === via) continue;
      const o = p.a === r ? p.b : p.b === r ? p.a : null;
      if (!o || seen.has(o)) continue;
      const rect = portalRect(p.box, clip);
      if (rect) { seen.add(o); q.push([o, rect, p]); }
    }
  }
  for (const r of G.rooms) r.group.visible = seen.has(r);
  return { here, seen };
}
