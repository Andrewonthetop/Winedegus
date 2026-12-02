// Le sommelier Olivier : PNJ guide (grille de navigation + A*, marche animee, dialogues).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { G, camera, scene, SND } from './core.js';
import { parle, texte } from './voix.js';

const $ = id => document.getElementById(id);
const CELL = 0.25, R_NPC = 0.38;

// ================================================================== grille de navigation
const nav = { x0: 0, z0: 0, nx: 0, nz: 0, grid: null };
export function buildNavGrid() {
  const rs = G.rooms;
  nav.x0 = Math.min(...rs.map(r => r.x0)) - 1; nav.z0 = Math.min(...rs.map(r => r.z0)) - 1;
  const x1 = Math.max(...rs.map(r => r.x1)) + 1, z1 = Math.max(...rs.map(r => r.z1)) + 1;
  nav.nx = Math.ceil((x1 - nav.x0) / CELL); nav.nz = Math.ceil((z1 - nav.z0) / CELL);
  const g = nav.grid = new Uint8Array(nav.nx * nav.nz);
  for (let j = 0; j < nav.nz; j++) for (let i = 0; i < nav.nx; i++) {
    const x = nav.x0 + (i + 0.5) * CELL, z = nav.z0 + (j + 0.5) * CELL;
    if (rs.some(r => x > r.x0 - 0.3 && x < r.x1 + 0.3 && z > r.z0 - 0.3 && z < r.z1 + 0.3)) g[j * nav.nx + i] = 1;
  }
  for (const c of G.colliders) { // on retire tout ce qui est trop pres d'un obstacle
    const i0 = Math.max(0, Math.floor((c.minX - R_NPC - nav.x0) / CELL)), i1 = Math.min(nav.nx - 1, Math.floor((c.maxX + R_NPC - nav.x0) / CELL));
    const j0 = Math.max(0, Math.floor((c.minZ - R_NPC - nav.z0) / CELL)), j1 = Math.min(nav.nz - 1, Math.floor((c.maxZ + R_NPC - nav.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g[j * nav.nx + i] = 0;
  }
}
const cellOf = (x, z) => [Math.floor((x - nav.x0) / CELL), Math.floor((z - nav.z0) / CELL)];
const free = (i, j) => i >= 0 && j >= 0 && i < nav.nx && j < nav.nz && nav.grid[j * nav.nx + i] === 1;
function nearestFree(i, j) {
  if (free(i, j)) return [i, j];
  for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++)
    if ((Math.abs(di) === r || Math.abs(dj) === r) && free(i + di, j + dj)) return [i + di, j + dj];
  return null;
}
function lineFree(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (CELL * 0.5));
  for (let k = 0; k <= n; k++) { const [i, j] = cellOf(ax + (bx - ax) * k / n, az + (bz - az) * k / n); if (!free(i, j)) return false; }
  return true;
}
export function findPath(from, to) {
  const s = nearestFree(...cellOf(from.x, from.z)), t = nearestFree(...cellOf(to.x, to.z));
  if (!s || !t) return null;
  const N = nav.nx * nav.nz, gScore = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const si = s[1] * nav.nx + s[0], ti = t[1] * nav.nx + t[0];
  const heap = [[0, si]];
  const push = (f, v) => { heap.push([f, v]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const h = v => { const dx = Math.abs(v % nav.nx - t[0]), dz = Math.abs(((v / nav.nx) | 0) - t[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  gScore[si] = 0;
  while (heap.length) {
    const [, v] = pop();
    if (v === ti) break;
    if (closed[v]) continue; closed[v] = 1;
    const vi = v % nav.nx, vj = (v / nav.nx) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = vi + di, nj = vj + dj;
      if (!free(ni, nj) || (di && dj && (!free(vi + di, vj) || !free(vi, vj + dj)))) continue;
      const n = nj * nav.nx + ni, cost = gScore[v] + (di && dj ? 1.414 : 1);
      if (cost < gScore[n]) { gScore[n] = cost; came[n] = v; push(cost + h(n), n); }
    }
  }
  if (came[ti] === -1 && si !== ti) return null;
  const cells = [];
  for (let v = ti; v !== -1; v = came[v]) { cells.push(v); if (v === si) break; }
  cells.reverse();
  const pts = cells.map(v => new THREE.Vector3(nav.x0 + (v % nav.nx + 0.5) * CELL, 0, nav.z0 + (((v / nav.nx) | 0) + 0.5) * CELL));
  pts.push(new THREE.Vector3(to.x, 0, to.z));
  // lissage : on saute les points intermediaires visibles en ligne droite
  const out = [pts[0]];
  let k = 0;
  while (k < pts.length - 1) {
    let far = k + 1;
    for (let m = pts.length - 1; m > k + 1; m--) if (lineFree(pts[k].x, pts[k].z, pts[m].x, pts[m].z)) { far = m; break; }
    out.push(pts[far]); k = far;
  }
  return out;
}

// ================================================================== le personnage
export class Sommelier {
  constructor(gltf, { name = 'Olivier', pos, yaw = 0, role = 'guide' }) {
    this.name = name; this.role = role;
    this.root = SkeletonUtils.clone(gltf.scene);
    this.root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        if (o.material.map) o.material.map.anisotropy = 8;
        o.material.roughness = 0.7;
      }
    });
    this.root.position.copy(pos); this.root.rotation.y = yaw; this.yaw = yaw;
    scene.add(this.root);
    this.mixer = new THREE.AnimationMixer(this.root);
    const clip = n => gltf.animations.find(a => a.name === n);
    this.walk = this.mixer.clipAction(clip('Marche')); this.idle = this.mixer.clipAction(clip('Repos'));
    this.idle.play(); this.walk.play(); this.walk.weight = 0;
    this.path = null; this.speed = 1.3; this.state = 'idle'; this.onArrive = null; this.bubbleT = 0;
    this.headOffset = new THREE.Vector3(0, 1.95, 0);
    this.bubble = document.createElement('div'); this.bubble.className = 'bulle'; document.body.appendChild(this.bubble);
  }
  get position() { return this.root.position; }
  // dit une replique : `voix` = identifiant d'une replique enregistree (son + sous-titre)
  say(text, secs = 4, voix = null) {
    if (voix) { text = texte(voix) || text; secs = Math.max(secs, parle(voix, { pos: this.root.position }) + 0.6); }
    this.bubble.textContent = text; this.bubble.classList.add('show'); this.bubbleT = secs;
  }
  goTo(target, { follow = true, onArrive, speed } = {}) {
    const p = findPath(this.root.position, target);
    if (!p) { this.say("Je ne trouve pas le chemin… suivez le plan du hall !", 4, "olivier_chemin"); return false; }
    this.path = p.slice(1); this.follow = follow; this.onArrive = onArrive; this.state = 'walking';
    this.speed = speed ?? (follow ? 1.4 : 2.6);   // quand on l'appelle, il presse le pas
    return true;
  }
  stop() { this.path = null; this.state = 'idle'; }
  lookAt(p) { this.targetYaw = Math.atan2(p.x - this.root.position.x, p.z - this.root.position.z); }
  update(dt, player) {
    this.mixer.update(dt);
    let moving = false;
    const pos = this.root.position;
    if (this.state === 'walking' && this.path) {
      const distPlayer = Math.hypot(player.x - pos.x, player.z - pos.z);
      // si le visiteur traine, on l'attend en se retournant
      if (this.follow && distPlayer > 5) {
        this.lookAt(player);
        if (!this.waiting) { this.waiting = true; this.say('Par ici, je vous attends !', 2.5, 'olivier_parici'); }
      } else {
        this.waiting = false;
        const tgt = this.path[0], dx = tgt.x - pos.x, dz = tgt.z - pos.z, d = Math.hypot(dx, dz);
        const step = this.speed * dt * (this.follow && distPlayer > 3 ? 0.75 : 1);
        if (d <= step) { pos.x = tgt.x; pos.z = tgt.z; this.path.shift(); }
        else { pos.x += dx / d * step; pos.z += dz / d * step; this.targetYaw = Math.atan2(dx, dz); }
        moving = true;
        if (!this.path.length) {
          this.state = 'idle'; this.path = null;
          const cb = this.onArrive; this.onArrive = null; if (cb) cb();
        }
      }
    }
    if (this.targetYaw !== undefined) {
      let d = this.targetYaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 7); this.root.rotation.y = this.yaw;
    }
    const w = this.walk.weight + ((moving ? 1 : 0) - this.walk.weight) * Math.min(1, dt * 6);
    this.walk.weight = w; this.idle.weight = 1 - w; this.walk.timeScale = this.speed / 1.3;
    // bulle de dialogue au-dessus de la tete
    if (this.bubbleT > 0) {
      this.bubbleT -= dt;
      const p = this.root.position.clone().add(this.headOffset).project(camera);
      const vis = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 && this.root.position.distanceTo(camera.position) < 18;
      this.bubble.style.display = vis ? 'block' : 'none';
      this.bubble.style.left = ((p.x + 1) / 2 * innerWidth) + 'px'; this.bubble.style.top = ((1 - p.y) / 2 * innerHeight) + 'px';
      if (this.bubbleT <= 0) this.bubble.classList.remove('show');
    } else this.bubble.style.display = 'none';
    return moving;
  }
}

// ================================================================== dialogue avec le guide
export function openGuideDialog(npc, { onChoose, onClose }) {
  const box = $('dialog'), rooms = G.DATA.salles.filter(r => r.type === 'degustation');
  const groups = rooms.map(r => {
    const list = G.stations.filter(s => s.room.id === r.id)
      .map(s => `<button data-go="${s.def.id}"><b>${s.def.nom}</b><span>${s.def.appellation} · ${s.def.millesime} · ${s.def.type}</span></button>`).join('');
    return `<div class="grp"><h3>${r.titre} — ${r.nom}</h3>${list}</div>`;
  }).join('');
  box.innerHTML = `
    <div class="who"><div class="avatar">🍷</div><div><b>${npc.name}</b><small>Sommelier du musée</small></div></div>
    <p class="line">« Bonjour et bienvenue ! Quel vin souhaitez-vous découvrir ? Je vous y emmène. »</p>
    <div class="choices">${groups}
      <div class="grp"><h3>Autres</h3>
        <button data-go="boutique"><b>La boutique</b><span>Acheter une ou plusieurs bouteilles</span></button>
        <button data-go="accueil"><b>Retour à l'accueil</b><span>Le hall d'entrée</span></button>
      </div>
    </div>
    <div class="foot"><button class="sec" data-go="">Merci, je me débrouille</button></div>`;
  box.style.display = 'block';
  box.querySelectorAll('button[data-go]').forEach(b => b.onclick = () => {
    box.style.display = 'none';
    const id = b.dataset.go;
    if (id) onChoose(id); else onClose();
  });
}

// dialogue de l'accueil : questions -> reponses parlees
export function openInfoDialog(npc, { intro, items, onClose }) {
  const box = $('dialog');
  box.innerHTML = `
    <div class="who"><div class="avatar">🛎️</div><div><b>${npc.name}</b><small>Accueil du musée</small></div></div>
    <p class="line" id="dlg-line">« ${texte(intro)} »</p>
    <div class="choices"><div class="grp">${items.map((it, i) => `<button data-i="${i}"><b>${it.label}</b><span>${it.sub || ''}</span></button>`).join('')}</div></div>
    <div class="foot"><button class="sec" data-i="-1">Merci, au revoir</button></div>`;
  box.style.display = 'block';
  npc.say('', 4, intro);
  box.querySelectorAll('button[data-i]').forEach(b => b.onclick = () => {
    const i = +b.dataset.i;
    if (i < 0) { box.style.display = 'none'; npc.say('', 3, 'accueil_aurevoir'); onClose(); return; }
    const it = items[i]; npc.say('', 4, it.voix);
    $('dlg-line').textContent = `« ${texte(it.voix)} »`;
  });
}

// destination du guide pour un choix
export function destinationFor(id) {
  const s = G.stations.find(st => st.def.id === id);
  if (s) return { npc: new THREE.Vector3(s.origin.x + 0.95, 0, s.origin.z + 1.05), look: new THREE.Vector3(s.origin.x, 0, s.origin.z + 1.6), station: s };
  const r = G.rooms.find(rr => rr.type === id);
  if (r && r.type === 'boutique') return { npc: new THREE.Vector3(r.counterPos.x + 2.6, 0, r.counterPos.z + 1.4), look: new THREE.Vector3(r.counterPos.x, 0, r.counterPos.z + 2.5), room: r };
  if (r) return { npc: new THREE.Vector3(r.cx + 2.6, 0, r.cz + 0.6), look: new THREE.Vector3(r.cx, 0, r.cz + 4), room: r };
  return null;
}
export function arrivalLine(d) {   // -> [texte de secours, identifiant de la voix]
  if (d.station) { SND.chime(); return [`Voici le ${d.station.def.nom}. Appuyez sur E pour le déguster !`, 'vin_' + d.station.def.id]; }
  if (d.room?.type === 'boutique') { SND.chime(); return ['Voici notre boutique !', 'olivier_boutique']; }
  return ['Nous voici à l\'accueil.', 'olivier_accueil'];
}
