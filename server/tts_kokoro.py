import argparse
import os
from pathlib import Path

import soundfile as sf
from pykokoro import KokoroPipeline, PipelineConfig
from pykokoro.generation_config import GenerationConfig


def parse_args():
    parser = argparse.ArgumentParser(description="Generate speech locally with Kokoro TTS.")
    parser.add_argument("--text", required=True, help="Text to synthesize")
    parser.add_argument("--output", required=True, help="Path to output WAV file")
    parser.add_argument("--voice", default="af_sarah", help="Kokoro voice id")
    parser.add_argument("--lang", default="en-us", help="Language code")
    parser.add_argument("--speed", type=float, default=1.0, help="Speech speed")
    parser.add_argument("--provider", default="auto", help="Inference provider")
    return parser.parse_args()


def main():
    os.environ.setdefault("PIP_BREAK_SYSTEM_PACKAGES", "1")
    args = parse_args()
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    config = PipelineConfig(
        voice=args.voice,
        provider=args.provider,
        generation=GenerationConfig(
            lang=args.lang,
            speed=args.speed,
            pause_mode="auto",
            pause_clause=0.22,
            pause_sentence=0.45,
            pause_paragraph=0.9,
            pause_variance=0.04,
            random_seed=42,
        ),
    )

    pipeline = KokoroPipeline(config)
    result = pipeline.run(args.text.strip())
    sf.write(str(output_path), result.audio, result.sample_rate)


if __name__ == "__main__":
    main()
