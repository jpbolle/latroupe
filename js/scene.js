// Rendu 3D avec Three.js : route, décor qui défile, troupe, portes, ennemis,
// château et particules. Tout est fabriqué par le code (aucune image, aucun
// modèle externe). Les soldats sont affichés par « instances » : un seul appel
// de dessin pour toute la troupe, même avec des centaines de soldats.

import * as THREE from '../lib/three.module.min.js';

export const DEMI_ROUTE = 3.6;

/** Position latérale du centre de chaque porte. */
export function centres(k) {
  return k === 2 ? [-1.8, 1.8] : [-2.4, 0, 2.4];
}
/** Dans quelle porte passe un héros situé en x ? */
export function indexPorte(x, k) {
  if (k === 2) return x < 0 ? 0 : 1;
  return x < -1.2 ? 0 : x > 1.2 ? 2 : 1;
}

/** Nombre de soldats réellement dessinés pour un effectif n. */
export function visibles(n) {
  if (n <= 120) return n;
  return Math.min(280, Math.round(120 + 5 * Math.sqrt(n - 120)));
}

const BOUCLE = 190; // longueur après laquelle le décor se répète
const ARRIERE = 16; // distance derrière le héros où un objet est recyclé
const MAX = 300; // instances maximum par troupe
export const COULEURS_PORTES = [0x12b5a5, 0x8e5cf0, 0xff5fa2];

// ------------------------------------------------------------ outils géométrie

const M = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(sx, sy, sz));

/** Fusionne des pièces [géométrie, couleur, matrice] en un seul maillage coloré. */
function fusion(pieces) {
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const [g0, couleur, m] of pieces) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    if (m) g.applyMatrix4(m);
    c.set(couleur);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]);
      nor.push(n[i], n[i + 1], n[i + 2]);
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

function geoSoldat(corps, accent, casque) {
  return fusion([
    [new THREE.CylinderGeometry(0.16, 0.21, 0.5, 6), corps, M(0, 0.28, 0)],
    [new THREE.SphereGeometry(0.15, 6, 4), 0xffd9b0, M(0, 0.66, 0)],
    [new THREE.SphereGeometry(0.175, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), casque, M(0, 0.68, 0)],
    [new THREE.ConeGeometry(0.06, 0.2, 4), accent, M(0, 0.94, 0)],
    [new THREE.BoxGeometry(0.06, 0.3, 0.26), accent, M(0.23, 0.34, 0)],
  ]);
}

function texture(l, h, dessin, repX = 1, repY = 1) {
  const cv = document.createElement('canvas');
  cv.width = l; cv.height = h;
  dessin(cv.getContext('2d'), l, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repX, repY);
  return t;
}

// Petit générateur pseudo-aléatoire fixe, pour un décor identique à chaque fois.
function alea(g) {
  let a = g;
  return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
}

// ============================================================ la scène

export function creerScene(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(dpr, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const BRUME = 0xdff3ff;
  scene.fog = new THREE.Fog(BRUME, 55, 135);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 220);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9bbf7a, 2.3));
  const soleil = new THREE.DirectionalLight(0xfff2d6, 1.9);
  soleil.position.set(-6, 12, 8);
  scene.add(soleil);

  const matCouleurs = new THREE.MeshLambertMaterial({ vertexColors: true });
  const dummy = new THREE.Object3D();
  const rnd = alea(2024);

  // ---------------------------------------------------------- sol et route
  const sol = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshLambertMaterial({
      map: texture(8, 64, (g, l, h) => {
        g.fillStyle = '#7ccb5f'; g.fillRect(0, 0, l, h);
        g.fillStyle = '#72c257'; g.fillRect(0, 0, l, h / 2);
      }, 1, 320 / 16),
    }));
  sol.rotation.x = -Math.PI / 2;
  scene.add(sol);

  const LONG_ROUTE = 288, MOTIF = 8;
  const route = new THREE.Mesh(
    new THREE.PlaneGeometry(DEMI_ROUTE * 2 + 0.8, LONG_ROUTE),
    new THREE.MeshLambertMaterial({
      map: texture(128, 128, (g, l, h) => {
        g.fillStyle = '#e9cf9a'; g.fillRect(0, 0, l, h);
        const r = alea(7);
        for (let i = 0; i < 46; i++) {
          g.fillStyle = r() < 0.5 ? '#dcc086' : '#f2dcae';
          g.beginPath(); g.arc(8 + r() * (l - 16), r() * h, 1.5 + r() * 3, 0, 7); g.fill();
        }
        g.fillStyle = '#b89460'; g.fillRect(0, 0, 6, h); g.fillRect(l - 6, 0, 6, h);
        g.fillStyle = '#fff6dc';
        for (const y of [0, h / 2]) { g.fillRect(1, y + 6, 4, h / 2 - 14); g.fillRect(l - 5, y + 6, 4, h / 2 - 14); }
      }, 1, LONG_ROUTE / MOTIF),
    }));
  route.rotation.x = -Math.PI / 2;
  route.position.y = 0.02;
  scene.add(route);

  // ---------------------------------------------------------- décor recyclé
  const semis = [];
  function semer(geo, mat, nb, placer, couleurs) {
    const mesh = new THREE.InstancedMesh(geo, mat, nb);
    mesh.frustumCulled = false;
    const items = [];
    const c = new THREE.Color();
    for (let i = 0; i < nb; i++) {
      const it = placer(i);
      it.k = NaN;
      items.push(it);
      if (couleurs) mesh.setColorAt(i, c.set(couleurs[Math.floor(rnd() * couleurs.length)]));
    }
    scene.add(mesh);
    semis.push({ mesh, items });
  }
  function majSemis(d) {
    for (const { mesh, items } of semis) {
      let change = false;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const k = Math.ceil((d * (it.para || 1) - ARRIERE - it.off) / BOUCLE);
        if (k === it.k && !it.para) continue;
        it.k = k;
        dummy.position.set(it.x, it.y || 0, -(it.off + k * BOUCLE) + (it.para ? d * (it.para - 1) : 0));
        dummy.rotation.set(0, it.ry || 0, 0);
        dummy.scale.set(it.s, it.sy || it.s, it.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        change = true;
      }
      if (change) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  const cote = () => (rnd() < 0.5 ? -1 : 1);

  // Sapins
  semer(fusion([
    [new THREE.CylinderGeometry(0.18, 0.24, 0.9, 5), 0x8a5a33, M(0, 0.45, 0)],
    [new THREE.ConeGeometry(1.05, 1.7, 6), 0x2f9e58, M(0, 1.6, 0)],
    [new THREE.ConeGeometry(0.8, 1.4, 6), 0x38b566, M(0, 2.5, 0)],
    [new THREE.ConeGeometry(0.5, 1.1, 6), 0x46c877, M(0, 3.3, 0)],
  ]), matCouleurs, 64, () => ({ x: cote() * (6.5 + rnd() * 26), off: rnd() * BOUCLE, s: 0.8 + rnd() * 0.9, ry: rnd() * 6 }));
  // Arbres ronds
  semer(fusion([
    [new THREE.CylinderGeometry(0.2, 0.28, 1.2, 5), 0x8a5a33, M(0, 0.6, 0)],
    [new THREE.IcosahedronGeometry(1.1, 0), 0x5fbf4a, M(0, 2, 0)],
    [new THREE.IcosahedronGeometry(0.75, 0), 0x73cf5a, M(0.5, 2.7, 0.2)],
  ]), matCouleurs, 30, () => ({ x: cote() * (5.8 + rnd() * 22), off: rnd() * BOUCLE, s: 0.8 + rnd() * 0.7, ry: rnd() * 6 }));
  // Fleurs et cailloux au bord du chemin
  semer(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshLambertMaterial(), 130,
    () => ({ x: cote() * (4.3 + rnd() * 9), off: rnd() * BOUCLE, s: 0.6 + rnd() * 0.9, y: 0.1 }),
    [0xffffff, 0xffe45c, 0xff8fb8, 0xffffff, 0xb9a48a]);
  // Rochers
  semer(new THREE.DodecahedronGeometry(0.7, 0), new THREE.MeshLambertMaterial({ color: 0xa9a59c }), 16,
    () => ({ x: cote() * (5.2 + rnd() * 16), off: rnd() * BOUCLE, s: 0.5 + rnd() * 0.9, sy: 0.4 + rnd() * 0.4, y: 0.15, ry: rnd() * 6 }));
  // Maisons du village
  semer(fusion([
    [new THREE.BoxGeometry(2.2, 1.7, 2.2), 0xfff1d6, M(0, 0.85, 0)],
    [new THREE.ConeGeometry(2, 1.5, 4), 0xd9623b, M(0, 2.45, 0, 1, 1, 1, Math.PI / 4)],
    [new THREE.BoxGeometry(0.5, 0.9, 0.1), 0x7a4a2a, M(0, 0.45, 1.12)],
  ]), matCouleurs, 9, () => ({ x: cote() * (9 + rnd() * 14), off: rnd() * BOUCLE, s: 0.9 + rnd() * 0.5, ry: rnd() * 6 }));
  // Fanions le long de la route (donnent la sensation de vitesse)
  semer(fusion([
    [new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), 0x8a5a33, M(0, 1.2, 0)],
    [new THREE.BoxGeometry(0.04, 0.5, 0.8), 0xffc93c, M(0, 2.1, -0.42)],
  ]), matCouleurs, 20, (i) => ({ x: (i % 2 ? 1 : -1) * (DEMI_ROUTE + 0.9), off: Math.floor(i / 2) * (BOUCLE / 10), s: 1 }));
  // Collines lointaines
  semer(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5fb75a }), 12,
    () => ({ x: cote() * (38 + rnd() * 30), off: rnd() * BOUCLE, s: 12 + rnd() * 12, sy: 4 + rnd() * 6 }));
  // Nuages (défilent plus lentement : effet de profondeur)
  semer(fusion([
    [new THREE.IcosahedronGeometry(2.2, 1), 0xffffff, M(0, 0, 0, 1.4, 0.7, 1)],
    [new THREE.IcosahedronGeometry(1.7, 1), 0xffffff, M(2.4, -0.2, 0.3, 1.2, 0.7, 1)],
    [new THREE.IcosahedronGeometry(1.5, 1), 0xffffff, M(-2.3, -0.3, -0.2, 1.2, 0.7, 1)],
  ]), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92 }), 9,
  () => ({ x: (rnd() - 0.5) * 150, off: rnd() * BOUCLE, s: 1.4 + rnd() * 1.6, y: 30 + rnd() * 14, para: 0.25 }));

  // ---------------------------------------------------------- le héros
  const heros = new THREE.Group();
  heros.add(new THREE.Mesh(fusion([
    [new THREE.CylinderGeometry(0.2, 0.27, 0.62, 8), 0x1f56d6, M(0, 0.35, 0)],
    [new THREE.SphereGeometry(0.2, 8, 6), 0xffd9b0, M(0, 0.84, 0)],
    [new THREE.SphereGeometry(0.23, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xffc93c, M(0, 0.87, 0)],
    [new THREE.ConeGeometry(0.08, 0.3, 5), 0xff5f5f, M(0, 1.2, 0)],
    [new THREE.BoxGeometry(0.5, 0.62, 0.06), 0xd83a3a, M(0, 0.42, 0.24)], // cape
    [new THREE.BoxGeometry(0.08, 0.4, 0.34), 0xffc93c, M(0.3, 0.4, 0)], // bouclier
    [new THREE.CylinderGeometry(0.035, 0.035, 2.1, 5), 0x8a5a33, M(-0.32, 1.05, 0)], // hampe
  ]), matCouleurs));
  const drapeau = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.5, 4, 1),
    new THREE.MeshLambertMaterial({ color: 0x2f6fed, side: THREE.DoubleSide }));
  drapeau.position.set(-0.32, 1.82, 0.45);
  drapeau.rotation.y = Math.PI / 2;
  heros.add(drapeau);
  heros.scale.setScalar(1.55);
  scene.add(heros);
  const drapeauBase = drapeau.geometry.attributes.position.array.slice();

  // ---------------------------------------------------------- les troupes
  const FX = new Float32Array(MAX), FZ = new Float32Array(MAX), PH = new Float32Array(MAX);
  for (let i = 0; i < MAX; i++) {
    const r = Math.sqrt(i + 1), a = (i + 1) * 2.39996;
    FX[i] = r * Math.cos(a); FZ[i] = r * Math.sin(a); PH[i] = (i * 1.7) % 6.283;
  }
  function creerTroupe(geo) {
    const mesh = new THREE.InstancedMesh(geo, matCouleurs, MAX);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }
  const allies = creerTroupe(geoSoldat(0x2f6fed, 0xffc93c, 0xc3ced9));
  const ennemis = creerTroupe(geoSoldat(0xe2542b, 0x3a2a2a, 0x55505a));
  const echelles = new Float32Array(MAX); // apparition progressive des alliés
  let nbAllies = 0, xLent = 0;

  function ecrire(arr, i, x, y, z, s) {
    const o = i * 16;
    arr[o] = s; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0;
    arr[o + 4] = 0; arr[o + 5] = s; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = s; arr[o + 11] = 0;
    arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
  }

  function definirTroupe(n, immediat) {
    const nb = Math.max(0, visibles(n) - 1); // le héros compte pour un
    for (let i = nbAllies; i < nb; i++) echelles[i] = immediat ? 1 : -0.02 * (i - nbAllies);
    nbAllies = nb;
    allies.count = nb;
  }

  // ---------------------------------------------------------- ennemis / château
  const etatEnnemi = { nb: 0, d: 0, fuite: -1, chateau: false, visible: false };
  const chateau = new THREE.Group();
  {
    const pierre = 0xd9d2c5, toit = 0xd9623b;
    const pieces = [
      [new THREE.BoxGeometry(13, 4.6, 1.6), pierre, M(0, 2.3, 0)],
      [new THREE.BoxGeometry(2.6, 3.2, 0.3), 0x6b4226, M(0, 1.6, 0.85)],
      [new THREE.BoxGeometry(3.4, 5.6, 2.2), 0xcfc7b8, M(0, 2.8, -0.2)],
    ];
    for (const x of [-6.5, 6.5]) {
      pieces.push([new THREE.CylinderGeometry(1.6, 1.8, 7.5, 10), 0xcfc7b8, M(x, 3.75, 0)]);
      pieces.push([new THREE.ConeGeometry(2.1, 2.6, 10), toit, M(x, 8.8, 0)]);
    }
    for (let i = -5; i <= 5; i++) if (i % 2) pieces.push([new THREE.BoxGeometry(0.7, 0.7, 1.6), pierre, M(i * 0.95, 4.95, 0)]);
    chateau.add(new THREE.Mesh(fusion(pieces), matCouleurs));
    chateau.visible = false;
    scene.add(chateau);
  }
  const banniere = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.06), new THREE.MeshLambertMaterial({ color: 0xe2542b }));
  banniere.position.set(0.8, 7, -0.2);
  const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), new THREE.MeshLambertMaterial({ color: 0x8a5a33 }));
  mat.position.set(0, 6.6, -0.2);
  chateau.add(banniere, mat);

  function poserEnnemi(n, d, estChateau) {
    etatEnnemi.nb = Math.min(MAX, visibles(n));
    etatEnnemi.d = d;
    etatEnnemi.fuite = -1;
    etatEnnemi.chateau = estChateau;
    etatEnnemi.visible = true;
    ennemis.count = etatEnnemi.nb;
    chateau.visible = estChateau;
    chateau.position.set(0, 0, -(d + 7.5));
    banniere.material.color.set(0xe2542b);
  }
  function ennemiVaincu() {
    etatEnnemi.fuite = 0;
    if (etatEnnemi.chateau) banniere.material.color.set(0x2f6fed);
  }

  // ---------------------------------------------------------- portes
  const portes = new THREE.Group();
  const geoPanneau = new THREE.PlaneGeometry(1, 2.5);
  const geoPoutre = new THREE.BoxGeometry(1, 0.4, 0.4);
  const geoPoteau = new THREE.CylinderGeometry(0.16, 0.2, 3.2, 8);
  const matPoteau = new THREE.MeshLambertMaterial({ color: 0xf4efe4 });
  const panneaux = [], poutres = [], poteaux = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(geoPanneau, new THREE.MeshBasicMaterial({
      color: COULEURS_PORTES[i], transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false,
    }));
    p.position.y = 1.3;
    const b = new THREE.Mesh(geoPoutre, new THREE.MeshLambertMaterial({ color: COULEURS_PORTES[i] }));
    b.position.y = 2.85;
    panneaux.push(p); poutres.push(b); portes.add(p, b);
  }
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(geoPoteau, matPoteau);
    p.position.y = 1.6;
    poteaux.push(p); portes.add(p);
  }
  portes.visible = false;
  scene.add(portes);
  const etatPortes = { k: 0, d: 0, h: 0, choisie: -1, t: 0 };
  const couleursPour = (k) => (k === 2 ? [COULEURS_PORTES[0], COULEURS_PORTES[2]] : COULEURS_PORTES);

  function poserPortes(k, d) {
    const cs = centres(k), larg = (DEMI_ROUTE * 2) / k, cols = couleursPour(k);
    for (let i = 0; i < 3; i++) {
      const vis = i < k;
      panneaux[i].visible = poutres[i].visible = vis;
      if (!vis) continue;
      panneaux[i].position.x = poutres[i].position.x = cs[i];
      panneaux[i].scale.x = larg - 0.3;
      poutres[i].scale.x = larg;
      panneaux[i].material.color.set(cols[i]);
      panneaux[i].material.opacity = 0.42;
      poutres[i].material.color.set(cols[i]);
    }
    for (let i = 0; i < 4; i++) {
      poteaux[i].visible = i <= k;
      poteaux[i].position.x = -DEMI_ROUTE + i * larg;
    }
    Object.assign(etatPortes, { k, d, h: 0, choisie: -1, t: 0 });
    portes.position.set(0, 0, -d);
    portes.scale.y = 0.001;
    portes.visible = true;
  }
  function choisirPorte(i) {
    etatPortes.choisie = i;
    etatPortes.t = 0;
  }
  function retirerPortes() {
    portes.visible = false;
    etatPortes.k = 0;
  }

  // ---------------------------------------------------------- particules
  const NP = 280;
  const pPos = new Float32Array(NP * 3).fill(-999), pCol = new Float32Array(NP * 3);
  const pVel = new Float32Array(NP * 3), pVie = new Float32Array(NP), pGrav = new Float32Array(NP);
  const geoP = new THREE.BufferGeometry();
  geoP.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  geoP.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const points = new THREE.Points(geoP, new THREE.PointsMaterial({
    size: 0.7, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true,
    map: texture(32, 32, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill(); }),
    alphaTest: 0.3,
  }));
  points.frustumCulled = false;
  scene.add(points);
  let pSuiv = 0;
  const cTmp = new THREE.Color();
  function eclat(x, y, z, nb, couleurs, force = 5, grav = 9, etalement = 1) {
    for (let j = 0; j < nb; j++) {
      const i = pSuiv; pSuiv = (pSuiv + 1) % NP;
      const a = Math.random() * 6.283, v = force * (0.4 + Math.random() * 0.6);
      pPos[i * 3] = x + (Math.random() - 0.5) * etalement * 2;
      pPos[i * 3 + 1] = y + Math.random() * 0.6;
      pPos[i * 3 + 2] = z + (Math.random() - 0.5) * etalement;
      pVel[i * 3] = Math.cos(a) * v * 0.6;
      pVel[i * 3 + 1] = v * (0.5 + Math.random() * 0.7);
      pVel[i * 3 + 2] = Math.sin(a) * v * 0.6;
      pVie[i] = 0.7 + Math.random() * 0.8;
      pGrav[i] = grav;
      cTmp.set(couleurs[Math.floor(Math.random() * couleurs.length)]);
      pCol[i * 3] = cTmp.r; pCol[i * 3 + 1] = cTmp.g; pCol[i * 3 + 2] = cTmp.b;
    }
    geoP.attributes.color.needsUpdate = true;
  }
  const CONFETTIS = [0xffc93c, 0x2f6fed, 0xff5fa2, 0x12b5a5, 0xffffff, 0x8e5cf0];
  const POUSSIERE = [0xffffff, 0xf2e3c2, 0xe6d3a8];

  // ---------------------------------------------------------- caméra / taille
  let secousse = 0;
  function redimensionner() {
    const l = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(l, h, false);
    camera.aspect = l / h;
    // En portrait, on élargit le champ vertical pour garder toute la route visible.
    const champH = (44 * Math.PI) / 180;
    const champV = (2 * Math.atan(Math.tan(champH / 2) / camera.aspect) * 180) / Math.PI;
    camera.fov = Math.min(76, Math.max(50, champV));
    camera.updateProjectionMatrix();
  }
  redimensionner();

  const v3 = new THREE.Vector3();
  /** Projette un point du monde sur l'écran (pixels CSS). */
  function ecran(x, y, z) {
    v3.set(x, y, z).project(camera);
    const l = canvas.clientWidth, h = canvas.clientHeight;
    return { x: ((v3.x + 1) / 2) * l, y: ((1 - v3.y) / 2) * h, devant: v3.z < 1 };
  }

  // ---------------------------------------------------------- image par image
  let temps = 0;
  /**
   * e : { d (distance parcourue), x (position latérale), elan (0→1, charge
   *       pendant un combat), recul (0→1, rebond après une défaite) }
   */
  function rendu(dt, e) {
    temps += dt;
    const d = e.d, zH = -d + (e.recul || 0) * 2.2 - (e.elan || 0) * 1.2;
    const x = e.x;
    xLent += (x - xLent) * Math.min(1, dt * 5);

    // Sol, route et décor suivent le héros (par pas entiers : le motif ne glisse pas).
    sol.position.set(0, 0, -Math.round(d / 16) * 16 - 60);
    route.position.z = -Math.round(d / MOTIF) * MOTIF - LONG_ROUTE / 2 + 30;
    majSemis(d);

    // Héros
    heros.position.set(x, Math.abs(Math.sin(temps * 9)) * 0.14, zH);
    heros.rotation.z = (xLent - x) * 0.12;
    const dp = drapeau.geometry.attributes.position;
    for (let i = 0; i < dp.count; i++) {
      const bx = drapeauBase[i * 3];
      dp.array[i * 3 + 2] = Math.sin(temps * 8 + bx * 5) * 0.09 * (bx + 0.43);
    }
    dp.needsUpdate = true;

    // Alliés : disque en « tournesol » derrière le héros
    if (nbAllies) {
      const s = Math.min(1, Math.max(0.5, Math.sqrt(60 / nbAllies)));
      const c = 0.43 * s;
      const zc = zH + c * Math.sqrt(nbAllies) * 1.25 * 0.8 + 0.5;
      const arr = allies.instanceMatrix.array;
      for (let i = 0; i < nbAllies; i++) {
        if (echelles[i] < 1) echelles[i] = Math.min(1, echelles[i] + dt * 5);
        const pz = zc + FZ[i] * c * 1.25;
        const k = Math.min(1, Math.max(0, (pz - zH) / 7));
        const px = x * (1 - k) + xLent * k + FX[i] * c * 0.95;
        const py = Math.abs(Math.sin(temps * 9 + PH[i])) * 0.13 * s;
        ecrire(arr, i, px, py, pz, s * Math.max(0, echelles[i]));
      }
      allies.instanceMatrix.needsUpdate = true;
    }

    // Ennemis
    if (etatEnnemi.visible) {
      const nb = etatEnnemi.nb;
      const s = Math.min(1, Math.max(0.5, Math.sqrt(60 / nb)));
      const c = 0.43 * s;
      let p = 0;
      if (etatEnnemi.fuite >= 0) {
        etatEnnemi.fuite += dt * 1.6;
        p = Math.min(1, etatEnnemi.fuite);
        if (p >= 1) { etatEnnemi.visible = false; ennemis.count = 0; }
      }
      const zE = -etatEnnemi.d - c * Math.sqrt(nb) * 0.8;
      const arr = ennemis.instanceMatrix.array;
      for (let i = 0; i < nb; i++) {
        let px = FX[i] * c * 1.25;
        if (px > DEMI_ROUTE - 0.2) px = DEMI_ROUTE - 0.2 - (px - DEMI_ROUTE) * 0.2;
        if (px < -DEMI_ROUTE + 0.2) px = -DEMI_ROUTE + 0.2 - (px + DEMI_ROUTE) * 0.2;
        const dir = FX[i] >= 0 ? 1 : -1;
        const py = Math.abs(Math.sin(temps * 7 + PH[i])) * 0.1 * s + Math.sin(p * Math.PI) * (2 + PH[i] * 0.3);
        ecrire(arr, i, px + dir * p * (3 + PH[i]), py, zE + FZ[i] * c * 0.8 - p * 2, s * (1 - p * 0.85));
      }
      ennemis.instanceMatrix.needsUpdate = true;
    }
    if (chateau.visible) banniere.rotation.y = Math.sin(temps * 3) * 0.3;

    // Portes : elles se dressent, puis s'enfoncent une fois franchies
    if (portes.visible) {
      const st = etatPortes;
      if (st.choisie < 0) {
        st.h = Math.min(1, st.h + dt * 2.2);
        const r = 1 - st.h;
        portes.scale.y = Math.max(0.001, 1 - r * r * r + Math.sin(st.h * Math.PI) * 0.08);
      } else {
        st.t += dt;
        for (let i = 0; i < st.k; i++) {
          panneaux[i].material.opacity = i === st.choisie ? 0.42 + 0.5 * Math.max(0, 1 - st.t * 3) : 0.2;
        }
        if (st.t > 0.25) {
          portes.scale.y = Math.max(0.001, 1 - (st.t - 0.25) * 2.5);
          if (portes.scale.y <= 0.002) portes.visible = false;
        }
      }
    }

    // Particules
    let vivantes = false;
    for (let i = 0; i < NP; i++) {
      if (pVie[i] <= 0) continue;
      pVie[i] -= dt;
      if (pVie[i] <= 0) { pPos[i * 3 + 1] = -999; continue; }
      vivantes = true;
      pVel[i * 3 + 1] -= pGrav[i] * dt;
      pPos[i * 3] += pVel[i * 3] * dt;
      pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
      pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    }
    if (vivantes || temps < 1) geoP.attributes.position.needsUpdate = true;

    // Caméra en plongée, derrière et au-dessus du héros
    secousse = Math.max(0, secousse - dt * 2.5);
    const sx = (Math.random() - 0.5) * secousse * 0.5, sy = (Math.random() - 0.5) * secousse * 0.5;
    camera.position.set(x * 0.5 + sx, 9.4 + sy, -d + 11);
    camera.lookAt(x * 0.3, 1.4, -d - 11);
    renderer.render(scene, camera);
  }

  return {
    rendu, redimensionner, ecran,
    definirTroupe, poserEnnemi, ennemiVaincu,
    poserPortes, choisirPorte, retirerPortes,
    cacherEnnemi() { etatEnnemi.visible = false; ennemis.count = 0; chateau.visible = false; },
    effetPorte(x, d, couleur) { eclat(x, 1.2, -d, 22, [couleur, 0xffffff, 0xffc93c], 4.5, 9, 0.8); },
    effetCombat(d) { eclat(0, 0.8, -d, 70, POUSSIERE, 5, 5, 2.4); eclat(0, 1.5, -d, 26, [0xffc93c, 0xffffff], 7, 10, 1.5); secousse = 1; },
    effetDefaite(x, d) { eclat(x, 0.8, -d, 40, POUSSIERE, 4, 5, 1.5); secousse = 0.8; },
    effetVictoire(d) { eclat(0, 5, -d - 4, 150, CONFETTIS, 9, 6, 5); },
  };
}
