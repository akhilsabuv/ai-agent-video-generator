const path = require('path');

const projectRoot = path.resolve(__dirname, '..', '..');

module.exports = {
  port: Number(process.env.PORT || 3001),
  aiProvider: process.env.AI_PROVIDER || 'gemini',
  openAiApiKey: process.env.OPENAI_API_KEY || '',
  openAiModel: process.env.OPENAI_MODEL || 'gpt-5-mini',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  publicBackendUrl: process.env.PUBLIC_BACKEND_URL || `http://localhost:${process.env.PORT || 3001}`,
  projectRoot,
  generatedRoot: path.join(projectRoot, 'generated'),
  definitionsDir: path.join(projectRoot, 'generated', 'definitions'),
  generatedTsxArchiveDir: path.join(projectRoot, 'generated', 'tsx'),
  videosDir: path.join(projectRoot, 'generated', 'videos'),
  remotionDir: path.join(projectRoot, 'remotion'),
  remotionEntry: path.join(projectRoot, 'remotion', 'src', 'index.ts'),
  remotionGeneratedFile: path.join(projectRoot, 'remotion', 'src', 'generated-video.tsx'),
  fps: 30
};
