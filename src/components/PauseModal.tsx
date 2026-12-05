// VELOCITY X - In-Race Pause & Live Settings Overlay
import React from 'react';
import { CameraMode, GraphicsQuality } from '../game/Storage';
import { HapticsManager } from '../game/HapticsManager';
import { Play, RotateCcw, Wrench, Volume2, Music, Camera, Gauge, Zap } from 'lucide-react';

interface PauseModalProps {
  graphicsQuality: GraphicsQuality;
  cameraMode: CameraMode;
  autoGasEnabled: boolean;
  synthwaveEnabled: boolean;
  audioVolume: number;
  sfxVolume: number;
  onResume: () => void;
  onRestart: () => void;
  onExitToGarage: () => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onChangeCamera: (c: CameraMode) => void;
  onToggleAutoGas: () => void;
  onToggleSynthwave: () => void;
  onChangeAudioVolume: (v: number) => void;
  onChangeSfxVolume: (v: number) => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  graphicsQuality,
  cameraMode,
  autoGasEnabled,
  synthwaveEnabled,
  audioVolume,
  sfxVolume,
  onResume,
  onRestart,
  onExitToGarage,
  onChangeQuality,
  onChangeCamera,
  onToggleAutoGas,
  onToggleSynthwave,
  onChangeAudioVolume,
  onChangeSfxVolume,
}) => {
  return (
    <div className="pause-modal-overlay">
      <div className="pause-modal-card">
        <div className="pause-header">
          <h2>RACE PAUSED</h2>
          <span className="pause-sub">LIVE ENGINE &amp; COCKPIT SETTINGS</span>
        </div>

        <div className="pause-settings-grid">
          {/* Graphics Quality */}
          <div className="pause-setting-row">
            <span className="pause-label">
              <Zap size={14} /> GRAPHICS QUALITY
            </span>
            <div className="pause-pill-group">
              {(['LOW', 'MEDIUM', 'HIGH'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`pause-pill ${graphicsQuality === q ? 'active' : ''}`}
                  onClick={() => {
                    HapticsManager.buttonTap();
                    onChangeQuality(q);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Camera Angle */}
          <div className="pause-setting-row">
            <span className="pause-label">
              <Camera size={14} /> CAMERA ANGLE
            </span>
            <div className="pause-pill-group">
              {(['CHASE', 'HOOD', 'FAR'] as CameraMode[]).map((cam) => (
                <button
                  key={cam}
                  type="button"
                  className={`pause-pill ${cameraMode === cam ? 'active' : ''}`}
                  onClick={() => {
                    HapticsManager.buttonTap();
                    onChangeCamera(cam);
                  }}
                >
                  {cam}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="pause-toggles-row">
            <button
              type="button"
              className={`pause-toggle-btn ${autoGasEnabled ? 'active' : ''}`}
              onClick={() => {
                HapticsManager.buttonTap();
                onToggleAutoGas();
              }}
            >
              <Gauge size={14} />
              <span>AUTO-GAS: {autoGasEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              className={`pause-toggle-btn ${synthwaveEnabled ? 'active' : ''}`}
              onClick={() => {
                HapticsManager.buttonTap();
                onToggleSynthwave();
              }}
            >
              <Music size={14} />
              <span>SYNTHWAVE BEAT: {synthwaveEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          {/* Sliders */}
          <div className="pause-sliders-row">
            <label className="pause-slider-item">
              <span>
                <Volume2 size={13} /> MASTER ({Math.round(audioVolume * 100)}%)
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioVolume}
                onChange={(e) => onChangeAudioVolume(parseFloat(e.target.value))}
              />
            </label>
            <label className="pause-slider-item">
              <span>
                <Volume2 size={13} /> SIREN / SFX ({Math.round(sfxVolume * 100)}%)
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => onChangeSfxVolume(parseFloat(e.target.value))}
              />
            </label>
          </div>
        </div>

        <div className="pause-actions">
          <button
            type="button"
            className="pause-btn garage"
            onClick={() => {
              HapticsManager.buttonTap();
              onExitToGarage();
            }}
          >
            <Wrench size={16} />
            <span>GARAGE</span>
          </button>

          <button
            type="button"
            className="pause-btn restart"
            onClick={() => {
              HapticsManager.buttonTap();
              onRestart();
            }}
          >
            <RotateCcw size={16} />
            <span>RESTART</span>
          </button>

          <button
            type="button"
            className="pause-btn resume"
            onClick={() => {
              HapticsManager.buttonTap();
              onResume();
            }}
          >
            <Play size={18} fill="currentColor" />
            <span>RESUME</span>
          </button>
        </div>
      </div>
    </div>
  );
};
