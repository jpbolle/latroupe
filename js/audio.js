// Sons et musique entièrement synthétisés avec l'API Web Audio :
// aucun fichier audio à télécharger, et tout peut être coupé.

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// Petite marche joyeuse (ré dorien), en croches. 0 = silence.
const MELODIE = [
  74, 0, 77, 0, 81, 0, 77, 0, 79, 0, 76, 0, 72, 0, 76, 0,
  74, 76, 77, 79, 81, 0, 86, 0, 84, 0, 81, 0, 81, 0, 0, 0,
  77, 0, 81, 0, 84, 0, 81, 0, 79, 0, 83, 0, 86, 0, 83, 0,
  81, 79, 77, 76, 74, 0, 76, 0, 74, 0, 69, 0, 74, 0, 0, 0,
];
const BASSE = [50, 48, 50, 45, 53, 55, 45, 50];
const CROCHE = 60 / 126 / 2;

export function creerAudio(sonActif = true, musiqueActive = true) {
  let ctx = null, sortieSons = null, sortieMusique = null, bruit = null;
  let horloge = null, pas = 0, prochain = 0;
  const etat = { son: sonActif, musique: musiqueActive, enJeu: false };

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    sortieSons = ctx.createGain(); sortieSons.gain.value = 0.5; sortieSons.connect(ctx.destination);
    sortieMusique = ctx.createGain(); sortieMusique.gain.value = 0.16; sortieMusique.connect(ctx.destination);
    const n = ctx.sampleRate * 0.2;
    bruit = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = bruit.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    return true;
  }

  function note(sortie, freq, quand, duree, type = 'triangle', volume = 0.5, glisse = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, quand);
    if (glisse) o.frequency.exponentialRampToValueAtTime(glisse, quand + duree);
    g.gain.setValueAtTime(0.0001, quand);
    g.gain.exponentialRampToValueAtTime(volume, quand + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, quand + duree);
    o.connect(g); g.connect(sortie);
    o.start(quand); o.stop(quand + duree + 0.03);
  }
  function souffle(sortie, quand, volume = 0.3, freq = 3000) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    s.buffer = bruit; f.type = 'bandpass'; f.frequency.value = freq;
    g.gain.value = volume;
    s.connect(f); f.connect(g); g.connect(sortie);
    s.start(quand);
  }
  function jouer(notes, type, volume, ecart = 0.09, duree = 0.2) {
    if (!etat.son || !init()) return;
    notes.forEach((m, i) => note(sortieSons, hz(m), ctx.currentTime + i * ecart, duree, type, volume));
  }

  // ---------------------------------------------------------------- musique
  function planifier() {
    if (!ctx) return;
    while (prochain < ctx.currentTime + 0.25) {
      const i = pas % MELODIE.length;
      if (MELODIE[i]) note(sortieMusique, hz(MELODIE[i]), prochain, CROCHE * 1.7, 'triangle', 0.5);
      if (i % 4 === 0) note(sortieMusique, hz(BASSE[Math.floor(i / 8)]), prochain, CROCHE * 3, 'sine', 0.8);
      if (i % 4 === 2) note(sortieMusique, hz(BASSE[Math.floor(i / 8)] + 7), prochain, CROCHE * 1.5, 'sine', 0.45);
      if (i % 2 === 0) souffle(sortieMusique, prochain, i % 4 === 0 ? 0.25 : 0.5, i % 4 === 0 ? 900 : 5000);
      prochain += CROCHE;
      pas++;
    }
  }
  function majMusique() {
    const doitJouer = etat.musique && etat.enJeu;
    if (doitJouer && !horloge) {
      if (!init()) return;
      prochain = ctx.currentTime + 0.1;
      horloge = setInterval(planifier, 80);
    } else if (!doitJouer && horloge) {
      clearInterval(horloge);
      horloge = null;
    }
  }

  return {
    etat,
    /** À appeler lors d'un geste de l'utilisateur (obligatoire sur mobile). */
    reveiller: init,
    definirSon(v) { etat.son = v; },
    definirMusique(v) { etat.musique = v; majMusique(); },
    enJeu(v) { etat.enJeu = v; if (v) pas = 0; majMusique(); },
    pause(v) { if (ctx) { if (v) ctx.suspend(); else ctx.resume(); } },
    clic() { jouer([84], 'sine', 0.25, 0, 0.08); },
    porteMeilleure() { jouer([76, 79, 84, 88], 'triangle', 0.45, 0.07, 0.22); },
    porteAutre() { jouer([72, 76], 'sine', 0.35, 0.09, 0.2); },
    combatGagne() {
      if (!etat.son || !init()) return;
      souffle(sortieSons, ctx.currentTime, 0.5, 700);
      jouer([67, 72, 76, 79], 'square', 0.16, 0.1, 0.22);
    },
    combatPerdu() {
      if (!etat.son || !init()) return;
      souffle(sortieSons, ctx.currentTime, 0.5, 500);
      note(sortieSons, hz(64), ctx.currentTime + 0.05, 0.45, 'triangle', 0.4, hz(52));
    },
    victoire() { jouer([72, 76, 79, 84, 79, 84, 88, 91], 'square', 0.16, 0.13, 0.3); },
    finDouce() { jouer([76, 72, 69, 72], 'triangle', 0.35, 0.16, 0.35); },
  };
}
