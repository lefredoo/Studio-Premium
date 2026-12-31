import React from 'react';
import { Composition, registerRoot } from 'remotion';
import data from './scenes.json';
import { FORMATS, dureeTotale } from './formats.mjs';
import { Motion } from './Motion.jsx';
import { Logo } from './Logo.jsx';

const Root = () => Object.entries(FORMATS).map(([nom, taille]) => (
  <React.Fragment key={nom}>
    <Composition id={`motion-${nom}`} component={Motion} durationInFrames={dureeTotale(data)} fps={data.fps} {...taille} defaultProps={data} />
    <Composition id={`logo-${nom}`} component={Logo} durationInFrames={3 * data.fps} fps={data.fps} {...taille} defaultProps={data} />
  </React.Fragment>
));

registerRoot(Root);
