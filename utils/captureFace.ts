import { CapturedFace } from '../types';
import {
  extractFaceMetrics,
  FaceDetectionResult,
  isDuplicateFace,
  NormalizedLandmark,
} from '../services/faceDetection';
import { createFeatureCropsFromCanvas } from './imageUtils';

const FALLBACK_METRICS = {
  leftEye: 50,
  rightEye: 50,
  leftBrow: 30,
  rightBrow: 30,
  noseWidth: 50,
  mouthWidth: 60,
  leftEar: 40,
  rightEar: 40,
  faceShape: 75,
  jawline: 120,
  faceSymmetry: 85,
  eyeDistance: 55,
};

export function faceArea(face: FaceDetectionResult): number {
  return face.boundingBox.width * face.boundingBox.height;
}

export function sortFacesBySize(faces: FaceDetectionResult[]): FaceDetectionResult[] {
  return [...faces].sort((a, b) => faceArea(b) - faceArea(a));
}

/**
 * Crop one detected face from a video frame or still image into a CapturedFace.
 * Returns null when the face is a duplicate of an already captured sample.
 */
export function captureFaceFromSource(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  faceResult: FaceDetectionResult,
  existingFaces: CapturedFace[],
  canvas: HTMLCanvasElement
): CapturedFace | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || sourceWidth <= 0 || sourceHeight <= 0) return null;

  const { boundingBox, landmarks } = faceResult;
  const existingFacesWithLandmarks = existingFaces
    .filter(f => f.rawLandmarks)
    .map(f => ({ landmarks: f.rawLandmarks as NormalizedLandmark[] }));

  if (isDuplicateFace(landmarks, existingFacesWithLandmarks, 0.5)) {
    return null;
  }

  const padding = 0.1;
  const cropX = Math.max(0, (boundingBox.x - padding) * sourceWidth);
  const cropY = Math.max(0, (boundingBox.y - padding) * sourceHeight);
  const cropW = Math.min(sourceWidth - cropX, (boundingBox.width + padding * 2) * sourceWidth);
  const cropH = Math.min(sourceHeight - cropY, (boundingBox.height + padding * 2) * sourceHeight);

  canvas.width = 400;
  canvas.height = 400;
  ctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, 400, 400);

  const imageData = canvas.toDataURL('image/jpeg', 0.8);
  const metrics = extractFaceMetrics(landmarks);
  const safeMetrics = metrics || FALLBACK_METRICS;
  const faceId = `face-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  const cropLandmarks = landmarks.map(point => ({
    x: ((point.x * sourceWidth) - cropX) / cropW,
    y: ((point.y * sourceHeight) - cropY) / cropH,
    z: point.z,
  }));
  const featureCrops = createFeatureCropsFromCanvas(canvas, cropLandmarks, safeMetrics, faceId);

  return {
    id: faceId,
    imageData,
    timestamp: Date.now(),
    rawLandmarks: landmarks,
    cropLandmarks,
    featureCrops,
    landmarks: safeMetrics,
  };
}

export function loadImageFromFile(file: File): Promise<{ image: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, objectUrl });
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('无法读取这张照片'));
    };
    image.src = objectUrl;
  });
}

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

export function validateUploadFile(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    return `${file.name} 不是 JPG / PNG / WebP 图片`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `${file.name} 超过 12MB`;
  }
  return null;
}
