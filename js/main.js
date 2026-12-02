// Musee du Vin — programme principal.
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { G, renderer, scene, camera, EYE, initMaterials, tickTweens, tweens, preloadSamples } from './core.js';
import { buildRoom, furnishRoom, furnishWalls, initLights, assignLights, buildPortals, visibleRooms } from './monde.js';
import {
  buildStation, bottleMaterials, lookedStation, enterInspect, exitInspect, openBottle, pourGlass, smell, taste, resetAll,
  bindInspectInput, updateInspect, inspectMoving, setRich,
} from './degustation.js';
import { buildNavGrid, Sommelier, openGuideDialog, openInfoDialog, destinationFor, arrivalLine, findPath } from './pnj.js';
import { priceMaterials, initShop, nearShop, openShop } from './boutique.js';
import { playIntro, introState, startAmbiance } from './intro.js';
import { ivresse } from './ivresse.js';
import { voixPretes, parle } from './voix.js';
import { hooks } from './degustation.js';

const $ = id => document.getElementById(id);
hooks.glassesInfo = () => ivresse.recent();
hooks.onTaste = () => {
  const avant = ivresse.active; ivresse.glass();
  // Olivier reagit s'il est dans les parages quand on devient pompette
  if (!avant && ivresse.active && guide && guide.position.distanceTo(camera.position) < 14) setTimeout(() => guide.say('', 4, 'olivier_ivre'), 2500);
};
const loadingEl = $('loading');
const SPAWN = { pos: new THREE.Vector3(0, EYE, 20.2), look: new THREE.Vector3(0, 1.6, 8) };
let guide = null, vendeur = null, accueil = null, accueilSalue = false;
const npcs = [];

// ================================================================== chargement
const loader = new GLTFLoader();
let loaded = 0, toLoad = 0;
const loadGLB = (url, full = false) => {
  toLoad++;
  return new Promise((res, rej) => loader.load(url, g => {
    loaded++; loadingEl.textContent = `Chargement… ${loaded} / ${toLoad}`; res(full ? g : g.scene);
  }, undefined, rej));
};

async function init() {
  initMaterials();
  voixPretes.catch(() => {});
  preloadSamples(['verser_vin', 'verser_champagne', 'humer', 'boire']);
  G.DATA = await (await fetch('data/bouteilles.json')).json();
  const D = G.DATA, wines = D.bouteilles, kinds = Object.keys(D.verres);
  const [heroes, lodList, glasses, somm, olivierGltf] = await Promise.all([
    Promise.all(wines.map(b => loadGLB(`models/bouteilles/${b.id}.glb`))),
    Promise.all(wines.map(b => loadGLB(`models/bouteilles/${b.id}_lod.glb`))),
    Promise.all(kinds.map(k => loadGLB(`models/verres/${k}.glb`))),
    loadGLB('models/pnj/sommelier.glb', true),
    loadGLB('models/pnj/olivier.glb', true),   // Olivier : modele reconstruit depuis la planche de vues
  ]);
  loadingEl.textContent = 'Construction du musée…';
  await new Promise(r => setTimeout(r, 0));
  const glassBy = Object.fromEntries(kinds.map((k, i) => [k, glasses[i]]));
  const lods = {};
  wines.forEach((w, i) => { // les versions legeres reprennent l'etiquette de la bouteille detaillee
    bottleMaterials(lodList[i], w);
    let map = null;
    heroes[i].traverse(o => { if (o.isMesh && o.material.name.startsWith('Etiquette')) map = o.material.map; });
    lodList[i].traverse(o => { if (o.isMesh && o.material.name.startsWith('Etiquette')) { o.material.map = map; o.material.color.set(0xffffff); o.material.needsUpdate = true; } });
    lods[w.id] = lodList[i];
  });
  const priceMat = priceMaterials(wines);

  G.rooms = D.salles.map(r => ({ ...r }));
  for (const r of G.rooms) buildRoom(r);
  for (const r of G.rooms) {
    const roomWines = r.type === 'degustation' ? wines.filter(w => w.salle === r.id) : wines;
    furnishRoom(r, { lods, wines: roomWines });
    if (r.type === 'degustation') {
      G.parent = r.group;
      roomWines.forEach(w => {
        const i = wines.indexOf(w), k = roomWines.indexOf(w);
        buildStation(w, heroes[i], glassBy[w.verre], new THREE.Vector3(r.cx + [-6, -2, 2, 6][k], 0, r.cz - 0.6), r);
      });
    }
    furnishWalls(r, roomWines, lods, priceMat);
  }
  G.parent = scene;
  initLights(); buildPortals(); buildNavGrid();
  const hall = G.rooms.find(r => r.type === 'accueil'), shop = G.rooms.find(r => r.type === 'boutique');
  guide = new Sommelier(olivierGltf, { name: 'Olivier', pos: new THREE.Vector3(hall.cx + 2.8, 0, hall.cz + 0.5), yaw: Math.atan2(-2.8, 4.7) });
  vendeur = new Sommelier(somm, { name: 'Camille', role: 'vendeur', pos: new THREE.Vector3(shop.counterPos.x + 0.6, 0, shop.counterPos.z - 0.95), yaw: 0 });
  // hote d'accueil derriere la banque, tourne vers l'entree
  accueil = new Sommelier(somm, { name: 'Lucas', role: 'accueil', pos: new THREE.Vector3(hall.cx - 5.75, 0, hall.cz + 1), yaw: Math.PI / 2 });
  npcs.push(guide, vendeur, accueil);
  initShop(shop, lods);
  camera.position.copy(SPAWN.pos); camera.lookAt(SPAWN.look);

  // pre-compilation de tous les shaders (toutes salles visibles + verre refractif)
  loadingEl.textContent = 'Préparation des shaders…';
  for (const r of G.rooms) r.group.visible = true;
  setRich(G.stations[0], true);
  assignLights(new Set([G.rooms[1]]), G.rooms[1]);
  await renderer.compileAsync(scene, camera);
  setRich(G.stations[0], false);
  loadingEl.remove();
  $('menu-go').textContent = 'ENTRER AU MUSÉE';
  $('menu').classList.add('ready');
  G.dirty = true;
}
init().catch(err => { loadingEl.textContent = 'Erreur de chargement : ' + err.message; console.error(err); });

// ================================================================== controles
const controls = new PointerLockControls(camera, document.body);
const menu = $('menu'), hint = $('hint');
let introSeen = false;

function lockSoon() { G.ui = null; controls.lock(); }
menu.addEventListener('click', async e => {
  if (!menu.classList.contains('ready')) return;
  if (e.target.id === 'menu-intro' || !introSeen) {
    introSeen = true; menu.classList.add('hidden'); G.ui = 'intro';
    await playIntro();
    camera.position.copy(SPAWN.pos); camera.lookAt(SPAWN.look);
    G.ui = null; $('start').style.display = 'flex';
    return;
  }
  controls.lock();
});
$('start').addEventListener('click', () => { $('start').style.display = 'none'; lockSoon(); });
controls.addEventListener('lock', () => { startAmbiance(); menu.classList.add('hidden'); $('start').style.display = 'none'; $('help').style.display = 'block'; });
controls.addEventListener('unlock', () => { if (!G.ui) { menu.classList.remove('hidden'); $('menu-intro').style.display = 'inline-block'; $('menu-go').textContent = 'REPRENDRE LA VISITE'; } });
document.addEventListener('pointerlockerror', () => { if (!G.ui) menu.classList.remove('hidden'); });

const keys = new Set();
const vel = new THREE.Vector3();
addEventListener('keydown', e => {
  keys.add(e.code);
  if (introState.playing) return;
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyT') callGuide();
  if (e.code === 'Escape' && G.ui === 'inspect') leaveInspect();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); vel.set(0, 0, 0); });

// ------------------------------------------------------------------ interactions
const saved = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
function lookedNpc() {
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  for (const n of npcs) {
    const head = n.position.clone().setY(1.5);
    if (camera.position.distanceTo(head) < 3.2 && dir.angleTo(head.sub(camera.position)) < 0.5) return n;
  }
  return null;
}
function context() {
  const s = lookedStation(); if (s) return { kind: 'station', s, label: `<b>E</b> : déguster ${s.def.nom}` };
  const n = lookedNpc(); if (n) return { kind: 'npc', n, label: n.role === 'vendeur' ? `<b>E</b> : parler à ${n.name} (boutique)` : n.role === 'accueil' ? `<b>E</b> : parler à ${n.name} (accueil)` : `<b>E</b> : parler à ${n.name}, le sommelier` };
  if (nearShop()) return { kind: 'shop', label: '<b>E</b> : ouvrir la boutique' };
  return null;
}
function interact() {
  if (G.ui === 'inspect') { leaveInspect(); return; }
  if (!controls.isLocked) return;
  const c = context(); if (!c) return;
  keys.clear(); vel.set(0, 0, 0);
  if (c.kind === 'station') {
    G.ui = 'inspect'; saved.pos.copy(camera.position); saved.quat.copy(camera.quaternion);
    controls.unlock(); hint.style.display = 'none'; $('cross').style.display = 'none';
    enterInspect(c.s);
  } else if (c.kind === 'shop' || (c.kind === 'npc' && c.n.role === 'vendeur')) {
    vendeur.say('', 4, 'camille_bienvenue');
    G.ui = 'shop'; controls.unlock();
    openShop({ onClose: lockSoon });
  } else if (c.kind === 'npc' && c.n.role === 'accueil') {
    G.ui = 'dialog'; controls.unlock(); accueilSalue = true;
    openInfoDialog(accueil, {
      intro: 'accueil_bienvenue',
      items: [
        { label: 'Comment se passe la visite ?', sub: 'Les vitrines de dégustation', voix: 'accueil_visite' },
        { label: 'Qui peut me guider ?', sub: 'Le sommelier', voix: 'accueil_olivier' },
        { label: 'Où est la boutique ?', sub: 'Pour acheter des bouteilles', voix: 'accueil_boutique' },
        { label: 'Un conseil ?', sub: 'Avant de déguster', voix: 'accueil_moderation' },
      ],
      onClose: lockSoon,
    });
  } else if (c.kind === 'npc') talkToGuide();
}
function leaveInspect() {
  if (G.busy) return;
  exitInspect();
  camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat);
  $('cross').style.display = 'block';
  lockSoon();
}
['b-open', 'b-pour', 'b-smell', 'b-taste', 'b-reset'].forEach((id, i) => $(id).onclick = [openBottle, pourGlass, smell, taste, resetAll][i]);
$('b-exit').onclick = leaveInspect;
bindInspectInput(renderer.domElement);

function talkToGuide() {
  guide.stop(); guide.lookAt(camera.position);
  G.ui = 'dialog'; controls.unlock();
  guide.say('', 4, 'olivier_bonjour');
  openGuideDialog(guide, {
    onChoose: id => {
      lockSoon();
      const d = destinationFor(id);
      if (!d) return;
      const ok = guide.goTo(d.npc, { follow: true, onArrive: () => { guide.lookAt(d.look); const [t, v] = arrivalLine(d); guide.say(t, 8, v); } });
      if (ok) guide.say('Excellent choix ! Suivez-moi.', 3, 'olivier_suivez');
    },
    onClose: () => { lockSoon(); guide.say('', 4, 'olivier_aurevoir'); },
  });
}
function callGuide() {
  if (!controls.isLocked || !guide) return;
  const p = camera.position, d = Math.hypot(p.x - guide.position.x, p.z - guide.position.z);
  if (d < 3.2) { talkToGuide(); return; }
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
  const target = p.clone().add(dir.multiplyScalar(1.6)).setY(0);
  guide.say('', 2.5, 'olivier_jarrive');
  guide.goTo(target, { follow: false, onArrive: () => { guide.lookAt(camera.position); guide.say('', 5, 'olivier_mevoila'); } });
}

// ------------------------------------------------------------------ deplacements + collisions
const RADIUS = 0.3;
function collide(p) {
  for (const c of G.colliders) {
    const nx = Math.max(c.minX, Math.min(p.x, c.maxX)), nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
    const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < RADIUS * RADIUS) { const d = Math.sqrt(d2) || 1e-4; p.x = nx + dx / d * RADIUS; p.z = nz + dz / d * RADIUS; }
  }
  for (const n of npcs) { // on ne traverse pas les personnages
    const dx = p.x - n.position.x, dz = p.z - n.position.z, d = Math.hypot(dx, dz), m = RADIUS + 0.3;
    if (d < m) { p.x = n.position.x + dx / (d || 1e-4) * m; p.z = n.position.z + dz / (d || 1e-4) * m; }
  }
}

// ------------------------------------------------------------------ boucle
const clock = new THREE.Clock();
const toast = $('toast');
let toastT = 0, lastRoom = null;
let manual = false;   // tests : le temps est avance a la main
renderer.setAnimationLoop(() => { if (!manual) frame(Math.min(clock.getDelta(), 0.05)); });
function frame(dt, draw = true) {
  const animating = tweens.size > 0;
  tickTweens(dt);
  const paused = !G.ui && !controls.isLocked && !animating && !G.dirty;
  if (paused || !G.DATA || !G.rooms.length || !G.stations.length) return;
  G.dirty = false;

  if (G.ui === 'inspect' || G.active) updateInspect(dt);
  else if (controls.isLocked) {
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const sd = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4.5 : 2.2) * (1 - 0.35 * ivresse.level);
    const target = new THREE.Vector3(sd, 0, f);
    if (target.lengthSq()) target.normalize().multiplyScalar(speed);
    vel.lerp(target, 1 - Math.exp(-dt * 10));
    controls.moveRight(vel.x * dt); controls.moveForward(vel.z * dt);
    collide(camera.position);
    camera.position.y = EYE + Math.sin(clock.elapsedTime * 9) * 0.012 * (vel.length() / speed);
    const c = context();
    hint.style.display = c ? 'block' : 'none';
    if (c) hint.innerHTML = c.label;
  } else updateInspect(dt);
  if (!controls.isLocked) hint.style.display = 'none';

  if (accueil && !accueilSalue && controls.isLocked && camera.position.distanceTo(accueil.position) < 5) {
    accueilSalue = true; accueil.lookAt(camera.position); accueil.say('', 5, 'accueil_bienvenue');
  }
  let npcMoving = false;
  for (const n of npcs) if (n.update(dt, camera.position)) npcMoving = true;

  const { here, seen } = visibleRooms();
  const lightsChanged = assignLights(seen, here);
  if (here !== lastRoom) {
    lastRoom = here; G.currentRoom = here;
    if (!introState.playing) { toast.innerHTML = `<small>${here.titre}</small>${here.nom}`; toast.classList.add('show'); toastT = 3; }
  }
  if (toastT > 0 && (toastT -= dt) <= 0) toast.classList.remove('show');
  if (lightsChanged || animating || npcMoving || inspectMoving() || G.shadowsDirty) { renderer.shadowMap.needsUpdate = true; G.shadowsDirty = false; }
  const undoSway = ivresse.update(dt, { vel, locked: controls.isLocked });
  if (ivresse.active || ivresse.level > 0) G.dirty = true;
  if (draw) renderer.render(scene, camera);
  if (undoSway) undoSway();
}

// outils de test : ?debug
if (location.search.includes('debug')) window.__musee = {
  G, camera, scene, renderer, controls, collide, get guide() { return guide; }, get accueil() { return accueil; }, npcs,
  openBottle, pourGlass, smell, taste, resetAll, enterInspect, exitInspect, playIntro,
  inspect(i) { G.ui = 'inspect'; controls.isLocked = false; menu.classList.add('hidden'); enterInspect(G.stations[i]); },
  redraw() { G.dirty = true; },
  // avance la simulation de `sec` secondes (pas de 1/30 s), sans attendre l'affichage
  pause(on) { manual = on; },
  async run(sec, drawLast = true) {
    const was = manual; manual = true; const n = Math.round(sec * 30);
    for (let i = 0; i < n; i++) { frame(1 / 30, drawLast && i === n - 1); for (let k = 0; k < 4; k++) await null; }
    manual = was;
  },
  keys, talkToGuide, callGuide, interact, introState, findPath, destinationFor, ivresse,
  get ui() { return G.ui; },
};
