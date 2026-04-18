require('dotenv').config();

const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const {port, videosDir} = require('./config');
const {generateVideoDefinition} = require('./services/openaiService');
const {generateAndRenderVideo} = require('./services/renderService');

const app = express();

app.use(cors());
app.use(express.json({limit: '1mb'}));
app.use('/videos', express.static(videosDir));
app.use('/downloads', express.static(videosDir, {
  setHeaders: (res, filePath) => {
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
  }
}));

app.get('/health', (_req, res) => {
  res.json({ok: true});
});

app.post('/generate-video', async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || '').trim();

    if (!prompt) {
      return res.status(400).json({error: 'Prompt is required.'});
    }

    const id = crypto.randomUUID();
    const definition = await generateVideoDefinition(prompt);
    const result = await generateAndRenderVideo(id, definition);

    return res.json({
      id,
      prompt,
      definition,
      videoUrl: result.videoUrl,
      downloadUrl: result.videoUrl.replace('/videos/', '/downloads/')
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: error.message || 'Failed to generate video.'
    });
  }
});

app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});

