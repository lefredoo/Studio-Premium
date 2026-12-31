// Fonctions pures du gabarit : formats, calendrier des scènes et textes à contrôler.
export const FORMATS = {
  '16x9': { width: 1920, height: 1080 },
  '9x16': { width: 1080, height: 1920 },
  '1x1': { width: 1080, height: 1080 },
};
export const ENTREE = 0.4; // secondes avant que le texte soit entièrement visible
export const SORTIE = 0.3;

export function calendrier({ fps, scenes }) {
  let from = 0;
  return scenes.map(({ texte, duree }) => {
    const durationInFrames = Math.round(duree * fps);
    const scene = { texte, from, durationInFrames };
    from += durationInFrames;
    return scene;
  });
}

export const dureeTotale = data => calendrier(data).reduce((n, s) => n + s.durationInFrames, 0);

// Fenêtre où chaque texte est entièrement visible, au format lu par motion-check.mjs.
export const textes = data => calendrier(data).map(({ texte, from, durationInFrames }) => ({
  texte,
  debut: Math.round((from / data.fps + ENTREE) * 1000) / 1000,
  fin: Math.round(((from + durationInFrames) / data.fps - SORTIE) * 1000) / 1000,
}));
