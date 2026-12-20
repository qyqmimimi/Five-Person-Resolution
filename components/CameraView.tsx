import React, { useRef, useEffect, useState, useCallback } from 'react';
import { CapturedFace } from '../types';
import { REQUIRED_FACES } from '../constants';
import {
  initializeFaceLandmarker,
  detectFaces,
  detectFacesFromImage,
  FaceDetectionResult
} from '../services/faceDetection';
import { FACE_CONNECTIONS } from '../utils/faceMetrics';
import {
  captureFaceFromSource,
  loadImageFromFile,
  sortFacesBySize,
  validateUploadFile,
} from '../utils/captureFace';

interface CameraViewProps {
  onCapture: (captured: CapturedFace | CapturedFace[]) => void;
  faces: CapturedFace[];
}

function formatLocalTimestamp(date: Date): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.` +
    `${pad(date.getMilliseconds(), 3)}`
  );
}

const CameraView: React.FC<CameraViewProps> = ({ onCapture, faces }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const animationRef = useRef<number>(0);
  const facesRef = useRef(faces);
  facesRef.current = faces;

  const [isReady, setIsReady] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [isMediaPipeReady, setIsMediaPipeReady] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isGroupMode, setIsGroupMode] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadPreview, setUploadPreview] = useState<{url:string,count:number} | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [scanPulse, setScanPulse] = useState(0);
  const [detectedFaces, setDetectedFaces] = useState<FaceDetectionResult[]>([]);
  const detectedFacesRef = useRef<FaceDetectionResult[]>([]);
  const [faceCount, setFaceCount] = useState(0);
  const [autoCapture, setAutoCapture] = useState(false);
  const [localTime, setLocalTime] = useState(() => formatLocalTimestamp(new Date()));

  useEffect(() => {
    async function setupCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: 1280, height: 720 }
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadeddata = () => {
            setIsReady(true);
          };
        }
      } catch (err) {
        console.error('Camera access denied:', err);
        setCameraError(true);
      }
    }
    setupCamera();
  }, []);

  useEffect(() => {
    async function initMediaPipe() {
      try {
        await initializeFaceLandmarker();
        setIsMediaPipeReady(true);
        console.log('✅ MediaPipe ready');
      } catch (err) {
        console.error('MediaPipe initialization failed:', err);
      }
    }
    initMediaPipe();
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setLocalTime(formatLocalTimestamp(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const drawFaceOverlay = useCallback((faces: FaceDetectionResult[], photo?: HTMLImageElement) => {
    if (!overlayCanvasRef.current || !videoRef.current) return;

    const canvas = photo ? document.createElement('canvas') : overlayCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const video = videoRef.current;
    const scale = photo ? Math.min(1,1600/Math.max(photo.naturalWidth,photo.naturalHeight)) : 1;
    canvas.width = photo ? photo.naturalWidth*scale : video.videoWidth;
    canvas.height = photo ? photo.naturalHeight*scale : video.videoHeight;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if(photo) ctx.drawImage(photo,0,0,canvas.width,canvas.height);
    faces.forEach((face, index) => {
      const { boundingBox, landmarks } = face;

      ctx.strokeStyle = photo ? '#ff438c' : '#8B084155';
      ctx.lineWidth = photo ? Math.max(2,canvas.width/450) : 1;

      if (landmarks.length >= 478) {
        ctx.beginPath();
        FACE_CONNECTIONS.faceOval.forEach((idx, i) => {
          if (landmarks[idx]) {
            const x = landmarks[idx].x * canvas.width;
            const y = landmarks[idx].y * canvas.height;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        });
        ctx.closePath();
        ctx.stroke();

        [FACE_CONNECTIONS.leftEye, FACE_CONNECTIONS.rightEye].forEach(eyePoints => {
          ctx.beginPath();
          eyePoints.forEach((idx, i) => {
            if (landmarks[idx]) {
              const x = landmarks[idx].x * canvas.width;
              const y = landmarks[idx].y * canvas.height;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
          });
          ctx.stroke();
        });

        ctx.strokeStyle = photo ? '#ff438c' : '#8B084188';
        ctx.beginPath();
        FACE_CONNECTIONS.outerLips.forEach((idx, i) => {
          if (landmarks[idx]) {
            const x = landmarks[idx].x * canvas.width;
            const y = landmarks[idx].y * canvas.height;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        });
        ctx.stroke();
      }

      ctx.strokeStyle = '#8B0841';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        boundingBox.x * canvas.width,
        boundingBox.y * canvas.height,
        boundingBox.width * canvas.width,
        boundingBox.height * canvas.height
      );

      ctx.fillStyle = '#8B0841';
      const keyPoints = [468, 473, 4, 61, 291];
      keyPoints.forEach(pointIndex => {
        if (landmarks[pointIndex]) {
          const point = landmarks[pointIndex];
          ctx.beginPath();
          ctx.arc(point.x * canvas.width, point.y * canvas.height, 4, 0, 2 * Math.PI);
          ctx.fill();
        }
      });

      ctx.fillStyle = '#8B0841';
      ctx.font = 'bold 14px JetBrains Mono';
      ctx.fillText(
        `FACE_${index + 1}`,
        boundingBox.x * canvas.width,
        boundingBox.y * canvas.height - 8
      );
    });
    if(photo) setUploadPreview({url:canvas.toDataURL('image/jpeg',0.94),count:faces.length});
  }, []);

  useEffect(() => {
    if (!isReady || !isMediaPipeReady || !videoRef.current || isUploading) return;

    let lastTime = 0;
    const detectLoop = () => {
      if (!videoRef.current) return;

      const now = performance.now();
      if (now - lastTime > 100) {
        const results = detectFaces(videoRef.current, now);
        setDetectedFaces(results);
        detectedFacesRef.current = results;
        setFaceCount(results.length);
        lastTime = now;
        drawFaceOverlay(results);
      }

      animationRef.current = requestAnimationFrame(detectLoop);
    };

    detectLoop();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isReady, isMediaPipeReady, isUploading, drawFaceOverlay]);

  useEffect(() => {
    const anim = setInterval(() => setScanPulse(p => (p + 1) % 100), 50);
    return () => clearInterval(anim);
  }, []);

  const captureSingleFace = useCallback((faceResult: FaceDetectionResult) => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const newFace = captureFaceFromSource(
      video,
      video.videoWidth,
      video.videoHeight,
      faceResult,
      faces,
      canvasRef.current
    );
    if (!newFace) {
      console.log('⚠️ Duplicate face detected, skipping capture');
      return;
    }

    console.log('📸 Face captured:', newFace.id);
    onCapture(newFace);
  }, [onCapture, faces]);

  useEffect(() => {
    if (uploadPreview || isUploading || !autoCapture || !isReady || !isMediaPipeReady || faces.length >= REQUIRED_FACES || isGroupMode) return;

    const interval = setInterval(() => {
      const currentFaces = detectedFacesRef.current;
      const remainingSlots = REQUIRED_FACES - faces.length;

      if (remainingSlots > 0 && currentFaces.length > 0) {
        console.log('🔄 Auto-capture attempt:', currentFaces.length, 'faces detected,', remainingSlots, 'slots remaining');
        setIsScanning(true);

        const facesToCapture = currentFaces.slice(0, remainingSlots);
        facesToCapture.forEach((face, index) => {
          setTimeout(() => captureSingleFace(face), index * 100);
        });

        setTimeout(() => setIsScanning(false), 500);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [uploadPreview, isUploading, autoCapture, isReady, isMediaPipeReady, faces.length, isGroupMode, captureSingleFace]);

  const triggerGroupScan = useCallback(() => {
    if (isDetecting || detectedFaces.length === 0) return;

    setIsDetecting(true);
    setIsScanning(true);

    setTimeout(() => {
      const facesToCapture = detectedFaces.slice(0, REQUIRED_FACES - faces.length);
      facesToCapture.forEach(face => captureSingleFace(face));

      setIsDetecting(false);
      setIsScanning(false);
    }, 1000);
  }, [isDetecting, detectedFaces, faces.length, captureSingleFace]);

  const processUploadFiles = useCallback(async (fileList: FileList | File[]) => {
    const filesToProcess = Array.from(fileList);
    if (filesToProcess.length === 0) return;
    if (!isMediaPipeReady) {
      setStatusMessage('人脸模型还在加载，请稍后再上传');
      return;
    }
    if (facesRef.current.length >= REQUIRED_FACES) {
      setStatusMessage('样本已满，无法继续上传');
      return;
    }
    if (!canvasRef.current) return;

    setIsUploading(true);
    setIsScanning(true);
    setStatusMessage('正在识别上传照片中的人脸…');

    let added = 0;
    const notes: string[] = [];

    try {
      for (const file of filesToProcess) {
        if (facesRef.current.length >= REQUIRED_FACES) break;

        const invalid = validateUploadFile(file);
        if (invalid) {
          notes.push(invalid);
          continue;
        }

        let image: HTMLImageElement;
        let objectUrl = '';
        try {
          const loaded = await loadImageFromFile(file);
          image = loaded.image;
          objectUrl = loaded.objectUrl;
        } catch {
          notes.push(`${file.name} 无法打开`);
          continue;
        }

        URL.revokeObjectURL(objectUrl);
        const detected = sortFacesBySize(await detectFacesFromImage(image));
        drawFaceOverlay(detected,image);
        if (detected.length === 0) {
          notes.push(`${file.name} 未检测到人脸`);
          continue;
        }

        const remaining = REQUIRED_FACES - facesRef.current.length;
        const selected = detected.slice(0, remaining);
        let capturedFromFile = 0;

        for (const face of selected) {
          if (facesRef.current.length >= REQUIRED_FACES) break;
          const captured = captureFaceFromSource(
            image,
            image.naturalWidth || image.width,
            image.naturalHeight || image.height,
            face,
            [],
            canvasRef.current
          );
          if (!captured) {
            notes.push(`${file.name} 人脸裁剪失败，已跳过`);
            continue;
          }
          onCapture(captured);
          facesRef.current = [...facesRef.current, captured].slice(0, REQUIRED_FACES);
          capturedFromFile += 1;
          added += 1;
        }

        if (capturedFromFile === 0 && detected.length > 0) {
          notes.push(`${file.name} 没有新增可用人脸`);
        }
      }

      if (added > 0) {
        const leftover = notes.length > 0 ? `；${notes[0]}` : '';
        setStatusMessage(`已从照片加入 ${added} 张人脸${leftover}`);
      } else {
        setStatusMessage(notes[0] || '没有从照片中采集到可用人脸');
      }
    } catch (error) {
      console.error('Upload processing failed:', error);
      setStatusMessage('上传处理失败，请换一张清晰的正面照片');
    } finally {
      setIsUploading(false);
      setIsScanning(false);

      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [isMediaPipeReady, onCapture, drawFaceOverlay]);

  const openFilePicker = useCallback(() => {
    if (isUploading || isDetecting || faces.length >= REQUIRED_FACES) return;
    fileInputRef.current?.click();
  }, [faces.length, isDetecting, isUploading]);

  return (
    <div className="flex-1 w-full h-full flex items-center justify-center bg-black">
      <div
        className="relative shrink-0"
        style={{
          width: 'min(100vw, calc(100vh * 2000 / 1125))',
          height: 'min(100vh, calc(100vw * 1125 / 2000))',
        }}
      >
        <img
          src="/recording.png?v=rec2"
          alt="Recording frame"
          className="absolute inset-0 w-full h-full object-fill select-none pointer-events-none"
          draggable={false}
        />

        {/* Top-right live feed */}
        <div className="absolute right-[7%] top-[5.2%] z-30 w-[18%] text-right pointer-events-none">
          <div className="text-[clamp(6px,0.85vw,10px)] font-bold tracking-widest text-[#04A99A]">
            {uploadPreview ? 'PHOTO' : 'LIVE_FEED'}
          </div>
          <div className="text-[clamp(5px,0.7vw,8px)] font-mono uppercase text-[#04A99A] opacity-90">
            {localTime}
          </div>
        </div>

        {/* Left sample column — sits in the narrow left strip */}
        <div
          className="absolute z-30 flex flex-col"
          style={{
            left: '5.8%',
            top: '15%',
            width: '10%',
            height: '64%',
          }}
        >
          <div className="shrink-0 pb-[4%] text-[clamp(5px,0.72vw,9px)] font-bold tracking-tighter text-[#8B0841] uppercase">
            Samples_Buffer
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-between gap-[3%]">
            {Array.from({ length: REQUIRED_FACES }).map((_, i) => {
              const face = faces[i];
              return (
                <div
                  key={face?.id ?? `slot-${i}`}
                  className="relative min-h-0 flex-1 overflow-hidden border border-[#8B0841] bg-black/70"
                >
                  {face ? (
                    <img
                      src={face.imageData}
                      alt={`Sample ${i + 1}`}
                      className="absolute inset-0 h-full w-full object-cover object-center"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-[6%]">
                      <div className="h-[28%] aspect-square rounded-full border border-[#8B0841]/80" />
                      <span className="text-[clamp(5px,0.65vw,8px)] uppercase tracking-wide text-[#8B0841]/90">
                        Null
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/*
          Main camera viewport — clipped strictly inside the magenta rectangle
          of recording-2 (inset from decorative outer frame).
        */}
        <div
          className={`absolute z-10 overflow-hidden ${isDragging ? 'ring-2 ring-[#8B0841]' : ''}`}
          style={{
            left: '17.4%',
            top: '14.2%',
            width: '75.2%',
            height: '66.8%',
          }}
          onDragEnter={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            if (event.currentTarget.contains(event.relatedTarget as Node)) return;
            setIsDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            if (event.dataTransfer.files?.length) {
              void processUploadFiles(event.dataTransfer.files);
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files?.length) {
                void processUploadFiles(event.target.files);
              }
            }}
          />
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`absolute inset-0 h-full w-full object-cover ${
              isReady && !uploadPreview ? 'opacity-80' : 'opacity-0'
            }`}
          />
          {uploadPreview && (
            <img
              src={uploadPreview.url}
              title="点击返回摄像头"
              onClick={() => setUploadPreview(null)}
              alt="Uploaded preview"
              className="absolute inset-0 h-full w-full object-contain bg-black cursor-pointer"
            />
          )}
          <canvas ref={canvasRef} className="hidden" />
          <canvas
            ref={overlayCanvasRef} hidden={!!uploadPreview}
            className="absolute inset-0 h-full w-full object-cover pointer-events-none"
          />

          {!isMediaPipeReady && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60">
              <p className="animate-pulse font-mono uppercase text-[clamp(10px,1.2vw,14px)] text-[#8B0841]">
                Loading_MediaPipe_Model...
              </p>
            </div>
          )}

          {isMediaPipeReady && !isReady && !uploadPreview && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 px-4 text-center pointer-events-none">
              <p className="animate-pulse font-mono uppercase text-[clamp(10px,1.4vw,16px)] text-[#8B0841]">
                {cameraError ? 'Camera_Unavailable' : 'Initializing_Optical_Array...'}
              </p>
              <p className="font-mono text-[clamp(8px,1vw,12px)] uppercase tracking-wide text-[#8B0841]/80">
                可点击 Capture 选择照片，或把照片拖进此区域
              </p>
            </div>
          )}

          {isDragging && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70">
              <p className="font-mono text-[clamp(10px,1.3vw,16px)] font-bold uppercase tracking-widest text-[#8B0841]">
                Drop photos to harvest faces
              </p>
            </div>
          )}

          {statusMessage && (
            <div className="absolute left-[2%] right-[2%] top-[2%] z-40 pointer-events-none">
              <p className="inline-block max-w-full bg-black/75 px-2 py-1 font-mono text-[clamp(7px,0.85vw,11px)] uppercase tracking-wide text-[#8B0841]">
                {statusMessage}
              </p>
            </div>
          )}

          <div className="absolute inset-0 z-10 pointer-events-none">
            <div
              className={`absolute border border-[#8B0841]/80 transition-all duration-700 ease-in-out ${
                isScanning ? 'opacity-100 scale-100' : 'opacity-25 scale-95'
              }`}
              style={{
                top: isScanning ? (isGroupMode ? '12%' : '18%') : '22%',
                left: isScanning ? (isGroupMode ? '8%' : '22%') : '28%',
                width: isScanning ? (isGroupMode ? '84%' : '56%') : '44%',
                height: isScanning ? (isGroupMode ? '72%' : '58%') : '48%',
              }}
            >
              <div className="absolute -top-1 -left-1 h-3 w-3 border-l-2 border-t-2 border-[#8B0841]" />
              <div className="absolute -bottom-1 -right-1 h-3 w-3 border-r-2 border-b-2 border-[#8B0841]" />
              <div className="absolute -top-5 left-0">
                <span className="bg-[#8B0841] px-1 text-[clamp(6px,0.7vw,9px)] font-bold uppercase text-white">
                  {isDetecting ? 'MEDIAPIPE_PROCESSING' : (isGroupMode ? 'ENSEMBLE_LOCK' : 'TRACKING')}
                </span>
              </div>
            </div>
            <div
              className="absolute left-0 h-px w-full bg-[#8B0841]/40"
              style={{ top: `${scanPulse}%` }}
            />
          </div>

          {/* Bottom controls inside camera rectangle */}
          <div className="absolute bottom-[2.5%] left-[1.2%] right-[1.2%] z-30 flex items-end justify-between gap-2">
            <div className="flex flex-wrap items-center gap-[0.6vw]">
              <button
                type="button"
                onClick={() => setAutoCapture(!autoCapture)}
                className={`min-w-[5.5vw] border border-[#8B0841] px-[0.9vw] py-[0.45vw] text-[clamp(7px,0.9vw,11px)] font-bold uppercase outline-none ${
                  autoCapture
                    ? 'bg-[#8B0841] text-white'
                    : 'bg-black/50 text-[#8B0841]'
                }`}
              >
                {autoCapture ? 'AUTO: ON' : 'AUTO: OFF'}
              </button>
              <button
                type="button"
                onClick={() => setIsGroupMode(!isGroupMode)}
                className={`min-w-[8vw] border border-[#8B0841] px-[0.9vw] py-[0.45vw] text-[clamp(7px,0.9vw,11px)] font-bold uppercase outline-none ${
                  isGroupMode
                    ? 'bg-[#8B0841] text-white'
                    : 'bg-black/50 text-[#8B0841]'
                }`}
              >
                {isGroupMode ? 'MODE: ENSEMBLE' : 'MODE: SEQUENTIAL'}
              </button>
              <button
                type="button"
                onClick={openFilePicker}
                disabled={
                  isUploading ||
                  isDetecting ||
                  !isMediaPipeReady ||
                  faces.length >= REQUIRED_FACES
                }
                className="min-w-[5.5vw] border border-[#8B0841] bg-[#8B0841] px-[0.9vw] py-[0.45vw] text-[clamp(7px,0.9vw,11px)] font-bold uppercase text-white outline-none disabled:opacity-40 disabled:cursor-not-allowed"
              >
                CAPTURE
              </button>
              {isGroupMode && (
                <button
                  type="button"
                  onClick={triggerGroupScan}
                  disabled={!!uploadPreview || isUploading || isDetecting || detectedFaces.length === 0 || faces.length >= REQUIRED_FACES}
                  className="border border-[#8B0841] bg-[#8B0841] px-[1vw] py-[0.45vw] text-[clamp(7px,0.9vw,11px)] font-bold uppercase text-white outline-none disabled:opacity-50"
                >
                  {isDetecting
                    ? 'ANALYZING...'
                    : `CAPTURE ${Math.min(detectedFaces.length, REQUIRED_FACES - faces.length)} FACES`}
                </button>
              )}
            </div>

            <div className="text-right">
              <div className="font-mono text-[clamp(6px,0.8vw,10px)] uppercase tracking-widest text-[#8B0841]">
                DETECTED: {uploadPreview?.count ?? faceCount} / REQUIRED: {REQUIRED_FACES}
              </div>
              <div className="text-[clamp(16px,2.4vw,30px)] font-black italic uppercase leading-none tracking-tighter text-[#8B0841]">
                {isUploading || isDetecting ? 'HARVESTING' : (faces.length >= REQUIRED_FACES ? 'BUFFER_FULL' : `BUF_0${faces.length + 1}`)}
              </div>
            </div>
          </div>
        </div>

        {/* Footer status — right side */}
        <div className="absolute right-[7%] bottom-[6.2%] z-30 text-right pointer-events-none">
          <div className="font-mono text-[clamp(5px,0.72vw,8px)] leading-tight text-[#D19800]">
            STORAGE: {(faces.length * 2.4).toFixed(1)}MB / 12.0MB
            <br />
            STATUS: CAPTURE
          </div>
        </div>
      </div>
    </div>
  );
};

export default CameraView;
