export type SceneAnimation = 'fade' | 'slide' | 'scale';

export type SceneDefinition = {
  text: string;
  animation: SceneAnimation;
  duration: number;
  background: string;
};

