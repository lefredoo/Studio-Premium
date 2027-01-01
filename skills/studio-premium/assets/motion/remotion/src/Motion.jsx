import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Easing, Html5Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ENTER_SECONDS, EXIT_SECONDS, schedule } from './formats.mjs';

const CLAMP = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };
const EASE_ENTER = Easing.bezier(0.22, 1, 0.36, 1); // same curve as --m-ease-enter

// Local font (public/), awaited before rendering. Without one: the system font.
const useFont = path => {
  const [handle] = useState(() => (path ? delayRender('local font') : null));
  useEffect(() => {
    if (!path) return;
    new FontFace('Motion', `url(${staticFile(path)})`).load().then(f => {
      document.fonts.add(f);
      continueRender(handle);
    });
  }, [path, handle]);
  return path ? 'Motion' : 'system-ui, sans-serif';
};

const Scene = ({ text, durationInFrames, color }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const enter = interpolate(frame, [0, ENTER_SECONDS * fps], [0, 1], { ...CLAMP, easing: EASE_ENTER });
  const exit = interpolate(frame, [durationInFrames - EXIT_SECONDS * fps, durationInFrames], [1, 0], CLAMP);
  const size = Math.min(width, height) * 0.09;
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: width * 0.08 }}>
      <div style={{ color, fontSize: size, fontWeight: 700, lineHeight: 1.1, textAlign: 'center', textWrap: 'balance', opacity: enter * exit, transform: `translateY(${(1 - enter) * height * 0.03}px)` }}>
        {text}
      </div>
    </AbsoluteFill>
  );
};

export const Motion = data => {
  const frame = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const family = useFont(data.font);
  return (
    <AbsoluteFill style={{ backgroundColor: data.colors.background, fontFamily: family }}>
      {/* Thread object: it stays on screen from one scene to the next. */}
      <div style={{ position: 'absolute', left: width * 0.08, bottom: height * 0.08, height: height * 0.012, width: interpolate(frame, [0, durationInFrames - 1], [width * 0.06, width * 0.84], CLAMP), backgroundColor: data.colors.accent }} />
      {schedule(data).map(s => (
        <Sequence key={s.from} from={s.from} durationInFrames={s.durationInFrames}>
          <Scene {...s} color={data.colors.text} />
        </Sequence>
      ))}
      {data.sound ? <Html5Audio src={staticFile(data.sound)} /> : null}
    </AbsoluteFill>
  );
};
