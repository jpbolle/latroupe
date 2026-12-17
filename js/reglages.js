// Réglages du professeur : valeurs par défaut, mémorisation sur l'appareil,
// et code de partage (9 lettres/chiffres) à donner aux élèves.

export const DEPARTS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
export const SOMMES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
export const TABLES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const SERIES = [6, 8, 10, 12, 15, 20];
const OPS = ['add', 'sub', 'mul', 'div'];
const MODES = ['grandeur', 'decimaux', 'fractions', 'pourcent'];
const CLE = 'la-troupe.reglages.v1';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans I, O, 0, 1 (faciles à confondre)

export const DEFAUT = Object.freeze({
  ops: { add: true, sub: true, mul: true, div: true },
  modes: { grandeur: false, decimaux: false, fractions: false, pourcent: false },
  depart: 20,
  tables: [2, 3, 4, 5, 10],
  addMin: 5,
  addMax: 200,
  portes: 0, // 0 = progressif (2 puis 3), 2 ou 3
  vitesse: 1, // 0 lente, 1 normale, 2 rapide
  series: 12,
});

export function copie(cfg) {
  return JSON.parse(JSON.stringify(cfg));
}

/** Remet n'importe quel objet dans un état valide. */
export function normaliser(c) {
  const d = copie(DEFAUT);
  if (!c || typeof c !== 'object') return d;
  for (const k of OPS) if (c.ops && typeof c.ops[k] === 'boolean') d.ops[k] = c.ops[k];
  for (const k of MODES) if (c.modes && typeof c.modes[k] === 'boolean') d.modes[k] = c.modes[k];
  if (DEPARTS.includes(c.depart)) d.depart = c.depart;
  if (Array.isArray(c.tables)) {
    const t = TABLES.filter((x) => c.tables.includes(x));
    d.tables = t.length ? t : [2];
  }
  if (SOMMES.includes(c.addMin)) d.addMin = c.addMin;
  if (SOMMES.includes(c.addMax)) d.addMax = c.addMax;
  if (d.addMax <= d.addMin) {
    const i = SOMMES.indexOf(d.addMin);
    if (i < SOMMES.length - 1) d.addMax = SOMMES[i + 1];
    else d.addMin = SOMMES[i - 1];
  }
  if ([0, 2, 3].includes(c.portes)) d.portes = c.portes;
  if ([0, 1, 2].includes(c.vitesse)) d.vitesse = c.vitesse;
  if (Number.isInteger(c.series) && c.series >= 6 && c.series <= 21) d.series = c.series;
  // Il faut au moins une famille d'opérations.
  if (!OPS.some((k) => d.ops[k]) && !MODES.some((k) => d.modes[k])) { d.ops.add = true; d.ops.mul = true; }
  return d;
}

// ------------------------------------------------------------ code de partage
// Champs (en bits) : version 2, opérations 4, modes 4, tables 11, portes 2,
// vitesse 2, séries 4, départ 4, somme min 4, somme max 4, contrôle 4 = 45 bits.

function champs(cfg) {
  return [
    [1, 2],
    [OPS.reduce((a, k, i) => a | (cfg.ops[k] ? 1 << i : 0), 0), 4],
    [MODES.reduce((a, k, i) => a | (cfg.modes[k] ? 1 << i : 0), 0), 4],
    [TABLES.reduce((a, t, i) => a | (cfg.tables.includes(t) ? 1 << i : 0), 0), 11],
    [cfg.portes === 0 ? 0 : cfg.portes - 1, 2],
    [cfg.vitesse, 2],
    [cfg.series - 6, 4],
    [DEPARTS.indexOf(cfg.depart), 4],
    [SOMMES.indexOf(cfg.addMin), 4],
    [SOMMES.indexOf(cfg.addMax), 4],
  ];
}
const TAILLES = [2, 4, 4, 11, 2, 2, 4, 4, 4, 4];
const controle = (vals) => vals.reduce((a, v, i) => (a + v * (i + 3)) % 16, 7);

export function encoder(cfg) {
  const f = champs(normaliser(cfg));
  const bits = [];
  const pousser = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  for (const [v, n] of f) pousser(v, n);
  pousser(controle(f.map((x) => x[0])), 4);
  let code = '';
  for (let i = 0; i < bits.length; i += 5) {
    code += ALPHABET[bits.slice(i, i + 5).reduce((a, b) => a * 2 + b, 0)];
  }
  return code.replace(/(.{3})(?=.)/g, '$1-');
}

/** Renvoie les réglages correspondant au code, ou null si le code est faux. */
export function decoder(texte) {
  const code = String(texte || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 9) return null;
  const bits = [];
  for (const ch of code) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    for (let i = 4; i >= 0; i--) bits.push((v >> i) & 1);
  }
  let pos = 0;
  const lire = (n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 2 + bits[pos++]; return v; };
  const v = TAILLES.map(lire);
  if (lire(4) !== controle(v) || v[0] !== 1) return null;
  const [, ops, modes, tables, portes, vitesse, series, depart, aMin, aMax] = v;
  if (portes > 2 || vitesse > 2 || depart >= DEPARTS.length || aMin >= SOMMES.length || aMax >= SOMMES.length) return null;
  const cfg = {
    ops: {}, modes: {},
    tables: TABLES.filter((_, i) => tables & (1 << i)),
    portes: portes === 0 ? 0 : portes + 1,
    vitesse, series: series + 6,
    depart: DEPARTS[depart], addMin: SOMMES[aMin], addMax: SOMMES[aMax],
  };
  OPS.forEach((k, i) => { cfg.ops[k] = !!(ops & (1 << i)); });
  MODES.forEach((k, i) => { cfg.modes[k] = !!(modes & (1 << i)); });
  return normaliser(cfg);
}

// ------------------------------------------------------------ mémorisation

export function charger() {
  try {
    return normaliser(JSON.parse(localStorage.getItem(CLE)));
  } catch {
    return copie(DEFAUT);
  }
}

export function sauver(cfg) {
  try { localStorage.setItem(CLE, JSON.stringify(cfg)); } catch { /* stockage indisponible */ }
}

export function prefs(cle, valeur) {
  try {
    if (valeur === undefined) return localStorage.getItem('la-troupe.' + cle);
    localStorage.setItem('la-troupe.' + cle, valeur);
  } catch { /* stockage indisponible */ }
  return null;
}
