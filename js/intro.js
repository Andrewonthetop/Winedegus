// Presentation cinematique du musee a l'arrivee (passable avec Espace / Entree / clic).
import * as THREE from 'three';
import { camera, anim, linear } from './core.js';
import { parle, duree, stop } from './voix.js';

const $ = id => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// plans de camera : trajet, point regarde, duree, legende
const SHOTS = [
  { pos: [V(0, 2.5, 21.6), V(0, 2.2, 16), V(0, 2.0, 11.5)], look: [V(0, 1.9, 8), V(0, 1.7, 4), V(0, 1.5, 0)], d: 7,
    t: 'Bienvenue au Musée du Vin', s: 'Trois salles voûtées, douze grands vins à découvrir, sentir et goûter.' },
  { pos: [V(0, 2.3, 7), V(-4, 1.9, 2.8), V(-8.5, 2.1, 3.2)], look: [V(0, 1.7, -8), V(-2, 1.2, -0.6), V(-12, 1.9, 4.5)], d: 8,
    t: 'Salle I — Les Grands Vins de Bordeaux', s: 'Pauillac, Margaux, Saint-Émilion et l’or liquide de Sauternes.' },
  { pos: [V(-13, 2.0, 4.5), V(-20, 2.4, 4), V(-29, 2.1, 2)], look: [V(-24, 1.8, 0), V(-24, 1.5, -6), V(-33, 1.3, -1)], d: 8,
    t: 'Salle III — Champagne, Alsace & Loire', s: 'Bulles fines, rieslings ciselés et sauvignons minéraux.' },
  { pos: [V(13, 2.0, 4.5), V(20, 2.4, 4), V(28, 2.0, 2.2)], look: [V(24, 1.6, -1), V(24, 1.6, -7), V(30, 1.2, -0.6)], d: 8,
    t: 'Salle II — Bourgogne, Rhône & Provence', s: 'Pinot noir, chardonnay, grenache… et un rosé de Méditerranée.' },
  { pos: [V(37, 2.0, 4.5), V(43, 2.4, 4.5), V(47.5, 2.0, 1.8)], look: [V(46, 1.4, -3), V(46, 1.5, -6), V(50, 1.0, 0.8)], d: 7,
    t: 'La Boutique', s: 'À la fin de la visite, emportez une ou plusieurs bouteilles.' },
  { pos: [V(-1.5, 2.1, 19.5), V(0, 1.65, 20.2)], look: [V(2.8, 1.55, 15.5), V(1.2, 1.6, 12)], d: 6,
    t: 'Votre visite commence ici', s: 'Le sommelier Olivier vous guide : parlez-lui avec E, ou appelez-le avec T.' },
];

let skip = false;

// sons de la presentation (generes avec ElevenLabs) : musique, transitions, ambiance de cave
const mk = (f, loop = false) => { const a = new Audio('models/sons/' + f); a.preload = 'auto'; a.loop = loop; return a; };
const musique = mk('intro_musique.mp3'), whoosh = mk('transition.mp3');
export const ambiance = mk('ambiance_cave.mp3', true);
function fadeTo(a, vol, secs) {
  const v0 = a.volume, t0 = performance.now();
  return new Promise(res => {
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / (secs * 1000));
      a.volume = v0 + (vol - v0) * k;
      if (k < 1) requestAnimationFrame(step); else { if (vol === 0) a.pause(); res(); }
    };
    step();
  });
}
export function startAmbiance() {
  if (!ambiance.paused) return;
  ambiance.volume = 0; ambiance.play().then(() => fadeTo(ambiance, 0.22, 3)).catch(() => {});
}
function playWhoosh() { const w = whoosh.cloneNode(); w.volume = 0.45; w.play().catch(() => {}); }
export const introState = { playing: false };

export async function playIntro() {
  introState.playing = true; skip = false;
  const ov = $('intro'); ov.style.display = 'block';
  const cap = $('intro-cap'), fade = $('fade');
  const onKey = e => { if (['Space', 'Enter', 'Escape'].includes(e.code)) skip = true; };
  addEventListener('keydown', onKey);
  musique.currentTime = 0; musique.volume = 0; musique.play().then(() => fadeTo(musique, 0.75, 2)).catch(() => {});
  startAmbiance();
  $('intro-skip').onclick = () => { skip = true; };
  for (let i = 0; i < SHOTS.length && !skip; i++) {
    const sh = SHOTS[i];
    const pc = new THREE.CatmullRomCurve3(sh.pos.length > 2 ? sh.pos : [sh.pos[0], sh.pos[0].clone().lerp(sh.pos[1], 0.5), sh.pos[1]]);
    const lc = new THREE.CatmullRomCurve3(sh.look.length > 2 ? sh.look : [sh.look[0], sh.look[0].clone().lerp(sh.look[1], 0.5), sh.look[1]]);
    if (i) playWhoosh();
    // le narrateur parle ; on baisse la musique le temps de sa phrase, et le plan dure au moins autant que la phrase
    const vid = 'narration_' + (i + 1), dv = duree(vid);
    setTimeout(() => { if (!skip) { parle(vid, { vol: 1 }); fadeTo(musique, 0.28, 0.6); setTimeout(() => { if (!skip) fadeTo(musique, 0.75, 1.2); }, (dv || 4) * 1000); } }, i ? 600 : 1200);
    const shotDur = Math.max(sh.d, (dv || 0) + (i ? 1.6 : 2.2));
    cap.innerHTML = `<small>${i + 1} / ${SHOTS.length}</small><h2>${sh.t}</h2><p>${sh.s}</p>`;
    cap.classList.remove('show'); void cap.offsetWidth; cap.classList.add('show');
    const set = k => { camera.position.copy(pc.getPoint(k)); camera.lookAt(lc.getPoint(k)); };
    set(0);
    fade.style.opacity = 0;
    await anim(shotDur, (k, raw) => {
      if (skip) return;
      set(k * 0.85 + raw * 0.15);
      if (i < SHOTS.length - 1) fade.style.opacity = Math.max(0, (raw - 0.9) / 0.1);
    }, linear, () => skip);
  }
  removeEventListener('keydown', onKey);
  if (skip) stop('narrateur');
  fadeTo(musique, 0, skip ? 1.2 : 2.5);
  fade.style.opacity = 0; cap.classList.remove('show');
  ov.style.display = 'none';
  introState.playing = false;
}
