import { ImageSegmenter } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

// Google's Selfie Segmenter runs on-device and is only loaded by depth styles.
// https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter#models
const modelAssetPath = '/assets/subject/selfie_segmenter.tflite';
let engine: Promise<ImageSegmenter> | undefined;

type SubjectSource = HTMLVideoElement | HTMLCanvasElement;

function getSourceSize(source: SubjectSource) {
  return 'videoWidth' in source ? { width: source.videoWidth, height: source.videoHeight }
    : { width: source.width, height: source.height };
}

function hasFrame(source: SubjectSource) {
  return !('readyState' in source) || source.readyState >= 2;
}

const edgeAlpha = Uint8Array.from({ length: 256 }, (_, alpha) => {
  // Keep a soft edge and remove spurious low-confidence pixels.
  const confidence = Math.max(0, Math.min(1, (alpha - 68) / (216 - 68)));
  return Math.round(255 * confidence * confidence * (3 - 2 * confidence));
});

export function loadSubjectMask() {
  engine ??= ImageSegmenter.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath, delegate: 'CPU' },
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  }).catch(error => {
    engine = undefined;
    throw error;
  });
  return engine;
}

export function createSubjectMask() {
  const input = document.createElement('canvas');
  const mask = document.createElement('canvas');
  const inputContext = input.getContext('2d');
  const maskContext = mask.getContext('2d');
  if (!inputContext || !maskContext) throw new Error('Could not initialize the subject mask canvases.');
  let pixels: ImageData | undefined;
  let ready = false;
  let revision = 0;
  let titleAnchor: number | undefined;

  return {
    clear() {
      revision++;
      ready = false;
      titleAnchor = undefined;
    },
    async update(source: SubjectSource) {
      const requestedRevision = revision;
      const segmenter = await loadSubjectMask();
      const size = getSourceSize(source);
      if (requestedRevision !== revision || !hasFrame(source) || !size.width || !size.height) return;
      const ratio = Math.min(1, 384 / Math.max(size.width, size.height));
      const width = Math.max(1, Math.round(size.width * ratio));
      const height = Math.max(1, Math.round(size.height * ratio));
      if (input.width !== width || input.height !== height) {
        input.width = width;
        input.height = height;
      }
      inputContext.clearRect(0, 0, width, height);
      inputContext.drawImage(source, 0, 0, width, height);

      segmenter.segment(input, ({ confidenceMasks }) => {
        const foreground = confidenceMasks?.[0];
        if (!foreground) throw new Error('The subject model returned no confidence mask.');
        if (!pixels || mask.width !== foreground.width || mask.height !== foreground.height) {
          mask.width = foreground.width;
          mask.height = foreground.height;
          pixels = maskContext.createImageData(mask.width, mask.height);
          ready = false;
        }
        const prediction = foreground.getAsFloat32Array();
        for (let i = 0, offset = 3; i < prediction.length; i++, offset += 4) {
          const confidence = Math.max(0, Math.min(255, Math.round(prediction[i] * 255)));
          const alpha = edgeAlpha[confidence];
          const previous = pixels.data[offset];
          const stable = ready && alpha > 0 && alpha < 255 && Math.abs(alpha - previous) < 64;
          pixels.data[offset] = stable ? Math.round(alpha * 0.8 + previous * 0.2) : alpha;
        }
        maskContext.putImageData(pixels, 0, 0);
        ready = true;
      });
    },
    getTitleAnchor(frameWidth: number, frameHeight: number) {
      if (!ready || !pixels || !frameWidth || !frameHeight) return undefined;
      const fit = Math.max(frameWidth / mask.width, frameHeight / mask.height);
      const visibleWidth = frameWidth / fit;
      const visibleHeight = frameHeight / fit;
      const top = (mask.height - visibleHeight) / 2;
      const left = (mask.width - visibleWidth) / 2;
      const firstColumn = Math.ceil(left + visibleWidth * 0.06);
      const lastColumn = Math.floor(left + visibleWidth * 0.94);
      const lastRow = Math.min(mask.height - 1, Math.floor(top + visibleHeight * 0.54));
      const minimum = Math.min(0.29, Math.max(0.16, (frameWidth / frameHeight) * 0.26));
      let anchor = Math.max(minimum, 0.23);
      for (let y = Math.ceil(top); y < lastRow; y += 2) {
        let covered = 0;
        for (let x = firstColumn; x < lastColumn; x += 2) {
          if (pixels.data[(y * mask.width + x) * 4 + 3] >= 192) covered += 2;
        }
        if (covered >= visibleWidth * 0.10) {
          // Set the text across the crown so the letters around the subject remain visible.
          anchor = Math.max(minimum, Math.min(0.46, (y - top) / visibleHeight + 0.065));
          break;
        }
      }
      titleAnchor = titleAnchor === undefined ? anchor : titleAnchor * 0.82 + anchor * 0.18;
      return titleAnchor;
    },
    drawForeground(ctx: CanvasRenderingContext2D, source: SubjectSource, outputWidth: number, outputHeight: number) {
      const size = getSourceSize(source);
      if (!ready || !hasFrame(source) || !size.width || !size.height) return false;
      const scale = Math.max(outputWidth / size.width, outputHeight / size.height);
      const width = size.width * scale;
      const height = size.height * scale;
      const x = (outputWidth - width) / 2;
      const y = (outputHeight - height) / 2;
      ctx.clearRect(0, 0, outputWidth, outputHeight);
      ctx.save();
      ctx.drawImage(mask, x, y, width, height);
      ctx.globalCompositeOperation = 'source-in';
      ctx.drawImage(source, x, y, width, height);
      ctx.restore();
      return true;
    },
  };
}
