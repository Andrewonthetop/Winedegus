// Vin dans le verre : liquide transparent avec une vraie surface (reste horizontale, ballotte, vaguelettes),
// robe plus claire sur les bords, menisque, larmes sur la paroi, mousse pour les effervescents.
import * as THREE from 'three';
import { canvasTex, rnd } from './core.js';

// ------------------------------------------------------------------ textures partagees
let rippleNormal = null;
function rippleTexture() {          // carte de normales de vaguelettes (bruit lisse)
  if (rippleNormal) return rippleNormal;
  const N = 256, h = new Float32Array(N * N);
  for (let k = 0; k < 6; k++) {     // somme de sinus aleatoires = petites ondes
    const fx = rnd(2, 9) | 0, fy = rnd(2, 9) | 0, ph = rnd(0, 6.28), a = rnd(0.4, 1);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] += a * Math.sin((i * fx + j * fy) / N * 6.283 + ph);
  }
  const c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = h[j * N + (i + 1) % N] - h[j * N + (i + N - 1) % N], dy = h[((j + 1) % N) * N + i] - h[((j + N - 1) % N) * N + i];
    const nx = -dx * 0.5, ny = -dy * 0.5, nz = 1, l = Math.hypot(nx, ny, nz), o = (j * N + i) * 4;
    img.data[o] = (nx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[o + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  rippleNormal = new THREE.CanvasTexture(c); rippleNormal.wrapS = rippleNormal.wrapT = THREE.RepeatWrapping;
  return rippleNormal;
}
let tearsAlpha = null;
function tearsTexture() {           // larmes / jambes du vin qui coulent le long de la paroi
  return tearsAlpha ??= canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.35, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);                // fin voile juste au-dessus du vin
    for (let i = 0; i < 34; i++) {                           // gouttes allongees
      const x = rnd(0, w), len = rnd(0.25, 0.85) * h, wd = rnd(1.2, 3.2);
      const gg = c.createLinearGradient(0, h, 0, h - len); gg.addColorStop(0, 'rgba(255,255,255,0.9)'); gg.addColorStop(1, 'rgba(255,255,255,0.05)');
      c.fillStyle = gg; c.fillRect(x, h - len, wd, len);
      c.beginPath(); c.arc(x + wd / 2, h - len + wd, wd * 1.1, 0, 7); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
    }
  }, [1, 1], false);
}
function surfaceTexture(col, bulles) {   // robe vue du dessus : coeur profond, bord plus clair, menisque brillant
  const base = new THREE.Color(col), deep = base.clone().multiplyScalar(0.45), edge = base.clone().lerp(new THREE.Color(1, 0.95, 0.9), 0.3);
  return canvasTex(256, 256, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, '#' + deep.getHexString()); g.addColorStop(0.7, '#' + base.getHexString());
    g.addColorStop(0.93, '#' + edge.getHexString()); g.addColorStop(0.985, '#fff4ea'); g.addColorStop(1, '#' + edge.getHexString());
    c.fillStyle = g; c.fillRect(0, 0, w, w);
    if (bulles) for (let i = 0; i < 260; i++) { // petites bulles a la surface
      const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * w * 0.48, s = rnd(0.8, 2.4);
      c.beginPath(); c.arc(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r, s, 0, 7); c.fillStyle = 'rgba(255,252,240,0.55)'; c.fill();
    }
  });
}
function foamTexture() {
  return canvasTex(256, 256, (c, w) => {
    c.fillStyle = 'rgba(0,0,0,0)'; c.clearRect(0, 0, w, w);
    for (let i = 0; i < 1600; i++) {
      const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * w * 0.5, s = rnd(1.5, 5);
      c.beginPath(); c.arc(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r, s, 0, 7);
      c.fillStyle = `rgba(255,250,235,${rnd(0.35, 0.8)})`; c.fill();
    }
  });
}

// epaisseur du vin vue du dessus : maximale au centre, nulle contre la paroi (=> robe qui s'eclaircit sur le bord)
let thickRadial = null;
function thicknessTexture() {
  return thickRadial ??= canvasTex(128, 128, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#d8d8d8'); g.addColorStop(0.9, '#606060'); g.addColorStop(1, '#101010');
    c.fillStyle = g; c.fillRect(0, 0, w, w);
  }, [1, 1], false);
}
let causticTex = null;
function causticTexture() {          // tache de lumiere coloree projetee par le vin sur le plateau
  return causticTex ??= canvasTex(256, 256, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(0.62, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 70; i++) { // filaments de caustique
      c.strokeStyle = `rgba(255,255,255,${rnd(0.05, 0.25)})`; c.lineWidth = rnd(1, 3);
      const a = rnd(0, 6.28), r0 = rnd(0.1, 0.45) * w / 2;
      c.beginPath(); c.arc(w / 2, w / 2, r0 + rnd(10, 40), a, a + rnd(0.2, 0.9)); c.stroke();
    }
  });
}
let ringTex = null;
function ringTexture() {
  return ringTex ??= canvasTex(128, 128, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, w * 0.36, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, w);
  });
}

// effet "robe" : plus sombre au coeur, plus clair et translucide la ou le vin est mince (bords rasants)
function robeShader(mat, rim) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uRim = { value: new THREE.Color(rim) };
    sh.fragmentShader = 'uniform vec3 uRim;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      float fr = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 1.6);
      outgoingLight = mix(outgoingLight * 0.6, outgoingLight * 1.2 + uRim * 0.35, fr);
      diffuseColor.a *= mix(1.0, 0.55, fr);
      #include <opaque_fragment>`);
  };
}

// ------------------------------------------------------------------ creation
export function createLiquid(s, def, worldGroup) {
  const red = new THREE.Color(def.vinVerre).getHSL({}).l < 0.35;
  const L = { plane: new THREE.Plane(), slosh: new THREE.Vector2(), sloshV: new THREE.Vector2(), lastPos: null, lastVel: new THREE.Vector3(),
              ripple: 0.15, tears: 0, foam: 0, t: rnd(0, 10) };
  // volume : tout le bol jusqu'au bord, coupe a la hauteur du vin par un plan horizontal (dans le monde)
  const rimIdx = s.bowl.length - 1;
  const pts = s.bowl.slice(0, rimIdx + 1).map(p => new THREE.Vector2(p.x, p.y));
  const volMat = new THREE.MeshPhysicalMaterial({
    color: def.vinVerre, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1,
    transparent: true, opacity: red ? 0.94 : 0.78, side: THREE.DoubleSide, depthWrite: false, clippingPlanes: [L.plane],
  });
  robeShader(volMat, new THREE.Color(def.vinVerre).lerp(new THREE.Color(1, 0.9, 0.85), red ? 0.35 : 0.5));
  L.volume = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), volMat);
  L.volume.renderOrder = 2;
  s.glass.add(L.volume);
  // surface (disque oriente dans le monde : reste horizontale quand le verre penche)
  L.surface = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshPhysicalMaterial({
    map: surfaceTexture(def.vinVerre, def.bulles), normalMap: rippleTexture().clone(), normalScale: new THREE.Vector2(0.15, 0.15),
    roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, transparent: true, opacity: red ? 0.97 : 0.88, depthWrite: false,
  }));
  L.surface.material.normalMap.repeat.set(2, 2);
  L.surface.matrixAutoUpdate = false; L.surface.renderOrder = 3; L.surface.frustumCulled = false;
  worldGroup.add(L.surface);
  if (def.bulles) {
    L.foamMesh = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ map: foamTexture(), transparent: true, opacity: 0, depthWrite: false, roughness: 0.9 }));
    L.foamMesh.matrixAutoUpdate = false; L.foamMesh.renderOrder = 4; L.foamMesh.frustumCulled = false;
    worldGroup.add(L.foamMesh);
  }
  // larmes : fine pellicule sur la paroi au-dessus du vin
  L.film = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({
    color: def.vinVerre, alphaMap: tearsTexture(), transparent: true, opacity: 0, depthWrite: false, roughness: 0.1, clearcoat: 1, side: THREE.DoubleSide,
  }));
  L.film.renderOrder = 1; s.glass.add(L.film);

  // --- version "degustation" : vrai milieu refractif teinte par l'epaisseur traversee (loi de Beer-Lambert)
  const hsl = new THREE.Color(def.vinVerre).getHSL({});
  const att = hsl.l < 0.35 ? 0.034 : hsl.s > 0.45 && hsl.h < 0.1 ? 0.11 : 0.4;     // rouge / rose / blanc
  const attCol = new THREE.Color(def.vinVerre).offsetHSL(0, 0.15, hsl.l < 0.35 ? 0.08 : 0.02);
  L.cheapVol = volMat; L.cheapSurf = L.surface.material;
  L.richVol = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, thickness: 0.055, attenuationColor: attCol, attenuationDistance: att, ior: 1.345,
    roughness: 0.015, specularIntensity: 1, envMapIntensity: 1.3, side: THREE.DoubleSide, clippingPlanes: [L.plane],
  });
  const nA = rippleTexture().clone(), nB = rippleTexture().clone();
  nA.repeat.set(2.2, 2.2); nB.repeat.set(3.4, 3.4); nA.needsUpdate = nB.needsUpdate = true;
  L.richSurf = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, thickness: 0.06, thicknessMap: thicknessTexture(), attenuationColor: attCol, attenuationDistance: att, ior: 1.345,
    roughness: 0.01, normalMap: nA, normalScale: new THREE.Vector2(0.25, 0.25),
    clearcoat: 1, clearcoatRoughness: 0.0, clearcoatNormalMap: nB, clearcoatNormalScale: new THREE.Vector2(0.35, 0.35),
    specularIntensity: 1, envMapIntensity: 1.8,
  });
  // menisque : fin liseré lumineux la ou le vin touche le verre
  L.meniscus = new THREE.Mesh(new THREE.RingGeometry(0.955, 1.0, 72), new THREE.MeshBasicMaterial({
    color: new THREE.Color(def.vinVerre).lerp(new THREE.Color(1, 0.92, 0.88), 0.55), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  L.meniscus.matrixAutoUpdate = false; L.meniscus.renderOrder = 5; L.meniscus.frustumCulled = false; L.meniscus.visible = false;
  worldGroup.add(L.meniscus);
  // caustique : la lumiere traverse le vin et dessine une tache coloree sur le plateau
  L.caustic = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: causticTexture(), color: attCol.clone().lerp(new THREE.Color(1, 0.6, 0.5), hsl.l < 0.35 ? 0.15 : 0.4),
    transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  L.caustic.rotation.x = -Math.PI / 2; L.caustic.visible = false; worldGroup.add(L.caustic);
  // anneaux d'onde (impact du filet de vin pendant le service)
  L.rings = [];
  for (let i = 0; i < 6; i++) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    r.matrixAutoUpdate = false; r.renderOrder = 6; r.frustumCulled = false; r.visible = false; r.userData = { age: 9, x: 0, y: 0 };
    worldGroup.add(r); L.rings.push(r);
  }
  L.rich = false; L.ringClock = 0; L.pourAt = null;
  return L;
}

// bascule entre le vin "economique" (vitrines lointaines) et le vin refractif (verre examine)
export function setLiquidRich(s, on) {
  const L = s.liq; if (!L) return;
  L.rich = on;
  L.volume.material = on ? L.richVol : L.cheapVol;
  L.surface.material = on ? L.richSurf : L.cheapSurf;
  if (!on) { L.meniscus.visible = L.caustic.visible = false; L.rings.forEach(r => (r.visible = false)); }
}
// point d'impact du filet (coordonnees monde) pendant le service, ou null
export function liquidPourAt(s, p) { if (s.liq) s.liq.pourAt = p ? p.clone() : null; }

const _lift = new THREE.Matrix4().makeTranslation(0, 0, 0.0004), _tmpM = new THREE.Matrix4(), _tmpS = new THREE.Matrix4();
const _P = new THREE.Vector3(), _up = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _wp = new THREE.Vector3(), _q = new THREE.Quaternion();
export function liquidEvent(s, kind) {
  const L = s.liq; if (!L) return;
  if (kind === 'swirl') { L.ripple = 1; L.tears = 1; }
  if (kind === 'pour') { L.ripple = 1.2; if (s.def.bulles) L.foam = 1; }
  if (kind === 'reset') { L.tears = 0; L.foam = 0; L.slosh.set(0, 0); L.sloshV.set(0, 0); }
}
function setFilm(s, h) {
  const L = s.liq, top = Math.min(s.rim - 0.004, h + 0.045);
  const pts = [];
  for (const p of s.bowl) if (p.y >= h - 0.002 && p.y <= top) pts.push(new THREE.Vector2(p.x + 0.0003, p.y));
  L.film.geometry.dispose();
  L.film.geometry = pts.length > 2 ? new THREE.LatheGeometry(pts, 40) : new THREE.BufferGeometry();
  L.filmH = h;
}

export function updateLiquid(s, dt, bowlRadius) {
  const L = s.liq; if (!L) return;
  const on = s.fill > s.bottom + 0.0015;
  L.volume.visible = L.surface.visible = on;
  if (!on && L.rich) { L.meniscus.visible = L.caustic.visible = false; L.rings.forEach(r => (r.visible = false)); }
  if (L.foamMesh) L.foamMesh.visible = on && L.foam > 0.01;
  if (!on) { L.film.visible = false; return; }
  L.t += dt;
  // ballottement : pendule amorti pilote par l'acceleration horizontale du verre
  s.glass.updateWorldMatrix(true, false);
  s.glass.getWorldPosition(_wp);
  if (!L.lastPos) L.lastPos = _wp.clone();
  const vel = _wp.clone().sub(L.lastPos).divideScalar(Math.max(dt, 1e-3)); L.lastPos.copy(_wp);
  const acc = vel.clone().sub(L.lastVel).divideScalar(Math.max(dt, 1e-3)); L.lastVel.copy(vel);
  const k = 70, c = 2.2, drive = 1 / 9.81;
  L.sloshV.x += (-k * L.slosh.x - c * L.sloshV.x - acc.x * drive * k) * dt;
  L.sloshV.y += (-k * L.slosh.y - c * L.sloshV.y - acc.z * drive * k) * dt;
  L.slosh.addScaledVector(L.sloshV, dt).clampScalar(-0.35, 0.35);
  // normale de la surface : verticale + ballottement
  _n.set(L.slosh.x, 1, L.slosh.y).normalize();
  _P.set(0, s.fill, 0); s.glass.localToWorld(_P);
  L.plane.setFromNormalAndCoplanarPoint(_n.clone().negate(), _P);
  // ellipse de coupe : rayon du bol a cette hauteur, etire dans le sens de l'inclinaison du verre
  _up.set(0, 1, 0).applyQuaternion(s.glass.getWorldQuaternion(_q));
  const cosT = Math.max(0.35, Math.abs(_up.dot(_n)));
  _a.copy(_up).addScaledVector(_n, -_up.dot(_n)); if (_a.lengthSq() < 1e-6) _a.set(1, 0, 0).addScaledVector(_n, -_n.x); _a.normalize();
  _b.crossVectors(_n, _a).normalize();
  const r = bowlRadius(s, s.fill) * 0.997;
  _m.makeBasis(_a.clone().multiplyScalar(r / cosT), _b.clone().multiplyScalar(r), _n).setPosition(_P);
  L.surface.matrix.copy(_m); L.surface.matrixWorldNeedsUpdate = true;
  if (L.rich) {
    // menisque et vagues croisees (deux couches qui derivent en sens oppose)
    L.meniscus.visible = true; L.meniscus.matrix.copy(_m).multiply(_lift); L.meniscus.matrixWorldNeedsUpdate = true;
    L.meniscus.material.opacity = 0.35 + 0.15 * Math.sin(L.t * 2.1);
    const a = L.richSurf.normalMap, b = L.richSurf.clearcoatNormalMap, rs = Math.min(0.9, 0.12 + L.ripple * 0.45);
    a.offset.set(L.t * 0.045, L.t * 0.031); b.offset.set(-L.t * 0.038, L.t * 0.052); b.rotation = -L.t * 0.07;
    L.richSurf.normalScale.set(rs, rs); L.richSurf.clearcoatNormalScale.set(rs * 1.3, rs * 1.3);
    // caustique sur le plateau (seulement quand le verre est pose)
    const posed = Math.abs(_wp.y - s.glassPos.y) < 0.01;
    L.caustic.visible = posed;
    if (posed) {
      const amount = Math.min(1, (s.fill - s.bottom) / 0.025);
      const r0 = bowlRadius(s, s.fill) * 2.6;
      L.caustic.position.set(_wp.x + L.slosh.x * 0.05, s.glassPos.y + 0.0012, _wp.z - 0.075 + L.slosh.y * 0.05);
      L.caustic.scale.set(r0 * (1 + 0.04 * Math.sin(L.t * 3.1)), r0 * 1.35 * (1 + 0.04 * Math.cos(L.t * 2.7)), 1);
      L.caustic.rotation.z = Math.sin(L.t * 0.6) * 0.15;
      L.caustic.material.opacity = amount * (0.5 + 0.12 * Math.sin(L.t * 4.3) + Math.min(0.3, L.ripple * 0.2));
    }
    // anneaux d'onde a l'impact du filet
    if (L.pourAt) {
      L.ringClock -= dt;
      if (L.ringClock <= 0) {
        L.ringClock = 0.09 + Math.random() * 0.06;
        const ring = L.rings.find(r => r.userData.age > 1) || L.rings[0];
        const loc = L.pourAt.clone().sub(_P), rr = bowlRadius(s, s.fill) || 0.03;
        ring.userData = { age: 0, x: loc.dot(_a) / rr * cosT, y: loc.dot(_b) / rr };
      }
    }
    for (const ring of L.rings) {
      const u = ring.userData; u.age += dt * 1.4;
      ring.visible = u.age < 1;
      if (!ring.visible) continue;
      const sc = 0.08 + u.age * 0.9;
      ring.matrix.copy(_m).multiply(_tmpM.makeTranslation(u.x, u.y, 0.0006)).multiply(_tmpS.makeScale(sc, sc, 1));
      ring.matrixWorldNeedsUpdate = true; ring.material.opacity = (1 - u.age) * 0.55;
    }
    // micro-frissons permanents de la surface (le vin n'est jamais parfaitement immobile)
    L.sloshV.x += Math.sin(L.t * 7.3) * 0.004; L.sloshV.y += Math.cos(L.t * 6.1) * 0.004;
  }
  if (L.foamMesh) {
    L.foam = Math.max(0, L.foam - dt * 0.22);
    L.foamMesh.matrix.copy(_m).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0008)); L.foamMesh.matrixWorldNeedsUpdate = true;
    L.foamMesh.material.opacity = Math.min(1, L.foam * 1.1) * 0.9;
  }
  // vaguelettes : la carte de normales derive et s'agite quand le verre bouge
  L.ripple = Math.max(0.1, L.ripple - dt * 0.4) + Math.min(0.5, vel.length() * 2) * dt * 3;
  const nm = L.surface.material.normalMap, ns = Math.min(0.55, L.ripple * 0.5);
  nm.offset.set(L.t * 0.03, L.t * 0.021); nm.rotation = L.t * 0.05;
  L.surface.material.normalScale.set(ns, ns);
  // larmes qui glissent lentement puis disparaissent
  if (L.tears > 0.01) {
    if (!L.filmH || Math.abs(L.filmH - s.fill) > 0.002) setFilm(s, s.fill);
    L.tears = Math.max(0, L.tears - dt * 0.09);
    L.film.visible = true; L.film.material.opacity = L.tears * 0.75;
    L.film.material.alphaMap.offset.y = -(1 - L.tears) * 0.35;
  } else L.film.visible = false;
}
