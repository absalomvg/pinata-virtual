import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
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
      setYoutubeError('Pega un link o ID válido de YouTube (11 caracteres).');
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
                  Reglas y ajustes
                </h3>
                <p className="text-[11px] text-[#665249]">
                  Dificultad, turnos, sonidos y canción por turno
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
                  title="Abrir QR privado para controlar la sala desde tu celular"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Control celular</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="loteria-btn p-2 rounded-[5px] bg-[#F6ECD6] text-[#261A16] shrink-0"
                title="Cerrar ajustes"
                aria-label="Cerrar ajustes"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3-Tab Settings Bar */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-[6px] bg-[#F6ECD6] border-2 border-[#261A16]">
            {(
              [
                { id: 'difficulty', label: 'Dificultad', icon: Target },
                { id: 'turns', label: 'Turnos', icon: Users },
                { id: 'audio', label: 'Audio', icon: Volume2 },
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
                    Dificultad de la piñata
                  </h4>
                  <span className="font-mono text-[10px] font-bold text-[#665249]">
                    {
                      (
                        {
                          off: 'Quieta',
                          easy: 'Suave',
                          normal: 'Fiesta',
                          hard: 'Difícil',
                        } as Record<EvasionDifficulty, string>
                      )[config.evasion]
                    }{' '}
                    ·{' '}
                    {
                      (
                        {
                          quick: '8–14 golpes',
                          classic: '15–26 golpes',
                          epic: '25–38 golpes',
                        } as Record<DurabilityPreset, string>
                      )[config.durability]
                    }
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    Zona de golpe
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    {(
                      [
                        {
                          id: 'classic',
                          label: '🎯 Clásico',
                          desc: '1 círculo grande',
                        },
                        {
                          id: 'small',
                          label: '🔴 Precisión',
                          desc: '1 círculo pequeño',
                        },
                        {
                          id: 'triple',
                          label: '✨ 3 Puntos',
                          desc: '3 círculos por turno',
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
                    Movimiento de cuerda
                  </label>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-[5px] bg-[#FBF7EE] border-[1.5px] border-[#261A16]">
                    {(
                      [
                        { id: 'off', label: 'Quieta' },
                        { id: 'easy', label: 'Suave' },
                        { id: 'normal', label: 'Fiesta' },
                        { id: 'hard', label: 'Difícil' },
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
                    Resistencia
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-[5px] bg-[#FBF7EE] border-[1.5px] border-[#261A16]">
                    {(
                      [
                        { id: 'quick', label: 'Rápida', hits: '8–14 golpes' },
                        { id: 'classic', label: 'Clásica', hits: '15–26 golpes' },
                        { id: 'epic', label: 'Épica', hits: '25–38 golpes' },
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
                    Modo de turnos
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: 'queue',
                        label: 'Varios celulares',
                        desc: 'Cada invitado conecta su celular con el QR o PIN y espera su turno en la cola.',
                      },
                      {
                        id: 'pass_phone',
                        label: 'Pasar un celular',
                        desc: 'Un solo teléfono va pasando de mano en mano entre los invitados.',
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
                    Sonidos y canción
                  </h4>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                      Sonido en el celular
                    </label>
                    <span className="text-[10px] font-semibold text-[#665249]">
                      Toca para probar
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-[5px] bg-[#FBF7EE] border-[1.5px] border-[#261A16]">
                    {(
                      [
                        { id: 'boxing_bell', label: '🔔 Campana' },
                        { id: 'party_horn', label: '🎺 Corneta' },
                        { id: 'cowbell', label: '🥁 Cencerro' },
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
                      Música de fondo · Loop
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
                      {bgMusicPaused ? 'Reanudar' : 'Pausar'}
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
                          title={bgMusicDisabled ? 'Pausada durante el turno' : track.title}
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
                          alt={currentSongMeta?.title || 'Canción actual de YouTube'}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#C82829] flex items-center gap-1 min-w-0">
                        <Music2 className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {isDefaultLocalTurnSong
                            ? 'Canción de cada turno · Pista local'
                            : 'Canción de cada turno · YouTube'}
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-[#261A16] truncate mt-0.5">
                        {isDefaultLocalTurnSong
                          ? '¡Dale, dale, dale! (Clásica)'
                          : currentSongMeta?.title || 'Canción de YouTube'}
                      </div>
                      <div className="text-[11px] text-[#665249] truncate">
                        {isDefaultLocalTurnSong
                          ? '0:19 tiempo de golpe · 0:24 cierre de pista'
                          : `${currentSongMeta?.author ? `${currentSongMeta.author} · ` : ''}El turno dura lo que dura este video`}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openSongEditor}
                    className="loteria-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {isDefaultLocalTurnSong ? 'Cambiar' : 'Editar'}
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
              Listo, ¡a jugar!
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
                    Canción de cada turno
                  </h3>
                  <p className="text-xs text-[#665249] mt-0.5">
                    Revisa la vista previa o pega otro link de YouTube para cambiarla.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSongEditorOpen(false)}
                  className="loteria-btn p-1.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16] shrink-0"
                  aria-label="Cerrar editor de canción"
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
                    title={previewSongMeta?.title || 'Vista previa de canción en YouTube'}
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
                        {isDraftChanged ? 'Vista previa nueva' : 'Canción actual'}
                      </span>
                      {previewSongMeta?.author && (
                        <span className="text-[11px] font-semibold text-[#665249] truncate">
                          {previewSongMeta.author}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-extrabold text-[#261A16] leading-snug">
                      {previewSongMeta?.title || 'Video de YouTube'}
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
                    Cambiar link de YouTube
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
                      Usar canción clásica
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
                      Aún no reconocemos un link o ID válido de YouTube.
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
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!draftVideoId}
                  onClick={handleSaveSong}
                  className="loteria-btn flex-1 py-2.5 px-4 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-xs font-extrabold uppercase tracking-wider disabled:opacity-45"
                >
                  Guardar cambios
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
