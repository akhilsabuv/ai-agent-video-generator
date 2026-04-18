const VIDEO_PROMPT = `You are a motion graphics generator.

Output ONLY valid JSON in this format:

{
  "scenes": [
    {
      "text": "string",
      "animation": "fade | slide | scale",
      "duration": number,
      "background": "color"
    }
  ]
}

Rules:
- Max 5 scenes
- Each scene 1-3 seconds
- Keep text short
- Use modern animation styles
- No explanation, JSON only`;

function buildVideoPrompt(userPrompt) {
  return `${VIDEO_PROMPT}

User prompt:
${userPrompt}`;
}

module.exports = {
  buildVideoPrompt
};

