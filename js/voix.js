// Voix des personnages et du narrateur (generees avec ElevenLabs, models/voix/*.mp3).
import { camera } from './core.js';

let lignes = {};
const cache = {};
const enCours = {};               // une seule replique a la fois par personnage
export const voixPretes = fetch('data/voix.json').then(r => r.json()).then(j => {
  lignes = j;
  for (const id of Object.keys(j)) { const a = new Audio(`models/voix/${id}.mp3`); a.preload = 'auto'; cache[id] = a; }
});

export const texte = id => lignes[id]?.texte || '';
export const duree = id => { const a = cache[id]; return a && a.readyState >= 1 && isFinite(a.duration) ? a.duration : 0; };

// joue une replique ; `pos` = position du personnage (volume selon la distance). Renvoie la duree (s).
export function parle(id, { pos = null, vol = 1, onEnd } = {}) {
  const base = cache[id]; if (!base) return 0;
  const qui = lignes[id]?.qui || id;
  if (enCours[qui]) { enCours[qui].pause(); }
  const a = base.cloneNode();
  let v = vol;
  if (pos) { const d = pos.distanceTo(camera.position); v *= Math.max(0.15, Math.min(1, 1 - (d - 2.5) / 16)); }
  a.volume = v;
  a.onended = () => { if (enCours[qui] === a) delete enCours[qui]; if (onEnd) onEnd(); };
  a.play().catch(() => {});
  enCours[qui] = a;
  return duree(id) || 3;
}
export const parleEnCours = qui => !!enCours[qui];
export function stop(qui) { if (enCours[qui]) { enCours[qui].pause(); delete enCours[qui]; } }
