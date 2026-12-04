import { Camera, ChevronDown, ChevronUp, Footprints, Gamepad2, Pause } from 'lucide-react';
import { CameraPresetId, WalkMode } from '../mech/kinematics';

export interface ControlOverlayProps {
  walkMode: WalkMode;
  onChangeWalkMode: (mode: WalkMode) => void;
  speedMultiplier: number;
  onChangeSpeed: (speed: number) => void;
  cameraPreset: CameraPresetId;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  hudCollapsed: boolean;
  onToggleHud: () => void;
  telemetry: { speedMps: number; strideHz: number; headingDeg: number };
}

const WALK_MODES: { id: WalkMode; label: string; icon: typeof Footprints }[] = [
  { id: 'patrol', label: 'Walk', icon: Footprints },
  { id: 'idle', label: 'Stand', icon: Pause },
  { id: 'manual', label: 'Drive', icon: Gamepad2 },
];

const CAMERA_VIEWS: { id: CameraPresetId; label: string }[] = [
  { id: 'hero', label: 'Hero' },
  { id: 'side', label: 'Side' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'low', label: 'Low' },
];

export function ControlOverlay({
  walkMode,
  onChangeWalkMode,
  speedMultiplier,
  onChangeSpeed,
  cameraPreset,
  onSelectCameraPreset,
  hudCollapsed,
  onToggleHud,
  telemetry,
}: ControlOverlayProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Minimal Top-Left Title & Unboxed Telemetry */}
      <header className="pointer-events-auto self-start">
        <div className="rounded-lg bg-[rgba(248,250,252,0.9)] px-4 py-2.5 border border-slate-900/10 shadow-sm">
          <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 leading-tight whitespace-nowrap">
            AERO-17 Strider
          </h1>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap">
            <span>Bipedal Strider</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {telemetry.speedMps.toFixed(1)} m/s
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {telemetry.strideHz.toFixed(1)} Hz
            </span>
          </div>
        </div>
      </header>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="relative flex flex-col items-center w-full">
        <div
          className={`pointer-events-auto flex flex-col items-center transition-transform duration-200 ease-out ${
            hudCollapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
          }`}
        >
          {/* Single Dock Collapse / Expand Toggle Attached to Top Edge */}
          <button
            type="button"
            onClick={onToggleHud}
            aria-expanded={!hudCollapsed}
            className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-[rgba(248,250,252,0.92)] px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-900/12 shadow-sm hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 transition-colors whitespace-nowrap"
          >
            {hudCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Show Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hide Controls</span>
              </>
            )}
          </button>

          {/* Main Horizontal Dock */}
          <nav
            aria-label="Mech walking and camera controls"
            aria-hidden={hudCollapsed}
            className="w-full max-w-[min(920px,94vw)] rounded-xl bg-[rgba(248,250,252,0.94)] border border-slate-900/12 shadow-lg px-4 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
              {/* Gait Mode Selector */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                  Motion
                </span>
                <div
                  role="group"
                  aria-label="Walking mode"
                  className="inline-flex items-center rounded-lg bg-slate-200/75 p-1 gap-1"
                >
                  {WALK_MODES.map((m) => {
                    const Icon = m.icon;
                    const active = walkMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeWalkMode(m.id)}
                        aria-pressed={active}
                        tabIndex={hudCollapsed ? -1 : 0}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-600 ${
                          active
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stride Speed Slider */}
              <div className="flex items-center gap-2.5 min-w-[175px]">
                <label
                  htmlFor="stride-speed-slider"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  Pace
                </label>
                <input
                  id="stride-speed-slider"
                  type="range"
                  min={0.4}
                  max={1.8}
                  step={0.1}
                  value={speedMultiplier}
                  tabIndex={hudCollapsed ? -1 : 0}
                  onChange={(e) => onChangeSpeed(parseFloat(e.target.value))}
                  className="mech-slider w-24 sm:w-28"
                />
                <span className="font-mono-tabular text-xs font-medium text-slate-800 w-9 text-right">
                  {speedMultiplier.toFixed(1)}x
                </span>
              </div>

              {/* Camera Angle Presets */}
              <div className="flex items-center gap-2">
                <Camera className="h-3.5 w-3.5 text-slate-500 hidden sm:block" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                  View
                </span>
                <div
                  role="group"
                  aria-label="Camera views"
                  className="inline-flex items-center rounded-lg bg-slate-200/75 p-1 gap-0.5"
                >
                  {CAMERA_VIEWS.map((view) => {
                    const active = cameraPreset === view.id;
                    return (
                      <button
                        key={view.id}
                        type="button"
                        onClick={() => onSelectCameraPreset(view.id)}
                        aria-pressed={active}
                        tabIndex={hudCollapsed ? -1 : 0}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-600 ${
                          active
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                        }`}
                      >
                        {view.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {walkMode === 'manual' && (
              <p className="mt-2 pt-2 border-t border-slate-900/10 text-xs text-slate-600 text-center">
                Use W, A, S, D or Arrow keys to walk and steer · Drag anywhere to orbit camera
              </p>
            )}
          </nav>
        </div>
      </div>
    </div>
  );
}
