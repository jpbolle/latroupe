// Fichier principal : relie la logique (partie.js), le rendu 3D (scene.js),
// les sons (audio.js), les commandes et l'interface.

import { creerScene, centres, indexPorte, COULEURS_PORTES } from './scene.js';
import { creerPartie, VIES } from './partie.js';
import { creerAudio } from './audio.js';
import { fmt } from './generateur.js';
import {
  DEFAUT, DEPARTS, SOMMES, TABLES, SERIES, copie, normaliser, encoder, decoder, charger, sauver, prefs,
} from './reglages.js';

const $ = (id) => document.getElementById(id);

// Distances (en unités du monde 3D)
const PREMIERE_PORTE = 46; // distance de la première série
const D_ENNEMI = 26; // des portes à l'ennemi
const D_SUIVANT = 38; // de l'ennemi à la série suivante
const CONTACT = 3.4; // distance à laquelle le combat commence
const RECUL = 30; // après une vie perdue, on repart cette distance avant les portes
const VITESSES = [6.5, 8.5, 10.5]; // lente, normale, rapide (× 1 → 1,3 au fil de la partie)
const LIMITE_X = 3.1;

let cfg = charger();
let messageCode = '';
{
  const code = new URLSearchParams(location.search).get('code');
  if (code) {
    const c = decoder(code);
    if (c) { cfg = c; sauver(cfg); messageCode = 'Réglages de la classe chargés ✔'; }
    else messageCode = 'Ce code de réglages n\'est pas valable.';
  }
}

const scene = creerScene($('scene'));
const audio = creerAudio(prefs('son') !== '0', prefs('musique') !== '0');

const J = {
  mode: 'menu', // menu | course | combat | attente | fin | pause
  avantPause: 'course',
  partie: null,
  d: 0, x: 0, cible: 0,
  dPortes: 0, dEnnemi: 0, passe: false, facteur: 1,
  combat: null, elan: 0, recul: 0,
  minuteries: [],
  effectifAffiche: 0, ennemiAffiche: 0,
  etiq: { k: 0, visibles: false, taille: 30, largeur: 100, hauteur: 40, ennemi: false },
};

// ============================================================ interface

const elPortes = [$('porte0'), $('porte1'), $('porte2')];
const elEnnemi = $('ennemi');

function montrer(id) {
  for (const e of ['menu', 'reglages', 'pause', 'bilan']) $(e).hidden = e !== id;
  $('hud').hidden = !['course', 'combat', 'attente', 'pause', 'fin'].includes(J.mode) || id === 'bilan';
}

let minuterieToast = 0;
function toast(calc, plus = '', classe = '', duree = 2.2) {
  const t = $('toast');
  t.querySelector('.calc').textContent = calc;
  t.querySelector('.plus').textContent = plus;
  t.className = 'visible ' + classe;
  clearTimeout(minuterieToast);
  minuterieToast = setTimeout(() => { t.className = classe; }, duree * 1000);
}

function majEffectif(n, pulse) {
  J.effectifAffiche = n;
  $('effectif').textContent = fmt(n);
  if (pulse) {
    const t = $('troupe');
    t.classList.remove('pulse'); void t.offsetWidth; t.classList.add('pulse');
  }
}
function majVies() {
  const v = J.partie ? J.partie.vies : VIES;
  $('vies').innerHTML = Array.from({ length: VIES }, (_, i) => `<span class="${i < v ? '' : 'perdue'}">❤️</span>`).join('');
}
function majProgression() {
  const p = J.partie;
  $('barre').style.width = `${(Math.min(p.index, p.total) / p.total) * 100}%`;
  $('etape').textContent = `${Math.min(p.index + 1, p.total)}/${p.total}`;
}

function majBoutonsSon() {
  for (const [id, actif, texte] of [
    ['btnSon', audio.etat.son, '🔊 Sons'], ['btnSon2', audio.etat.son, '🔊 Sons'],
    ['btnMusique', audio.etat.musique, '🎵 Musique'], ['btnMusique2', audio.etat.musique, '🎵 Musique'],
  ]) {
    $(id).textContent = texte;
    $(id).classList.toggle('coupe', !actif);
    $(id).setAttribute('aria-pressed', String(actif));
  }
}
function basculerSon() {
  audio.definirSon(!audio.etat.son); prefs('son', audio.etat.son ? '1' : '0');
  majBoutonsSon(); audio.clic();
}
function basculerMusique() {
  audio.definirMusique(!audio.etat.musique); prefs('musique', audio.etat.musique ? '1' : '0');
  majBoutonsSon();
}

// ------------------------------------------------------------ étiquettes
// Les opérations sont écrites en HTML par-dessus la 3D : elles suivent les
// portes mais gardent toujours une taille lisible, même de loin.

function preparerEtiquettes(serie) {
  const k = serie.portes.length;
  const cols = k === 2 ? [COULEURS_PORTES[0], COULEURS_PORTES[2]] : COULEURS_PORTES;
  const L = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  // « la moitié » s'écrit sur deux lignes (petit « la », grand « moitié ») pour rester gros.
  const textes = serie.portes.map((p) => {
    const m = p.label.match(/^(la|le) (.+)$/);
    return m ? { avant: m[1], op: m[2], sous: '' } : { avant: '', op: p.label, sous: p.sub || '' };
  });
  const tailles = textes.map((t) => Math.max(15, Math.min(H * 0.062, 62, (L / k - 20) / (Math.max(3, t.op.length) * 0.62))));
  elPortes.forEach((el, i) => {
    if (i >= k) { el.style.display = 'none'; return; }
    el.querySelector('.avant').textContent = textes[i].avant;
    el.querySelector('.op').textContent = textes[i].op;
    el.querySelector('.sous').textContent = textes[i].sous;
    el.style.setProperty('--c', '#' + cols[i].toString(16).padStart(6, '0'));
    el.style.fontSize = tailles[i] + 'px';
    el.className = 'porte';
    el.style.display = 'flex';
    // Mesure réelle : l'étiquette ne doit jamais dépasser sa colonne.
    const dispo = L / k - 6, reel = el.offsetWidth;
    if (reel > dispo) { tailles[i] *= dispo / reel; el.style.fontSize = tailles[i] + 'px'; }
  });
  const taille = Math.max(...tailles);
  const deuxLignes = textes.some((t) => t.avant || t.sous);
  Object.assign(J.etiq, {
    k, visibles: true, taille,
    largeur: Math.max(...textes.map((t, i) => Math.max(3, t.op.length) * 0.62 * tailles[i])) + 20,
    hauteur: taille * (deuxLignes ? 1.85 : 1.45),
  });
}

function majEtiquettes() {
  const L = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  const E = J.etiq;
  const bas = $('hud').hidden ? 20 : $('hud').offsetHeight + 8;
  const tailleE = Math.min(H * 0.047, 44, L * 0.085);
  const hE = tailleE * 1.5;
  const enJeu = J.partie && ['course', 'combat', 'attente', 'pause'].includes(J.mode);

  // Ennemi
  let yEnnemi = null;
  if (enJeu && E.ennemi) {
    const hauteur = J.partie.estDerniereAffichee ? 6.2 : 2.6;
    const p = scene.ecran(0, hauteur, -J.dEnnemi);
    if (p.devant) {
      yEnnemi = Math.max(p.y, bas + hE);
      elEnnemi.style.display = 'flex';
      elEnnemi.style.fontSize = tailleE + 'px';
      elEnnemi.querySelector('.nb').textContent = fmt(J.ennemiAffiche);
      elEnnemi.dataset.x = Math.min(L - 70, Math.max(70, p.x));
    } else elEnnemi.style.display = 'none';
  } else elEnnemi.style.display = 'none';

  // Portes
  if (enJeu && E.visibles) {
    const k = E.k, cs = centres(k);
    const g = scene.ecran(cs[0], 3.25, -J.dPortes), dr = scene.ecran(cs[k - 1], 3.25, -J.dPortes);
    if (g.devant) {
      const esp = Math.min(L / k, Math.max((dr.x - g.x) / (k - 1), Math.min(L / k, E.largeur + 6)));
      const demi = (esp * k) / 2;
      const cx = Math.min(L - demi, Math.max(demi, (g.x + dr.x) / 2));
      let y = Math.max(g.y, bas + E.hauteur);
      if (yEnnemi !== null && !J.passe) {
        // L'ennemi est plus loin : son étiquette reste au-dessus de celles des portes.
        if (yEnnemi > y - E.hauteur - 6) yEnnemi = y - E.hauteur - 6;
        if (yEnnemi < bas + hE) { yEnnemi = bas + hE; y = Math.max(y, yEnnemi + E.hauteur + 6); }
      }
      for (let i = 0; i < k; i++) {
        const x = cx + (i - (k - 1) / 2) * esp;
        elPortes[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
  } else if (!E.visibles) {
    for (const el of elPortes) el.style.display = 'none';
  }
  if (yEnnemi !== null) {
    elEnnemi.style.transform = `translate(${Number(elEnnemi.dataset.x).toFixed(1)}px, ${yEnnemi.toFixed(1)}px) translate(-50%, -100%)`;
  }
}

// ============================================================ déroulement

function apres(secondes, fn) {
  J.minuteries.push({ t: secondes, fn });
}

function demarrer() {
  audio.reveiller();
  J.partie = creerPartie(cfg);
  Object.assign(J, { d: 0, x: 0, cible: 0, elan: 0, recul: 0, combat: null, minuteries: [] });
  scene.retirerPortes();
  scene.cacherEnnemi();
  scene.definirTroupe(J.partie.effectif, true);
  majEffectif(J.partie.effectif);
  majVies();
  J.mode = 'course';
  poserSerie(PREMIERE_PORTE);
  montrer(null);
  audio.enJeu(true);
  $('aide').textContent = window.matchMedia('(pointer: coarse)').matches
    ? '◀ Glisse le doigt pour choisir une porte ▶'
    : '← → ou glisse la souris pour choisir une porte';
  $('aide').classList.add('visible');
  setTimeout(() => $('aide').classList.remove('visible'), 4200);
}

function poserSerie(dPortes) {
  const p = J.partie, s = p.serie;
  J.dPortes = dPortes;
  J.dEnnemi = dPortes + D_ENNEMI;
  J.passe = false;
  J.facteur = p.facteurVitesse();
  p.estDerniereAffichee = p.estDerniere();
  scene.poserPortes(s.portes.length, dPortes);
  scene.poserEnnemi(s.ennemi, J.dEnnemi, p.estDerniereAffichee);
  preparerEtiquettes(s);
  J.ennemiAffiche = s.ennemi;
  J.etiq.ennemi = true;
  elEnnemi.querySelector('.qui').textContent = p.estDerniereAffichee ? '🏰 Château' : 'Ennemis';
  majProgression();
}

function franchirPortes() {
  const s = J.partie.serie, k = s.portes.length;
  const i = indexPorte(J.x, k);
  const r = J.partie.choisir(i);
  J.passe = true;
  scene.choisirPorte(i);
  scene.effetPorte(centres(k)[i], J.dPortes, (k === 2 ? [COULEURS_PORTES[0], COULEURS_PORTES[2]] : COULEURS_PORTES)[i]);
  scene.definirTroupe(r.effectif);
  majEffectif(r.effectif, true);
  elPortes.forEach((el, j) => { if (j < k) el.classList.add(j === i ? 'choisie' : 'eteinte'); });
  apres(0.6, () => { if (J.passe) J.etiq.visibles = false; });
  if (r.bon) {
    toast(r.calc, '⭐ Meilleur choix !', 'bon');
    audio.porteMeilleure();
  } else {
    toast(r.calc, `${r.mieux.label} aurait donné ${fmt(r.mieux.res)}`);
    audio.porteAutre();
  }
}

function debuterCombat() {
  const r = J.partie.combattre();
  J.combat = { t: 0, r, duree: r.gagne ? 1.15 : 1.0 };
  J.mode = 'combat';
  if (r.gagne) {
    scene.ennemiVaincu();
    scene.effetCombat(J.dEnnemi);
    audio.combatGagne();
    toast(`${fmt(r.avant)} − ${fmt(r.ennemi)} = ${fmt(r.avant - r.ennemi)}`,
      r.avant === r.ennemi ? 'De justesse : ton héros continue !' : (r.fini ? 'Le château est à toi !' : 'Combat gagné !'), 'bon', 2);
  } else {
    scene.effetDefaite(J.x, J.d);
    audio.combatPerdu();
    majVies();
    toast(`Il manquait ${fmt(r.manque)} soldat${r.manque > 1 ? 's' : ''}`,
      r.fini ? '' : 'On reprend juste avant les portes !', '', 2.4);
  }
}

function animerCombat(dt) {
  const c = J.combat, r = c.r;
  c.t += dt;
  const p = Math.min(1, c.t / c.duree);
  const doux = 1 - (1 - p) * (1 - p);
  if (r.gagne) {
    J.elan = Math.sin(p * Math.PI);
    J.d += VITESSES[cfg.vitesse] * 0.3 * dt;
    majEffectif(Math.round(r.avant + (r.reste - r.avant) * doux));
    J.ennemiAffiche = Math.round(r.ennemi * (1 - doux));
    if (p > 0.6) J.etiq.ennemi = false;
  } else {
    J.recul = Math.sin(Math.min(1, p * 1.6) * Math.PI * 0.5);
  }
  if (p < 1) return;

  J.combat = null;
  J.elan = 0;
  if (r.gagne && r.fini) return terminer(true);
  if (r.gagne) {
    scene.definirTroupe(r.reste, true);
    majEffectif(r.reste);
    J.mode = 'course';
    poserSerie(J.dEnnemi + D_SUIVANT);
    return;
  }
  if (r.fini) return terminer(false);
  // Vie perdue : fondu, puis retour juste avant la série de portes.
  J.mode = 'attente';
  $('fondu').classList.add('actif');
  apres(0.38, () => {
    J.recul = 0;
    J.d = J.dPortes - RECUL;
    J.x = J.cible = 0;
    scene.definirTroupe(J.partie.effectif, true);
    majEffectif(J.partie.effectif);
    J.mode = 'course';
    poserSerie(J.dPortes);
    $('fondu').classList.remove('actif');
  });
}

function terminer(victoire) {
  J.mode = 'fin';
  J.etiq.visibles = false;
  J.etiq.ennemi = false;
  audio.enJeu(false);
  if (victoire) {
    scene.definirTroupe(J.partie.effectif, true);
    majEffectif(J.partie.effectif);
    $('barre').style.width = '100%';
    scene.effetVictoire(J.d);
    audio.victoire();
    apres(0.7, () => scene.effetVictoire(J.d));
    apres(1.4, () => scene.effetVictoire(J.d));
    apres(2.3, afficherBilan);
  } else {
    audio.finDouce();
    apres(1.5, afficherBilan);
  }
}

function afficherBilan() {
  const b = J.partie.bilan();
  const part = b.series ? b.bons / b.series : 0;
  $('bilanTitre').textContent = b.victoire ? 'Château conquis ! 🏰' : 'La troupe se repose…';
  const etoiles = (b.victoire ? 1 : 0) + (part >= 0.6 ? 1 : 0) + (part >= 0.85 ? 1 : 0);
  $('bilanEtoiles').textContent = '⭐'.repeat(etoiles) + '☆'.repeat(3 - etoiles);
  $('bilanTexte').textContent = b.victoire
    ? (part >= 0.85 ? 'Quel coup d\'œil ! Tu compares les opérations comme un vrai stratège.'
      : 'Bravo, tu as mené ta troupe jusqu\'au bout !')
    : (part >= 0.6 ? 'Tu choisis souvent bien : encore une partie et le château est à toi !'
      : 'Chaque partie t\'entraîne à estimer plus vite. On réessaie ?');
  $('bilanSeries').textContent = `${b.series} / ${b.total}`;
  $('bilanBons').textContent = `${b.bons} / ${b.series}`;
  const boite = $('bilanErreurs');
  boite.innerHTML = '';
  if (b.erreurs.length) {
    const h = document.createElement('h3');
    h.textContent = b.erreurs.length > 1 ? 'À revoir ensemble' : 'À revoir';
    boite.append(h);
    for (const e of b.erreurs) {
      const div = document.createElement('div');
      div.className = 'erreur';
      const l1 = document.createElement('b');
      l1.textContent = `Avec ${fmt(e.n)} soldat${e.n > 1 ? 's' : ''}`;
      const l2 = document.createElement('div');
      l2.textContent = `Ton choix : ${e.choisi.calc}`;
      const l3 = document.createElement('div');
      l3.className = 'mieux';
      l3.textContent = `Encore mieux : ${e.meilleur.calc}`;
      div.append(l1, l2, l3);
      boite.append(div);
    }
  } else if (b.series) {
    const p = document.createElement('p');
    p.className = 'mieux';
    p.textContent = 'Aucune erreur : toujours la meilleure porte !';
    boite.append(p);
  }
  montrer('bilan');
  $('bilan').scrollTop = 0;
}

function retourMenu() {
  J.mode = 'menu';
  J.partie = null;
  J.minuteries = [];
  J.etiq.visibles = false;
  J.etiq.ennemi = false;
  J.elan = J.recul = 0;
  J.x = J.cible = 0;
  $('fondu').classList.remove('actif');
  scene.retirerPortes();
  scene.cacherEnnemi();
  scene.definirTroupe(18, true);
  audio.enJeu(false);
  majInfoCode();
  montrer('menu');
}

function pause(oui) {
  if (oui && ['course', 'combat', 'attente'].includes(J.mode)) {
    J.avantPause = J.mode;
    J.mode = 'pause';
    audio.pause(true);
    montrer('pause');
  } else if (!oui && J.mode === 'pause') {
    J.mode = J.avantPause;
    audio.pause(false);
    montrer(null);
    dernier = performance.now();
  }
}

// ============================================================ boucle

let dernier = performance.now();
function boucle(t) {
  const dt = Math.min(0.05, Math.max(0, (t - dernier) / 1000));
  dernier = t;
  let pas = dt;
  if (J.mode === 'pause') pas = 0;
  else {
    for (let i = J.minuteries.length - 1; i >= 0; i--) {
      const m = J.minuteries[i];
      m.t -= dt;
      if (m.t <= 0) { J.minuteries.splice(i, 1); m.fn(); }
    }
    if (J.mode === 'menu') J.d += 4 * dt;
    else if (J.mode === 'course') {
      J.d += VITESSES[cfg.vitesse] * J.facteur * dt;
      J.x += (J.cible - J.x) * Math.min(1, dt * 16);
      if (!J.passe && J.d >= J.dPortes) franchirPortes();
      if (J.passe && J.d >= J.dEnnemi - CONTACT) debuterCombat();
    } else if (J.mode === 'combat') animerCombat(dt);
  }
  scene.rendu(pas, { d: J.d, x: J.x, elan: J.elan, recul: J.recul });
  majEtiquettes();
  requestAnimationFrame(boucle);
}

// ============================================================ commandes

const app = $('app');
let geste = null;
app.addEventListener('pointerdown', (e) => {
  audio.reveiller();
  if (J.mode !== 'course' && J.mode !== 'combat') return;
  if (e.target.closest('button')) return;
  geste = { id: e.pointerId, x0: e.clientX, cible0: J.cible, bouge: false };
});
app.addEventListener('pointermove', (e) => {
  if (!geste || e.pointerId !== geste.id) return;
  const dx = e.clientX - geste.x0;
  if (Math.abs(dx) > 8) geste.bouge = true;
  if (geste.bouge) {
    const L = document.documentElement.clientWidth;
    // Un glissement d'environ 60 % de la largeur de l'écran traverse toute la route.
    const echelle = (LIMITE_X * 2) / (Math.min(L, 700) * 0.6);
    J.cible = Math.max(-LIMITE_X, Math.min(LIMITE_X, geste.cible0 + dx * echelle));
  }
});
function finGeste(e) {
  if (!geste || e.pointerId !== geste.id) return;
  if (!geste.bouge && e.type === 'pointerup') {
    // Simple toucher : on se décale d'une porte, à gauche ou à droite.
    decaler(e.clientX < document.documentElement.clientWidth / 2 ? -1 : 1);
  }
  geste = null;
}
app.addEventListener('pointerup', finGeste);
app.addEventListener('pointercancel', finGeste);

function decaler(sens) {
  if (J.mode !== 'course' && J.mode !== 'combat') return;
  const k = J.partie ? J.partie.serie.portes.length : 3;
  const cs = centres(k);
  // On vise le centre de la porte voisine.
  J.cible = cs[Math.max(0, Math.min(k - 1, indexPorte(J.cible, k) + sens))];
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  const t = e.key;
  if (t === 'ArrowLeft' || t === 'q' || t === 'a') { decaler(-1); e.preventDefault(); }
  else if (t === 'ArrowRight' || t === 'd') { decaler(1); e.preventDefault(); }
  else if (t === 'Escape' || t === 'p') pause(J.mode !== 'pause');
  else if ((t === ' ' || t === 'Enter') && J.mode === 'menu' && !$('menu').hidden && !e.target.closest('button')) { demarrer(); e.preventDefault(); }
});

window.addEventListener('resize', () => {
  scene.redimensionner();
  if (J.partie && J.etiq.visibles && !J.passe) preparerEtiquettes(J.partie.serie);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
document.addEventListener('contextmenu', (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });

$('btnJouer').onclick = () => { audio.clic(); demarrer(); };
$('btnRejouer').onclick = () => { audio.clic(); demarrer(); };
$('btnMenu').onclick = retourMenu;
$('btnPause').onclick = () => pause(true);
$('btnReprendre').onclick = () => pause(false);
$('btnQuitter').onclick = () => { audio.pause(false); retourMenu(); };
for (const id of ['btnSon', 'btnSon2']) $(id).onclick = basculerSon;
for (const id of ['btnMusique', 'btnMusique2']) $(id).onclick = basculerMusique;

// ============================================================ code et réglages

function majInfoCode() {
  $('infoCode').textContent = messageCode || `Code des réglages : ${encoder(cfg)}`;
}
$('btnCode').onclick = () => {
  $('formCode').hidden = !$('formCode').hidden;
  if (!$('formCode').hidden) $('champCode').focus();
};
$('formCode').onsubmit = (e) => {
  e.preventDefault();
  const c = decoder($('champCode').value);
  if (c) {
    cfg = c; sauver(cfg);
    messageCode = 'Réglages de la classe chargés ✔';
    $('formCode').hidden = true;
    $('champCode').value = '';
    $('champCode').blur();
  } else messageCode = 'Ce code n\'est pas valable. Vérifie les lettres.';
  majInfoCode();
};

const OPS_TEXTE = [['add', 'Addition', '+150'], ['sub', 'Soustraction', '−20'], ['mul', 'Multiplication', '×3'], ['div', 'Division', '÷2']];
const MODES_TEXTE = [
  ['grandeur', 'Ordres de grandeur', '×10 · ×100 · ÷10'], ['decimaux', 'Nombres décimaux', '×0,5 · ×1,5 · ×0,1'],
  ['fractions', 'Fractions', 'la moitié · ×3/4 · +1/4'], ['pourcent', 'Pourcentages', '+10 % · −25 % · +50 %'],
];

function construireReglages() {
  const f = $('formReglages');
  const cases = (type, nom, liste, classe = '') => `<div class="cases ${classe}">${liste.map(([v, texte, ex, coche]) =>
    `<label class="case"><input type="${type}" name="${nom}" value="${v}" ${coche ? 'checked' : ''}><span>${texte}${ex ? `<small>${ex}</small>` : ''}</span></label>`).join('')}</div>`;
  const options = (liste, val) => liste.map((v) => `<option value="${v}" ${v === val ? 'selected' : ''}>${fmt(v)}</option>`).join('');
  f.innerHTML = `
    <div class="groupe"><h3>Opérations des portes</h3>
      ${cases('checkbox', 'ops', OPS_TEXTE.map(([k, t, ex]) => [k, t, ex, cfg.ops[k]]))}</div>
    <div class="groupe"><h3>Compétences supplémentaires</h3>
      ${cases('checkbox', 'modes', MODES_TEXTE.map(([k, t, ex]) => [k, t, ex, cfg.modes[k]]))}
      <p class="note">« Ordres de grandeur » autorise des troupes jusqu'à 1 000 000. Les portes ne sont proposées que si le résultat est un nombre entier.</p></div>
    <div class="groupe"><h3>Taille des nombres</h3>
      <label class="champ">Effectif de départ <select name="depart">${options(DEPARTS, cfg.depart)}</select></label>
      <label class="champ">Additions et soustractions de
        <select name="addMin">${options(SOMMES, cfg.addMin)}</select> à
        <select name="addMax">${options(SOMMES, cfg.addMax)}</select></label>
      <h3 style="margin-top:12px">Tables (multiplications et divisions)</h3>
      ${cases('checkbox', 'tables', TABLES.map((t) => [t, '×' + t, '', cfg.tables.includes(t)]), 'tables')}</div>
    <div class="groupe"><h3>Course</h3>
      <div class="champ">Portes</div>
      ${cases('radio', 'portes', [[0, '2 puis 3', 'progressif', cfg.portes === 0], [2, '2 portes', '', cfg.portes === 2], [3, '3 portes', '', cfg.portes === 3]])}
      <div class="champ">Vitesse</div>
      ${cases('radio', 'vitesse', [[0, 'Lente', '', cfg.vitesse === 0], [1, 'Normale', '', cfg.vitesse === 1], [2, 'Rapide', '', cfg.vitesse === 2]])}
      <label class="champ">Séries de portes avant le château <select name="series">${options(SERIES, cfg.series)}</select></label>
      <p class="note">La course accélère peu à peu et les ennemis passent de 60 % à 85 % de l'effectif idéal.</p></div>`;
  majPartage();
}

const lireReglages = () => normaliser(lireReglagesBruts());

function majPartage() {
  const code = encoder(cfg);
  $('codePartage').textContent = code;
  $('lienPartage').value = `${location.origin}${location.pathname}?code=${code}`;
}

$('formReglages').addEventListener('change', () => {
  const avant = JSON.stringify(lireReglagesBruts());
  cfg = lireReglages();
  sauver(cfg);
  // Si la saisie a dû être corrigée (aucune opération, plage inversée…), on réaffiche.
  if (JSON.stringify(cfg) !== avant) construireReglages();
  else majPartage();
});
function lireReglagesBruts() {
  const f = $('formReglages');
  const coches = (nom) => [...f.querySelectorAll(`input[name="${nom}"]:checked`)].map((i) => i.value);
  const nombre = (nom) => Number(f.querySelector(`[name="${nom}"]`).value);
  const c = copie(DEFAUT);
  for (const k of Object.keys(c.ops)) c.ops[k] = coches('ops').includes(k);
  for (const k of Object.keys(c.modes)) c.modes[k] = coches('modes').includes(k);
  c.tables = coches('tables').map(Number);
  c.depart = nombre('depart'); c.addMin = nombre('addMin'); c.addMax = nombre('addMax'); c.series = nombre('series');
  c.portes = Number(coches('portes')[0] || 0);
  c.vitesse = Number(coches('vitesse')[0] ?? 1);
  return c;
}

$('btnReglages').onclick = () => { construireReglages(); montrer('reglages'); $('reglages').scrollTop = 0; };
$('btnRetour').onclick = () => { messageCode = ''; majInfoCode(); montrer('menu'); };
$('btnDefaut').onclick = () => { cfg = copie(DEFAUT); sauver(cfg); construireReglages(); };
$('btnCopier').onclick = async () => {
  const champ = $('lienPartage');
  try {
    await navigator.clipboard.writeText(champ.value);
  } catch {
    champ.select();
    try { document.execCommand('copy'); } catch { /* copie manuelle */ }
  }
  $('btnCopier').textContent = 'Lien copié ✔';
  setTimeout(() => { $('btnCopier').textContent = 'Copier le lien'; }, 1800);
};

// ============================================================ démarrage

majBoutonsSon();
retourMenu();
requestAnimationFrame(boucle);

// Petit accès pour les tests automatiques (aucune donnée n'est envoyée nulle part).
window.__troupe = { J, cfg: () => cfg };
