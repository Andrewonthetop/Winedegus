// Ivresse : 3 verres goutes en moins d'une minute -> 30 s pompette (tangage, flou, hoquets).
// Bruitages generes avec ElevenLabs (models/sons/*.mp3).
import * as THREE from 'three';
import { camera, renderer } from './core.js';

const WINDOW = 60, GLASSES = 3, DURATION = 30;
const sips = [];                 // instants (en s) des verres bus
const st = { t: 0, left: 0, level: 0, nextHic: 0 };
const $ = id => document.getElementById(id);

const sounds = {};
for (const n of ['hoquet', 'tournis', 'rire', 'soupir']) {
  const a = new Audio(`models/sons/${n}.mp3`); a.preload = 'auto'; sounds[n] = a;
}
function play(n, vol = 1) {
  const a = sounds[n]; if (!a) return;
  const c = a.cloneNode(); c.volume = vol; c.play().catch(() => {});
}

export const ivresse = {
  get active() { return st.left > 0; },
  get level() { return st.level; },
  // a appeler a chaque verre bu ; renvoie le nombre de verres dans la derniere minute
  glass() {
    const now = performance.now() / 1000;
    sips.push(now);
    while (sips.length && now - sips[0] > WINDOW) sips.shift();
    if (sips.length >= GLASSES && st.left <= 0) start();
    else if (st.left > 0) st.left = DURATION;          // on reboit : ca repart pour 30 s
    return sips.length;
  },
  recent() { const now = performance.now() / 1000; return sips.filter(t => now - t <= WINDOW).length; },
  // effets par image : renvoie une fonction qui annule le tangage apres le rendu
  update(dt, { vel, locked }) {
    if (st.left <= 0 && st.level <= 0) return null;
    st.t += dt;
    if (st.left > 0) {
      st.left -= dt;
      if (st.left <= 0) stop();
    }
    const target = st.left > 4 ? 1 : Math.max(0, st.left / 4);          // on desaoule doucement
    st.level += (target - st.level) * Math.min(1, dt * (target > st.level ? 0.8 : 1.5));
    const L = st.level, t = st.t;
    // flou et couleurs qui ondulent
    renderer.domElement.style.filter = L > 0.01
      ? `blur(${(L * (1.2 + 0.8 * Math.sin(t * 1.7))).toFixed(2)}px) saturate(${1 + 0.35 * L}) hue-rotate(${(Math.sin(t * 0.6) * 12 * L).toFixed(1)}deg)`
      : '';
    $('vignette').style.opacity = (L * 0.85).toFixed(2);
    // la marche devie toute seule
    if (locked && vel) vel.x += Math.sin(t * 0.7) * 1.4 * L * dt;
    // hoquets
    if (st.left > 0 && t > st.nextHic) { play('hoquet', 0.9); st.nextHic = t + 4 + Math.random() * 5; }
    // tangage de la camera (annule apres le rendu pour ne pas perturber les controles)
    const saved = camera.quaternion.clone();
    camera.rotateZ(Math.sin(t * 0.9) * 0.07 * L);
    camera.rotateY(Math.sin(t * 0.53) * 0.035 * L);
    camera.rotateX(Math.sin(t * 0.71 + 1) * 0.025 * L);
    return () => camera.quaternion.copy(saved);
  },
};

function start() {
  st.left = DURATION; st.t = 0; st.nextHic = 2.5;
  play('rire', 0.9); setTimeout(() => play('tournis', 0.7), 700);
  const tt = $('toast');
  tt.innerHTML = '<small>3 VERRES EN MOINS D\'UNE MINUTE</small>Vous êtes un peu pompette…';
  tt.classList.add('show'); setTimeout(() => tt.classList.remove('show'), 3500);
  $('ivre').style.display = 'block';
}
function stop() {
  st.left = 0; sips.length = 0;
  play('soupir', 0.9);
  $('ivre').style.display = 'none';
  const tt = $('toast');
  tt.innerHTML = '<small>ÇA VA MIEUX</small>Les idées sont de nouveau claires';
  tt.classList.add('show'); setTimeout(() => tt.classList.remove('show'), 3000);
}
