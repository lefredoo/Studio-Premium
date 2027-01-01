// Pure functions of the template: formats, scene schedule and texts to check.
export const FORMATS = {
  '16x9': { width: 1920, height: 1080 },
  '9x16': { width: 1080, height: 1920 },
  '1x1': { width: 1080, height: 1080 },
};
export const ENTER_SECONDS = 0.4; // seconds before the text is fully visible
export const EXIT_SECONDS = 0.3;

export function schedule({ fps, scenes }) {
  let from = 0;
  return scenes.map(({ text, duration }) => {
    const durationInFrames = Math.round(duration * fps);
    const scene = { text, from, durationInFrames };
    from += durationInFrames;
    return scene;
  });
}

export const totalDuration = data => schedule(data).reduce((n, s) => n + s.durationInFrames, 0);

// Window in which each text is fully visible, in the format read by motion-check.mjs.
export const texts = data => schedule(data).map(({ text, from, durationInFrames }) => ({
  text,
  start: Math.round((from / data.fps + ENTER_SECONDS) * 1000) / 1000,
  end: Math.round(((from + durationInFrames) / data.fps - EXIT_SECONDS) * 1000) / 1000,
}));
