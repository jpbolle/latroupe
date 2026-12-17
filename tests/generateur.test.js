// Tests automatiques du générateur de portes, de l'équilibrage et des réglages.
// Lancer :  node --test   (depuis le dossier la-troupe)

import test from 'node:test';
import assert from 'node:assert/strict';
import { genererSerie, tailleEnnemi, creerAlea, fmt, plafond, valeursRondes } from '../js/generateur.js';
import { creerPartie } from '../js/partie.js';
import { DEFAUT, copie, normaliser, encoder, decoder } from '../js/reglages.js';

const cfgAvec = (modif) => normaliser({ ...copie(DEFAUT), ...modif });
const AUCUNE_OP = { add: false, sub: false, mul: false, div: false };
const AUCUN_MODE = { grandeur: false, decimaux: false, fractions: false, pourcent: false };

const CONFIGS = {
  defaut: copie(DEFAUT),
  'addition + multiplication': cfgAvec({ ops: { add: true, sub: false, mul: true, div: false } }),
  'soustraction + division': cfgAvec({ ops: { add: false, sub: true, mul: false, div: true } }),
  'division seule': cfgAvec({ ops: { ...AUCUNE_OP, div: true } }),
  'toutes les tables': cfgAvec({ tables: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], addMax: 1000 }),
  'ordres de grandeur': cfgAvec({ modes: { ...AUCUN_MODE, grandeur: true }, depart: 500 }),
  'décimaux seuls': cfgAvec({ ops: AUCUNE_OP, modes: { ...AUCUN_MODE, decimaux: true } }),
  'fractions seules': cfgAvec({ ops: AUCUNE_OP, modes: { ...AUCUN_MODE, fractions: true } }),
  'pourcentages seuls': cfgAvec({ ops: AUCUNE_OP, modes: { ...AUCUN_MODE, pourcent: true } }),
  'tout activé': cfgAvec({ modes: { grandeur: true, decimaux: true, fractions: true, pourcent: true } }),
};

const EFFECTIFS = [1, 2, 3, 7, 10, 20, 37, 50, 60, 99, 100, 120, 240, 360, 999, 1000, 2500, 9999, 10000];

function verifierSerie(s, n, nb, cfg) {
  const cap = plafond(cfg);
  assert.equal(s.portes.length, nb, 'nombre de portes');
  const res = s.portes.map((p) => p.res);
  for (const r of res) {
    assert.ok(Number.isInteger(r), `résultat entier (${r})`);
    assert.ok(r >= 1, `résultat positif (${r})`);
    assert.ok(r <= cap, `résultat sous le plafond (${r})`);
  }
  const max = Math.max(...res);
  assert.equal(res.filter((r) => r === max).length, 1, `une seule meilleure porte (${res})`);
  assert.equal(res[s.meilleure], max, 'la porte « meilleure » est bien la plus grande');
  assert.equal(new Set(s.portes.map((p) => p.label + (p.sub || ''))).size, nb, 'portes toutes différentes');
  assert.ok(s.ennemi >= 1 && s.ennemi <= max, `ennemi battable (${s.ennemi} pour ${max})`);
  if (max >= 20) {
    assert.ok(s.ennemi >= 0.6 * max - 1e-9 && s.ennemi <= 0.85 * max + 1e-9,
      `ennemi entre 60 % et 85 % de l'optimal (${s.ennemi} pour ${max})`);
  }
  if (s.type === 'defavorable') assert.ok(max < n, 'série défavorable : toutes les portes font perdre des soldats');
  else assert.ok(max > n, 'série favorable : la meilleure porte fait gagner des soldats');
}

test('chaque série respecte les règles, pour tous les réglages et tous les effectifs', () => {
  for (const [nom, cfg] of Object.entries(CONFIGS)) {
    const rng = creerAlea(42);
    for (const n of EFFECTIFS) {
      if (n > plafond(cfg)) continue;
      for (const nb of [2, 3]) {
        for (let i = 0; i < 60; i++) {
          const niveau = (i % 12) / 11;
          const s = genererSerie(n, cfg, { rng, niveau, nbPortes: nb, index: i % 12, cats: [], dernierDefav: false });
          try {
            verifierSerie(s, n, nb, cfg);
          } catch (e) {
            e.message = `[${nom}, n=${n}, ${nb} portes] ${e.message}`;
            throw e;
          }
        }
      }
    }
  }
});

test('les divisions et les rapports tombent juste (le calcul affiché est exact)', () => {
  const cfg = CONFIGS['tout activé'];
  const rng = creerAlea(7);
  for (let i = 0; i < 3000; i++) {
    const n = 1 + Math.floor(rng() * 2000);
    const s = genererSerie(n, cfg, { rng, niveau: rng(), nbPortes: 3, index: 5, cats: [] });
    for (const p of s.portes) {
      const m = p.label.match(/^÷(\d+)$/);
      if (m) assert.equal(n % Number(m[1]), 0, `${n} ${p.label}`);
      assert.ok(p.calc.endsWith('= ' + fmt(p.res)), p.calc);
    }
  }
});

// Parcours optimal : on joue toujours la meilleure porte.
function parcours(cfg, graine, strategie) {
  const rng = creerAlea(graine);
  const p = creerPartie(cfg, rng);
  const series = [];
  let garde = 0;
  while (p.etat === 'encours' && garde++ < 500) {
    const s = p.serie;
    const i = strategie(s, rng);
    if (p.choix === -1 && !series.includes(s)) series.push(s);
    p.choisir(i);
    p.combattre();
  }
  return { p, series };
}
const optimal = (s) => s.meilleure;
const hasard = (s, rng) => Math.floor(rng() * s.portes.length);
const plutotBon = (taux) => (s, rng) => (rng() < taux ? s.meilleure : (s.meilleure + 1) % s.portes.length);

test('la porte gagnante change de type : la multiplication ne gagne pas toujours', () => {
  const cfg = CONFIGS['addition + multiplication'];
  const gagnants = { add: 0, mul: 0 };
  let total = 0, plusLongueSuite = 0;
  for (let g = 1; g <= 200; g++) {
    const { series } = parcours(cfg, g, optimal);
    let suite = 0, prec = null;
    for (const s of series) {
      const cat = s.portes[s.meilleure].cat;
      gagnants[cat]++; total++;
      suite = cat === prec ? suite + 1 : 1;
      prec = cat;
      plusLongueSuite = Math.max(plusLongueSuite, suite);
    }
  }
  const partMul = gagnants.mul / total;
  assert.ok(partMul > 0.3 && partMul < 0.7, `part des multiplications gagnantes : ${(partMul * 100).toFixed(0)} %`);
  assert.ok(plusLongueSuite <= 4, `plus longue suite du même type gagnant : ${plusLongueSuite}`);
});

test('les écarts varient : parfois évidents, parfois serrés', () => {
  let evidents = 0, serres = 0, total = 0;
  for (let g = 1; g <= 200; g++) {
    for (const s of parcours(CONFIGS.defaut, g, optimal).series) {
      total++;
      if (s.ecart <= 0.75) evidents++;
      if (s.ecart >= 0.8) serres++;
    }
  }
  assert.ok(evidents / total > 0.25, `séries évidentes : ${((evidents / total) * 100).toFixed(0)} %`);
  assert.ok(serres / total > 0.25, `séries serrées : ${((serres / total) * 100).toFixed(0)} %`);
});

test('certaines séries ne proposent que des portes défavorables', () => {
  let defav = 0, total = 0;
  for (let g = 1; g <= 200; g++) {
    for (const s of parcours(CONFIGS.defaut, g, optimal).series) {
      total++;
      if (s.type === 'defavorable') {
        defav++;
        assert.ok(s.portes.every((p) => p.res < s.n));
      }
    }
  }
  const part = defav / total;
  assert.ok(part > 0.04 && part < 0.3, `séries défavorables : ${(part * 100).toFixed(0)} %`);
});

test("la difficulté monte : 2 portes puis 3, et l'ennemi passe de 60 % à 85 %", () => {
  const { series } = parcours(CONFIGS.defaut, 3, optimal);
  assert.equal(series.length, 12);
  assert.equal(series[0].portes.length, 2);
  assert.equal(series[11].portes.length, 3);
  assert.equal(tailleEnnemi(1000, 0), 600);
  assert.equal(tailleEnnemi(1000, 1), 800); // 85 % arrondi pour laisser un reste rond
  for (let m = 1; m <= 3000; m++) {
    for (const niv of [0, 0.5, 1]) {
      const e = tailleEnnemi(m, niv);
      assert.ok(e >= 1 && e <= m);
      if (m >= 20) assert.ok(e >= 0.6 * m && e <= 0.85 * m, `ennemi ${e} pour ${m}`);
    }
  }
});

test('équilibrage : qui choisit toujours bien gagne sans perdre de vie', () => {
  for (const [nom, cfg] of Object.entries(CONFIGS)) {
    for (let g = 1; g <= 150; g++) {
      const { p } = parcours(cfg, g, optimal);
      assert.equal(p.etat, 'gagne', `${nom}, graine ${g}`);
      assert.equal(p.vies, 3, `${nom}, graine ${g}`);
      assert.ok(p.effectif >= 1);
    }
  }
});

function tauxVictoire(cfg, strategie, parties = 600) {
  let v = 0;
  for (let g = 1; g <= parties; g++) if (parcours(cfg, g, strategie).p.etat === 'gagne') v++;
  return v / parties;
}

test('équilibrage : qui choisit au hasard perd, qui choisit bien la plupart du temps gagne', () => {
  for (const nom of ['defaut', 'addition + multiplication', 'tout activé']) {
    const cfg = CONFIGS[nom];
    const h = tauxVictoire(cfg, hasard);
    const b = tauxVictoire(cfg, plutotBon(0.85));
    assert.ok(h < 0.2, `${nom} : le hasard gagne ${(h * 100).toFixed(0)} % des parties`);
    assert.ok(b > 0.6, `${nom} : 85 % de bons choix gagne ${(b * 100).toFixed(0)} % des parties`);
  }
});

test("une vie perdue : on reprend la même série avec l'effectif d'avant", () => {
  const rng = creerAlea(11);
  const p = creerPartie(CONFIGS.defaut, rng);
  // On cherche une série où la plus mauvaise porte fait perdre le combat.
  let garde = 0;
  while (garde++ < 200) {
    const s = p.serie;
    const pire = s.portes.reduce((a, x, i) => (x.res < s.portes[a].res ? i : a), 0);
    if (s.portes[pire].res < s.ennemi) {
      const avant = p.effectif, index = p.index;
      p.choisir(pire);
      const r = p.combattre();
      assert.equal(r.gagne, false);
      assert.equal(p.vies, 2);
      assert.equal(p.effectif, avant);
      assert.equal(p.index, index);
      assert.equal(p.serie, s);
      return;
    }
    p.choisir(s.meilleure);
    p.combattre();
    if (p.etat !== 'encours') break;
  }
  assert.fail('aucune série perdante trouvée');
});

test('combat gagné : la troupe perd autant de soldats que l\'ennemi en comptait', () => {
  const p = creerPartie(CONFIGS.defaut, creerAlea(5));
  const s = p.serie;
  const r0 = p.choisir(s.meilleure);
  const r = p.combattre();
  assert.equal(r.gagne, true);
  assert.equal(r.reste, Math.max(1, r0.effectif - s.ennemi));
  assert.equal(p.effectif, r.reste);
});

test('bilan : séries, meilleurs choix et erreurs avec le calcul', () => {
  const { p } = parcours(CONFIGS.defaut, 9, plutotBon(0.6));
  const b = p.bilan();
  assert.ok(b.series >= 1 && b.series <= 12);
  assert.ok(b.bons <= b.series);
  assert.ok(b.erreurs.length <= 3);
  for (const e of b.erreurs) {
    assert.ok(e.meilleur.res > e.choisi.res);
    assert.match(e.choisi.calc, /=/);
  }
});

test('code de partage : aller-retour fidèle, codes faux refusés', () => {
  for (const cfg of Object.values(CONFIGS)) {
    const code = encoder(cfg);
    assert.match(code, /^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);
    assert.deepEqual(decoder(code), normaliser(cfg));
    assert.deepEqual(decoder(code.toLowerCase().replace(/-/g, ' ')), normaliser(cfg));
  }
  assert.equal(decoder(''), null);
  assert.equal(decoder('ABC'), null);
  assert.equal(decoder('AAA-AAA-AAA'), null);
  const code = encoder(DEFAUT);
  const faux = (code[0] === 'B' ? 'C' : 'B') + code.slice(1);
  assert.equal(decoder(faux), null);
});

test('réglages : des valeurs absurdes sont remises en ordre', () => {
  const c = normaliser({ ops: AUCUNE_OP, tables: [], addMin: 200, addMax: 5, series: 999, depart: -3 });
  assert.ok(c.ops.add && c.ops.mul);
  assert.deepEqual(c.tables, [2]);
  assert.ok(c.addMin < c.addMax);
  assert.equal(c.series, 12);
  assert.equal(c.depart, 20);
});

test('écriture des nombres à la française', () => {
  assert.equal(fmt(1500), '1 500');
  assert.equal(fmt(1.5), '1,5');
  assert.equal(fmt(150), '150');
  assert.deepEqual(valeursRondes(5, 30), [5, 6, 7, 8, 9, 10, 15, 20, 25, 30]);
});
