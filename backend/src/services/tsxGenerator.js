function escapeText(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
}

function createGeneratedTsx(definition) {
  const scenes = definition.scenes
    .map(
      (scene) => `  {
    text: '${escapeText(scene.text)}',
    animation: '${scene.animation}',
    duration: ${scene.duration},
    background: '${escapeText(scene.background)}'
  }`
    )
    .join(',\n');

  return `import {SceneDefinition} from './types';

export const generatedScenes: SceneDefinition[] = [
${scenes}
];
`;
}

module.exports = {
  createGeneratedTsx
};

