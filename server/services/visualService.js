const {fetchStockVideo} = require('./stockService');
const {renderMotionScene} = require('./motion');

function shouldUseMotion(scene, mode) {
  if (mode === 'motion') {
    return true;
  }

  if (mode === 'hybrid') {
    return scene.type === 'abstract';
  }

  return false;
}

async function generateVisual(scene, mode, options) {
  if (shouldUseMotion(scene, mode)) {
    try {
      return await renderMotionScene(options);
    } catch (error) {
      options.log(
        'visuals',
        `Motion render failed for scene-${String(options.sceneIndex + 1).padStart(2, '0')}, falling back to stock: ${error.message}`
      );
    }
  }

  return fetchStockVideo(options);
}

module.exports = {
  generateVisual
};
