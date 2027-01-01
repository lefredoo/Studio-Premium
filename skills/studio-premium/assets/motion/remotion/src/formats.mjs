// Pure functions of the template: formats, scene schedule and texts to check.
export const FORMATS = {
  '16x9': { width: 1920, height: 1080 },
  '9x16': { width: 1080, height: 1920 },
  '1x1': { width: 1080, height: 1080 },
};
export const ENTREE = 0.4; // seconds before the text is fully visible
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

// Window in which each text is fully visible, in the format read by motion-check.mjs.
export const textes = data => calendrier(data).map(({ texte, from, durationInFrames }) => ({
  texte,
  debut: Math.round((from / data.fps + ENTREE) * 1000) / 1000,
  fin: Math.round(((from + durationInFrames) / data.fps - SORTIE) * 1000) / 1000,
}));
