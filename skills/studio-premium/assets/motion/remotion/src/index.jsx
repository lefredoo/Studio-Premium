import React from 'react';
import { Composition, registerRoot } from 'remotion';
import data from './scenes.json';
import { FORMATS, totalDuration } from './formats.mjs';
import { Motion } from './Motion.jsx';
import { Logo } from './Logo.jsx';

const Root = () => Object.entries(FORMATS).map(([name, size]) => (
  <React.Fragment key={name}>
    <Composition id={`motion-${name}`} component={Motion} durationInFrames={totalDuration(data)} fps={data.fps} {...size} defaultProps={data} />
    <Composition id={`logo-${name}`} component={Logo} durationInFrames={3 * data.fps} fps={data.fps} {...size} defaultProps={data} />
  </React.Fragment>
));

registerRoot(Root);
