import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Infinity as InfinityIcon,
  Music2,
  Pencil,
  RotateCcw,
  Settings,
  Smartphone,
  Target,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_YOUTUBE_VIDEO_ID,
  type DurabilityPreset,
  type EvasionDifficulty,
  type FeedbackSound,
  type PinataConfig,
  type StrikeZoneMode,
  type TurnMode,
} from '../../../shared/types';
import { MobileFeedbackEngine } from '../controller/hapticAudio';
import { BG_PLAYLIST_TRACKS } from '../engine/HostAudio';
import { useI18n } from '../i18n';
import { extractYouTubeVideoId } from './YouTubeSongPlayer';

interface PinataGalleryProps {
  config: PinataConfig;
  onUpdateConfig: (patch: Partial<PinataConfig>) => void;
  onClose: () => void;
  bgMusicPaused: boolean;
  bgMusicDisabled?: boolean;
  onToggleBgMusicPaused: () => void;
  currentTrackIndex: number;
  onSelectPlaylistTrack: (index: number) => void;
  onOpenRemoteQr?: () => void;
}

export const PinataGallery: React.FC<PinataGalleryProps> = ({
  config,
  onUpdateConfig,
  onClose,
  bgMusicPaused,
  bgMusicDisabled = false,
  onToggleBgMusicPaused,
  currentTrackIndex,
  onSelectPlaylistTrack,
  onOpenRemoteQr,
}) => {
  const { t } = useI18n();
  const previewAudioRef = useRef<MobileFeedbackEngine | null>(null);
  if (!previewAudioRef.current) {
    previewAudioRef.current = new MobileFeedbackEngine();
    previewAudioRef.current.setPreferences({ soundEnabled: true, vibrateEnabled: false });
  }

  const currentVideoId = config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID;
  const isDefaultLocalTurnSong = currentVideoId === DEFAULT_YOUTUBE_VIDEO_ID;
  const [songMetaMap, setSongMetaMap] = useState<
    Record<string, { title: string; author: string; thumbnailUrl: string }>
  >({});
  const [activeTab, setActiveTab] = useState<'difficulty' | 'turns' | 'audio'>('difficulty');
  const [songEditorOpen, setSongEditorOpen] = useState(false);
  const [youtubeInput, setYoutubeInput] = useState(
    `https://www.youtube.com/watch?v=${currentVideoId}`,
  );
  const [youtubeError, setYoutubeError] = useState<string | null>(null);

  const draftVideoId = useMemo(() => extractYouTubeVideoId(youtubeInput), [youtubeInput]);
  const previewVideoId = draftVideoId || currentVideoId;
  const isDraftChanged = Boolean(draftVideoId && draftVideoId !== currentVideoId);

  const fetchYoutubeMeta = (id: string) => {
    if (songMetaMap[id]) return;
    void fetch(`/api/youtube/meta?id=${encodeURIComponent(id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            id?: string;
            title?: string;
            author?: string;
            thumbnailUrl?: string;
          } | null,
        ) => {
          if (!data?.title) return;
          setSongMetaMap((prev) => ({
            ...prev,
            [id]: {
              title: data.title!,
              author: data.author || '',
              thumbnailUrl:
                data.thumbnailUrl || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            },
          }));
        },
      )
      .catch(() => {
        // Fallback silently to default thumbnail & label
      });
  };

  useEffect(() => {
    if (isDefaultLocalTurnSong) return;
    fetchYoutubeMeta(currentVideoId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVideoId, isDefaultLocalTurnSong]);

  useEffect(() => {
    if (!songEditorOpen || !draftVideoId || draftVideoId === DEFAULT_YOUTUBE_VIDEO_ID || songMetaMap[draftVideoId]) return;
    const timer = window.setTimeout(() => {
      fetchYoutubeMeta(draftVideoId);
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songEditorOpen, draftVideoId]);

  const currentSongMeta = songMetaMap[currentVideoId];
  const previewSongMeta = songMetaMap[previewVideoId];
  const currentThumb =
    currentSongMeta?.thumbnailUrl || `https://i.ytimg.com/vi/${currentVideoId}/hqdefault.jpg`;

  const openSongEditor = () => {
    setYoutubeInput(`https://www.youtube.com/watch?v=${currentVideoId}`);
    setYoutubeError(null);
    setSongEditorOpen(true);
  };

  const handleSaveSong = () => {
    const id = extractYouTubeVideoId(youtubeInput);
    if (!id) {
      setYoutubeError(t('gallery.ytInvalid'));
      return;
    }
    setYoutubeError(null);
    onUpdateConfig({ turnYoutubeVideoId: id });
    setSongEditorOpen(false);
  };

  return (
    <div className="fixed inset-0 z-40 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92dvh] loteria-card flex flex-col">
        <div className="loteria-card-inner border-[#D91E63] p-4 sm:p-5 overflow-y-auto overflow-x-hidden space-y-4">
          {/* Clean Settings Header */}
          <div className="flex items-center justify-between gap-2.5 border-b-2 border-[#261A16] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-[5px] bg-[#261A16] text-[#FBF7EE] flex items-center justify-center shrink-0">
                <Settings className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-xl font-black text-[#261A16] leading-tight">
                  {t('gallery.title')}
                </h3>
                <p className="text-[11px] text-[#665249]">
                  {t('gallery.subtitle')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenRemoteQr && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRemoteQr();
                  }}
                  className="loteria-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-[5px] bg-[#1E6FA8] text-[#FBF7EE] text-[11px] font-extrabold uppercase tracking-wide shrink-0"
                  title={t('gallery.remoteTitle')}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('gallery.remoteBtn')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="loteria-btn p-2 rounded-[5px] bg-[#F6ECD6] text-[#261A16] shrink-0"
                title={t('gallery.closeAria')}
                aria-label={t('gallery.closeAria')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3-Tab Settings Bar */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-[6px] bg-[#F6ECD6] border-2 border-[#261A16]">
            {(
              [
                { id: 'difficulty', label: t('gallery.tabDifficulty'), icon: Target },
                { id: 'turns', label: t('gallery.tabTurns'), icon: Users },
                { id: 'audio', label: t('gallery.tabAudio'), icon: Volume2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-1.5 sm:px-2 rounded-[4px] text-[11px] sm:text-xs font-extrabold uppercase tracking-wide transition min-w-0 ${
                    selected
                      ? 'bg-[#261A16] text-[#FBF7EE]'
                      : 'text-[#261A16] hover:bg-[#EFE4CC]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 w-full min-w-0 overflow-hidden rounded-[8px] bg-[#F6ECD6] border-2 border-[#261A16] p-3 sm:p-3.5">
            <div
              aria-hidden={activeTab !== 'difficulty'}
              inert={activeTab !== 'difficulty'}
              className={`col-start-1 row-start-1 min-w-0 w-full space-y-3 ${
                activeTab === 'difficulty'
                  ? 'visible opacity-100'
                  : 'invisible pointer-events-none select-none'
              }`}
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#261A16]/20 pb-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#261A16]">
                    {t('gallery.difficultyTitle')}
                  </h4>
                  <span className="font-mono text-[10px] font-bold text-[#665249]">
                    {
                      (
                        {
                          off: t('evasion.off'),
                          easy: t('evasion.easy'),
                          normal: t('evasion.normal'),
                          hard: t('evasion.hard'),
                        } as Record<EvasionDifficulty, string>
                      )[config.evasion]
                    }{' '}
                    ·{' '}
                    {
                      (
                        {
                          quick: t('durability.quickHits'),
                          classic: t('durability.classicHits'),
                          epic: t('durability.epicHits'),
                        } as Record<DurabilityPreset, string>
                      )[config.durability]
                    }
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    {t('gallery.strikeZoneLabel')}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    {(
                      [
                        {
                          id: 'classic',
                          label: `🎯 ${t('strike.classic')}`,
                          desc: t('strike.classicDesc'),
                        },
                        {
                          id: 'small',
                          label: `🔴 ${t('strike.precision')}`,
                          desc: t('strike.smallDesc'),
                        },
                        {
                          id: 'triple',
                          label: `✨ ${t('strike.triple')}`,
                          desc: t('strike.tripleDesc'),
                        },
                      ] as Array<{ id: StrikeZoneMode; label: string; desc: string }>
                    ).map((opt) => {
                      const selected = (config.strikeZoneMode ?? 'classic') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateConfig({ strikeZoneMode: opt.id })}
                          className={`text-left px-2 sm:px-3 py-2 rounded-[5px] border-[1.5px] transition h-full flex flex-col justify-center min-w-0 ${
                            selected
                              ? 'bg-[#261A16] border-[#261A16] text-[#FBF7EE]'
                              : 'bg-[#FBF7EE] border-[#261A16]/30 text-[#261A16] hover:border-[#261A16]'
                          }`}
                        >
                          <div className="text-xs font-extrabold leading-tight truncate">{opt.label}</div>
                          <div className="text-[10px] sm:text-[11px] opacity-80 mt-0.5 leading-snug">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    {t('gallery.evasionLabel')}
                  </label>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-[5px] bg-[#FBF7EE] border-[1.5px] border-[#261A16]">
                    {(
                      [
                        { id: 'off', label: t('evasion.off') },
                        { id: 'easy', label: t('evasion.easy') },
                        { id: 'normal', label: t('evasion.normal') },
                        { id: 'hard', label: t('evasion.hard') },
                      ] as Array<{ id: EvasionDifficulty; label: string }>
                    ).map((opt) => {
                      const selected = config.evasion === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateConfig({ evasion: opt.id })}
                          className={`py-2 px-1 rounded-[3px] text-[11px] sm:text-xs font-extrabold transition min-w-0 truncate ${
                            selected
                              ? 'bg-[#261A16] text-[#FBF7EE]'
                              : 'text-[#261A16] hover:bg-[#EFE4CC]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    {t('gallery.durabilityLabel')}
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-[5px] bg-[#FBF7EE] border-[1.5px] border-[#261A16]">
                    {(
                      [
                        { id: 'quick', label: t('durability.quick'), hits: t('durability.quickHits') },
                        { id: 'classic', label: t('durability.classic'), hits: t('durability.classicHits') },
                        { id: 'epic', label: t('durability.epic'), hits: t('durability.epicHits') },
                      ] as Array<{ id: DurabilityPreset; label: string; hits: string }>
                    ).map((opt) => {
                      const selected = config.durability === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateConfig({ durability: opt.id })}
                          className={`py-2 px-1 sm:px-1.5 rounded-[3px] flex flex-col items-center justify-center transition min-w-0 ${
                            selected
                              ? 'bg-[#261A16] text-[#FBF7EE]'
                              : 'text-[#261A16] hover:bg-[#EFE4CC]'
                          }`}
                        >
                          <span className="text-[11px] sm:text-xs font-extrabold leading-tight truncate max-w-full">
                            {opt.label}
                          </span>
                          <span className="font-mono text-[9px] sm:text-[10px] opacity-80 leading-tight mt-0.5 truncate max-w-full">
                            {opt.hits}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
            </div>

            <div
              aria-hidden={activeTab !== 'turns'}
              inert={activeTab !== 'turns'}
              className={`col-start-1 row-start-1 min-w-0 w-full space-y-3 ${
                activeTab === 'turns'
                  ? 'visible opacity-100'
                  : 'invisible pointer-events-none select-none'
              }`}
            >
                <div className="flex items-center justify-between gap-2 border-b border-[#261A16]/20 pb-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#261A16]">
                    {t('gallery.turnModeTitle')}
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: 'queue',
                        label: t('turnMode.queue'),
                        desc: t('turnMode.queueDesc'),
                      },
                      {
                        id: 'pass_phone',
                        label: t('turnMode.passPhone'),
                        desc: t('turnMode.passPhoneDesc'),
                      },
                    ] as Array<{ id: TurnMode; label: string; desc: string }>
                  ).map((opt) => {
                    const selected = config.turnMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateConfig({ turnMode: opt.id })}
                        className={`text-left px-3.5 py-3 rounded-[5px] border-[1.5px] transition h-full flex flex-col justify-start ${
                          selected
                            ? 'bg-[#261A16] border-[#261A16] text-[#FBF7EE]'
                            : 'bg-[#FBF7EE] border-[#261A16]/30 text-[#261A16] hover:border-[#261A16]'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{opt.label}</div>
                        <div className="text-[11px] opacity-80 mt-1 leading-snug">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5 pt-1">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    {t('rhythm.label')}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          continuousMode: false,
                          label: t('rhythm.song'),
                          desc: t('rhythm.songDesc'),
                          icon: Music2,
                        },
                        {
                          continuousMode: true,
                          label: t('rhythm.free'),
                          desc: t('rhythm.freeDesc'),
                          icon: InfinityIcon,
                        },
                      ] as const
                    ).map((opt) => {
                      const selected = config.continuousMode === opt.continuousMode;
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => onUpdateConfig({ continuousMode: opt.continuousMode })}
                          className={`text-left px-3.5 py-3 rounded-[5px] border-[1.5px] transition h-full flex flex-col justify-start ${
                            selected
                              ? 'bg-[#261A16] border-[#261A16] text-[#FBF7EE]'
                              : 'bg-[#FBF7EE] border-[#261A16]/30 text-[#261A16] hover:border-[#261A16]'
                          }`}
                        >
                          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{opt.label}</span>
                          </div>
                          <div className="text-[11px] opacity-80 mt-1 leading-snug">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
            </div>

            <div
              aria-hidden={activeTab !== 'audio'}
              inert={activeTab !== 'audio'}
              className={`col-start-1 row-start-1 min-w-0 w-full space-y-3 ${
                activeTab === 'audio'
                  ? 'visible opacity-100'
                  : 'invisible pointer-events-none select-none'
              }`}
            >
                <div className="flex items-center justify-between gap-2 border-b border-[#261A16]/20 pb-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#261A16]">
                    {t('gallery.audioTitle')}
                  </h4>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                      {t('gallery.phoneSoundLabel')}
                    </label>
                    <span className="text-[10px] font-semibold text-[#665249]">
                      {t('gallery.tapToTest')}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-[5px] bg-[#FBF7EE] border-[1.5px] border-[#261A16]">
                    {(
                      [
                        { id: 'boxing_bell', label: `🔔 ${t('sound.bell')}` },
                        { id: 'party_horn', label: `🎺 ${t('sound.horn')}` },
                        { id: 'cowbell', label: `🥁 ${t('sound.cowbell')}` },
                      ] as Array<{ id: FeedbackSound; label: string }>
                    ).map((opt) => {
                      const selected = config.defaultSound === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            onUpdateConfig({ defaultSound: opt.id });
                            previewAudioRef.current?.unlock();
                            previewAudioRef.current?.playHitFeedback('hit', opt.id, 0.85);
                          }}
                          className={`py-2 px-1 rounded-[3px] text-[11px] sm:text-xs font-extrabold transition min-w-0 truncate ${
                            selected
                              ? 'bg-[#261A16] text-[#FBF7EE]'
                              : 'text-[#261A16] hover:bg-[#EFE4CC]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Background Music Playlist Controls (MIDI option hidden for now) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                      {t('gallery.bgMusicLabel')}
                    </label>
                    <button
                      type="button"
                      disabled={bgMusicDisabled}
                      onClick={onToggleBgMusicPaused}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-[4px] border-[1.5px] border-[#261A16] text-[10px] font-extrabold uppercase transition disabled:opacity-50 disabled:cursor-not-allowed ${
                        bgMusicPaused
                          ? 'bg-[#FBF7EE] text-[#C82829]'
                          : 'bg-[#2A7B4F] text-[#FBF7EE]'
                      }`}
                    >
                      {bgMusicPaused ? (
                        <VolumeX className="w-3 h-3" />
                      ) : (
                        <Volume2 className="w-3 h-3" />
                      )}
                      {bgMusicPaused ? t('common.resume') : t('common.pause')}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {BG_PLAYLIST_TRACKS.map((track, idx) => {
                      const active = currentTrackIndex === idx && !bgMusicPaused;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          disabled={bgMusicDisabled}
                          onClick={() => onSelectPlaylistTrack(idx)}
                          className={`text-left px-2.5 py-1.5 rounded-[4px] border-[1.5px] text-[11px] font-bold transition truncate disabled:opacity-50 disabled:cursor-not-allowed ${
                            active
                              ? 'bg-[#2A7B4F] text-[#FBF7EE] border-[#261A16]'
                              : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25 hover:border-[#261A16]'
                          }`}
                          title={bgMusicDisabled ? t('gallery.bgMusicPausedTurn') : track.title}
                        >
                          {idx + 1}. {track.title}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Nested Current Turn Song Summary Card */}
                <div className="rounded-[6px] bg-[#FBF7EE] border-[1.5px] border-[#261A16] p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 min-w-0">
                  <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                    {isDefaultLocalTurnSong ? (
                      <div className="w-12 h-9 sm:w-16 sm:h-12 rounded-[4px] border-[1.5px] border-[#261A16] bg-[#E5A91A] text-[#261A16] flex items-center justify-center shrink-0">
                        <Music2 className="w-5 h-5" />
                      </div>
                    ) : (
                      <div className="w-12 h-9 sm:w-16 sm:h-12 rounded-[4px] border-[1.5px] border-[#261A16] overflow-hidden bg-[#1C1412] shrink-0">
                        <img
                          src={currentThumb}
                          alt={currentSongMeta?.title || t('gallery.turnSongYoutubeFallback')}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#C82829] flex items-center gap-1 min-w-0">
                        <Music2 className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {isDefaultLocalTurnSong
                            ? t('gallery.turnSongLocal')
                            : t('gallery.turnSongYoutube')}
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-[#261A16] truncate mt-0.5">
                        {isDefaultLocalTurnSong
                          ? t('gallery.turnSongLocalTitle')
                          : currentSongMeta?.title || t('gallery.turnSongYoutubeFallback')}
                      </div>
                      <div className="text-[11px] text-[#665249] truncate">
                        {isDefaultLocalTurnSong
                          ? t('gallery.turnSongLocalMeta')
                          : `${currentSongMeta?.author ? `${currentSongMeta.author} · ` : ''}${t('gallery.turnSongYoutubeMeta')}`}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openSongEditor}
                    className="loteria-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {isDefaultLocalTurnSong ? t('gallery.change') : t('gallery.edit')}
                  </button>
                </div>
            </div>
          </div>

          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="loteria-btn px-6 py-2.5 rounded-[4px] bg-[#C82829] text-[#FBF7EE] font-extrabold text-sm uppercase tracking-wider"
            >
              {t('gallery.readyBtn')}
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated YouTube Song Editor Modal */}
      {songEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            e.stopPropagation();
            setSongEditorOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] loteria-card flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="loteria-card-inner border-[#1E6FA8] p-4 sm:p-5 overflow-y-auto space-y-4">
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#261A16] pb-3">
                <div>
                  <span className="kermes-stamp inline-flex items-center gap-1 px-2 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-wider mb-1">
                    <Music2 className="w-3 h-3" />
                    YouTube
                  </span>
                  <h3 className="font-display text-2xl font-black text-[#261A16] leading-tight">
                    {t('gallery.ytEditorTitle')}
                  </h3>
                  <p className="text-xs text-[#665249] mt-0.5">
                    {t('gallery.ytEditorSubtitle')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSongEditorOpen(false)}
                  className="loteria-btn p-1.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16] shrink-0"
                  aria-label={t('gallery.ytCloseAria')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Video Preview */}
              <div className="space-y-2">
                <div className="w-full aspect-video rounded-[6px] border-2 border-[#261A16] overflow-hidden bg-[#1C1412]">
                  <iframe
                    key={previewVideoId}
                    src={`https://www.youtube.com/embed/${previewVideoId}?rel=0`}
                    title={previewSongMeta?.title || t('gallery.ytFallbackVideo')}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>

                <div className="rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16]/30 px-3 py-2 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span
                        className={`px-1.5 py-0.5 rounded-[3px] border border-[#261A16] text-[9px] font-extrabold uppercase ${
                          isDraftChanged
                            ? 'bg-[#E5A91A] text-[#261A16]'
                            : 'bg-[#2A7B4F] text-[#FBF7EE]'
                        }`}
                      >
                        {isDraftChanged ? t('gallery.ytPreviewNew') : t('gallery.ytCurrent')}
                      </span>
                      {previewSongMeta?.author && (
                        <span className="text-[11px] font-semibold text-[#665249] truncate">
                          {previewSongMeta.author}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-extrabold text-[#261A16] leading-snug">
                      {previewSongMeta?.title || t('gallery.ytFallbackVideo')}
                    </div>
                    <a
                      href={`https://www.youtube.com/watch?v=${previewVideoId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[#1E6FA8] hover:underline mt-0.5 break-all"
                    >
                      https://www.youtube.com/watch?v={previewVideoId}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Change Link Form */}
              <div className="kermes-perf pt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#261A16]">
                    {t('gallery.ytChangeLabel')}
                  </label>
                  {previewVideoId !== DEFAULT_YOUTUBE_VIDEO_ID && (
                    <button
                      type="button"
                      onClick={() => {
                        setYoutubeInput(
                          `https://www.youtube.com/watch?v=${DEFAULT_YOUTUBE_VIDEO_ID}`,
                        );
                        setYoutubeError(null);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#1E6FA8] hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {t('gallery.ytUseClassic')}
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={youtubeInput}
                  onChange={(e) => {
                    setYoutubeInput(e.target.value);
                    if (youtubeError) setYoutubeError(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full rounded-[4px] bg-white border-2 border-[#261A16] px-3 py-2.5 text-xs font-medium text-[#261A16] focus:outline-none focus:shadow-[3px_3px_0_#1E6FA8]"
                />
                {youtubeError ? (
                  <p className="text-[11px] font-bold text-[#C82829]">{youtubeError}</p>
                ) : (
                  youtubeInput.trim() !== '' &&
                  !draftVideoId && (
                    <p className="text-[11px] font-semibold text-[#C82829]">
                      {t('gallery.ytUnrecognized')}
                    </p>
                  )
                )}
              </div>

              {/* Modal Actions */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSongEditorOpen(false)}
                  className="loteria-btn flex-1 py-2.5 px-4 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase tracking-wider"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={!draftVideoId}
                  onClick={handleSaveSong}
                  className="loteria-btn flex-1 py-2.5 px-4 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-xs font-extrabold uppercase tracking-wider disabled:opacity-45"
                >
                  {t('common.save')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
