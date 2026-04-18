const voiceIds = [
  'af',
  'af_alloy',
  'af_aoede',
  'af_bella',
  'af_heart',
  'af_jessica',
  'af_kore',
  'af_nicole',
  'af_nova',
  'af_river',
  'af_sarah',
  'af_sky',
  'am_adam',
  'am_echo',
  'am_eric',
  'am_fenrir',
  'am_liam',
  'am_michael',
  'am_onyx',
  'am_puck',
  'am_santa',
  'bf_alice',
  'bf_emma',
  'bf_isabella',
  'bf_lily',
  'bm_daniel',
  'bm_fable',
  'bm_george',
  'bm_lewis'
];

const voiceOverrides = {
  af_sarah: {
    label: 'Sarah',
    tone: 'Warm storyteller',
    sample: 'AI is reshaping the world with ideas that move fast and feel human.'
  },
  af_nicole: {
    label: 'Nicole',
    tone: 'Polished presenter',
    sample: 'Here is a crisp breakdown of the trends driving this shift right now.'
  },
  af_bella: {
    label: 'Bella',
    tone: 'Bright and energetic',
    sample: 'Let us jump into the biggest reasons this story is taking off.'
  },
  am_adam: {
    label: 'Adam',
    tone: 'Calm narrator',
    sample: 'This change did not happen overnight, but the momentum is clear.'
  },
  am_michael: {
    label: 'Michael',
    tone: 'Confident explainer',
    sample: 'When you zoom out, the pattern becomes easier to understand.'
  }
};

function toTitleCase(value) {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function inferTone(voiceId) {
  if (voiceId.startsWith('af_')) {
    return 'Expressive female';
  }

  if (voiceId.startsWith('am_')) {
    return 'Expressive male';
  }

  if (voiceId.startsWith('bf_')) {
    return 'Balanced female';
  }

  if (voiceId.startsWith('bm_')) {
    return 'Balanced male';
  }

  return 'General voice';
}

function inferLabel(voiceId) {
  const parts = voiceId.split('_');

  if (parts.length === 1) {
    return parts[0].toUpperCase();
  }

  return toTitleCase(parts.slice(1).join('_'));
}

function inferSample(voiceId, label) {
  if (voiceId.startsWith('af_') || voiceId.startsWith('bf_')) {
    return `${label} can guide your story with clarity, warmth, and confident pacing.`;
  }

  if (voiceId.startsWith('am_') || voiceId.startsWith('bm_')) {
    return `${label} delivers a steady voice that fits explainers, reels, and polished narration.`;
  }

  return `${label} is ready to narrate your next AI video sample.`;
}

const voiceCatalog = voiceIds.map((id) => {
  const override = voiceOverrides[id] || {};
  const label = override.label || inferLabel(id);

  return {
    id,
    label,
    tone: override.tone || inferTone(id),
    sample: override.sample || inferSample(id, label),
    language: 'en-us'
  };
});

function getVoiceById(voiceId) {
  return voiceCatalog.find((voice) => voice.id === voiceId) || null;
}

function getDefaultVoiceId(fallback = 'af_sarah') {
  return getVoiceById(fallback)?.id || voiceCatalog[0].id;
}

module.exports = {
  voiceCatalog,
  getVoiceById,
  getDefaultVoiceId
};
