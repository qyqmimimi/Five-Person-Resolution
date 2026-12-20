import React, { useState, useEffect, useCallback } from 'react';
import { SystemPhase, CapturedFace, SelectionState, AnimationPhase } from './types';
import { REQUIRED_FACES } from './constants';
import CameraView from './components/CameraView';
import AnalysisDisplay from './components/AnalysisDisplay';
import AssemblyResult from './components/AssemblyResult';
import Header from './components/Header';
import { generateImageWithDashScope } from './services/dashscope';
import { createCompositeGrid, createSelectedFeatureBoard } from './utils/imageUtils';
import { FEATURE_DEFINITIONS } from './utils/featureDefinitions';

const App: React.FC = () => {
  const [phase, setPhase] = useState<SystemPhase>(SystemPhase.INTRODUCTION);
  const [faces, setFaces] = useState<CapturedFace[]>([]);
  const [currentSelections, setCurrentSelections] = useState<SelectionState[]>([]);
  const [processingFeatureIdx, setProcessingFeatureIdx] = useState<number>(-1);
  const [animationPhase, setAnimationPhase] = useState<AnimationPhase>('FLASH');
  const [aiNarration, setAiNarration] = useState<string>("");
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  const handleCapture = useCallback((captured: CapturedFace | CapturedFace[]) => {
    setFaces(prev => {
      if (prev.length >= REQUIRED_FACES) return prev;

      let updated: CapturedFace[];
      if (Array.isArray(captured)) {
        updated = [...prev, ...captured].slice(0, REQUIRED_FACES);
      } else {
        updated = [...prev, captured];
      }

      if (updated.length >= REQUIRED_FACES) {
        setTimeout(() => setPhase(SystemPhase.ANALYSIS), 800);
      }
      return updated;
    });
  }, []);

  const resetSystem = useCallback(() => {
    setFaces([]);
    setCurrentSelections([]);
    setProcessingFeatureIdx(-1);
    setAiNarration("");
    setGeneratedImageUrl("");
    setIsGenerating(false);
    setPhase(SystemPhase.CAPTURE);
  }, []);

  useEffect(() => {
    if (phase === SystemPhase.ANALYSIS) {
      let idx = 0;
      const features: SelectionState[] = [];

      const runFeatureAnimation = () => {
        if (idx >= FEATURE_DEFINITIONS.length) {
          setTimeout(() => setPhase(SystemPhase.ASSEMBLY), 1000);
          return;
        }

        setProcessingFeatureIdx(idx);
        const definition = FEATURE_DEFINITIONS[idx];

        // Phase 1: FLASH (0.15s)
        setAnimationPhase('FLASH');

        setTimeout(() => {
          // Phase 2: CALCULATE (0.35s)
          setAnimationPhase('CALCULATE');

          const values = faces.map(face => face.landmarks[definition.metricKey]);
          const sum = values.reduce((a, b) => a + b, 0);
          const mean = sum / values.length;

          let minDiff = Infinity;
          let winnerId = faces[0].id;
          let sourceFaceIndex = 0;
          faces.forEach((face, faceIndex) => {
            const diff = Math.abs(face.landmarks[definition.metricKey] - mean);
            if (diff < minDiff) {
              minDiff = diff;
              winnerId = face.id;
              sourceFaceIndex = faceIndex;
            }
          });

          setTimeout(() => {
            // Phase 3: SELECT (0.2s)
            setAnimationPhase('SELECT');
            const winner = faces[sourceFaceIndex];
            features.push({
              featureKey: definition.key,
              winningFaceId: winnerId,
              meanValue: mean,
              winningCrop: winner.featureCrops[definition.key],
              sourceFaceIndex,
              differenceFromMean: minDiff,
            });
            setCurrentSelections([...features]);

            setTimeout(() => {
              // Phase 4: DIM (0.13s) then next feature
              setAnimationPhase('DIM');

              setTimeout(() => {
                idx++;
                runFeatureAnimation();
              }, 130);
            }, 200);
          }, 350);
        }, 150);
      };

      runFeatureAnimation();
    }
  }, [phase, faces]);

  useEffect(() => {
    if (phase === SystemPhase.ASSEMBLY && !generatedImageUrl && !isGenerating && !aiNarration) {
      const generateResolution = async () => {
        setIsGenerating(true);
        try {
          // 1. Create source-face grid and selected-component board
          const gridImage = await createCompositeGrid(faces);
          const guide = currentSelections.map(s =>
  s.featureKey + ' = #' + (s.sourceFaceIndex + 1)
).join(', ');

const prompt = `Create one photorealistic frontal passport portrait of one new person.

Reference positions are #1 #2 #3 across the top and #4 #5 across the bottom.

Use these references for feature shape and proportions only: ${guide}.

Render the entire head anew in one exposure with continuous skin texture, fine pores, coherent skin tone and soft natural shading across the eyes, nose, cheeks and jaw.

Center the face against a plain light gray background.

No grid, pasted regions, rectangular edges, seams or labels.`;

const images = [gridImage];
          const imageUrl = await generateImageWithDashScope(prompt, images);
          setGeneratedImageUrl(imageUrl);

          setAiNarration("SYNTHESIS COMPLETE. SELECTED COMPONENTS HAVE BEEN FUSED INTO A SINGLE COLLECTIVE FACE.");

        } catch (e: any) {
          console.error("AI Generation Error:", e);
          setAiNarration(`SYSTEM ERROR: ${e.message || "SYNTHESIS_FAILURE"}`);
        } finally {
          setIsGenerating(false);
        }
      };
      generateResolution();
    }
  }, [phase, faces, currentSelections, generatedImageUrl, isGenerating, aiNarration]);

  const isIntroduction = phase === SystemPhase.INTRODUCTION;
  const isCapture = phase === SystemPhase.CAPTURE;
  const isFramedStage =
    isIntroduction ||
    isCapture ||
    phase === SystemPhase.ANALYSIS ||
    phase === SystemPhase.ASSEMBLY;

  return (
    <div
      className={`h-screen relative overflow-hidden flex flex-col bg-black text-[#00ffcc] ${
        isFramedStage ? 'p-0' : 'p-4 md:p-6'
      }`}
    >
      {!isFramedStage && (
        <>
          <div className="crt-overlay fixed inset-0 z-50 pointer-events-none opacity-20"></div>
          <div className="scanline"></div>
          <Header />
        </>
      )}

      <main
        className={`flex-1 overflow-hidden flex flex-col ${
          isFramedStage ? 'mt-0' : 'mt-4'
        }`}
      >
        {isIntroduction && (
          <div className="flex-1 w-full h-full flex items-center justify-center bg-black">
            <div
              className="relative shrink-0"
              style={{
                width: 'min(100vw, calc(100vh * 1024 / 576))',
                height: 'min(100vh, calc(100vw * 576 / 1024))',
              }}
            >
              <img
                src="/cover.jpg?v=2"
                alt="Five-Person Resolution"
                className="absolute inset-0 w-full h-full object-fill select-none pointer-events-none"
                draggable={false}
              />
              <button
                type="button"
                onClick={() => setPhase(SystemPhase.CAPTURE)}
                aria-label="Start Observation"
                className="absolute left-1/2 top-[75%] z-10 h-[18%] w-[52%] -translate-x-1/2 -translate-y-1/2 cursor-pointer border-0 bg-transparent outline-none shadow-none focus:outline-none focus-visible:outline-none"
              />
              <p className="absolute left-1/2 bottom-[6%] z-10 w-[80%] -translate-x-1/2 text-center text-[9px] md:text-[10px] leading-relaxed text-white/75 font-mono uppercase tracking-wide">
                By continuing, you agree that captured or uploaded face photos are sent to Alibaba Cloud DashScope only to synthesize the final collective portrait. Photos are not stored by this app after synthesis.
              </p>
            </div>
          </div>
        )}

        {phase === SystemPhase.CAPTURE && (
          <CameraView onCapture={handleCapture} faces={faces} />
        )}

        {phase === SystemPhase.ANALYSIS && (
          <AnalysisDisplay
            faces={faces}
            selections={currentSelections}
            activeIdx={processingFeatureIdx}
            animationPhase={animationPhase}
          />
        )}

        {phase === SystemPhase.ASSEMBLY && (
          <AssemblyResult
            faces={faces}
            selections={currentSelections}
            narration={aiNarration}
            generatedImage={generatedImageUrl}
            isGenerating={isGenerating}
            onReset={resetSystem}
          />
        )}
      </main>

      {!isFramedStage && (
        <footer className="mt-4 flex justify-between items-end border-t border-[#00ffcc]/10 pt-2 text-[8px] opacity-40 font-mono">
          <div>SYS.AUTONOMOUS.FACIAL.HARVEST_V5.0</div>
          <div className="text-right">
            STORAGE: {faces.length * 2.4}MB / 12.0MB<br />
            STATUS: {phase}
          </div>
        </footer>
      )}
    </div>
  );
};

export default App;
