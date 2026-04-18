import React from 'react';
import {Composition} from 'remotion';
import {Video} from './Video';
import {generatedScenes} from './generated-video';

const fps = 30;
const totalDurationInFrames = generatedScenes.reduce((sum, scene) => sum + Math.round(scene.duration * fps), 0);

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="GeneratedVideo"
      component={Video}
      durationInFrames={Math.max(totalDurationInFrames, fps)}
      fps={fps}
      width={1280}
      height={720}
      defaultProps={{
        scenes: generatedScenes
      }}
    />
  );
};

