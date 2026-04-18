const fs = require('fs/promises');
const path = require('path');
const {bundle} = require('@remotion/bundler');
const {renderMedia, selectComposition} = require('@remotion/renderer');
const {GoogleGenAI} = require('@google/genai');
const {geminiApiKey, geminiModel} = require('../config');

const fps = 30;

function getOutputConfig(outputFormat = 'reel') {
  if (outputFormat === 'video') {
    return {width: 1280, height: 720};
  }

  return {width: 1080, height: 1920};
}

const motionSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    preset: {
      type: 'string',
      enum: ['orbit', 'grid', 'bars', 'rings', 'beams', 'cards']
    },
    background: {type: 'string', minLength: 4, maxLength: 120},
    accent: {type: 'string', minLength: 4, maxLength: 40},
    secondary: {type: 'string', minLength: 4, maxLength: 40},
    intensity: {type: 'number', minimum: 1, maximum: 10},
    density: {type: 'number', minimum: 3, maximum: 16},
    headline: {type: 'string', minLength: 4, maxLength: 120}
  },
  required: ['preset', 'background', 'accent', 'secondary', 'intensity', 'density', 'headline']
};

const motionPrompt = `You are generating a safe motion graphics spec for a Remotion scene.

Return only valid JSON with this shape:
{
  "preset": "orbit | grid | bars | rings | beams | cards",
  "background": "css background string",
  "accent": "hex color",
  "secondary": "hex color",
  "intensity": number,
  "density": number,
  "headline": "short on-screen title"
}

Rules:
- Pick exactly one preset.
- Use strong modern colors.
- headline must be short and readable.
- intensity should be between 1 and 10.
- density should be between 3 and 16.
- Do not return TSX or code.
- Prefer abstract presets that fit conceptual storytelling.
`;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

async function generateMotionDefinition(scene) {
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is missing.');
  }

  const client = new GoogleGenAI({apiKey: geminiApiKey});
  const response = await client.models.generateContent({
    model: geminiModel,
    contents: `${motionPrompt}

Scene text: ${scene.text}
Scene type: ${scene.type}
Visual direction: ${scene.visual}
Duration seconds: ${scene.duration}`,
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: motionSchema
    }
  });

  const parsed = JSON.parse(response.text || '{}');

  return {
    preset: ['orbit', 'grid', 'bars', 'rings', 'beams', 'cards'].includes(parsed.preset) ? parsed.preset : 'orbit',
    background: String(parsed.background || 'linear-gradient(135deg, #020617, #0f172a)').trim(),
    accent: String(parsed.accent || '#5eead4').trim(),
    secondary: String(parsed.secondary || '#60a5fa').trim(),
    intensity: clamp(Number(parsed.intensity || 6), 1, 10),
    density: clamp(Number(parsed.density || 8), 3, 16),
    headline: String(parsed.headline || scene.visual || scene.text).trim()
  };
}

function createSceneSource({definition, scene, durationInFrames, outputFormat}) {
  const {width, height} = getOutputConfig(outputFormat);

  return `import React from 'react';
import {AbsoluteFill, Composition, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';

const text = ${JSON.stringify(scene.text)};
const visual = ${JSON.stringify(scene.visual)};
const background = ${JSON.stringify(definition.background)};
const accent = ${JSON.stringify(definition.accent)};
const secondary = ${JSON.stringify(definition.secondary)};
const headline = ${JSON.stringify(definition.headline)};
const preset = ${JSON.stringify(definition.preset)};
const density = ${definition.density};
const intensity = ${definition.intensity};

const overlayStyle: React.CSSProperties = {
  justifyContent: 'flex-end',
  padding: 72,
  background: 'linear-gradient(180deg, rgba(2,6,23,0.0), rgba(2,6,23,0.58))'
};

const MotionScene: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const enter = spring({frame, fps, config: {damping: 15}});
  const pulse = interpolate(Math.sin(frame / (8 + intensity)), [-1, 1], [0.82, 1.18]);
  const slowSpin = frame * (0.2 + intensity * 0.03);
  const drift = interpolate(Math.sin(frame / 18), [-1, 1], [-60, 60]);

  const renderOrbit = () => (
    <>
      {Array.from({length: density}).map((_, index) => {
        const size = 80 + index * 26;
        const rotate = slowSpin * (index % 2 === 0 ? 1 : -1) + index * 22;
        const opacity = interpolate(index, [0, density], [0.2, 0.6]) * enter;
        return (
          <div
            key={'orbit-' + index}
            style={{
              position: 'absolute',
              width: size,
              height: size,
              borderRadius: 999,
              border: '2px solid ' + (index % 2 === 0 ? accent : secondary),
              opacity,
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%) rotate(' + rotate + 'deg) translateX(' + (120 + index * 28) + 'px)',
              boxShadow: '0 0 35px rgba(255,255,255,0.08)'
            }}
          />
        );
      })}
    </>
  );

  const renderGrid = () => (
    <>
      {Array.from({length: density}).map((_, index) => (
        <div
          key={'grid-v-' + index}
          style={{
            position: 'absolute',
            left: (index + 1) * (width / (density + 1)),
            top: 0,
            width: 1,
            height: '100%',
            background: index % 2 === 0 ? accent : secondary,
            opacity: 0.18 + enter * 0.35,
            transform: 'translateX(' + drift * (index % 2 === 0 ? 0.15 : -0.12) + 'px)'
          }}
        />
      ))}
      {Array.from({length: density}).map((_, index) => (
        <div
          key={'grid-h-' + index}
          style={{
            position: 'absolute',
            top: (index + 1) * (height / (density + 1)),
            left: 0,
            width: '100%',
            height: 1,
            background: index % 2 === 0 ? secondary : accent,
            opacity: 0.12 + enter * 0.28
          }}
        />
      ))}
    </>
  );

  const renderBars = () => (
    <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', gap: 18, padding: '0 80px 90px'}}>
      {Array.from({length: density}).map((_, index) => {
        const barHeight = interpolate(Math.sin(frame / 10 + index), [-1, 1], [120, 460]);
        return (
          <div
            key={'bar-' + index}
            style={{
              flex: 1,
              height: barHeight * enter,
              background: index % 2 === 0 ? accent : secondary,
              borderRadius: 22,
              opacity: 0.24 + (index / density) * 0.5,
              boxShadow: '0 0 30px rgba(94,234,212,0.18)'
            }}
          />
        );
      })}
    </div>
  );

  const renderRings = () => (
    <>
      {Array.from({length: density}).map((_, index) => {
        const size = 220 + index * 46;
        return (
          <div
            key={'ring-' + index}
            style={{
              position: 'absolute',
              width: size,
              height: size,
              borderRadius: 999,
              border: '2px solid ' + (index % 2 === 0 ? accent : secondary),
              left: '50%',
              top: '42%',
              transform: 'translate(-50%, -50%) scale(' + (pulse - index * 0.02) + ')',
              opacity: Math.max(0.08, 0.55 - index * 0.05) * enter
            }}
          />
        );
      })}
    </>
  );

  const renderBeams = () => (
    <>
      {Array.from({length: density}).map((_, index) => (
        <div
          key={'beam-' + index}
          style={{
            position: 'absolute',
            width: width * 1.3,
            height: 18 + (index % 3) * 8,
            left: '-10%',
            top: 80 + index * 42,
            background: 'linear-gradient(90deg, transparent, ' + (index % 2 === 0 ? accent : secondary) + ', transparent)',
            transform: 'rotate(' + (-26 + index * 4) + 'deg) translateX(' + drift * (index % 2 === 0 ? 1 : -1) + 'px)',
            opacity: 0.14 + enter * 0.32,
            filter: 'blur(' + (6 + index) + 'px)'
          }}
        />
      ))}
    </>
  );

  const renderCards = () => (
    <>
      {Array.from({length: density}).map((_, index) => {
        const x = ((index % 4) - 1.5) * 180;
        const y = Math.floor(index / 4) * 110 - 120;
        return (
          <div
            key={'card-' + index}
            style={{
              position: 'absolute',
              width: 150,
              height: 90,
              left: '50%',
              top: '34%',
              transform:
                'translate(-50%, -50%) translate(' +
                (x + Math.sin(frame / 16 + index) * 28) +
                'px, ' +
                (y + Math.cos(frame / 18 + index) * 18) +
                'px) rotate(' +
                (index % 2 === 0 ? 8 : -8) +
                'deg)',
              borderRadius: 20,
              border: '1px solid rgba(255,255,255,0.08)',
              background: index % 2 === 0 ? 'rgba(94,234,212,0.14)' : 'rgba(96,165,250,0.14)',
              boxShadow: '0 18px 50px rgba(2,6,23,0.25)',
              opacity: 0.22 + enter * 0.45
            }}
          />
        );
      })}
    </>
  );

  const renderPreset = () => {
    if (preset === 'grid') return renderGrid();
    if (preset === 'bars') return renderBars();
    if (preset === 'rings') return renderRings();
    if (preset === 'beams') return renderBeams();
    if (preset === 'cards') return renderCards();
    return renderOrbit();
  };

  return (
    <AbsoluteFill style={{background, overflow: 'hidden'}}>
      <AbsoluteFill style={{opacity: interpolate(frame, [0, 12], [0, 1], {extrapolateRight: 'clamp'})}}>
        {renderPreset()}
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            pointerEvents: 'none'
          }}
        >
          <div
            style={{
              padding: '18px 28px',
              borderRadius: 999,
              background: 'rgba(15,23,42,0.4)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#dbeafe',
              fontFamily: 'IBM Plex Sans, sans-serif',
              fontSize: ${outputFormat === 'video' ? 28 : 32},
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              backdropFilter: 'blur(10px)',
              transform: 'translateY(' + interpolate(frame, [0, 18], [24, 0], {extrapolateRight: 'clamp'}) + 'px)'
            }}
          >
            {headline}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>

      <AbsoluteFill style={overlayStyle}>
        <div
          style={{
            transform: 'translateY(' + interpolate(frame, [0, 20], [28, 0], {extrapolateRight: 'clamp'}) + 'px)',
            color: '#f8fafc',
            fontFamily: 'IBM Plex Sans, sans-serif',
            fontSize: ${outputFormat === 'video' ? 70 : 82},
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: '-0.05em',
            maxWidth: ${outputFormat === 'video' ? 980 : 820},
            textShadow: '0 20px 50px rgba(15,23,42,0.5)'
          }}
        >
          {text}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="MotionScene"
      component={MotionScene}
      durationInFrames={${durationInFrames}}
      fps={${fps}}
      width={${width}}
      height={${height}}
    />
  );
};
`;
}

async function renderMotionScene({scene, sceneIndex, tempJobDir, log, outputFormat = 'reel'}) {
  const motionDir = path.join(tempJobDir, 'motion');
  await fs.mkdir(motionDir, {recursive: true});

  const sceneLabel = `scene-${String(sceneIndex + 1).padStart(2, '0')}`;
  const sourcePath = path.join(motionDir, `${sceneLabel}.tsx`);
  const entryPath = path.join(motionDir, `${sceneLabel}.entry.ts`);
  const outputPath = path.join(motionDir, `${sceneLabel}.mp4`);
  const durationInFrames = Math.max(1, Math.round(Number(scene.duration || 5) * fps));

  log('visuals', `Generating motion graphics for ${sceneLabel}`);
  const definition = await generateMotionDefinition(scene);
  const source = createSceneSource({
    definition,
    scene,
    durationInFrames,
    outputFormat
  });

  await fs.writeFile(sourcePath, source, 'utf8');
  await fs.writeFile(
    entryPath,
    `import {registerRoot} from 'remotion';
import {RemotionRoot} from './${sceneLabel}';

registerRoot(RemotionRoot);
`,
    'utf8'
  );

  const bundled = await bundle({
    entryPoint: entryPath,
    webpackOverride: (config) => config
  });

  const composition = await selectComposition({
    serveUrl: bundled,
    id: 'MotionScene',
    inputProps: {}
  });

  await renderMedia({
    composition,
    serveUrl: bundled,
    codec: 'h264',
    outputLocation: outputPath,
    inputProps: {}
  });

  return {
    sceneIndex,
    path: outputPath,
    duration: scene.duration,
    visualType: 'motion',
    outputFormat,
    source: {
      tsxPath: sourcePath,
      entryPath,
      preset: definition.preset,
      accent: definition.accent,
      background: definition.background
    }
  };
}

module.exports = {
  renderMotionScene
};
