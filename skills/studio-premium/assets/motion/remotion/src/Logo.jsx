import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

// Animated logo: same durations and curve as assets/motion/animated-logo.svg (0.9 s, then held).
export const Logo = data => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = interpolate(frame, [0, 0.9 * fps], [0, 1], { extrapolateRight: 'clamp', easing: Easing.bezier(0.22, 1, 0.36, 1) });
  return (
    <AbsoluteFill style={{ backgroundColor: data.colors.background, justifyContent: 'center', alignItems: 'center' }}>
      <Img src={staticFile(data.logo)} style={{ width: Math.min(width, height) * 0.5, opacity: t, transform: `scale(${0.92 + 0.08 * t})` }} />
    </AbsoluteFill>
  );
};
