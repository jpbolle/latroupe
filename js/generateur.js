// Générateur de portes et équilibrage des ennemis.
// Logique pure (aucun accès au navigateur) : testable avec « node --test ».

export const ESP = ' '; // espace fine insécable

/** Écrit un nombre à la française : 12 500 et 1,5 */
export function fmt(x) {
  const neg = x < 0;
  let [ent, dec] = String(Math.abs(x)).split('.');
  ent = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ESP);
  return (neg ? '−' : '') + ent + (dec ? ',' + dec : '');
}

/** Générateur aléatoire reproductible (mulberry32). */
export function creerAlea(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- opérations
// Une opération : { cle, cat, label, sub?, f(n) -> résultat ou null, calc(n, r) }

const add = (k) => ({
  cle: 'a' + k, cat: 'add', label: '+' + fmt(k),
  f: (n) => n + k,
  calc: (n, r) => `${fmt(n)} + ${fmt(k)} = ${fmt(r)}`,
});
const sub = (k) => ({
  cle: 's' + k, cat: 'sub', label: '−' + fmt(k),
  f: (n) => n - k,
  calc: (n, r) => `${fmt(n)} − ${fmt(k)} = ${fmt(r)}`,
});
const mul = (k, cat = 'mul') => ({
  cle: 'm' + k, cat, label: '×' + fmt(k),
  f: (n) => n * k,
  calc: (n, r) => `${fmt(n)} × ${fmt(k)} = ${fmt(r)}`,
});
const div = (k, cat = 'div') => ({
  cle: 'd' + k, cat, label: '÷' + fmt(k),
  f: (n) => (n % k === 0 ? n / k : null),
  calc: (n, r) => `${fmt(n)} ÷ ${fmt(k)} = ${fmt(r)}`,
});
// Opération « rapport » : multiplie par num/den, seulement si ça tombe juste.
const rap = (cat, label, sousTitre, num, den, calc) => ({
  cle: cat + label, cat, label, sub: sousTitre,
  f: (n) => ((n * num) % den === 0 ? (n * num) / den : null),
  calc,
});

const DECIMAUX = [
  ['×0,5', 1, 2], ['×1,5', 3, 2], ['×0,1', 1, 10], ['×2,5', 5, 2],
  ['×0,2', 1, 5], ['×1,2', 6, 5], ['×0,25', 1, 4],
].map(([l, a, b]) => rap('dec', l, null, a, b, (n, r) => `${fmt(n)} × ${l.slice(1)} = ${fmt(r)}`));

const FRACTIONS = [
  rap('frac', 'la moitié', null, 1, 2, (n, r) => `la moitié de ${fmt(n)} = ${fmt(r)}`),
  rap('frac', 'le tiers', null, 1, 3, (n, r) => `le tiers de ${fmt(n)} = ${fmt(r)}`),
  rap('frac', 'le quart', null, 1, 4, (n, r) => `le quart de ${fmt(n)} = ${fmt(r)}`),
  rap('frac', 'le double', null, 2, 1, (n, r) => `le double de ${fmt(n)} = ${fmt(r)}`),
  rap('frac', '×3/4', null, 3, 4, (n, r) => `${fmt(n)} × 3/4 = ${fmt(r)}`),
  rap('frac', '×2/3', null, 2, 3, (n, r) => `${fmt(n)} × 2/3 = ${fmt(r)}`),
  rap('frac', '×3/2', null, 3, 2, (n, r) => `${fmt(n)} × 3/2 = ${fmt(r)}`),
  rap('frac', '+1/4', 'de la troupe', 5, 4, (n, r) => `${fmt(n)} + 1/4 de ${fmt(n)} = ${fmt(r)}`),
  rap('frac', '+1/2', 'de la troupe', 3, 2, (n, r) => `${fmt(n)} + 1/2 de ${fmt(n)} = ${fmt(r)}`),
  rap('frac', '+1/3', 'de la troupe', 4, 3, (n, r) => `${fmt(n)} + 1/3 de ${fmt(n)} = ${fmt(r)}`),
];

const POURCENTS = [
  ['+', 10, 11, 10], ['+', 20, 6, 5], ['+', 25, 5, 4], ['+', 50, 3, 2], ['+', 100, 2, 1],
  ['−', 10, 9, 10], ['−', 20, 4, 5], ['−', 25, 3, 4], ['−', 50, 1, 2],
].map(([s, p, a, b]) =>
  rap('pct', `${s}${p}${ESP}%`, null, a, b, (n, r) => `${fmt(n)} ${s} ${p}${ESP}% = ${fmt(r)}`));

const GRANDEURS = [mul(10, 'grand'), mul(100, 'grand'), mul(1000, 'grand'),
  div(10, 'grand'), div(100, 'grand'), div(1000, 'grand')];

/** Nombres « ronds » entre lo et hi (pas de 1, 5, 10, 50… selon la taille). */
export function valeursRondes(lo, hi) {
  const out = [];
  const pas = (v) => (v < 10 ? 1 : v < 100 ? 5 : v < 500 ? 10 : v < 2000 ? 50 : v < 10000 ? 500 : 5000);
  for (let v = lo; v <= hi; v = (Math.floor(v / pas(v)) + 1) * pas(v)) out.push(v);
  return out;
}

/** Effectif maximal autorisé. */
export function plafond(cfg) {
  return cfg.modes.grandeur ? 1000000 : 10000;
}

/** Toutes les opérations que les réglages autorisent, à ce niveau (0 → 1). */
export function candidats(cfg, niveau) {
  const L = [];
  const hi = Math.round(cfg.addMin + (cfg.addMax - cfg.addMin) * (0.35 + 0.65 * niveau));
  let sommes = valeursRondes(cfg.addMin, Math.max(hi, cfg.addMin));
  if (cfg.modes.grandeur) {
    for (const p of [100, 1000, 10000]) for (const m of [1, 2, 5]) sommes.push(m * p);
    sommes = [...new Set(sommes)];
  }
  if (cfg.ops.add) for (const v of sommes) L.push(add(v));
  if (cfg.ops.sub) for (const v of sommes) L.push(sub(v));
  const tables = [...cfg.tables].sort((a, b) => a - b);
  const t = niveau < 0.3 ? tables.slice(0, Math.ceil(tables.length / 2)) : tables;
  if (cfg.ops.mul) for (const k of t) L.push(mul(k));
  if (cfg.ops.div) for (const k of t) L.push(div(k));
  if (cfg.modes.grandeur) L.push(...GRANDEURS);
  if (cfg.modes.decimaux) L.push(...DECIMAUX);
  if (cfg.modes.fractions) L.push(...FRACTIONS);
  if (cfg.modes.pourcent) L.push(...POURCENTS);
  return L;
}

function evaluer(ops, n, cap) {
  const out = [];
  for (const op of ops) {
    const res = op.f(n);
    if (res === null || !Number.isInteger(res) || res < 1 || res > cap || res === n) continue;
    out.push({ op, res });
  }
  return out;
}

const distincts = (liste) => new Set(liste.map((c) => c.res)).size;
const tirer = (liste, rng) => liste[Math.floor(rng() * liste.length)];

// ---------------------------------------------------------------- ennemis

/** Part de l'effectif optimal que vaut l'ennemi : 60 % au début, 85 % à la fin. */
export function ratioEnnemi(niveau) {
  return 0.6 + 0.25 * Math.min(1, Math.max(0, niveau));
}

/**
 * Taille de l'ennemi pour un effectif optimal donné.
 * Reste entre 60 % et 85 % de l'optimal ; quand c'est possible, on choisit une
 * taille qui laisse un reste « rond » (pour que les divisions, fractions et
 * pourcentages suivants tombent juste).
 */
export function tailleEnnemi(meilleur, niveau) {
  if (meilleur <= 1) return 1;
  const min = Math.ceil(0.6 * meilleur), max = Math.floor(0.85 * meilleur);
  if (min > max) return Math.max(1, Math.min(meilleur - 1, Math.round(meilleur * 0.7)));
  const cible = meilleur * ratioEnnemi(niveau);
  if (meilleur >= 40) {
    // Reste visé : un multiple de 10 ou de 12 (ou de 100/120… pour les grands nombres).
    const resteVise = meilleur - cible;
    const ech = meilleur < 600 ? 1 : meilleur < 6000 ? 10 : meilleur < 60000 ? 100 : 1000;
    let choix = null;
    for (const m of [10 * ech, 12 * ech]) {
      for (const q of [Math.floor(resteVise / m), Math.ceil(resteVise / m)]) {
        const r = q * m, e = meilleur - r;
        if (r > 0 && e >= min && e <= max && (choix === null || Math.abs(r - resteVise) < Math.abs(choix - resteVise))) choix = r;
      }
    }
    if (choix !== null) return meilleur - choix;
  }
  return Math.min(max, Math.max(min, Math.round(cible)));
}

// ---------------------------------------------------------------- séries

/**
 * Génère une série de portes pour un effectif n.
 * ctx : { rng, niveau (0→1), nbPortes (2|3), index, cats (catégories gagnantes
 *         précédentes), dernierDefav }
 * Retour : { n, portes:[{label, sub, cat, res, calc}], meilleure, type, ecart, ennemi }
 */
export function genererSerie(n, cfg, ctx) {
  const rng = ctx.rng || Math.random;
  const niveau = ctx.niveau || 0;
  const nb = ctx.nbPortes || 2;
  const cats = ctx.cats || [];
  const cap = plafond(cfg);

  let pool = evaluer(candidats(cfg, niveau), n, cap);
  let secours = false;
  if (distincts(pool) < nb + 1 || (!pool.some((c) => c.res > n) && distincts(pool.filter((c) => c.res < n)) < nb)) {
    // Les réglages ne permettent pas assez de portes ici : on complète par
    // quelques additions et soustractions simples.
    secours = true;
    const base = n < 20 ? [2, 3, 5, 10, 20] : [5, 10, 20, 50, 100];
    const cles = new Set(pool.map((c) => c.op.cle));
    const extra = [...base.map(add), ...base.map(sub)].filter((o) => !cles.has(o.cle));
    pool = pool.concat(evaluer(extra, n, cap));
  }

  const pos = pool.filter((c) => c.res > n);
  const neg = pool.filter((c) => c.res < n);
  const plancher = Math.max(4, Math.round(cfg.depart * (0.5 + 0.5 * niveau)));
  const peutDefav = distincts(neg) >= nb && n >= Math.max(12, 2 * plancher);
  let defav = false;
  if (!pos.length) defav = true;
  else if (peutDefav && (n > cap * 0.3 || ((ctx.index || 0) >= 2 && !ctx.dernierDefav && rng() < 0.16))) defav = true;

  // Pour que la troupe ne fonde pas au fil des combats, la porte gagnante doit,
  // si possible, laisser un reste correct après l'ennemi suivant.
  // … et, quand les additions sont en jeu, ne pas la faire grossir au point que
  // la multiplication gagne à tous les coups.
  const reste = (c) => c.res - tailleEnnemi(c.res, niveau);
  const haut = (cfg.ops.add || cfg.ops.sub) && !cfg.modes.grandeur
    ? Math.max(3 * plancher, Math.round(cfg.addMax * (0.35 + 0.65 * niveau) * 0.6)) : Infinity;
  const solides = pos.filter((c) => reste(c) >= plancher);
  const mesures = solides.filter((c) => reste(c) <= haut);
  const source = defav ? neg : mesures.length ? mesures : solides.length ? solides : pos;
  const rivauxPossibles = defav ? neg : pool;
  const serre = rng() < 0.25 + 0.35 * niveau;
  const derniere = cats[cats.length - 1];
  const doublon = cats.length >= 2 && cats[cats.length - 2] === derniere;

  const catsDispo = [...new Set(source.map((c) => c.op.cat))];
  const poids = catsDispo.map((c) => (c !== derniere ? 1 : doublon ? 0.03 : 0.35));
  const totalPoids = poids.reduce((a, b) => a + b, 0);
  const tirerCat = () => {
    let x = rng() * totalPoids;
    for (let i = 0; i < catsDispo.length; i++) { x -= poids[i]; if (x <= 0) return catsDispo[i]; }
    return catsDispo[catsDispo.length - 1];
  };
  const ecartOk = (q) => (serre ? q >= 0.8 && q <= 0.97 : q <= 0.75);

  let choix = null;
  for (let essai = 0; essai < 320 && !choix; essai++) {
    const strict = essai < 130, moyen = essai < 260;
    const cat = tirerCat();
    const G = tirer(source.filter((c) => c.op.cat === cat), rng);
    const rivaux = rivauxPossibles.filter((c) => c.res < G.res);
    // La rivale principale est d'un autre type et, dans une série favorable,
    // fait elle aussi grossir la troupe : il faut vraiment comparer.
    let seconds = rivaux.filter((c) => ecartOk(c.res / G.res)
      && (!strict || (c.op.cat !== G.op.cat && (defav || c.res > n))));
    if (!seconds.length && !moyen) seconds = rivaux;
    if (!seconds.length) continue;
    const S = tirer(seconds, rng);
    const portes = [G, S];
    if (nb === 3) {
      let tiers = rivaux.filter((c) => c.res < S.res);
      if (!tiers.length) tiers = rivaux.filter((c) => c.res !== S.res);
      if (!tiers.length) continue;
      portes.push(tirer(tiers, rng));
    }
    choix = portes;
  }
  if (!choix) {
    // Dernier recours (ne devrait pas arriver) : les meilleurs résultats distincts.
    const vus = new Set();
    choix = [...pool].sort((a, b) => b.res - a.res).filter((c) => !vus.has(c.res) && vus.add(c.res)).slice(0, nb);
  }

  const meilleurRes = choix[0].res;
  const second = choix[1].res;
  // Mélange des positions (Fisher-Yates).
  const ordre = choix.slice();
  for (let i = ordre.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
  }
  const portes = ordre.map((c) => ({
    label: c.op.label, sub: c.op.sub || null, cat: c.op.cat, res: c.res, calc: c.op.calc(n, c.res),
  }));
  return {
    n,
    portes,
    meilleure: ordre.indexOf(choix[0]),
    type: meilleurRes > n ? 'favorable' : 'defavorable',
    ecart: second / meilleurRes,
    serre,
    secours,
    ennemi: tailleEnnemi(meilleurRes, niveau),
  };
}
