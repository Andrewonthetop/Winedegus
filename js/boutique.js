// Boutique du musee (achat fictif dans le jeu : aucun paiement reel, aucune donnee bancaire).
import * as THREE from 'three';
import { G, camera, canvasTex, SND } from './core.js';
import { parle } from './voix.js';

const $ = id => document.getElementById(id);
const KEY = 'museeDuVin.cave';
const cart = {};
let lods = null, shopRoom = null;

export const cave = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const saveCave = c => localStorage.setItem(KEY, JSON.stringify(c));

export function priceMaterials(wines) {
  const out = {};
  for (const w of wines) out[w.id] = new THREE.MeshBasicMaterial({ map: canvasTex(256, 96, (c, W, H) => {
    c.fillStyle = '#f4efe4'; c.fillRect(0, 0, W, H); c.strokeStyle = '#7a5a2a'; c.lineWidth = 4; c.strokeRect(3, 3, W - 6, H - 6);
    c.fillStyle = '#2a1a10'; c.textAlign = 'center'; c.font = 'bold 44px Georgia, serif'; c.fillText(`${w.prix} €`, W / 2, 62);
  }) });
  return out;
}

export function initShop(room, lodByWine) {
  shopRoom = room; lods = lodByWine;
  refreshCrate();
}

// la caisse sur le comptoir montre vos achats (jusqu'a 12 bouteilles)
function refreshCrate() {
  if (!shopRoom) return;
  const crate = shopRoom.crate;
  for (const c of crate.children.filter(o => o.userData.bought)) crate.remove(c);
  const list = Object.entries(cave()).flatMap(([id, n]) => Array(Math.min(n, 12)).fill(id)).slice(0, 12);
  list.forEach((id, i) => {
    if (!lods[id]) return;
    const b = lods[id].clone(); b.userData.bought = true;
    b.position.set(-0.24 + (i % 6) * 0.096, 0.02, i < 6 ? -0.065 : 0.065);
    crate.add(b);
  });
}

export function nearShop() {
  if (!shopRoom) return false;
  const p = camera.position;
  if (!shopRoom.group.visible || p.x < shopRoom.x0 || p.x > shopRoom.x1) return false;
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const targets = [shopRoom.counterPos.clone().setY(1), ...shopRoom.tables];
  return targets.some(t => p.distanceTo(t) < 3.2 && dir.angleTo(t.clone().sub(p)) < 0.6);
}

export function openShop({ onClose }) {
  const box = $('shop'), wines = G.DATA.bouteilles;
  const render = () => {
    const total = wines.reduce((a, w) => a + (cart[w.id] || 0) * w.prix, 0), count = Object.values(cart).reduce((a, b) => a + b, 0);
    const mine = cave(), owned = Object.values(mine).reduce((a, b) => a + b, 0);
    box.innerHTML = `
      <div class="shop-head"><div><h2>La Boutique du Musée</h2><small>Prix indicatifs · achat fictif dans le jeu</small></div>
        <button class="x" data-a="close">✕</button></div>
      <div class="shop-grid">${wines.map(w => `
        <div class="card ${cart[w.id] ? 'on' : ''}">
          <img src="models/etiquettes/${w.id}.jpg" alt="">
          <div class="txt"><b>${w.nom}</b><span>${w.appellation} · ${w.millesime}</span><span class="t">${w.type}</span></div>
          <div class="buy"><span class="price">${w.prix} €</span>
            <div class="qty"><button data-a="minus" data-id="${w.id}">−</button><span>${cart[w.id] || 0}</span><button data-a="plus" data-id="${w.id}">+</button></div></div>
        </div>`).join('')}</div>
      <div class="shop-foot">
        <div><b>${count}</b> bouteille${count > 1 ? 's' : ''} · Total <b>${total.toLocaleString('fr-FR')} €</b>
          <small>${owned ? `Votre cave : ${owned} bouteille${owned > 1 ? 's' : ''} déjà achetée${owned > 1 ? 's' : ''}` : ''}</small></div>
        <div><button class="sec" data-a="clear" ${count ? '' : 'disabled'}>Vider le panier</button>
          <button data-a="buy" ${count ? '' : 'disabled'}>Acheter</button></div>
      </div>`;
  };
  render();
  box.style.display = 'block';
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a, id = b.dataset.id;
    if (a === 'plus') cart[id] = Math.min(24, (cart[id] || 0) + 1);
    if (a === 'minus') cart[id] = Math.max(0, (cart[id] || 0) - 1);
    if (a === 'clear') for (const k in cart) delete cart[k];
    if (a === 'buy') {
      const c = cave(); let n = 0;
      for (const [k, q] of Object.entries(cart)) if (q) { c[k] = (c[k] || 0) + q; n += q; }
      saveCave(c); for (const k in cart) delete cart[k];
      SND.chime(); refreshCrate(); setTimeout(() => parle('camille_merci', { vol: 0.95 }), 500);
      box.innerHTML = `<div class="merci"><h2>Merci pour votre achat !</h2>
        <p>${n} bouteille${n > 1 ? 's ont' : ' a'} été ajoutée${n > 1 ? 's' : ''} à votre cave. Elles vous attendent dans la caisse sur le comptoir.</p>
        <button data-a="close">Continuer la visite</button> <button class="sec" data-a="again">Retour à la boutique</button></div>`;
      return;
    }
    if (a === 'again') { render(); return; }
    if (a === 'close') { box.style.display = 'none'; box.onclick = null; onClose(); return; }
    render();
  };
}
