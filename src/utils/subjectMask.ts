import { ImageSegmenter } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

// Google MediaPipe Selfie Segmentation models, Apache 2.0.
// https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter#models
// https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite
const detailAsset = '/assets/subject/selfie-multiclass-v1.tflite';
const fastAsset = '/assets/subject/selfie_segmenter.tflite';

interface SubjectModel {
  segmenter: ImageSegmenter;
  multiclass: boolean;
}

let engine: Promise<SubjectModel> | undefined;
let fallbackEngine: Promise<SubjectModel> | undefined;
let useFastModel = false;
let slowDetailFrames = 0;

type SubjectSource = HTMLVideoElement | HTMLCanvasElement;

function getSourceSize(source: SubjectSource) {
  return 'videoWidth' in source ? { width: source.videoWidth, height: source.videoHeight }
    : { width: source.width, height: source.height };
}

function hasFrame(source: SubjectSource) {
  return !('readyState' in source) || source.readyState >= 2;
}

function createAlphaRamp(low: number, high: number) {
  return Uint8Array.from({ length: 256 }, (_, alpha) => {
    const confidence = Math.max(0, Math.min(1, (alpha - low) / (high - low)));
    return Math.round(255 * confidence * confidence * (3 - 2 * confidence));
  });
}

const fastAlpha = createAlphaRamp(68, 216);
const detailAlpha = createAlphaRamp(45, 224);
const subjectCoreAlpha = 208;
const minimumSubjectArea = 0.0015;

function canAccelerateSegmentation(): boolean {
  try {
    const probe = document.createElement('canvas');
    const graphics = probe.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!graphics) return false;
    const rendererInfo = graphics.getExtension('WEBGL_debug_renderer_info');
    const renderer = rendererInfo ? graphics.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL) : '';
    graphics.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|\bwarp\b/i.test(String(renderer));
  } catch {
    return false;
  }
}

async function loadDetailModel(): Promise<SubjectModel> {
  const abort = new AbortController();
  const timeout = window.setTimeout(() => abort.abort(), 6500);
  try {
    const response = await fetch(detailAsset, { signal: abort.signal, cache: 'force-cache' });
    if (!response.ok) throw new Error('Could not download the detailed subject model.');
    const modelAssetBuffer = new Uint8Array(await response.arrayBuffer());
    window.clearTimeout(timeout);
    const segmenter = await ImageSegmenter.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
      baseOptions: { modelAssetBuffer, delegate: 'GPU' },
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
    return { segmenter, multiclass: true };
  } finally {
    window.clearTimeout(timeout);
  }
}

function loadFastModel(): Promise<SubjectModel> {
  fallbackEngine ??= ImageSegmenter.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath: fastAsset, delegate: 'CPU' },
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  }).then(segmenter => ({ segmenter, multiclass: false })).catch(error => {
    fallbackEngine = undefined;
    throw error;
  });
  return fallbackEngine;
}

export function loadSubjectMask() {
  engine ??= Promise.resolve().then(() => !useFastModel && canAccelerateSegmentation()
    ? loadDetailModel().catch(loadFastModel)
    : loadFastModel()).catch(error => {
    engine = undefined;
    throw error;
  });
  return engine;
}

function fallBackFromDetail(current: Promise<SubjectModel>, model: SubjectModel) {
  if (engine === current) {
    useFastModel = true;
    engine = undefined;
    try {
      model.segmenter.close();
    } catch {
      // A lost graphics context can fail during cleanup as well as inference.
    }
  }
  return loadSubjectMask();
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
  let frame = 0;
  const titleAnchors = new Map<number, { frame: number; value: number | undefined }>();

  const predict = ({ segmenter, multiclass }: SubjectModel) => {
    segmenter.segment(input, ({ confidenceMasks }) => {
      const output = confidenceMasks?.[0];
      if (!output || (multiclass && confidenceMasks.length !== 6)) {
        throw new Error('The subject model returned an invalid confidence mask.');
      }
      if (!pixels || mask.width !== output.width || mask.height !== output.height) {
        mask.width = output.width;
        mask.height = output.height;
        pixels = maskContext.createImageData(mask.width, mask.height);
        ready = false;
        titleAnchors.clear();
      }
      const prediction = output.getAsFloat32Array();
      const alphaRamp = multiclass ? detailAlpha : fastAlpha;
      let solid = 0;
      for (let i = 0, offset = 3; i < prediction.length; i++, offset += 4) {
        // The binary model outputs person confidence. Class zero in the multiclass model is background.
        const probability = multiclass ? 1 - prediction[i] : prediction[i];
        const confidence = Math.max(0, Math.min(255, Math.round(probability * 255)));
        const alpha = alphaRamp[confidence];
        const previous = pixels.data[offset];
        const stable = ready && alpha > 0 && alpha < 255 && Math.abs(alpha - previous) < 48;
        pixels.data[offset] = stable ? Math.round(alpha * 0.85 + previous * 0.15) : alpha;
        if (alpha >= subjectCoreAlpha) solid++;
      }
      ready = solid >= prediction.length * minimumSubjectArea;
      frame++;
      if (ready) maskContext.putImageData(pixels, 0, 0);
      else titleAnchors.clear();
    });
  };

  return {
    clear() {
      revision++;
      ready = false;
      titleAnchors.clear();
    },
    async update(source: SubjectSource) {
      const requestedRevision = revision;
      const currentEngine = loadSubjectMask();
      const model = await currentEngine;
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

      const started = performance.now();
      try {
        predict(model);
      } catch (error) {
        if (!model.multiclass) throw error;
        ready = false;
        titleAnchors.clear();
        const fallback = await fallBackFromDetail(currentEngine, model);
        if (requestedRevision === revision) predict(fallback);
        return;
      }
      if (model.multiclass) {
        slowDetailFrames = performance.now() - started > 145 ? slowDetailFrames + 1 : 0;
        if (slowDetailFrames >= 2) void fallBackFromDetail(currentEngine, model).catch(() => {});
      }
    },
    getTitleAnchor(frameWidth: number, frameHeight: number) {
      if (!ready || !pixels || !frameWidth || !frameHeight) return undefined;
      const aspect = Math.round(frameWidth / frameHeight * 500) / 500;
      const previous = titleAnchors.get(aspect);
      if (previous?.frame === frame) return previous.value;
      if (!previous && titleAnchors.size >= 4) titleAnchors.clear();
      const fit = Math.max(frameWidth / mask.width, frameHeight / mask.height);
      const visibleWidth = frameWidth / fit;
      const visibleHeight = frameHeight / fit;
      const top = (mask.height - visibleHeight) / 2;
      const left = (mask.width - visibleWidth) / 2;
      const firstColumn = Math.max(0, Math.ceil(left));
      const lastColumn = Math.min(mask.width, Math.ceil(left + visibleWidth));
      const firstRow = Math.max(0, Math.ceil(top));
      const lastRow = Math.min(mask.height, Math.ceil(top + visibleHeight));
      const coverage: number[] = [];
      let peak = 0;
      let total = 0;
      for (let y = firstRow; y < lastRow; y += 2) {
        let covered = 0;
        for (let x = firstColumn; x < lastColumn; x += 2) {
          if (pixels.data[(y * mask.width + x) * 4 + 3] >= subjectCoreAlpha) covered += 2;
        }
        coverage.push(covered);
        peak = Math.max(peak, covered);
        total += covered * 2;
      }
      const threshold = Math.max(3, peak * 0.18);
      const crown = coverage.findIndex((count, index) => count >= threshold && (coverage[index + 1] ?? 0) >= threshold);
      if (crown < 0 || total < visibleWidth * visibleHeight * minimumSubjectArea) {
        titleAnchors.set(aspect, { frame, value: undefined });
        return undefined;
      }
      // A crown-relative anchor works even when the subject is far away or off-centre.
      const anchor = Math.max(0.13, Math.min(0.76, (firstRow + crown * 2 - top) / visibleHeight + 0.045));
      const value = previous?.value === undefined ? anchor : previous.value * 0.68 + anchor * 0.32;
      titleAnchors.set(aspect, { frame, value });
      return value;
    },
    drawForeground(ctx: CanvasRenderingContext2D, source: SubjectSource, outputWidth: number, outputHeight: number) {
      const size = getSourceSize(source);
      if (!ready || !hasFrame(source) || !size.width || !size.height || this.getTitleAnchor(outputWidth, outputHeight) === undefined) return false;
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
