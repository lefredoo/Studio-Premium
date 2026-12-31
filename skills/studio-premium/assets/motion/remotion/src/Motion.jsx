import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Easing, Html5Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ENTREE, SORTIE, calendrier } from './formats.mjs';

const BORNES = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };
const ENTRER = Easing.bezier(0.22, 1, 0.36, 1); // même courbe que --m-ease-enter

// Police locale (public/), attendue avant le rendu. Sans police : celle du système.
const usePolice = chemin => {
  const [attente] = useState(() => (chemin ? delayRender('police locale') : null));
  useEffect(() => {
    if (!chemin) return;
    new FontFace('Motion', `url(${staticFile(chemin)})`).load().then(f => {
      document.fonts.add(f);
      continueRender(attente);
    });
  }, [chemin, attente]);
  return chemin ? 'Motion' : 'system-ui, sans-serif';
};

const Scene = ({ texte, durationInFrames, couleur }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const entree = interpolate(frame, [0, ENTREE * fps], [0, 1], { ...BORNES, easing: ENTRER });
  const sortie = interpolate(frame, [durationInFrames - SORTIE * fps, durationInFrames], [1, 0], BORNES);
  const taille = Math.min(width, height) * 0.09;
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: width * 0.08 }}>
      <div style={{ color: couleur, fontSize: taille, fontWeight: 700, lineHeight: 1.1, textAlign: 'center', textWrap: 'balance', opacity: entree * sortie, transform: `translateY(${(1 - entree) * height * 0.03}px)` }}>
        {texte}
      </div>
    </AbsoluteFill>
  );
};

export const Motion = data => {
  const frame = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const famille = usePolice(data.police);
  return (
    <AbsoluteFill style={{ backgroundColor: data.couleurs.fond, fontFamily: famille }}>
      {/* Objet fil conducteur : il reste à l'image d'une scène à l'autre. */}
      <div style={{ position: 'absolute', left: width * 0.08, bottom: height * 0.08, height: height * 0.012, width: interpolate(frame, [0, durationInFrames - 1], [width * 0.06, width * 0.84], BORNES), backgroundColor: data.couleurs.accent }} />
      {calendrier(data).map(s => (
        <Sequence key={s.from} from={s.from} durationInFrames={s.durationInFrames}>
          <Scene {...s} couleur={data.couleurs.texte} />
        </Sequence>
      ))}
      {data.son ? <Html5Audio src={staticFile(data.son)} /> : null}
    </AbsoluteFill>
  );
};
