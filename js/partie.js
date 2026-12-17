// Déroulement d'une partie, sans aucun affichage : effectif, vies, séries,
// combats et bilan. Le rendu 3D (jeu.js) ne fait que suivre cet état.

import { genererSerie } from './generateur.js';

export const VIES = 3;

export function creerPartie(cfg, rng = Math.random) {
  const total = cfg.series;
  const p = {
    effectif: cfg.depart,
    vies: VIES,
    index: 0, // numéro de la série en cours (0 → total-1)
    total,
    serie: null,
    choix: -1,
    apres: 0, // effectif après la porte choisie
    etat: 'encours', // 'encours' | 'gagne' | 'perdu'
    historique: [], // premier essai de chaque série
    cats: [],
    dernierDefav: false,
  };

  p.niveau = () => (total > 1 ? p.index / (total - 1) : 0);
  p.estDerniere = () => p.index === total - 1;
  p.facteurVitesse = () => 1 + 0.3 * p.niveau();

  function nouvelleSerie() {
    const niveau = p.niveau();
    const nbPortes = cfg.portes === 2 ? 2 : cfg.portes === 3 ? 3 : niveau < 0.3 ? 2 : 3;
    p.serie = genererSerie(p.effectif, cfg, {
      rng, niveau, nbPortes, index: p.index, cats: p.cats, dernierDefav: p.dernierDefav,
    });
    p.cats.push(p.serie.portes[p.serie.meilleure].cat);
    p.dernierDefav = p.serie.type === 'defavorable';
    p.choix = -1;
  }

  /** Le joueur passe dans la porte i. */
  p.choisir = (i) => {
    const s = p.serie;
    const porte = s.portes[i], top = s.portes[s.meilleure];
    p.choix = i;
    p.apres = porte.res;
    const bon = i === s.meilleure;
    if (!p.historique[p.index]) {
      p.historique[p.index] = {
        n: s.n, bon,
        choisi: { label: etiquette(porte), res: porte.res, calc: porte.calc },
        meilleur: { label: etiquette(top), res: top.res, calc: top.calc },
      };
    }
    return {
      calc: porte.calc, bon, effectif: porte.res,
      mieux: bon ? null : { label: etiquette(top), res: top.res },
    };
  };

  /** Rencontre avec la troupe ennemie, après le choix d'une porte. */
  p.combattre = () => {
    const ennemi = p.serie.ennemi, avant = p.apres;
    if (avant >= ennemi) {
      const reste = Math.max(1, avant - ennemi); // le héros reste toujours debout
      p.effectif = reste;
      p.index++;
      if (p.index >= total) p.etat = 'gagne';
      else nouvelleSerie();
      return { gagne: true, avant, ennemi, reste, fini: p.etat === 'gagne' };
    }
    p.vies--;
    if (p.vies <= 0) p.etat = 'perdu';
    p.effectif = p.serie.n; // on reprend avant la série, avec l'effectif d'alors
    p.choix = -1;
    return { gagne: false, avant, ennemi, manque: ennemi - avant, vies: p.vies, fini: p.etat === 'perdu' };
  };

  p.bilan = () => {
    const h = p.historique.filter(Boolean);
    const erreurs = h.filter((e) => !e.bon)
      .sort((a, b) => (b.meilleur.res - b.choisi.res) / b.meilleur.res - (a.meilleur.res - a.choisi.res) / a.meilleur.res)
      .slice(0, 3);
    return {
      victoire: p.etat === 'gagne',
      series: h.length,
      total,
      bons: h.filter((e) => e.bon).length,
      vies: p.vies,
      erreurs,
    };
  };

  nouvelleSerie();
  return p;
}

function etiquette(porte) {
  return porte.sub ? `${porte.label} ${porte.sub}` : porte.label;
}
