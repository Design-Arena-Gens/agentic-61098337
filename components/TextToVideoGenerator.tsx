"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type PaletteOption = "vibrant" | "nocturne" | "sunrise";

type GeneratorState =
  | "idle"
  | "preparing"
  | "generating"
  | "ready"
  | "unsupported"
  | "error";

type GeneratorOptions = {
  duration: number;
  wordsPerScene: number;
  palette: PaletteOption;
};

const DEFAULT_OPTIONS: GeneratorOptions = {
  duration: 6,
  wordsPerScene: 3,
  palette: "vibrant",
};

const FPS = 30;
const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 540;

const palettes: Record<PaletteOption, { background: string[]; accents: string[] }> = {
  vibrant: {
    background: ["#1e1b4b", "#312e81", "#f43f5e"],
    accents: ["#f472b6", "#facc15", "#34d399", "#38bdf8"],
  },
  nocturne: {
    background: ["#020617", "#0f172a", "#1e293b"],
    accents: ["#38bdf8", "#a855f7", "#22d3ee", "#f472b6"],
  },
  sunrise: {
    background: ["#7dd3fc", "#f9a8d4", "#fde68a"],
    accents: ["#fb7185", "#f97316", "#facc15", "#34d399"],
  },
};

const SUPPORTED_MIME_TYPES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash *= 16777619;
  }
  return hash >>> 0;
}

function createSeeder(seed: string) {
  let state = hashString(seed);
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function findSupportedMimeType(): string | null {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return null;
  }

  for (const type of SUPPORTED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }

  return null;
}

function segmentWords(words: string[], wordsPerScene: number) {
  if (wordsPerScene <= 0) return [words.join(" ")];
  const segments: string[] = [];
  for (let i = 0; i < words.length; i += wordsPerScene) {
    segments.push(words.slice(i, i + wordsPerScene).join(" "));
  }
  return segments;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [""];
  }

  const lines: string[] = [];
  let currentLine = "";

  words.forEach((word, index) => {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }

    if (index === words.length - 1) {
      lines.push(currentLine);
    }
  });

  return lines;
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  frame: number,
  totalFrames: number,
  segments: string[],
  options: GeneratorOptions,
  seedKey: string,
  particles: Array<{
    baseRadius: number;
    orbitRadius: number;
    speed: number;
    phase: number;
  }>
) {
  const { width, height } = ctx.canvas;
  const palette = palettes[options.palette];
  const progress = frame / totalFrames;
  const sceneProgress = progress * segments.length;
  const sceneIndex = Math.min(segments.length - 1, Math.floor(sceneProgress));
  const localSceneProgress = sceneProgress - sceneIndex;
  const segmentText = segments[sceneIndex];
  const swirlOffset = Math.sin(progress * Math.PI * 2) * 0.5 + 0.5;

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  palette.background.forEach((color, index) => {
    const baseStop = index / Math.max(1, palette.background.length - 1);
    const offset = baseStop + Math.sin(progress * Math.PI * 2 + index) * 0.05;
    gradient.addColorStop(Math.min(1, Math.max(0, offset)), color);
  });

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = 0.35 + localSceneProgress * 0.25;
  const rayCount = 12;
  for (let i = 0; i < rayCount; i += 1) {
    const angle = (i / rayCount) * Math.PI * 2 + swirlOffset * Math.PI;
    const rayX = width / 2 + Math.cos(angle) * width * 0.3;
    const rayY = height / 2 + Math.sin(angle) * height * 0.3;
    const rayGradient = ctx.createRadialGradient(rayX, rayY, 0, rayX, rayY, width * 0.8);
    const accentColor = palette.accents[i % palette.accents.length];
    rayGradient.addColorStop(0, `${accentColor}55`);
    rayGradient.addColorStop(1, "transparent");
    ctx.fillStyle = rayGradient;
    ctx.beginPath();
    ctx.ellipse(rayX, rayY, width * 0.5, height * 0.5, angle, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  particles.forEach((particle, index) => {
    const orbitProgress = progress * particle.speed + particle.phase;
    const orbitX = width / 2 + Math.cos(orbitProgress * Math.PI * 2) * particle.orbitRadius;
    const orbitY = height / 2 + Math.sin(orbitProgress * Math.PI * 2) * particle.orbitRadius * 0.6;
    const radius = particle.baseRadius * (0.5 + localSceneProgress * 0.6);
    const orbGradient = ctx.createRadialGradient(orbitX, orbitY, 0, orbitX, orbitY, radius);
    const accentColor = palette.accents[(index + Math.floor(progress * 10)) % palette.accents.length];
    orbGradient.addColorStop(0, `${accentColor}dd`);
    orbGradient.addColorStop(1, "transparent");

    ctx.fillStyle = orbGradient;
    ctx.beginPath();
    ctx.arc(orbitX, orbitY, radius, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "white";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 28;
  const fontSize = 54;
  ctx.font = `700 ${fontSize}px 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif`;
  const maxTextWidth = width * 0.7;
  const lines = wrapLines(ctx, segmentText, maxTextWidth);
  const lineHeight = fontSize * 1.22;
  const totalHeight = lines.length * lineHeight;

  const opacity = 0.2 + Math.sin(localSceneProgress * Math.PI) * 0.8;
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));

  lines.forEach((line, index) => {
    const y = height / 2 - totalHeight / 2 + index * lineHeight + lineHeight / 2;
    ctx.fillText(line, width / 2, y);
  });
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
  const metaHeight = 60;
  ctx.fillRect(0, height - metaHeight, width, metaHeight);

  ctx.fillStyle = "white";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = "500 22px 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif";
  ctx.fillText(`Scene ${sceneIndex + 1} · ${segments.length} total`, 40, height - metaHeight / 2);

  ctx.textAlign = "right";
  const slogan = `Generated with narrative seed ${hashString(seedKey) % 10000}`;
  ctx.fillText(slogan, width - 40, height - metaHeight / 2);
  ctx.restore();

  ctx.save();
  const vignette = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * (0.95 - localSceneProgress * 0.1),
    width / 2,
    height / 2,
    Math.max(width, height) * 0.7
  );
  vignette.addColorStop(0, "transparent");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.4)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

export default function TextToVideoGenerator() {
  const [prompt, setPrompt] = useState(
    "A futuristic city waking up at dawn, drone shots gliding between neon towers, people flowing through skybridges"
  );
  const [options, setOptions] = useState<GeneratorOptions>(DEFAULT_OPTIONS);
  const [state, setState] = useState<GeneratorState>(() => {
    if (typeof window === "undefined") return "idle";
    if (typeof window !== "undefined" && typeof MediaRecorder === "undefined") {
      return "unsupported";
    }
    return "idle";
  });
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string>("text-to-video.webm");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const mimeType = useMemo(() => findSupportedMimeType(), []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!mimeType) {
      setState("unsupported");
    }
  }, [mimeType]);

  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const updateOption = useCallback(<K extends keyof GeneratorOptions>(key: K, value: GeneratorOptions[K]) => {
    setOptions((prev) => ({
      ...prev,
      [key]: value,
    }));
  }, []);

  const generateVideo = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      throw new Error("Canvas not available");
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Unable to access drawing context");
    }

    if (!mimeType) {
      setState("unsupported");
      throw new Error("MediaRecorder not supported in this browser");
    }

    const cleanedPrompt = prompt.trim();
    if (!cleanedPrompt) {
      throw new Error("Please describe a scene to get started");
    }

    const words = cleanedPrompt.split(/\s+/).filter(Boolean);
    const segments = segmentWords(words, options.wordsPerScene);
    const totalFrames = Math.max(1, Math.round(options.duration * FPS));

    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;

    const stream = canvas.captureStream(FPS);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
    });

    const chunks: Blob[] = [];
    const recordingPromise = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };
      recorder.onerror = (event) => {
        const error = (event as unknown as { error?: DOMException }).error;
        reject(error ?? new Error("Recording failed"));
      };
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: mimeType }));
      };
    });

    const seedKey = `${cleanedPrompt}-${options.palette}-${options.duration}-${options.wordsPerScene}`;
    const seededRandom = createSeeder(seedKey);
    const particles = Array.from({ length: 24 }, () => ({
      baseRadius: 20 + seededRandom() * 80,
      orbitRadius: 80 + seededRandom() * 220,
      speed: 0.4 + seededRandom() * 1.4,
      phase: seededRandom(),
    }));

    recorder.start();

    for (let frame = 0; frame < totalFrames; frame += 1) {
      drawFrame(ctx, frame, totalFrames, segments, options, seedKey, particles);
      setProgress((frame + 1) / totalFrames);
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 1000 / FPS));
    }

    recorder.stop();
    const blob = await recordingPromise;

    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
    }

    const url = URL.createObjectURL(blob);
    setVideoUrl(url);
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    setVideoName(`text-to-video-${timestamp}.webm`);
    setProgress(1);
  }, [mimeType, options, prompt, videoUrl]);

  const handleGenerate = useCallback(async () => {
    try {
      setError(null);
      setProgress(0);
      setState("preparing");
      await new Promise((resolve) => setTimeout(resolve, 80));
      setState("generating");
      await generateVideo();
      setState("ready");
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to generate video");
      setState("error");
    }
  }, [generateVideo]);

  return (
    <section className="generator">
      <div className="panel">
        <h2>Create a cinematic motion pass</h2>
        <p className="helper">
          Describe motion, lighting, and emotion. The generator transforms your words into
          an animated video clip that mirrors the pacing of your narrative.
        </p>
        <label className="field">
          <span>Scene description</span>
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            rows={6}
            placeholder="Describe visuals, motion, and atmosphere..."
          />
        </label>
        <div className="grid">
          <label className="field">
            <span>Duration ({options.duration}s)</span>
            <input
              type="range"
              min={3}
              max={12}
              value={options.duration}
              onChange={(event) => updateOption("duration", Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span>Words per scene ({options.wordsPerScene})</span>
            <input
              type="range"
              min={2}
              max={6}
              value={options.wordsPerScene}
              onChange={(event) => updateOption("wordsPerScene", Number(event.target.value))}
            />
          </label>
        </div>
        <div className="palettes">
          <span>Color mood</span>
          <div className="palette-row">
            {(Object.keys(palettes) as PaletteOption[]).map((paletteKey) => (
              <button
                key={paletteKey}
                type="button"
                className={`palette ${options.palette === paletteKey ? "active" : ""}`}
                onClick={() => updateOption("palette", paletteKey)}
              >
                <span className="swatches">
                  {palettes[paletteKey].background.map((color) => (
                    <i key={color} style={{ background: color }} />
                  ))}
                </span>
                <span className="label">{paletteKey}</span>
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="cta"
          onClick={handleGenerate}
          disabled={state === "generating" || state === "unsupported"}
        >
          {state === "generating" ? "Rendering..." : "Generate video"}
        </button>
        {state === "unsupported" && (
          <p className="status warning">
            Your browser does not support in-browser video rendering. Please switch to the
            latest Chrome or Edge to try the generator.
          </p>
        )}
        {state === "generating" && (
          <p className="status">Compositing frames ({Math.round(progress * 100)}%)</p>
        )}
        {state === "ready" && (
          <p className="status success">Video ready! Download or preview your clip below.</p>
        )}
        {state === "error" && error && <p className="status warning">{error}</p>}
      </div>

      <div className="preview">
        <div className="canvas-frame">
          <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} />
          {state === "generating" && (
            <div className="overlay">
              <div className="spinner" />
              <span>Rendering frames...</span>
            </div>
          )}
        </div>
        {videoUrl && (
          <div className="output">
            <video controls src={videoUrl} preload="metadata" />
            <a href={videoUrl} download={videoName} className="cta secondary">
              Download WebM
            </a>
          </div>
        )}
      </div>
    </section>
  );
}
