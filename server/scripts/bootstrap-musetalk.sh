#!/bin/sh
set -eu

ROOT_DIR="${MUSE_TALK_ROOT:-/app/MuseTalk}"
PYTHON_BIN="${MUSE_TALK_PYTHON_PATH:-/opt/venv/bin/python}"
MUSE_TALK_VERSION="${MUSE_TALK_VERSION:-v15}"

if [ ! -d "$ROOT_DIR" ]; then
  echo "[musetalk] Root directory not found at $ROOT_DIR"
  exit 1
fi

MODELS_DIR="$ROOT_DIR/models"
mkdir -p \
  "$MODELS_DIR/musetalk" \
  "$MODELS_DIR/musetalkV15" \
  "$MODELS_DIR/face-parse-bisent" \
  "$MODELS_DIR/sd-vae" \
  "$MODELS_DIR/whisper"

need_file() {
  [ -f "$1" ] || return 0
  return 1
}

download_hf() {
  REPO_ID="$1"
  LOCAL_DIR="$2"
  shift 2
  "$(dirname "$PYTHON_BIN")/huggingface-cli" download "$REPO_ID" \
    --local-dir "$LOCAL_DIR" \
    --include "$@"
}

echo "[musetalk] Checking model files..."

if [ "$MUSE_TALK_VERSION" = "v15" ] && need_file "$MODELS_DIR/musetalkV15/unet.pth"; then
  echo "[musetalk] Downloading MuseTalk v1.5 weights"
  download_hf TMElyralab/MuseTalk "$MODELS_DIR" "musetalkV15/musetalk.json" "musetalkV15/unet.pth"
fi

if [ "$MUSE_TALK_VERSION" = "v1" ] && need_file "$MODELS_DIR/musetalk/pytorch_model.bin"; then
  echo "[musetalk] Downloading MuseTalk v1.0 weights"
  download_hf TMElyralab/MuseTalk "$MODELS_DIR" "musetalk/musetalk.json" "musetalk/pytorch_model.bin"
fi

if need_file "$MODELS_DIR/sd-vae/diffusion_pytorch_model.bin"; then
  echo "[musetalk] Downloading SD VAE weights"
  download_hf stabilityai/sd-vae-ft-mse "$MODELS_DIR/sd-vae" "config.json" "diffusion_pytorch_model.bin"
fi

if need_file "$MODELS_DIR/whisper/pytorch_model.bin"; then
  echo "[musetalk] Downloading Whisper weights"
  download_hf openai/whisper-tiny "$MODELS_DIR/whisper" "config.json" "pytorch_model.bin" "preprocessor_config.json"
fi

if need_file "$MODELS_DIR/face-parse-bisent/79999_iter.pth" || need_file "$MODELS_DIR/face-parse-bisent/resnet18-5c106cde.pth"; then
  echo "[musetalk] Downloading face parsing weights"
  download_hf ManyOtherFunctions/face-parse-bisent "$MODELS_DIR/face-parse-bisent" "79999_iter.pth" "resnet18-5c106cde.pth"
fi

echo "[musetalk] Model bootstrap complete."
