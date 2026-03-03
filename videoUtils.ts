
/**
 * Utility to combine images and an audio buffer into a video file (WebM).
 * This uses the browser's native MediaRecorder and Canvas APIs.
 * Now includes subtitles (narration text) drawn directly onto the video frames.
 */

import { ScriptStep } from './types';

export async function createShortsVideo(
  script: ScriptStep[],
  stepImages: { [key: number]: string },
  audioBuffer: AudioBuffer,
  onProgress?: (progress: number) => void
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const width = 720;
  const height = 1280; // 9:16 aspect ratio
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  // Prepare Audio
  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const source = audioCtx.createBufferSource();
  source.buffer = audioBuffer;
  const dest = audioCtx.createMediaStreamDestination();
  source.connect(dest);

  // Prepare Video Stream
  const canvasStream = canvas.captureStream(30); // 30 FPS
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks()
  ]);

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: 8000000 // 8Mbps for better quality
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const totalDuration = audioBuffer.duration;
  const numScenes = script.length;
  const sceneDuration = totalDuration / numScenes;

  // Pre-load images to avoid flickers
  const imageElements: { [key: number]: HTMLImageElement } = {};
  await Promise.all(
    script.map(async (_, idx) => {
      const src = stepImages[idx];
      if (src) {
        const img = new Image();
        img.src = src;
        await new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve; // Continue even if one fails
        });
        imageElements[idx] = img;
      }
    })
  );

  return new Promise(async (resolve, reject) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      resolve(blob);
    };

    recorder.onerror = reject;

    // Start recording
    recorder.start();
    source.start(0);

    const startTime = Date.now();
    
    const wrapText = (text: string, maxWidth: number) => {
      const words = text.split(' ');
      const lines = [];
      let currentLine = words[0];

      for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const width = ctx.measureText(currentLine + " " + word).width;
        if (width < maxWidth) {
          currentLine += " " + word;
        } else {
          lines.push(currentLine);
          currentLine = word;
        }
      }
      lines.push(currentLine);
      return lines;
    };

    const render = async () => {
      const elapsed = (Date.now() - startTime) / 1000;
      if (elapsed >= totalDuration) {
        recorder.stop();
        source.stop();
        return;
      }

      const sceneIndex = Math.min(
        Math.floor(elapsed / sceneDuration),
        numScenes - 1
      );

      // 1. Draw Background
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);

      // 2. Draw Image
      const img = imageElements[sceneIndex];
      if (img) {
        const imgAspect = img.width / img.height;
        const canvasAspect = width / height;
        let drawW, drawH, drawX, drawY;

        if (imgAspect > canvasAspect) {
          drawH = height;
          drawW = height * imgAspect;
          drawX = (width - drawW) / 2;
          drawY = 0;
        } else {
          drawW = width;
          drawH = width / imgAspect;
          drawX = 0;
          drawY = (height - drawH) / 2;
        }
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      }

      // 3. Draw "Easy News" Header at the Top
      ctx.font = 'bold 60px Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.fillStyle = 'white';
      
      const headerY = 208;
      ctx.strokeText('Easy News', width / 2, headerY);
      ctx.fillText('Easy News', width / 2, headerY);

      // 4. Draw Gradient Overlay for Text Readability (Bottom)
      const gradient = ctx.createLinearGradient(0, height * 0.7, 0, height);
      gradient.addColorStop(0, 'rgba(0,0,0,0)');
      gradient.addColorStop(0.5, 'rgba(0,0,0,0.5)');
      gradient.addColorStop(1, 'rgba(0,0,0,0.8)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, height * 0.7, width, height * 0.3);

      // 5. Draw Subtitles
      const text = script[sceneIndex].narration;
      ctx.font = 'bold 44px Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      
      // Text shadow/outline for visibility
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.fillStyle = 'white';

      const maxWidth = width * 0.85;
      const lines = wrapText(text, maxWidth);
      const lineHeight = 55;
      const bottomPadding = 120;

      lines.reverse().forEach((line, i) => {
        const yPos = height - bottomPadding - (i * lineHeight);
        ctx.strokeText(line, width / 2, yPos);
        ctx.fillText(line, width / 2, yPos);
      });

      // Report progress
      if (onProgress) onProgress(Math.floor((elapsed / totalDuration) * 100));

      requestAnimationFrame(render);
    };

    render();
  });
}
