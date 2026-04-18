const fs = require('fs/promises');

function formatTimestamp(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const milliseconds = Math.round((totalSeconds - Math.floor(totalSeconds)) * 1000);

  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0')
  ].join(':') + `,${String(milliseconds).padStart(3, '0')}`;
}

async function createSubtitlesFile(scenes, outputPath) {
  let cursor = 0;

  const blocks = scenes.map((scene, index) => {
    const start = cursor;
    const end = cursor + scene.duration;
    cursor = end;

    return [
      String(index + 1),
      `${formatTimestamp(start)} --> ${formatTimestamp(end)}`,
      scene.text
    ].join('\n');
  });

  await fs.writeFile(outputPath, `${blocks.join('\n\n')}\n`, 'utf8');
  return outputPath;
}

module.exports = {
  createSubtitlesFile
};

