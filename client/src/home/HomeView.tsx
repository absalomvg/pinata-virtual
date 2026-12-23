import React, { useEffect, useState } from 'react';
import { ArrowRight, Camera, PlusCircle, Users, X } from 'lucide-react';
import {
  formatRoomCode,
  normalizeRoomCode,
  type CheckRoomAck,
  type CreateRoomAck,
  type RoomState,
} from '../../../shared/types';
import {
  LoteriaPinataArt,
  LoteriaStickArt,
  PapelPicadoBanner,
} from '../components/FestiveDecor';
import { LanguageToggleButton } from '../components/LanguageToggleButton';
import { useI18n } from '../i18n';
import {
  getMostRecentHostSession,
  removeHostSession,
  saveHostSession,
} from '../lib/hostSession';
import { getSocket } from '../lib/socket';

interface HomeViewProps {
  onRoomCreated: (state: RoomState) => void;
  onJoinRoom: (code: string) => void;
  onResumeHost: (code: string) => void;
  onOpenWebcamLab?: () => void;
}

function extractPinFromInput(raw: string): string {
  const urlMatch = raw.match(/\/(?:join|play|host)\/([A-Za-z0-9]{3,8})/i);
  if (urlMatch) return normalizeRoomCode(urlMatch[1]).slice(0, 8);
  return normalizeRoomCode(raw).slice(0, 8);
}

export const HomeView: React.FC<HomeViewProps> = ({
  onRoomCreated,
  onJoinRoom,
  onResumeHost,
  onOpenWebcamLab,
}) => {
  const { t, translateServerError } = useI18n();
  const [pinInput, setPinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);

  const [eventTitle, setEventTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [resumeSession, setResumeSession] = useState<{
    code: string;
    title?: string;
    playerCount?: number;
  } | null>(null);

  useEffect(() => {
    const recent = getMostRecentHostSession();
    if (!recent) return;

    const socket = getSocket();
    let cancelled = false;

    const checkRecent = () => {
      socket.emit('room:check', recent.code, (ack: CheckRoomAck) => {
        if (cancelled) return;
        if (ack?.exists && ack.code) {
          setResumeSession({
            code: ack.code,
            title: ack.title || recent.title,
            playerCount: ack.playerCount ?? 0,
          });
        } else {
          removeHostSession(recent.code);
        }
      });
    };

    if (socket.connected) {
      checkRecent();
    } else {
      socket.connect();
      socket.once('connect', checkRecent);
    }

    return () => {
      cancelled = true;
      socket.off('connect', checkRecent);
    };
  }, []);

  const handlePinChange = (value: string) => {
    const clean = extractPinFromInput(value);
    setPinInput(clean);
    if (joinError) setJoinError(null);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeRoomCode(pinInput);
    if (clean.length < 4) {
      setJoinError(t('home.pinInvalid'));
      return;
    }

    setCheckingPin(true);
    setJoinError(null);
    const socket = getSocket();
    if (!socket.connected) socket.connect();

    const finishCheck = () => {
      socket.emit('room:check', clean, (ack: CheckRoomAck) => {
        setCheckingPin(false);
        if (ack?.exists && ack.code) {
          onJoinRoom(ack.code);
        } else {
          setJoinError(t('home.pinNotFound'));
        }
      });
    };

    if (socket.connected) {
      finishCheck();
    } else {
      socket.once('connect', finishCheck);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    const socket = getSocket();
    if (!socket.connected) socket.connect();

    const emitCreate = () => {
      socket.emit(
        'room:create',
        { title: eventTitle.trim() || undefined },
        (ack: CreateRoomAck) => {
          setCreating(false);
          if (!ack?.ok || !ack.state || !ack.roomCode || !ack.hostToken) {
            setCreateError(ack?.error ? translateServerError(ack.error) : t('home.createError'));
            return;
          }
          saveHostSession(ack.roomCode, ack.hostToken, ack.state.title);
          onRoomCreated(ack.state);
        },
      );
    };

    if (socket.connected) {
      emitCreate();
    } else {
      socket.once('connect', emitCreate);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col overflow-y-auto">
      {/* Top Kermés Papel Picado Garland */}
      <PapelPicadoBanner variant="wide" />

      <div className="max-w-4xl w-full mx-auto flex-1 flex flex-col justify-center gap-6 px-5 sm:px-8 pt-4 pb-8">
        <div className="flex justify-end -mb-3">
          <LanguageToggleButton variant="toolbar" />
        </div>

        {/* Hero */}
        <header className="text-center space-y-2.5">
          <div className="kermes-stamp inline-flex items-center gap-1.5 px-3.5 py-1 bg-[#E5A91A] text-[#261A16] text-[11px] font-extrabold uppercase tracking-[0.1em]">
            {t('home.badge')}
          </div>
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-black tracking-tight leading-none text-[#261A16]">
            {t('home.title')}
          </h1>
          <div className="inline-block border-y-2 border-[#261A16]/70 px-4 py-1 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#C82829]">
            {t('home.subtitle')}
          </div>
          <p className="text-sm sm:text-base text-[#665249] max-w-xl mx-auto pt-1 leading-relaxed">
            {t('home.desc')}
          </p>
        </header>

        {/* Active Host Session Ticket Banner */}
        {resumeSession && (
          <div className="loteria-card max-w-2xl w-full mx-auto">
            <div className="loteria-card-inner border-[#2A7B4F] bg-[#F6ECD6] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="frijol w-3.5 h-3 bg-[#2A7B4F] shrink-0" />
                <div className="min-w-0 text-sm">
                  <div className="font-extrabold text-[#261A16] truncate">
                    {t('home.resumeTitle', { code: formatRoomCode(resumeSession.code) })}
                    {resumeSession.title ? ` · ${resumeSession.title}` : ''}
                  </div>
                  <div className="text-xs text-[#665249] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    {(resumeSession.playerCount ?? 0) === 1
                      ? t('home.playerConnectedOne', { count: resumeSession.playerCount ?? 0 })
                      : t('home.playerConnectedMany', { count: resumeSession.playerCount ?? 0 })}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onResumeHost(resumeSession.code)}
                  className="loteria-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#2A7B4F] text-[#FBF7EE] text-xs font-extrabold uppercase tracking-wide"
                >
                  {t('home.resumeBtn')}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setResumeSession(null)}
                  className="p-1.5 rounded-md text-[#665249] hover:bg-[#261A16]/10 transition"
                  title={t('home.hideNotice')}
                  aria-label={t('home.hideNotice')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main 2-Card Lotería Deck (Left: Create, Right: Join) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-7 max-w-3xl w-full mx-auto items-stretch pt-1">
          {/* Card 01: Create a Room (Host) — LEFT */}
          <form
            onSubmit={handleCreateSubmit}
            className="loteria-card md:-rotate-1 hover:rotate-0 transition-transform duration-200"
          >
            <div className="loteria-card-inner border-[#C82829] p-4 sm:p-5 h-full flex flex-col justify-between gap-4 relative">
              <span className="absolute top-2.5 left-3 font-mono text-sm font-bold text-[#261A16]">
                01
              </span>
              <span className="absolute top-2.5 right-3 text-[10px] font-extrabold uppercase tracking-wider text-[#C82829]">
                {t('common.host')}
              </span>

              <div className="space-y-3 mt-5">
                <div className="bg-[#F6ECD6] border border-[#261A16]/20 rounded-[4px] py-3 flex items-center justify-center">
                  <LoteriaPinataArt className="w-20 h-[72px]" />
                </div>
                <div>
                  <div className="loteria-banner text-xl py-1 px-2">{t('home.hostCardTitle')}</div>
                  <p className="text-xs text-[#665249] text-center mt-2 leading-relaxed">
                    {t('home.hostCardDesc')}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="kermes-perf pt-3 space-y-1.5">
                  <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                    {t('home.eventLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder={t('home.eventPlaceholder')}
                    className="w-full rounded-[4px] bg-white border-2 border-[#261A16] px-3 py-2.5 text-sm font-semibold text-[#261A16] placeholder:text-[#665249]/55 focus:outline-none focus:shadow-[3px_3px_0_#C82829] transition"
                  />
                </div>

                {createError && (
                  <div className="rounded-[4px] bg-[#C82829]/12 border-2 border-[#C82829] px-3 py-2 text-xs font-bold text-[#9B1C1C] text-center">
                    {createError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={creating}
                  className="loteria-btn w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-[4px] font-extrabold text-sm uppercase tracking-wider bg-[#C82829] text-[#FBF7EE] disabled:opacity-50"
                >
                  <PlusCircle className="w-4 h-4" />
                  {creating ? t('home.creating') : t('home.createBtn')}
                </button>
              </div>
            </div>
          </form>

          {/* Card 02: Join a Room (PIN) — RIGHT */}
          <form
            onSubmit={handleJoinSubmit}
            className="loteria-card md:rotate-1 hover:rotate-0 transition-transform duration-200"
          >
            <div className="loteria-card-inner border-[#1E6FA8] p-4 sm:p-5 h-full flex flex-col justify-between gap-4 relative">
              <span className="absolute top-2.5 left-3 font-mono text-sm font-bold text-[#261A16]">
                02
              </span>
              <span className="absolute top-2.5 right-3 text-[10px] font-extrabold uppercase tracking-wider text-[#1E6FA8]">
                {t('common.guest')}
              </span>

              <div className="space-y-3 mt-5">
                <div className="bg-[#E3EFF5] border border-[#261A16]/20 rounded-[4px] py-3 flex items-center justify-center">
                  <LoteriaStickArt className="w-20 h-[72px]" />
                </div>
                <div>
                  <div className="loteria-banner text-lg sm:text-xl py-1 px-2">{t('home.guestCardTitle')}</div>
                  <p className="text-xs text-[#665249] text-center mt-2 leading-relaxed">
                    {t('home.guestCardDesc')}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="kermes-perf pt-3 space-y-1.5">
                  <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                    {t('home.pinLabel')}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={formatRoomCode(pinInput)}
                    onChange={(e) => handlePinChange(e.target.value)}
                    placeholder="482 915"
                    className="w-full rounded-[4px] bg-white border-2 border-dashed border-[#261A16] px-3 py-2 text-center font-mono text-2xl sm:text-[26px] font-bold tracking-[0.18em] text-[#1E6FA8] placeholder:text-[#665249]/35 focus:outline-none focus:border-solid focus:shadow-[3px_3px_0_#1E6FA8] transition"
                  />
                </div>

                {joinError && (
                  <div className="rounded-[4px] bg-[#C82829]/12 border-2 border-[#C82829] px-3 py-2 text-xs font-bold text-[#9B1C1C] text-center">
                    {joinError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={checkingPin || pinInput.length < 4}
                  className="loteria-btn w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-[4px] font-extrabold text-sm uppercase tracking-wider bg-[#1E6FA8] text-[#FBF7EE] disabled:opacity-45"
                >
                  {checkingPin ? t('home.checking') : t('home.joinBtn')}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        </div>

        <footer className="text-center text-xs font-semibold text-[#665249] pt-1 space-y-2">
          {onOpenWebcamLab && (
            <div>
              <button
                type="button"
                onClick={onOpenWebcamLab}
                className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#E5A91A] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#261A16]"
              >
                <Camera className="h-3.5 w-3.5" />
                {t('home.webcamLabBtn')}
              </button>
            </div>
          )}
          <div>{t('home.footer')}</div>
          <div className="text-[11px] font-extrabold tracking-wider uppercase text-[#261A16]/75">
            By Absa &amp; Neon
          </div>
        </footer>
      </div>
    </div>
  );
};
