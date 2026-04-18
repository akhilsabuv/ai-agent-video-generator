const {GoogleGenAI} = require('@google/genai');
const {geminiApiKey, geminiModel} = require('../config');

const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    script: {type: 'string', minLength: 20, maxLength: 4000},
    scenes: {
      type: 'array',
      minItems: 4,
      maxItems: 8,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: {type: 'string', minLength: 5, maxLength: 240},
          type: {type: 'string', enum: ['real', 'abstract']},
          visual: {type: 'string', minLength: 5, maxLength: 240},
          keywords: {
            type: 'array',
            minItems: 1,
            maxItems: 4,
            items: {type: 'string', minLength: 2, maxLength: 40}
          },
          duration: {type: 'number', minimum: 3, maximum: 12}
        },
        required: ['text', 'type', 'visual', 'keywords', 'duration']
      }
    }
  },
  required: ['script', 'scenes']
};

const promptTemplate = `Write a short engaging video script for the requested duration.
Style: social media, engaging, fast-paced.
Return JSON:

{
  "script": "full narration text",
  "scenes": [
    {
      "text": "sentence",
      "type": "real | abstract",
      "visual": "what should be shown on screen",
      "keywords": ["search terms"],
      "duration": number
    }
  ]
}

Rules:
- Return only valid JSON.
- Create 4 to 8 scenes.
- Each scene text must be spoken narration for that scene.
- Classify each scene as "real" or "abstract".
- "real" means physical scenes like people, cities, offices, products, animals, landscapes.
- "abstract" means conceptual topics like AI, growth, finance, automation, data, networks, ideas.
- Add a short "visual" description for every scene.
- Keywords must be useful for stock footage search.
- Match the requested target duration as closely as possible.
- Avoid markdown.`;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeSceneDurations(scenes, script, targetDuration = 45) {
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  const desiredTotal = clamp(Number(targetDuration || 45), 15, 180);
  const estimatedByWords = clamp(words / 2.4, 15, 180);
  const totalTarget = desiredTotal || estimatedByWords;
  const requestedTotal = scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0) || totalTarget;
  const scale = totalTarget / requestedTotal;

  return scenes.map((scene, index, allScenes) => {
    const scaled = clamp(Number(scene.duration || 5) * scale, 3, 12);

    if (index === allScenes.length - 1) {
      const used = allScenes
        .slice(0, index)
        .reduce((sum, current) => sum + clamp(Number(current.duration || 5) * scale, 3, 12), 0);

      return {
        ...scene,
        duration: Number(Math.max(3, totalTarget - used).toFixed(2))
      };
    }

    return {
      ...scene,
      duration: Number(scaled.toFixed(2))
    };
  });
}

async function generateScriptPackage(topic, targetDuration = 45) {
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is missing.');
  }

  const client = new GoogleGenAI({apiKey: geminiApiKey});
  const response = await client.models.generateContent({
    model: geminiModel,
    contents: `${promptTemplate}\n\nTopic: ${topic}\nTarget duration seconds: ${clamp(Number(targetDuration || 45), 15, 180)}`,
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: schema
    }
  });

  const parsed = JSON.parse(response.text || '{}');
  const scenes = normalizeSceneDurations(parsed.scenes || [], parsed.script || '', targetDuration);

  return {
    script: String(parsed.script || '').trim(),
    scenes: scenes.map((scene) => ({
      text: String(scene.text || '').trim(),
      type: scene.type === 'real' ? 'real' : 'abstract',
      visual: String(scene.visual || scene.text || '').trim(),
      keywords: (scene.keywords || []).map((keyword) => String(keyword).trim()).filter(Boolean).slice(0, 4),
      duration: Number(scene.duration || 5)
    }))
  };
}

module.exports = {
  generateScriptPackage
};
