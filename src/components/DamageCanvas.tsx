import { useEffect, useRef, useState } from 'react';
import { Car } from 'lucide-react';
import { formatPercent, formatSeverityLabel, isSafeImageUrl } from '../utils/domainLogic';
import type { DamageDetection, DamageSeverity } from '../utils/types';

export type OverlayMode = 'combined' | 'boxes' | 'heatmap' | 'photo';

interface DamageCanvasProps {
  imageUrl: string;
  vehicleAlt: string;
  detections: DamageDetection[];
  selectedIndex: number | null;
  onSelectDetection: (index: number | null) => void;
  overlayMode?: OverlayMode;
  onOverlayModeChange?: (mode: OverlayMode) => void;
}

const SEVERITY_BOX_COLORS: Record<DamageSeverity, { stroke: string; bg: string; labelBg: string }> = {
  severe: {
    stroke: '#DC2626',
    bg: 'rgba(220, 38, 38, 0.14)',
    labelBg: '#B91C1C',
  },
  moderate: {
    stroke: '#D97706',
    bg: 'rgba(217, 119, 6, 0.14)',
    labelBg: '#B45309',
  },
  minor: {
    stroke: '#16A34A',
    bg: 'rgba(22, 163, 74, 0.14)',
    labelBg: '#15803D',
  },
};

const OVERLAY_OPTIONS: Array<{ id: OverlayMode; label: string }> = [
  { id: 'combined', label: 'Boxes + Grad-CAM' },
  { id: 'boxes', label: 'Bounding Boxes' },
  { id: 'heatmap', label: 'Grad-CAM' },
  { id: 'photo', label: 'Original Photo' },
];

export function DamageCanvas({
  imageUrl,
  vehicleAlt,
  detections,
  selectedIndex,
  onSelectDetection,
  overlayMode: controlledMode,
  onOverlayModeChange,
}: DamageCanvasProps) {
  const [internalMode, setInternalMode] = useState<OverlayMode>('combined');
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.55);
  const [imgError, setImgError] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const mode = controlledMode ?? internalMode;
  const setMode = (next: OverlayMode) => {
    setInternalMode(next);
    onOverlayModeChange?.(next);
  };

  const showBoxes = mode === 'combined' || mode === 'boxes';
  const showHeatmap = mode === 'combined' || mode === 'heatmap';

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  // Render realistic multi-peak Grad-CAM thermal activation map onto canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 640;
    const height = 480;
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);

    if (!showHeatmap || detections.length === 0) return;

    // Offscreen scalar activation accumulator
    const energy = new Float32Array(width * height);
    for (const det of detections) {
      const cx = ((det.boxX + det.boxW / 2) / 100) * width;
      const cy = ((det.boxY + det.boxH / 2) / 100) * height;
      const rx = Math.max(24, ((det.boxW / 100) * width) * 0.56);
      const ry = Math.max(20, ((det.boxH / 100) * height) * 0.56);
      const weight =
        det.severity === 'severe' ? 1.0 : det.severity === 'moderate' ? 0.78 : 0.52;

      const xMin = Math.max(0, Math.floor(cx - rx * 2.1));
      const xMax = Math.min(width - 1, Math.ceil(cx + rx * 2.1));
      const yMin = Math.max(0, Math.floor(cy - ry * 2.1));
      const yMax = Math.min(height - 1, Math.ceil(cy + ry * 2.1));

      for (let y = yMin; y <= yMax; y += 2) {
        const dy = (y - cy) / ry;
        const dy2 = dy * dy;
        for (let x = xMin; x <= xMax; x += 2) {
          const dx = (x - cx) / rx;
          const val = weight * det.confidence * Math.exp(-(dx * dx + dy2) * 1.15);
          const idx = y * width + x;
          const nextVal = Math.min(1.0, energy[idx] + val);
          energy[idx] = nextVal;
          if (x + 1 < width) energy[idx + 1] = nextVal;
          if (y + 1 < height) {
            energy[idx + width] = nextVal;
            if (x + 1 < width) energy[idx + width + 1] = nextVal;
          }
        }
      }
    }

    const imgData = ctx.createImageData(width, height);
    const pixels = imgData.data;

    for (let i = 0; i < width * height; i += 1) {
      const v = energy[i];
      if (v < 0.08) continue;

      // Perceptually smooth Jet-inspired thermal ramp (blue -> cyan -> yellow -> crimson)
      let r = 0;
      let g = 0;
      let b = 0;
      if (v < 0.35) {
        const t = (v - 0.08) / 0.27;
        r = 0;
        g = Math.round(t * 215);
        b = Math.round(180 + t * 75);
      } else if (v < 0.65) {
        const t = (v - 0.35) / 0.3;
        r = Math.round(t * 255);
        g = Math.round(215 + t * 25);
        b = Math.round((1 - t) * 255);
      } else {
        const t = (v - 0.65) / 0.35;
        r = 255;
        g = Math.round((1 - t) * 210);
        b = Math.round((1 - t) * 20);
      }

      const alpha = Math.min(255, Math.round(Math.pow(v, 0.78) * 235 * heatmapOpacity));
      const p = i * 4;
      pixels[p] = r;
      pixels[p + 1] = g;
      pixels[p + 2] = b;
      pixels[p + 3] = alpha;
    }

    ctx.putImageData(imgData, 0, 0);
  }, [detections, showHeatmap, heatmapOpacity]);

  return (
    <div className="space-y-3">
      {/* Layer toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Vision overlay mode"
          className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-[#EFF2F6] rounded-md"
        >
          {OVERLAY_OPTIONS.map((opt) => {
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(opt.id)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors whitespace-nowrap shrink-0 min-h-[32px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                  active
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {showHeatmap && (
          <div className="flex items-center gap-2 text-[12px] text-[#475569] shrink-0">
            <label htmlFor="gradcam-opacity" className="whitespace-nowrap">
              Opacity
            </label>
            <input
              id="gradcam-opacity"
              type="range"
              min={0.15}
              max={0.9}
              step={0.05}
              value={heatmapOpacity}
              onChange={(e) => setHeatmapOpacity(Number(e.target.value))}
              className="w-20 accent-[#1D4ED8]"
            />
            <span className="font-mono tabular-nums w-8 text-right">
              {Math.round(heatmapOpacity * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* Inspection image viewport */}
      <div
        data-testid="damage-vision-surface"
        className="relative isolate w-full aspect-[4/3] rounded-lg overflow-hidden bg-[#0F172A] border border-[#E2E6EC] select-none"
      >
        {!imgError && isSafeImageUrl(imageUrl) ? (
          <img
            src={imageUrl}
            alt={vehicleAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-fill block"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-[#94A3B8] gap-2 bg-[#1E293B]">
            <Car className="h-10 w-10" />
            <span className="text-[13px]">Inspection photo unavailable</span>
          </div>
        )}

        {/* Grad-CAM Canvas Layer */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          data-testid="gradcam-canvas"
          className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-200 ${
            showHeatmap ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Interactive Bounding Box Layer (boxes first, labels on top plane so borders never cross text) */}
        {showBoxes && (
          <div className="absolute inset-0">
            {detections.map((det, idx) => {
              const palette = SEVERITY_BOX_COLORS[det.severity];
              const isSelected = selectedIndex === idx;
              return (
                <button
                  key={`${det.partKey}-${idx}`}
                  type="button"
                  onClick={() => onSelectDetection(isSelected ? null : idx)}
                  aria-label={`Select ${det.partLabel}, ${formatSeverityLabel(det.severity)} severity, ${formatPercent(det.confidence)} confidence`}
                  style={{
                    left: `${det.boxX}%`,
                    top: `${det.boxY}%`,
                    width: `${det.boxW}%`,
                    height: `${det.boxH}%`,
                    borderColor: palette.stroke,
                    backgroundColor: isSelected ? palette.bg : 'rgba(15, 23, 42, 0.04)',
                  }}
                  className={`absolute border-2 rounded-[2px] text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    isSelected ? 'ring-2 ring-white/90 z-20' : 'hover:bg-white/10 z-10'
                  }`}
                />
              );
            })}

            {/* Unobstructed labels layer above all borders */}
            {detections.map((det, idx) => {
              const palette = SEVERITY_BOX_COLORS[det.severity];
              const isSelected = selectedIndex === idx;
              const isLowerZone = det.boxY >= 49;
              const alignRight = det.boxX + det.boxW > 76;
              return (
                <span
                  key={`label-${det.partKey}-${idx}`}
                  style={{
                    left: alignRight ? undefined : `${det.boxX}%`,
                    right: alignRight ? `${Math.max(1, 100 - (det.boxX + det.boxW))}%` : undefined,
                    top: isLowerZone
                      ? `${Math.min(93, det.boxY + det.boxH + 0.6)}%`
                      : `${Math.max(1.5, det.boxY - 4.6)}%`,
                    backgroundColor: palette.labelBg,
                    zIndex: isSelected ? 40 : 30,
                  }}
                  className={`absolute px-1.5 py-0.5 text-[10.5px] leading-tight font-medium text-white rounded-[2px] whitespace-nowrap font-mono tabular-nums shadow-sm pointer-events-none ${
                    isSelected ? 'ring-1 ring-white' : ''
                  }`}
                >
                  {det.partLabel} · {formatPercent(det.confidence)}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit accessible legend (never color alone) */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#475569]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#DC2626]" aria-hidden="true" />
            Severe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#D97706]" aria-hidden="true" />
            Moderate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#16A34A]" aria-hidden="true" />
            Minor
          </span>
        </div>

        {showHeatmap && (
          <div className="flex items-center gap-2">
            <span>Low activation</span>
            <span
              aria-hidden="true"
              className="w-20 h-2 rounded-sm"
              style={{
                background:
                  'linear-gradient(90deg, #0077FF 0%, #00E5FF 33%, #FFE600 66%, #FF2A00 100%)',
              }}
            />
            <span>High</span>
          </div>
        )}
      </div>
    </div>
  );
}
