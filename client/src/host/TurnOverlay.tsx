import React, { useEffect, useState } from 'react';
import { FastForward, Music2, Play, RotateCcw, Square, UserMinus, Users } from 'lucide-react';
import {
  DEFAULT_TURN_CUTOFF_SEC,
  DEFAULT_TURN_SONG_END_SEC,
  DEFAULT_YOUTUBE_VIDEO_ID,
  STICK_COLORS,
  type RoomState,
} from '../../../shared/types';
import { useI18n } from '../i18n';

interface TurnOverlayProps {
  roomState: RoomState;
  songProgress: { currentSec: number; durationSec: number } | null;
  onStartRound: () => void;
  onStartTurn: () => void;
  onEndTurn: () => void;
  onSelectPlayer: (playerId: string) => void;
  onRemovePlayer: (playerId: string) => void;
  onRequestRestartRound?: () => void;
  onToggleFreePlay?: (enabled: boolean) => void;
  cameraActive?: boolean;
}

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const TurnOverlay: React.FC<TurnOverlayProps> = ({
  roomState,
  songProgress,
  onStartRound,
  onStartTurn,
  onEndTurn,
  onSelectPlayer,
  onRemovePlayer,
  onRequestRestartRound,
  onToggleFreePlay,
  cameraActive = false,
}) => {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!roomState.turnActive && !roomState.turnSongOutro) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [roomState.turnActive, roomState.turnSongOutro]);

  if (roomState.phase === 'broken') {
    return null;
  }

  const allPlayers = roomState.players;
  const connectedPlayers = allPlayers.filter((p) => p.connected);
  const activePlayer = connectedPlayers.find((p) => p.id === roomState.activePlayerId) ?? null;
  const isFreePlay = Boolean(roomState.config.freePlayMode) && connectedPlayers.length === 0;
  const freePlayTurnNum = Math.max(1, roomState.freePlayTurnNumber ?? 1);
  const freePlayLabel = t('queue.freePlayTurn', { num: freePlayTurnNum });
  const freePlayColor = STICK_COLORS[(freePlayTurnNum - 1) % STICK_COLORS.length];

  const isDefaultLocalSong =
    (roomState.config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID) === DEFAULT_YOUTUBE_VIDEO_ID;
  const isIntroRunning = roomState.roundIntroEndsAt !== null;
  const isOutroRunning = roomState.turnSongOutro;
  const canRestartRound =
    roomState.roundStarted ||
    isIntroRunning ||
    roomState.totalHitsReceived > 0 ||
    roomState.damageStage > 0;
  const durationSec = isDefaultLocalSong
    ? DEFAULT_TURN_CUTOFF_SEC
    : songProgress?.durationSec || roomState.turnDurationSec || roomState.config.turnSeconds;
  const elapsedSec = songProgress
    ? songProgress.currentSec
    : roomState.turnStartedAt
      ? (now - roomState.turnStartedAt) / 1000
      : 0;
  const remainingSec = Math.max(0, Math.ceil(durationSec - elapsedSec));
  const pct = durationSec > 0 ? Math.max(0, Math.min(100, (elapsedSec / durationSec) * 100)) : 0;
  const outroSecLeft = isOutroRunning
    ? Math.max(0, Math.ceil((roomState.turnSongOutroEndsAt ? roomState.turnSongOutroEndsAt - now : 0) / 1000))
    : 0;
  const outroPct = isOutroRunning && isDefaultLocalSong
    ? Math.max(
        0,
        Math.min(
          100,
          (((songProgress?.currentSec ?? DEFAULT_TURN_CUTOFF_SEC) - DEFAULT_TURN_CUTOFF_SEC) /
            Math.max(1, DEFAULT_TURN_SONG_END_SEC - DEFAULT_TURN_CUTOFF_SEC)) *
            100,
        ),
      )
    : 100;

  return (
    <div className="fixed bottom-5 left-5 z-20 w-[calc(100vw-2.5rem)] max-w-sm pointer-events-auto">
      <div className="loteria-card">
        <div className="loteria-card-inner border-[#2A7B4F] p-3.5 space-y-2.5">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-[#261A16] pb-2">
            <div className="flex items-center gap-1.5 font-display text-sm font-black text-[#261A16]">
              <Users className="w-4 h-4 text-[#2A7B4F]" />
              <span>{t('queue.title', { count: connectedPlayers.length })}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {onRequestRestartRound && canRestartRound && (
                <button
                  type="button"
                  onClick={onRequestRestartRound}
                  title={t('common.restart')}
                  aria-label={t('common.restart')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[10px] font-extrabold uppercase border-[1.5px] border-[#261A16] bg-[#F6ECD6] text-[#C82829] hover:bg-[#FCE2E2] transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('common.restart')}
                </button>
              )}
              {((activePlayer || isFreePlay) && roomState.turnActive && roomState.turnEndsAt !== null) && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] bg-[#E5A91A] border-[1.5px] border-[#261A16] text-[11px] font-mono font-bold text-[#261A16]">
                  {formatTime(remainingSec)}
                </span>
              )}
            </div>
          </div>

          {/* Empty state waiting for QR scans — OR free-play timed turns without registration */}
          {connectedPlayers.length === 0 ? (
            <div className="space-y-2.5">
              {!isFreePlay ? (
                <div className="rounded-[4px] bg-[#F6ECD6] border-2 border-dashed border-[#261A16]/35 p-3 text-xs text-[#665249] leading-relaxed">
                  {t('queue.emptyPrefix')}{' '}
                  <strong className="text-[#261A16]">{t('queue.emptyQr')}</strong>{' '}
                  {t('queue.emptyMid')}{' '}
                  <strong className="text-[#261A16]">{t('queue.emptyLine')}</strong>.
                </div>
              ) : (
                <div className="space-y-2">
                  <div
                    className={`flex items-center justify-between gap-2 rounded-[5px] px-2.5 py-2 border-[1.5px] ${
                      roomState.turnActive
                        ? 'bg-[#E5A91A]/45 border-[#261A16]'
                        : 'bg-[#F6ECD6] border-[#261A16]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="frijol w-3.5 h-2.5 shrink-0"
                        style={{ backgroundColor: freePlayColor }}
                      />
                      <span className="text-sm font-black text-[#261A16] truncate">
                        {freePlayLabel}
                      </span>
                      <span className="text-[9px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-[3px] border border-[#261A16] bg-[#1E6FA8] text-[#FBF7EE] shrink-0">
                        {t('queue.freePlayBadge')}
                      </span>
                    </div>
                    {onToggleFreePlay && (
                      <button
                        type="button"
                        onClick={() => onToggleFreePlay(false)}
                        className="text-[10px] font-extrabold uppercase text-[#665249] hover:text-[#C82829]"
                      >
                        {t('queue.freePlayOff')}
                      </button>
                    )}
                  </div>

                  {/* Timed turn progress bar */}
                  {roomState.turnActive && roomState.turnEndsAt !== null && (
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between text-[11px] text-[#665249]">
                        <span className="font-bold truncate">
                          {t('queue.turnOf')}{' '}
                          <strong className="text-[#261A16]">{freePlayLabel}</strong>
                        </span>
                        <span className="font-mono font-bold text-[#261A16] shrink-0">
                          {formatTime(Math.min(elapsedSec, durationSec))} / {formatTime(durationSec)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-[1.5px] border-[#261A16]">
                        <div
                          className="h-full bg-[#C82829] transition-all duration-150 border-r-[1.5px] border-[#261A16]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Outro bar */}
                  {isOutroRunning && (
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between text-[11px] text-[#7A3F00]">
                        <span className="font-extrabold truncate">{t('queue.timesUp')}</span>
                        <span className="font-mono font-bold text-[#261A16] shrink-0">
                          {outroSecLeft}s
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-[1.5px] border-[#261A16]">
                        <div
                          className="h-full bg-[#E5A91A] transition-all duration-150 border-r-[1.5px] border-[#261A16]"
                          style={{ width: `${outroPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Primary round/turn controls for free-play timed mode */}
                  <div className="flex items-center gap-2 pt-0.5">
                    {isIntroRunning ? (
                      <button
                        type="button"
                        disabled
                        className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#E5A91A] text-[#261A16] opacity-90 cursor-wait"
                      >
                        <Music2 className="w-3.5 h-3.5 animate-bounce" />
                        {t('queue.startingRound')}
                      </button>
                    ) : !roomState.roundStarted ? (
                      <button
                        type="button"
                        onClick={onStartRound}
                        className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#2A7B4F] text-[#FBF7EE]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {t('queue.startRound')}
                      </button>
                    ) : isOutroRunning ? (
                      <>
                        <button
                          type="button"
                          disabled
                          className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wide bg-[#E5A91A]/80 text-[#261A16] cursor-wait"
                        >
                          <Music2 className="w-3.5 h-3.5 animate-pulse" />
                          {t('queue.timesUpSong')}
                        </button>
                        <button
                          type="button"
                          onClick={onEndTurn}
                          title={t('queue.skipNow')}
                          className="loteria-btn p-2 rounded-[4px] bg-[#F6ECD6] text-[#261A16]"
                        >
                          <FastForward className="w-4 h-4" />
                        </button>
                      </>
                    ) : !roomState.turnActive ? (
                      <>
                        <button
                          type="button"
                          onClick={onStartTurn}
                          className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#C82829] text-[#FBF7EE]"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          {t('queue.startTurnOf', { name: freePlayLabel })}
                        </button>
                        <button
                          type="button"
                          onClick={onEndTurn}
                          title={t('queue.skipNext')}
                          className="loteria-btn p-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16]"
                        >
                          <FastForward className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={onEndTurn}
                        className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wide bg-[#F6ECD6] text-[#C82829]"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        {t('queue.endTurn')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {onToggleFreePlay && !isFreePlay && (
                <button
                  type="button"
                  onClick={() => onToggleFreePlay(true)}
                  className={`loteria-btn w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-[4px] font-extrabold text-[11px] uppercase tracking-wider ${
                    cameraActive
                      ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                      : 'bg-[#E5A91A] text-[#261A16]'
                  }`}
                >
                  <Play className="w-3 h-3 fill-current" />
                  {t('queue.freePlayBtn')}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Registered Participants List */}
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {allPlayers.map((p, idx) => {
                  const isSelected = p.id === roomState.activePlayerId;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 rounded-[5px] px-2.5 py-1.5 border-[1.5px] transition ${
                        isSelected && roomState.turnActive
                          ? 'bg-[#E5A91A]/45 border-[#261A16]'
                          : isSelected
                            ? 'bg-[#F6ECD6] border-[#261A16]'
                            : 'bg-white/70 border-[#261A16]/15 hover:border-[#261A16]/45'
                      } ${!p.connected ? 'opacity-45' : ''}`}
                    >
                      <button
                        type="button"
                        disabled={!p.connected || roomState.turnActive}
                        onClick={() => onSelectPlayer(p.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left disabled:cursor-default"
                        title={
                          roomState.turnActive
                            ? t('queue.turnActiveTitle')
                            : t('queue.selectNextTitle')
                        }
                      >
                        <span className="text-[11px] font-mono font-bold text-[#665249] w-5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className="frijol w-3.5 h-2.5 shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="text-sm font-bold text-[#261A16] truncate">{p.name}</span>
                        {isSelected && (
                          <span
                            className={`text-[9px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-[3px] border border-[#261A16] shrink-0 ${
                              roomState.turnActive
                                ? 'bg-[#C82829] text-[#FBF7EE]'
                                : 'bg-[#E5A91A] text-[#261A16]'
                            }`}
                          >
                            {roomState.turnActive ? t('queue.now') : t('queue.next')}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {p.hits > 0 && (
                          <span className="text-[10px] font-mono font-bold text-[#665249]">
                            {p.hits}💥
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemovePlayer(p.id)}
                          className="p-1 rounded text-[#665249] hover:text-[#C82829] hover:bg-[#C82829]/10 transition"
                          title={t('queue.removeTitle', { name: p.name })}
                          aria-label={t('queue.removeAria', { name: p.name })}
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Song progress bar during active timed turn */}
              {roomState.turnActive && activePlayer && roomState.turnEndsAt !== null && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#665249]">
                    <span className="font-bold truncate">
                      {t('queue.turnOf')}{' '}
                      <strong className="text-[#261A16]">{activePlayer.name}</strong>
                    </span>
                    <span className="font-mono font-bold text-[#261A16] shrink-0">
                      {formatTime(Math.min(elapsedSec, durationSec))} / {formatTime(durationSec)}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-[1.5px] border-[#261A16]">
                    <div
                      className="h-full bg-[#C82829] transition-all duration-150 border-r-[1.5px] border-[#261A16]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Song outro progress bar (19s -> 24s) */}
              {isOutroRunning && activePlayer && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#7A3F00]">
                    <span className="font-extrabold truncate">
                      {t('queue.timesUp')}
                    </span>
                    <span className="font-mono font-bold text-[#261A16] shrink-0">
                      {outroSecLeft}s
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-[1.5px] border-[#261A16]">
                    <div
                      className="h-full bg-[#E5A91A] transition-all duration-150 border-r-[1.5px] border-[#261A16]"
                      style={{ width: `${outroPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Primary Start Round / Start Turn / Outro / Stop Turn Button */}
              {activePlayer && !roomState.config.continuousMode && (
                <div className="flex items-center gap-2 pt-0.5">
                  {isIntroRunning ? (
                    <button
                      type="button"
                      disabled
                      className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#E5A91A] text-[#261A16] opacity-90 cursor-wait"
                    >
                      <Music2 className="w-3.5 h-3.5 animate-bounce" />
                      {t('queue.startingRound')}
                    </button>
                  ) : !roomState.roundStarted ? (
                    <button
                      type="button"
                      onClick={onStartRound}
                      className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#2A7B4F] text-[#FBF7EE]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {t('queue.startRound')}
                    </button>
                  ) : isOutroRunning ? (
                    <>
                      <button
                        type="button"
                        disabled
                        className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wide bg-[#E5A91A]/80 text-[#261A16] cursor-wait"
                      >
                        <Music2 className="w-3.5 h-3.5 animate-pulse" />
                        {t('queue.timesUpSong')}
                      </button>
                      <button
                        type="button"
                        onClick={onEndTurn}
                        title={t('queue.skipNow')}
                        className="loteria-btn p-2 rounded-[4px] bg-[#F6ECD6] text-[#261A16]"
                      >
                        <FastForward className="w-4 h-4" />
                      </button>
                    </>
                  ) : !roomState.turnActive ? (
                    <button
                      type="button"
                      onClick={onStartTurn}
                      className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#C82829] text-[#FBF7EE]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {t('queue.startTurnOf', { name: activePlayer.name })}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onEndTurn}
                      className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wide bg-[#F6ECD6] text-[#C82829]"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      {t('queue.endTurn')}
                    </button>
                  )}

                  {!roomState.turnActive && !isIntroRunning && !isOutroRunning && connectedPlayers.length > 1 && (
                    <button
                      type="button"
                      onClick={onEndTurn}
                      title={t('queue.skipNext')}
                      className="loteria-btn p-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16]"
                    >
                      <FastForward className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
