// VELOCITY X - Mobile Game Over, Post-Race Summary & Shareable Scorecard
import React, { useState } from 'react';
import { GameSummary } from '../game/Engine';
import { StorageManager } from '../game/Storage';
import { HapticsManager } from '../game/HapticsManager';
import { RotateCcw, Wrench, Trophy, Coins, Flame, ShieldAlert, Compass, Share2, Clock, Target } from 'lucide-react';

interface GameOverModalProps {
  summary: GameSummary;
  onRestart: () => void;
  onOpenGarage: () => void;
  onOpenTracks?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenMissions?: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  summary,
  onRestart,
  onOpenGarage,
  onOpenTracks,
  onOpenLeaderboard,
  onOpenMissions,
}) => {
  const [shareLabel, setShareLabel] = useState('SHARE CARD');

  const handleShareCard = async () => {
    HapticsManager.buttonTap();
    try {
      const stats = StorageManager.getStats();
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 520;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Cyber gradient background
      const grad = ctx.createLinearGradient(0, 0, 1000, 520);
      grad.addColorStop(0, '#050811');
      grad.addColorStop(0.5, '#0c1528');
      grad.addColorStop(1, '#080c17');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1000, 520);

      // Neon border
      ctx.strokeStyle = '#00f3ff';
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, 972, 492);

      // Title
      ctx.fillStyle = '#00f3ff';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`VELOCITY X • ${summary.mode.replace('_', ' ')} RUN`, 48, 68);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px sans-serif';
      ctx.fillText(summary.score.toLocaleString() + ' PTS', 48, 134);

      ctx.fillStyle = '#ffaa00';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`DRIVER: ${stats.playerCallsign}  |  ${summary.carName}`, 48, 178);

      // Metric boxes
      const metrics = [
        { k: 'DISTANCE', v: `${summary.distanceMeters.toLocaleString()} M` },
        { k: 'TOP SPEED', v: `${summary.topSpeedKmh} KM/H` },
        { k: 'NEAR-MISSES', v: `${summary.nearMisses}` },
        { k: 'HEAT / EVADED', v: `★${summary.maxHeatLevel} / ${summary.policeEvaded}` },
      ];

      metrics.forEach((m, idx) => {
        const bx = 48 + idx * 230;
        const by = 230;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(bx, by, 210, 140);
        ctx.strokeStyle = 'rgba(0, 243, 255, 0.4)';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, 210, 140);

        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(m.k, bx + 18, by + 44);

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 32px sans-serif';
        ctx.fillText(m.v, bx + 18, by + 98);
      });

      ctx.fillStyle = '#e6c300';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`EARNED +${summary.coinsEarned} COINS`, 48, 445);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('PLAY OFFLINE PWA • 60-120 FPS', 670, 445);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;

      const file = new File([blob], `velocity-x-${summary.score}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({
          title: 'VELOCITY X High Score',
          text: `I scored ${summary.score.toLocaleString()} PTS at ${summary.topSpeedKmh} KM/H in VELOCITY X!`,
          files: [file],
        });
        setShareLabel('SHARED!');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `velocity-x-${summary.score}.png`;
        a.click();
        URL.revokeObjectURL(url);
        setShareLabel('SAVED PNG!');
      }
      setTimeout(() => setShareLabel('SHARE CARD'), 2500);
    } catch {
      setShareLabel('SHARE CARD');
    }
  };

  return (
    <div className="game-over-overlay">
      <div className="game-over-card">
        {/* Banner: BUSTED vs CRASHED vs TIME_UP */}
        <div
          className={`result-badge ${
            summary.reason === 'BUSTED'
              ? 'badge-busted'
              : summary.reason === 'TIME_UP'
              ? 'badge-timeup'
              : 'badge-crashed'
          }`}
        >
          {summary.reason === 'BUSTED' ? (
            <>
              <ShieldAlert size={28} />
              <span>BUSTED BY POLICE</span>
            </>
          ) : summary.reason === 'TIME_UP' ? (
            <>
              <Clock size={28} />
              <span>TIME EXPIRED — SPRINT FINISH</span>
            </>
          ) : (
            <>
              <Flame size={28} />
              <span>VEHICLE CRASHED</span>
            </>
          )}
        </div>

        {/* High Score & Mission Celebrations */}
        <div className="gameover-badges-row">
          {summary.isHighScore && (
            <div className="high-score-banner">
              <Trophy size={16} />
              <span>NEW ALL-TIME RECORD!</span>
            </div>
          )}
          {summary.completedMissionsCount > 0 && (
            <button
              type="button"
              className="mission-done-banner"
              onClick={() => {
                HapticsManager.buttonTap();
                onOpenMissions?.();
              }}
            >
              <Target size={15} />
              <span>{summary.completedMissionsCount} DAILY MISSION READY TO CLAIM!</span>
            </button>
          )}
        </div>

        {/* Score & Rewards Summary */}
        <div className="summary-metrics">
          <div className="summary-item main-score">
            <span className="label">FINAL SCORE ({summary.mode.replace('_', ' ')})</span>
            <span className="value">{summary.score.toLocaleString()}</span>
          </div>

          <div className="summary-grid">
            <div className="summary-item">
              <span className="label">DISTANCE</span>
              <span className="value">{summary.distanceMeters.toLocaleString()} m</span>
            </div>

            <div className="summary-item">
              <span className="label">TOP SPEED</span>
              <span className="value">{summary.topSpeedKmh} km/h</span>
            </div>

            <div className="summary-item">
              <span className="label">NEAR-MISSES</span>
              <span className="value">{summary.nearMisses}</span>
            </div>

            <div className="summary-item">
              <span className="label">HEAT / EVADED</span>
              <span className="value">
                ★{summary.maxHeatLevel} / {summary.policeEvaded}
              </span>
            </div>

            <div className="summary-item coin-reward">
              <span className="label">REWARD</span>
              <span className="value">
                <Coins size={15} className="coin-icon" />
                +{summary.coinsEarned}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="game-over-actions">
          <button
            type="button"
            className="action-btn garage-btn"
            aria-label="Return to Garage"
            onClick={() => {
              HapticsManager.buttonTap();
              onOpenGarage();
            }}
          >
            <Wrench size={18} />
            <span>GARAGE</span>
          </button>

          {onOpenLeaderboard && (
            <button
              type="button"
              className="action-btn leaderboard-action-btn"
              aria-label="View Leaderboard Hall of Fame"
              onClick={() => {
                HapticsManager.buttonTap();
                onOpenLeaderboard();
              }}
            >
              <Trophy size={18} />
              <span>RECORDS</span>
            </button>
          )}

          {onOpenTracks && (
            <button
              type="button"
              className="action-btn tracks-btn"
              aria-label="Choose Tracks"
              onClick={() => {
                HapticsManager.buttonTap();
                onOpenTracks();
              }}
            >
              <Compass size={18} />
              <span>TRACKS</span>
            </button>
          )}

          <button
            type="button"
            className="action-btn share-btn"
            aria-label="Share Scorecard"
            onClick={handleShareCard}
          >
            <Share2 size={18} />
            <span>{shareLabel}</span>
          </button>

          <button
            type="button"
            className="action-btn restart-btn"
            aria-label="Restart Race Again"
            onClick={() => {
              HapticsManager.buttonTap();
              onRestart();
            }}
          >
            <RotateCcw size={18} />
            <span>RACE AGAIN</span>
          </button>
        </div>
      </div>
    </div>
  );
};
