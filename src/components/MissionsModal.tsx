// VELOCITY X - Daily Missions & Challenges Modal
import React, { useState } from 'react';
import { DailyMissionsState, StorageManager } from '../game/Storage';
import { HapticsManager } from '../game/HapticsManager';
import { audioManager } from '../game/AudioManager';
import { Target, X, Coins, CheckCircle2 } from 'lucide-react';

interface MissionsModalProps {
  onClose: () => void;
  onCoinsUpdated: (newCoins: number) => void;
}

export const MissionsModal: React.FC<MissionsModalProps> = ({ onClose, onCoinsUpdated }) => {
  const [missionsState, setMissionsState] = useState<DailyMissionsState>(() => StorageManager.getDailyMissions());

  const handleClaim = (missionId: string) => {
    const res = StorageManager.claimDailyMission(missionId);
    if (res.claimed) {
      HapticsManager.nearMiss();
      audioManager.playCoinUnlock();
      setMissionsState(res.state);
      onCoinsUpdated(res.coins);
    }
  };

  return (
    <div className="leaderboard-backdrop" onClick={onClose}>
      <div className="missions-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="leaderboard-header">
          <div className="leaderboard-title-group">
            <Target size={24} className="trophy-gold" />
            <div>
              <h2>DAILY MISSIONS</h2>
              <p className="subtitle">ROTATES DAILY • COMPLETE FOR BONUS COINS</p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={() => {
              HapticsManager.buttonTap();
              onClose();
            }}
            aria-label="Close Daily Missions"
          >
            <X size={20} />
          </button>
        </div>

        <div className="missions-list">
          {missionsState.missions.map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const isComplete = m.progress >= m.target;
            return (
              <div key={m.id} className={`mission-item-card ${isComplete ? 'completed' : ''}`}>
                <div className="mission-info">
                  <div className="mission-title-row">
                    <h4>{m.title}</h4>
                    <span className="mission-reward-pill">
                      <Coins size={12} /> +{m.rewardCoins}
                    </span>
                  </div>
                  <p className="mission-desc">{m.description}</p>
                  <div className="mission-progress-track">
                    <div className="mission-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="mission-progress-text">
                    {m.progress.toLocaleString()} / {m.target.toLocaleString()} ({pct}%)
                  </span>
                </div>

                <div className="mission-action-col">
                  {m.claimed ? (
                    <span className="mission-claimed-badge">
                      <CheckCircle2 size={15} /> CLAIMED
                    </span>
                  ) : isComplete ? (
                    <button
                      type="button"
                      className="mission-claim-btn"
                      onClick={() => handleClaim(m.id)}
                    >
                      CLAIM
                    </button>
                  ) : (
                    <span className="mission-pending-badge">ACTIVE</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
