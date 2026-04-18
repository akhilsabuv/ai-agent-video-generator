import React from 'react';
import {AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {SceneDefinition} from './types';

type VideoProps = {
  scenes: SceneDefinition[];
};

const getAnimatedStyle = (animation: SceneDefinition['animation'], frame: number, fps: number) => {
  const entrance = spring({
    frame,
    fps,
    config: {
      damping: 14
    }
  });

  if (animation === 'slide') {
    const translateX = interpolate(entrance, [0, 1], [220, 0]);
    const opacity = interpolate(entrance, [0, 1], [0, 1]);
    return {
      opacity,
      transform: `translateX(${translateX}px)`
    };
  }

  if (animation === 'scale') {
    const scale = interpolate(entrance, [0, 1], [0.65, 1]);
    const opacity = interpolate(entrance, [0, 1], [0, 1]);
    return {
      opacity,
      transform: `scale(${scale})`
    };
  }

  return {
    opacity: interpolate(entrance, [0, 1], [0, 1])
  };
};

export const Video: React.FC<VideoProps> = ({scenes}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  let cursor = 0;

  return (
    <AbsoluteFill style={{backgroundColor: '#020617', fontFamily: 'IBM Plex Sans, sans-serif'}}>
      {scenes.map((scene, index) => {
        const startFrame = cursor;
        const durationInFrames = Math.max(1, Math.round(scene.duration * fps));
        cursor += durationInFrames;

        return (
          <Sequence key={`${scene.text}-${index}`} from={startFrame} durationInFrames={durationInFrames}>
            <AbsoluteFill
              style={{
                background: `linear-gradient(135deg, ${scene.background}, rgba(15, 23, 42, 0.92))`,
                justifyContent: 'center',
                alignItems: 'center',
                padding: 80
              }}
            >
              <div
                style={{
                  ...getAnimatedStyle(scene.animation, frame - startFrame, fps),
                  maxWidth: 880,
                  textAlign: 'center',
                  fontSize: 76,
                  fontWeight: 700,
                  lineHeight: 1.05,
                  letterSpacing: '-0.05em',
                  color: '#f8fafc',
                  textShadow: '0 18px 48px rgba(15, 23, 42, 0.35)'
                }}
              >
                {scene.text}
              </div>
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

