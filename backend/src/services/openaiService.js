const OpenAI = require('openai');
const {GoogleGenAI} = require('@google/genai');
const {aiProvider, openAiApiKey, openAiModel, geminiApiKey, geminiModel} = require('../config');
const {buildVideoPrompt} = require('./videoPrompt');

const videoDefinitionSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    scenes: {
      type: 'array',
      minItems: 1,
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: {type: 'string', minLength: 1, maxLength: 60},
          animation: {type: 'string', enum: ['fade', 'slide', 'scale']},
          duration: {type: 'number', minimum: 1, maximum: 3},
          background: {type: 'string', minLength: 1, maxLength: 40}
        },
        required: ['text', 'animation', 'duration', 'background']
      }
    }
  },
  required: ['scenes']
};

const client = openAiApiKey ? new OpenAI({apiKey: openAiApiKey}) : null;
const geminiClient = geminiApiKey ? new GoogleGenAI({apiKey: geminiApiKey}) : null;

function normalizeDefinition(definition) {
  return {
    scenes: definition.scenes.slice(0, 5).map((scene) => ({
      text: String(scene.text).trim().slice(0, 60) || 'Untitled',
      animation: ['fade', 'slide', 'scale'].includes(scene.animation) ? scene.animation : 'fade',
      duration: Math.min(3, Math.max(1, Number(scene.duration) || 2)),
      background: String(scene.background).trim() || '#111827'
    }))
  };
}

async function generateWithOpenAi(prompt) {
  if (!client) {
    throw new Error('OPENAI_API_KEY is missing.');
  }

  const response = await client.responses.create({
    model: openAiModel,
    input: buildVideoPrompt(prompt),
    text: {
      format: {
        type: 'json_schema',
        name: 'video_definition',
        strict: true,
        schema: videoDefinitionSchema
      }
    }
  });

  const content = response.output_text;

  if (!content) {
    throw new Error('OpenAI did not return structured content.');
  }

  return normalizeDefinition(JSON.parse(content));
}

async function generateWithGemini(prompt) {
  if (!geminiClient) {
    throw new Error('GEMINI_API_KEY is missing.');
  }

  const response = await geminiClient.models.generateContent({
    model: geminiModel,
    contents: buildVideoPrompt(prompt),
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: videoDefinitionSchema
    }
  });

  if (!response.text) {
    throw new Error('Gemini did not return structured content.');
  }

  return normalizeDefinition(JSON.parse(response.text));
}

async function generateVideoDefinition(prompt) {
  if (aiProvider === 'openai') {
    return generateWithOpenAi(prompt);
  }

  return generateWithGemini(prompt);
}

module.exports = {
  generateVideoDefinition
};
