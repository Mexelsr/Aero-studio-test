import { useCallback, useEffect, useState } from 'react';
import { ControlOverlay } from './components/ControlOverlay';
import { CameraPresetId, WalkMode } from './mech/kinematics';
import { MechViewport } from './mech/MechViewport';

export default function App() {
  const [walkMode, setWalkMode] = useState<WalkMode>('patrol');
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1.0);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('hero');
  const [cameraTrigger, setCameraTrigger] = useState<number>(0);
  const [hudCollapsed, setHudCollapsed] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState({
    speedMps: 1.8,
    strideHz: 0.8,
    headingDeg: 0,
  });

  const handleSelectCameraPreset = useCallback((preset: CameraPresetId) => {
    setCameraPreset(preset);
    setCameraTrigger((n) => n + 1);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setHudCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main
      className="relative w-full h-full overflow-hidden bg-[#dce4ec]"
      data-walk-mode={walkMode}
      data-camera-preset={cameraPreset}
      data-hud-collapsed={String(hudCollapsed)}
    >
      <MechViewport
        walkMode={walkMode}
        speedMultiplier={speedMultiplier}
        cameraPreset={cameraPreset}
        cameraTrigger={cameraTrigger}
        onTelemetry={setTelemetry}
      />

      <ControlOverlay
        walkMode={walkMode}
        onChangeWalkMode={setWalkMode}
        speedMultiplier={speedMultiplier}
        onChangeSpeed={setSpeedMultiplier}
        cameraPreset={cameraPreset}
        onSelectCameraPreset={handleSelectCameraPreset}
        hudCollapsed={hudCollapsed}
        onToggleHud={() => setHudCollapsed((prev) => !prev)}
        telemetry={telemetry}
      />
    </main>
  );
}
