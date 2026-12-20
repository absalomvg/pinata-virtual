import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bell,
  Check,
  Copy,
  HelpCircle,
  Lightbulb,
  LightbulbOff,
  LogOut,
  Music2,
  QrCode,
  RefreshCw,
  Smartphone,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_YOUTUBE_VIDEO_ID,
  formatRoomCode,
  type FeedbackSound,
  type HitResultPayload,
  type PinataPoseSync,
  type RoomState,
} from '../../../shared/types';
import { HelpGuideModal } from '../components/HelpGuideModal';
import { LanguageToggleButton } from '../components/LanguageToggleButton';
import { RoundIntroBanner } from '../components/RoundIntroBanner';
import { HostAudio } from '../engine/HostAudio';
import { PinataScene } from '../engine/PinataScene';
import { useI18n, type TranslationKey } from '../i18n';
import { getSocket } from '../lib/socket';
import { PINATA_PRESETS, findPresetIndex } from '../host/pinataPresets';
import { YouTubeSongPlayer, type YouTubeSongPlayerHandle } from '../host/YouTubeSongPlayer';

interface DesktopGuestStageProps {
  roomState: RoomState;
  playerId: string;
  playerName: string;
  playerColor: string;
  pairUrl: string;
  myLinkedDevices: number;
  isMyTurn: boolean;
  isSelectedNext: boolean;
  queuePosition: number;
  activePlayerName: string | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  feedbackSound: FeedbackSound;
  onCycleSound: () => void;
  spacePulse: boolean;
  lastOutcome: HitResultPayload | null;
  flashColor: string | null;
  socketConnected: boolean;
  onTriggerKeyboardStrike: () => void;
  onPassTurn: () => void;
  onLeaveRoom: () => void;
}

interface FloatingCallout {
  id: string;
  text: string;
  subtext: string;
  color: string;
}

const DAMAGE_STAGE_BADGE: Record<number, { labelKey: TranslationKey; className: string }> = {
  0: { labelKey: 'stage.0', className: 'bg-[#2A7B4F] text-[#FBF7EE] border-[#261A16]' },
  1: { labelKey: 'stage.1', className: 'bg-[#E5A91A] text-[#261A16] border-[#261A16]' },
  2: { labelKey: 'stage.2', className: 'bg-[#F08A1A] text-[#261A16] border-[#261A16]' },
  3: {
    labelKey: 'stage.3',
    className: 'bg-[#C82829] text-[#FBF7EE] border-[#261A16] animate-pulse',
  },
  4: { labelKey: 'stage.4', className: 'bg-[#D91E63] text-[#FBF7EE] border-[#261A16]' },
};

const SOUND_LABEL_KEYS: Record<FeedbackSound, TranslationKey> = {
  boxing_bell: 'sound.bell',
  party_horn: 'sound.horn',
  cowbell: 'sound.cowbell',
};

export const DesktopGuestStage: React.FC<DesktopGuestStageProps> = ({
  roomState,
  playerId,
  playerName,
  playerColor,
  pairUrl,
  myLinkedDevices,
  isMyTurn,
  isSelectedNext,
  queuePosition,
  activePlayerName,
  soundEnabled,
  onToggleSound,
  feedbackSound,
  onCycleSound,
  spacePulse,
  lastOutcome,
  flashColor,
  socketConnected,
  onTriggerKeyboardStrike,
  onPassTurn,
  onLeaveRoom,
}) => {
  const { t, getPresetText } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PinataScene | null>(null);
  const audioRef = useRef<HostAudio | null>(null);
  const ytPlayerRef = useRef<YouTubeSongPlayerHandle | null>(null);
  const lastLoadedPresetKeyRef = useRef('');
  const lastDamageStageRef = useRef<number>(roomState.damageStage);
  const wasSongActiveRef = useRef(false);
  const prevLinkedDevicesRef = useRef(myLinkedDevices);

  if (!audioRef.current) {
    audioRef.current = new HostAudio();
  }

  // Always-fresh values for socket handlers registered once
  const playerIdRef = useRef(playerId);
  playerIdRef.current = playerId;
  const myLinkedDevicesRef = useRef(myLinkedDevices);
  myLinkedDevicesRef.current = myLinkedDevices;

  const [qrOpen, setQrOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [highQuality, setHighQuality] = useState(true);
  const [inStrikeZone, setInStrikeZone] = useState(true);
  const [isDodging, setIsDodging] = useState(false);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [showVictory, setShowVictory] = useState(roomState.phase === 'broken');
  const [clockNow, setClockNow] = useState(() => Date.now());

  const isLinked = myLinkedDevices > 1;
  const connectedPlayers = useMemo(
    () => roomState.players.filter((p) => p.connected),
    [roomState.players],
  );
  const currentPreset = PINATA_PRESETS[findPresetIndex(roomState.config.presetId)];
  const currentPresetText = getPresetText(currentPreset);
  const isDefaultLocalTurnSong =
    (roomState.config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID) === DEFAULT_YOUTUBE_VIDEO_ID;
  const songActive =
    roomState.phase === 'playing' &&
    ((roomState.turnActive && roomState.turnEndsAt !== null) || roomState.turnSongOutro);
  const showStageBadge = roomState.turnActive || roomState.damageStage > 0;
  const stageBadge = DAMAGE_STAGE_BADGE[roomState.damageStage] ?? DAMAGE_STAGE_BADGE[0];
  const canPassTurn =
    isMyTurn && (roomState.config.turnMode === 'pass_phone' || connectedPlayers.length > 1);
  const activePlayerInfo = useMemo(
    () => roomState.players.find((p) => p.id === roomState.activePlayerId) ?? null,
    [roomState.players, roomState.activePlayerId],
  );

  // Mount mirrored 3D patio scene (pose driven by the host via pinata:pose_sync)
  useEffect(() => {
    if (!canvasHostRef.current) return;
    const scene = new PinataScene(canvasHostRef.current, {
      remoteControlled: true,
      onStrikeZoneChange: (inZone, dodging) => {
        setInStrikeZone(inZone);
        setIsDodging(dodging);
      },
    });
    sceneRef.current = scene;
    lastLoadedPresetKeyRef.current = '';
    audioRef.current?.unlock();
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Stop all local audio when leaving the stage
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.stopCelebrationMusic();
      audio?.stopBackgroundMusic();
      audio?.stopRoundIntro();
      audio?.stopLocalTurnSong();
      ytPlayerRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(!soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    audioRef.current?.setLocalTurnSongMuted(!musicEnabled || !soundEnabled);
  }, [musicEnabled, soundEnabled]);

  // Sync piñata model, damage, strike zones and event mural from room state
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const key = `${roomState.config.presetId}|${roomState.config.customData?.imageDataUrl?.slice(0, 48) ?? ''}|${roomState.config.customData?.shape ?? ''}`;
    const damageReset = roomState.damageStage < lastDamageStageRef.current;
    if (key !== lastLoadedPresetKeyRef.current || damageReset) {
      lastLoadedPresetKeyRef.current = key;
      scene.loadPinata(roomState.config.presetId, roomState.config.customData);
      scene.setDamageStage(roomState.damageStage);
    }
    lastDamageStageRef.current = roomState.damageStage;
    scene.setEvasionDifficulty(roomState.config.evasion);
    scene.setStrikeZoneMode(roomState.config.strikeZoneMode ?? 'classic');
    scene.setEventTitle(roomState.title);
  }, [roomState]);

  useEffect(() => {
    sceneRef.current?.setHighQuality(highQuality);
  }, [highQuality]);

  useEffect(() => {
    if (roomState.phase !== 'broken') {
      setShowVictory(false);
      audioRef.current?.stopCelebrationMusic();
    }
  }, [roomState.phase]);

  // Live countdown clock for whoever is currently swinging
  useEffect(() => {
    if (!songActive) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [songActive]);

  const secondsRemaining =
    songActive && roomState.turnEndsAt
      ? Math.max(0, Math.ceil((roomState.turnEndsAt - clockNow) / 1000))
      : null;
  const songProgressPct =
    songActive && roomState.turnStartedAt && roomState.turnEndsAt
      ? Math.min(
          100,
          (Math.max(0, clockNow - roomState.turnStartedAt) /
            Math.max(1000, roomState.turnEndsAt - roomState.turnStartedAt)) *
            100,
        )
      : 0;

  // Play the turn song locally so guests not watching a shared Meet screen still hear it
  useEffect(() => {
    if (songActive && !wasSongActiveRef.current) {
      audioRef.current?.stopRoundIntro();
      if (isDefaultLocalTurnSong) {
        audioRef.current?.setLocalTurnSongMuted(!musicEnabled || !soundEnabled);
        audioRef.current?.playLocalTurnSong();
      } else {
        ytPlayerRef.current?.playFromStart();
      }
    } else if (!songActive && wasSongActiveRef.current) {
      audioRef.current?.stopLocalTurnSong();
      ytPlayerRef.current?.stop();
    }
    wasSongActiveRef.current = songActive;
  }, [songActive, isDefaultLocalTurnSong, musicEnabled, soundEnabled]);

  // Auto-minimize the personal QR card the moment the phone links up
  useEffect(() => {
    if (myLinkedDevices > 1 && prevLinkedDevicesRef.current <= 1) {
      setQrOpen(false);
    }
    prevLinkedDevicesRef.current = myLinkedDevices;
  }, [myLinkedDevices]);

  useEffect(() => {
    if (!qrOpen || !pairUrl) return;
    let cancelled = false;
    void QRCode.toDataURL(pairUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#261A16', light: '#ffffff' },
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [qrOpen, pairUrl]);

  const pushCallout = useCallback((result: HitResultPayload) => {
    const tr = tRef.current;
    const id = `${result.swingId}-${Date.now()}`;
    let text = tr('callout.hit2');
    let color = '#E5A91A';
    if (result.outcome === 'miss') {
      text = tr('callout.miss');
      color = '#E3EFF5';
    } else if (result.outcome === 'critical') {
      text = tr('callout.critical');
      color = '#F08A1A';
    } else if (result.outcome === 'break') {
      text = tr('callout.break');
      color = '#C82829';
    } else {
      const words = [tr('callout.hit1'), tr('callout.hit2'), tr('callout.hit3'), tr('callout.hit4')];
      text = words[Math.floor(Math.random() * words.length)];
    }
    const subtext =
      result.outcome === 'miss'
        ? tr('callout.missSub', { name: result.playerName })
        : tr('callout.hitSub', { name: result.playerName, power: Math.round(result.power * 100) });

    setCallouts((prev) => [...prev.slice(-3), { id, text, subtext, color }]);
    window.setTimeout(() => {
      setCallouts((prev) => prev.filter((c) => c.id !== id));
    }, 1100);
  }, []);

  // Live room events: host pose, hits for everyone, and fresh rounds
  useEffect(() => {
    const socket = getSocket();

    const onPoseSync = (pose: PinataPoseSync) => {
      sceneRef.current?.applyRemotePose(pose);
    };

    const onHitResult = (result: HitResultPayload) => {
      sceneRef.current?.triggerVisualSwing(
        result.outcome,
        result.power,
        result.dirX,
        result.dirY,
        result.damageStage,
        result.playerColor,
      );

      // The paired phone already plays its own hit feedback; avoid a double sound
      const fromMyPairedPhone =
        result.playerId === playerIdRef.current &&
        myLinkedDevicesRef.current > 1 &&
        (result.source === 'gyro' || result.source === 'touch');
      if (!fromMyPairedPhone || result.outcome === 'break') {
        audioRef.current?.playOutcome(result.outcome, result.power);
      }

      pushCallout(result);

      if (result.outcome === 'break') {
        ytPlayerRef.current?.stop();
        window.setTimeout(() => setShowVictory(true), 1700);
      }
    };

    const onRestarted = () => {
      setShowVictory(false);
      audioRef.current?.stopCelebrationMusic();
      audioRef.current?.stopRoundIntro();
      audioRef.current?.stopLocalTurnSong();
      lastLoadedPresetKeyRef.current = '';
    };

    const onRoundIntroStarted = (payload?: { endsAt?: number }) => {
      setShowVictory(false);
      lastLoadedPresetKeyRef.current = '';
      lastDamageStageRef.current = 0;
      if (soundEnabled && musicEnabled) {
        audioRef.current?.unlock();
        audioRef.current?.playRoundIntro(payload?.endsAt);
      }
    };

    socket.on('pinata:pose_sync', onPoseSync);
    socket.on('pinata:hit_result', onHitResult);
    socket.on('game:restarted', onRestarted);
    socket.on('round:intro_started', onRoundIntroStarted);
    return () => {
      socket.off('pinata:pose_sync', onPoseSync);
      socket.off('pinata:hit_result', onHitResult);
      socket.off('game:restarted', onRestarted);
      socket.off('round:intro_started', onRoundIntroStarted);
    };
  }, [pushCallout, soundEnabled, musicEnabled]);

  const handleCopyLink = async () => {
    if (!pairUrl) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pairUrl);
      } else {
        const input = document.createElement('input');
        input.value = pairUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  };

  const turnHeadline = roomState.roundIntroEndsAt !== null
    ? t('guest.headlineIntro')
    : roomState.turnSongOutro
      ? t('guest.headlineOutro')
      : isMyTurn
        ? t('guest.headlineMyTurn')
        : isSelectedNext
          ? t('guest.headlineNext')
          : roomState.turnActive && activePlayerName
            ? t('guest.headlineNow', { name: activePlayerName })
            : activePlayerName
              ? t('guest.headlineUpNext', { name: activePlayerName })
              : t('guest.headlineWaiting');

  return (
    <div
      className="relative w-screen h-dvh overflow-hidden bg-[#1C1412] select-none"
      onPointerDown={() => audioRef.current?.unlock()}
    >
      {/* Full-bleed mirrored 3D patio */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />

      {flashColor && (
        <div
          className="pointer-events-none fixed inset-0 z-40 transition-opacity duration-200"
          style={{ backgroundColor: flashColor }}
        />
      )}

      {/* Top HUD */}
      <header className="fixed top-3.5 left-4 right-4 z-20 flex flex-wrap items-start justify-between gap-2.5 pointer-events-none">
        {/* Guest identity & piñata status */}
        <div className="pointer-events-auto flex flex-col gap-1.5">
          <div className="loteria-btn inline-flex items-center gap-2.5 rounded-[6px] bg-[#FBF7EE] text-[#261A16] px-3 py-1.5">
            <span className="frijol w-4 h-3 shrink-0" style={{ backgroundColor: playerColor }} />
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-extrabold truncate max-w-[180px]">{playerName}</div>
              <div className="text-[10px] font-semibold text-[#665249] truncate max-w-[200px]">
                {currentPresetText.name} · PIN {formatRoomCode(roomState.code)}
              </div>
            </div>
            {!socketConnected && (
              <WifiOff className="w-4 h-4 text-[#C82829] animate-pulse shrink-0" />
            )}
          </div>

          {(showStageBadge || roomState.turnActive) && (
            <div className="inline-flex flex-wrap items-center gap-2 self-start px-2.5 py-1 rounded-[6px] bg-[#FBF7EE] border-2 border-[#261A16] shadow-[2px_2px_0_#261A16] text-[11px] font-semibold text-[#665249]">
              {showStageBadge && (
                <span
                  className={`px-2 py-0.5 rounded-[4px] border-[1.5px] text-[10px] font-extrabold uppercase tracking-wide ${stageBadge.className}`}
                >
                  {t(stageBadge.labelKey)}
                </span>
              )}
              {roomState.turnActive && (
                <span
                  className={`inline-flex items-center gap-1.5 font-bold ${
                    inStrikeZone ? 'text-[#2A7B4F]' : 'text-[#C82829]'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full border border-[#261A16]/40 ${
                      inStrikeZone ? 'bg-[#2A7B4F]' : 'bg-[#F08A1A]'
                    }`}
                  />
                  {isDodging
                    ? t('zone.dodging')
                    : inStrikeZone
                      ? t('zone.inZone')
                      : t('zone.moving')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Toolbar */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHighQuality((v) => !v)}
            className={`loteria-btn p-2 rounded-[6px] ${
              highQuality ? 'bg-[#E5A91A] text-[#261A16]' : 'bg-[#FBF7EE] text-[#665249]'
            }`}
            title={highQuality ? t('guest.qualityHd') : t('guest.qualityLite')}
            aria-label={highQuality ? t('host.qualityDisableAria') : t('host.qualityEnableAria')}
          >
            {highQuality ? <Lightbulb className="w-4 h-4" /> : <LightbulbOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setQrOpen((v) => !v)}
            className={`loteria-btn relative p-2 rounded-[6px] ${
              isLinked
                ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                : qrOpen
                  ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                  : 'bg-[#FBF7EE] text-[#261A16]'
            }`}
            title={isLinked ? t('guest.qrLinkedTitle') : t('guest.qrLinkTitle')}
            aria-label={qrOpen ? t('guest.qrHideAria') : t('guest.qrShowAria')}
          >
            <QrCode className="w-4 h-4" />
            {isLinked && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#E5A91A] border border-[#261A16] flex items-center justify-center text-[#261A16]">
                <Check className="w-2.5 h-2.5" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMusicEnabled((v) => !v)}
            className={`loteria-btn p-2 rounded-[6px] ${
              musicEnabled ? 'bg-[#FBF7EE] text-[#261A16]' : 'bg-[#FBF7EE] text-[#665249]/55'
            }`}
            title={musicEnabled ? t('guest.musicMuteTitle') : t('guest.musicUnmuteTitle')}
            aria-label={musicEnabled ? t('guest.musicMuteAria') : t('guest.musicUnmuteAria')}
          >
            <Music2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            className={`loteria-btn p-2 rounded-[6px] bg-[#FBF7EE] ${
              soundEnabled ? 'text-[#261A16]' : 'text-[#C82829]'
            }`}
            title={soundEnabled ? t('guest.muteAll') : t('guest.unmuteAll')}
            aria-label={soundEnabled ? t('guest.muteAll') : t('guest.unmuteAll')}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onCycleSound}
            className="loteria-btn inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[6px] bg-[#FBF7EE] text-[#261A16] text-xs font-extrabold"
            title={t('guest.cycleSound')}
          >
            <Bell className="w-3.5 h-3.5 text-[#C82829]" />
            {t(SOUND_LABEL_KEYS[feedbackSound])}
          </button>

          <LanguageToggleButton variant="toolbar" />

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="loteria-btn p-2 rounded-[6px] bg-[#FBF7EE] text-[#1E6FA8]"
            title={t('guest.helpTitle')}
            aria-label={t('guest.helpTitle')}
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="loteria-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] bg-[#FBF7EE] text-[#C82829] text-xs font-extrabold"
            title={t('guest.leaveTitle')}
          >
            <LogOut className="w-4 h-4" />
            {t('common.exit')}
          </button>
        </div>
      </header>

      {/* Right-side personal QR card — same screen, no scrolling */}
      {qrOpen && pairUrl && (
        <aside className="fixed top-20 right-5 z-20 w-56 loteria-card">
          <div className="loteria-card-inner border-[#1E6FA8] p-2.5 space-y-2">
            <div className="flex items-start justify-between gap-1.5">
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1E6FA8] flex items-center gap-1">
                  <Smartphone className="w-3 h-3 shrink-0" />
                  {t('guest.qrUsePhone')}
                </div>
                <p className="text-[10px] text-[#665249] leading-snug mt-0.5">
                  {t('guest.qrUsePhoneDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                aria-label={t('guest.qrHideAria')}
                className="p-1 rounded hover:bg-[#EFE4CC] text-[#261A16] shrink-0 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              className={`text-center px-2 py-1 rounded-[4px] border text-[10px] font-extrabold uppercase tracking-wide ${
                isLinked
                  ? 'bg-[#2A7B4F]/15 border-[#2A7B4F] text-[#1F5F3D]'
                  : 'bg-[#F6ECD6] border-[#261A16]/25 text-[#665249]'
              }`}
            >
              {isLinked ? t('guest.qrLinkedBadge') : t('guest.qrScanBadge')}
            </div>

            {qrDataUrl && (
              <div className="bg-white rounded-[4px] border-[1.5px] border-[#261A16] p-1.5">
                <img src={qrDataUrl} alt={t('guest.qrAlt')} className="w-full h-auto" />
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className={`loteria-btn w-full inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-[4px] text-[10px] font-extrabold uppercase tracking-wide ${
                linkCopied ? 'bg-[#2A7B4F] text-[#FBF7EE]' : 'bg-[#1E6FA8] text-[#FBF7EE]'
              }`}
            >
              {linkCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {linkCopied ? t('common.copied') : t('common.copyLink')}
            </button>
          </div>
        </aside>
      )}

      {/* Floating impact callouts */}
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        {callouts.map((c) => {
          const isDarkBg = c.color === '#C82829';
          return (
            <div
              key={c.id}
              className="animate-float-pop absolute left-1/2 top-[34%] text-center whitespace-nowrap"
            >
              <div
                className="inline-block font-display text-3xl sm:text-5xl font-black tracking-tight px-5 py-1.5 rounded-md border-[3px] border-[#261A16] shadow-[5px_5px_0_#261A16]"
                style={{ backgroundColor: c.color, color: isDarkBg ? '#FBF7EE' : '#261A16' }}
              >
                {c.text}
              </div>
              <div className="block mt-2">
                <span className="text-xs sm:text-sm font-extrabold text-[#261A16] bg-[#FBF7EE] border-2 border-[#261A16] px-3 py-0.5 rounded-[4px] shadow-[2px_2px_0_#261A16]">
                  {c.subtext}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating Round Intro Banner ("¡Listos! Vamos a comenzar!" + 5->0 countdown) */}
      {roomState.roundIntroEndsAt !== null && (
        <RoundIntroBanner
          roundIntroEndsAt={roomState.roundIntroEndsAt}
          firstPlayerName={activePlayerInfo?.name ?? null}
          firstPlayerColor={activePlayerInfo?.color ?? null}
        />
      )}

      {/* Custom YouTube turn song played locally only when host picked a custom YouTube URL */}
      {!isDefaultLocalTurnSong && (
        <YouTubeSongPlayer
          ref={ytPlayerRef}
          videoId={roomState.config.turnYoutubeVideoId}
          active={songActive}
          muted={!musicEnabled || !soundEnabled}
        />
      )}

      {/* Bottom-left: read-only turn status & queue */}
      <aside className="fixed bottom-5 left-5 z-20 w-64 loteria-card">
        <div className="loteria-card-inner border-[#C82829] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-extrabold uppercase tracking-wide truncate ${
                isMyTurn ? 'text-[#C82829]' : isSelectedNext ? 'text-[#B07C00]' : 'text-[#261A16]'
              }`}
            >
              {turnHeadline}
            </span>
            {!isMyTurn && queuePosition > 0 && (
              <span className="font-mono text-[10px] font-bold text-[#1E6FA8] shrink-0">
                #{queuePosition + 1}
              </span>
            )}
          </div>

          {roomState.turnSongOutro ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-extrabold">
                <span className="inline-flex items-center gap-1 text-[#7A3F00]">
                  <Music2 className="w-3 h-3 animate-pulse" />
                  {t('queue.timesUpSong')}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-[1.5px] border-[#261A16]">
                <div className="h-full w-full bg-[#E5A91A] animate-pulse" />
              </div>
            </div>
          ) : songActive && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-extrabold">
                <span className="inline-flex items-center gap-1 text-[#C82829]">
                  <Music2 className="w-3 h-3 animate-pulse" />
                  {t('guest.songPlaying')}
                </span>
                {secondsRemaining !== null && (
                  <span className="font-mono text-[#261A16]">{secondsRemaining}s</span>
                )}
              </div>
              <div className="w-full h-2.5 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-[1.5px] border-[#261A16]">
                <div
                  className="h-full bg-[#C82829] transition-all duration-200"
                  style={{ width: `${songProgressPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="kermes-perf pt-1.5">
            <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#665249] mb-1">
              <Users className="w-3 h-3" />
              {t('guest.sticksCount', { count: connectedPlayers.length })}
            </div>
            <ul className="max-h-32 overflow-y-auto space-y-0.5">
              {connectedPlayers.map((p) => {
                const active = p.id === roomState.activePlayerId;
                return (
                  <li
                    key={p.id}
                    className={`flex items-center gap-1.5 px-1.5 py-1 rounded-[3px] text-[11px] font-bold ${
                      active ? 'bg-[#261A16] text-[#FBF7EE]' : 'text-[#261A16]'
                    }`}
                  >
                    <span className="frijol w-3 h-2.5 shrink-0" style={{ backgroundColor: p.color }} />
                    <span className="truncate flex-1">
                      {p.name}
                      {p.id === playerId && (
                        <span className={active ? 'text-[#FBF7EE]/70' : 'text-[#665249]'}> {t('common.youTag')}</span>
                      )}
                    </span>
                    {(p.linkedDevices ?? 1) > 1 && (
                      <Smartphone className="w-3 h-3 shrink-0 opacity-70" aria-label={t('guest.qrLinkedBadge')} />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </aside>

      {/* Bottom-center strike bar during my turn */}
      {isMyTurn && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2">
          {isLinked && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#2A7B4F] border-[1.5px] border-[#261A16] text-[10px] font-extrabold uppercase tracking-wide text-[#FBF7EE]">
              <Smartphone className="w-3 h-3" />
              {t('guest.linkedBanner')}
            </span>
          )}
          {lastOutcome && (
            <span
              className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-[3px] border-[1.5px] border-[#261A16] ${
                lastOutcome.outcome === 'miss'
                  ? 'bg-[#E3EFF5] text-[#261A16]'
                  : lastOutcome.outcome === 'critical'
                    ? 'bg-[#F08A1A] text-[#261A16]'
                    : 'bg-[#2A7B4F] text-[#FBF7EE]'
              }`}
            >
              {lastOutcome.outcome === 'miss'
                ? t('guest.outcomeMiss')
                : lastOutcome.outcome === 'critical'
                  ? t('guest.outcomeCrit', { power: Math.round(lastOutcome.power * 100) })
                  : t('guest.outcomeHit', { power: Math.round(lastOutcome.power * 100) })}
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerKeyboardStrike();
              }}
              className={`inline-flex items-center gap-2.5 px-6 py-3 rounded-[6px] bg-[#C82829] text-[#FBF7EE] border-[2.5px] border-[#261A16] font-extrabold text-sm uppercase tracking-wider transition ${
                spacePulse
                  ? 'translate-y-[3px] shadow-[0_1px_0_#261A16]'
                  : 'shadow-[0_4px_0_#261A16] active:translate-y-[3px] active:shadow-[0_1px_0_#261A16]'
              }`}
            >
              <Zap className="w-4 h-4" />
              <kbd className="font-mono text-xs bg-[#FBF7EE] text-[#261A16] border border-[#261A16] rounded px-1.5 py-0.5">
                {t('common.spaceKey')}
              </kbd>
              {t('guest.strikeBtnSuffix')}
            </button>
            {canPassTurn && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPassTurn();
                }}
                className="loteria-btn inline-flex items-center gap-1.5 px-3 py-3 rounded-[6px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase"
                title={t('guest.passTitle')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t('guest.passShort')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Read-only victory celebration */}
      {showVictory && roomState.phase === 'broken' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 pointer-events-none">
          <div className="pointer-events-auto w-full max-w-sm loteria-card shadow-[0_18px_40px_rgba(38,26,22,0.5)]">
            <div className="loteria-card-inner border-[#C82829] p-5 text-center space-y-3">
              <div className="inline-flex items-center gap-1.5 px-4 py-1 bg-[#C82829] text-[#FBF7EE] font-display text-xl font-black uppercase tracking-wider border-[3px] border-double border-[#FBF7EE] outline-2 outline-[#261A16] -rotate-2 shadow-[3px_3px_0_#261A16]">
                <Trophy className="w-4 h-4" />
                {t('victory.stamp')}
              </div>
              <h2 className="font-display text-2xl font-black text-[#261A16]">
                {roomState.stats.breakerPlayerId === playerId
                  ? t('victory.youBroke')
                  : t('victory.headline')}
              </h2>
              <p className="text-sm text-[#665249]">
                {t('victory.finalHitShort')}{' '}
                <strong className="text-[#261A16] bg-[#E5A91A]/45 px-1.5 py-0.5 rounded-[3px]">
                  {roomState.stats.breakerName || t('common.host')}
                </strong>
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] p-2">
                  <div className="font-mono text-xl font-bold text-[#2A7B4F]">
                    {roomState.stats.totalHits}
                  </div>
                  <div className="text-[9px] text-[#665249] font-bold uppercase">{t('victory.hits')}</div>
                </div>
                <div className="rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] p-2">
                  <div className="font-mono text-xl font-bold text-[#F08A1A]">
                    {roomState.stats.totalMisses}
                  </div>
                  <div className="text-[9px] text-[#665249] font-bold uppercase">{t('victory.dodged')}</div>
                </div>
                <div className="rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] p-2">
                  <div className="font-mono text-xl font-bold text-[#1E6FA8]">
                    {Math.round(roomState.stats.strongestHitPower * 100)}%
                  </div>
                  <div className="text-[9px] text-[#665249] font-bold uppercase">{t('victory.strongest')}</div>
                </div>
              </div>
              <p className="text-[11px] text-[#665249]">
                {t('victory.waitingHost')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Floating Help Guide Modal (Guest) */}
      {helpOpen && <HelpGuideModal audience="guest" onClose={() => setHelpOpen(false)} />}
    </div>
  );
};
