// VELOCITY X - Global Cyber Highway Leaderboard & Hall of Fame
import React, { useState } from 'react';
import { Trophy, X, Flame, ShieldAlert, User, Check, RefreshCw } from 'lucide-react';
import { GameMode, LeaderboardEntry, StorageManager } from '../game/Storage';
import { HapticsManager } from '../game/HapticsManager';

interface LeaderboardModalProps {
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ onClose }) => {
  const [modeFilter, setModeFilter] = useState<GameMode | 'ALL'>('ALL');
  const [entries, setEntries] = useState<LeaderboardEntry[]>(() => StorageManager.getLeaderboard('ALL'));
  const [stats, setStats] = useState(() => StorageManager.getStats());
  const [callsignInput, setCallsignInput] = useState(stats.playerCallsign);
  const [isEditingCallsign, setIsEditingCallsign] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  const handleFilterChange = (filter: GameMode | 'ALL') => {
    HapticsManager.buttonTap();
    setModeFilter(filter);
    setEntries(StorageManager.getLeaderboard(filter));
  };

  const handleSyncOnline = async () => {
    HapticsManager.buttonTap();
    setSyncStatus('SYNCING...');
    const res = await StorageManager.syncOnlineLeaderboard();
    setEntries(StorageManager.getLeaderboard(modeFilter));
    setSyncStatus(res.synced ? 'CLOUD SYNCED' : navigator.onLine ? 'LOCAL READY' : 'OFFLINE CACHE');
    setTimeout(() => setSyncStatus(null), 2200);
  };

  const handleSaveCallsign = (e: React.FormEvent) => {
    e.preventDefault();
    HapticsManager.buttonTap();
    const clean = callsignInput.trim().toUpperCase().replace(/[^A-Z0-9_\-\s]/g, '').slice(0, 14) || 'VIPER_01';
    StorageManager.saveStats({ playerCallsign: clean });
    setStats(prev => ({ ...prev, playerCallsign: clean }));
    setIsEditingCallsign(false);
  };

  return (
    <div className="leaderboard-backdrop" onClick={onClose}>
      <div className="leaderboard-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="leaderboard-header">
          <div className="leaderboard-title-group">
            <Trophy size={26} className="trophy-gold" />
            <div>
              <h2>GLOBAL HALL OF FAME</h2>
              <p className="subtitle">HIGHWAY PURSUIT WORLD RECORDS</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              className="sync-lb-btn"
              onClick={handleSyncOnline}
              title="Sync Leaderboard"
            >
              <RefreshCw size={14} />
              <span>{syncStatus || 'SYNC'}</span>
            </button>
            <button
              type="button"
              className="modal-close-btn"
              onClick={() => { HapticsManager.buttonTap(); onClose(); }}
              aria-label="Close Hall of Fame"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Player Profile & Callsign Bar */}
        <div className="player-callsign-bar">
          <div className="callsign-left">
            <User size={16} className="callsign-icon" />
            <span className="callsign-label">DRIVER CALLSIGN:</span>
            {isEditingCallsign ? (
              <form onSubmit={handleSaveCallsign} className="callsign-form">
                <input
                  type="text"
                  value={callsignInput}
                  onChange={(e) => setCallsignInput(e.target.value.toUpperCase())}
                  maxLength={14}
                  autoFocus
                  className="callsign-input"
                  aria-label="Driver Callsign"
                  placeholder="CALLSIGN"
                />
                <button type="submit" className="save-callsign-btn" aria-label="Save Callsign">
                  <Check size={14} />
                </button>
              </form>
            ) : (
              <span
                className="player-name-badge"
                role="button"
                tabIndex={0}
                onClick={() => setIsEditingCallsign(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsEditingCallsign(true);
                  }
                }}
                title="Click or press Enter to edit callsign"
              >
                {stats.playerCallsign}
                <small className="edit-hint">(EDIT)</small>
              </span>
            )}
          </div>

          <div className="callsign-right">
            <span className="personal-best-label">BEST SPEED:</span>
            <span className="personal-best-val">{stats.bestTopSpeedKmh || 0} KM/H</span>
            <span className="personal-best-label" style={{ marginLeft: '10px' }}>TOP:</span>
            <span className="personal-best-val">{stats.highScore.toLocaleString()} PTS</span>
          </div>
        </div>

        {/* Mode Filter Tabs */}
        <div className="lb-filter-tabs">
          {(['ALL', 'PURSUIT', 'TWO_WAY', 'TIME_ATTACK'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`lb-filter-btn ${modeFilter === m ? 'active' : ''}`}
              onClick={() => handleFilterChange(m)}
            >
              {m === 'ALL' ? 'ALL MODES' : m.replace('_', ' ')}
            </button>
          ))}
        </div>

        {/* Leaderboard Table */}
        <div className="leaderboard-table-wrapper">
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th>RANK</th>
                <th>DRIVER</th>
                <th>VEHICLE</th>
                <th>DISTANCE</th>
                <th>EVADED</th>
                <th className="score-th">SCORE</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((item, index) => {
                const rank = index + 1;
                const isTop3 = rank <= 3;
                return (
                  <tr
                    key={item.id || index}
                    className={`leaderboard-row ${item.isPlayer ? 'player-row' : ''} ${isTop3 ? 'top3-row' : ''}`}
                  >
                    <td className="rank-td">
                      {rank === 1 && <span className="rank-badge gold">#1</span>}
                      {rank === 2 && <span className="rank-badge silver">#2</span>}
                      {rank === 3 && <span className="rank-badge bronze">#3</span>}
                      {rank > 3 && <span className="rank-num">#{rank}</span>}
                    </td>
                    <td className="driver-td">
                      <span className="driver-name">{item.callsign}</span>
                      {item.isPlayer && <span className="you-pill">YOU</span>}
                    </td>
                    <td className="vehicle-td">{item.carName}</td>
                    <td className="distance-td">{item.distanceMeters.toLocaleString()}m</td>
                    <td className="evaded-td">
                      {item.policeEvaded > 0 ? (
                        <span className="evaded-count">
                          <ShieldAlert size={12} />
                          {item.policeEvaded}
                        </span>
                      ) : (
                        <span className="zero-evaded">-</span>
                      )}
                    </td>
                    <td className="score-td">
                      <span className="score-digits">{item.score.toLocaleString()}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="leaderboard-footer">
          <div className="footer-tip">
            <Flame size={14} className="flame-tip-icon" />
            <span>EARN NEAR-MISS COMBOS &amp; EVADE POLICE TO CLIMB THE RANKS</span>
          </div>
          <button
            type="button"
            className="leaderboard-race-btn"
            onClick={() => { HapticsManager.buttonTap(); onClose(); }}
          >
            LET&apos;S RACE
          </button>
        </div>
      </div>
    </div>
  );
};
