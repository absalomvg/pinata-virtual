import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { normalizeRoomCode } from '../../../shared/types';
import { ScreenWakeLockManager } from '../controller/wakeLock';
import {
  RemoteCameraSender,
  type CameraFacing,
  type RemoteRtcStatus,
} from './remoteCameraRtc';

interface WebcamSenderViewProps {
  sessionId: string;
  onNavigateHome: () => void;
}

export const WebcamSenderView: React.FC<WebcamSenderViewProps> = ({
  sessionId,
  onNavigateHome,
}) => {
  const cleanSessionId = normalizeRoomCode(sessionId);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const senderRef = useRef<RemoteCameraSender | null>(null);
  const wakeLockRef = useRef<ScreenWakeLockManager | null>(null);

  const [status, setStatus] = useState<RemoteRtcStatus>('idle');
  const [streaming, setStreaming] = useState(false);
  const [facing, setFacing] = useState<CameraFacing>('user');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);

  const ensureSender = useCallback(() => {
    if (!senderRef.current) {
      senderRef.current = new RemoteCameraSender({
        onStatusChange: (next) => {
          setStatus(next);
        },
        onPeerDisconnected: (reason) => {
          setStreaming(false);
          void wakeLockRef.current?.disable();
          if (reason === 'host_left' || reason === 'host_closed') {
            setErrorMsg('La pantalla principal cerró la sesión de cámara.');
          } else if (reason === 'replaced') {
            setErrorMsg('Otro celular tomó esta sesión de cámara.');
          }
        },
        onError: (msg) => {
          setErrorMsg(msg);
        },
      });
    }
    if (!wakeLockRef.current) {
      wakeLockRef.current = new ScreenWakeLockManager();
    }
    return senderRef.current;
  }, []);

  const handleStart = useCallback(async () => {
    const videoEl = videoRef.current;
    if (!videoEl || !cleanSessionId) return;
    setErrorMsg(null);
    const sender = ensureSender();
    try {
      await sender.startStreaming(cleanSessionId, videoEl, facing);
      setStreaming(true);
      void wakeLockRef.current?.enable();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la transmisión de cámara.';
      setErrorMsg(msg);
      setStreaming(false);
      setStatus('error');
    }
  }, [cleanSessionId, ensureSender, facing]);

  const handleStop = useCallback(() => {
    senderRef.current?.stop(videoRef.current);
    setStreaming(false);
    setErrorMsg(null);
    void wakeLockRef.current?.disable();
  }, []);

  const handleToggleFacing = useCallback(async () => {
    const nextFacing: CameraFacing = facing === 'user' ? 'environment' : 'user';
    setFacing(nextFacing);
    if (!streaming || !videoRef.current || !senderRef.current) return;
    setSwitching(true);
    setErrorMsg(null);
    try {
      await senderRef.current.switchFacing(nextFacing, videoRef.current);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo cambiar de cámara.';
      setErrorMsg(msg);
    } finally {
      setSwitching(false);
    }
  }, [facing, streaming]);

  useEffect(() => {
    const videoEl = videoRef.current;
    return () => {
      void wakeLockRef.current?.disable();
      senderRef.current?.dispose(videoEl);
      senderRef.current = null;
    };
  }, []);

  const statusMeta =
    status === 'connected'
      ? { label: 'Transmitiendo en vivo', bg: 'bg-[#2A7B4F] text-[#FBF7EE]', icon: Wifi }
      : status === 'connecting'
        ? { label: 'Conectando...', bg: 'bg-[#E5A91A] text-[#261A16]', icon: Wifi }
        : status === 'error'
          ? { label: 'Sin conexión', bg: 'bg-[#C82829] text-[#FBF7EE]', icon: WifiOff }
          : { label: 'Listo para conectar', bg: 'bg-[#E3EFF5] text-[#261A16]', icon: Camera };

  const StatusIcon = statusMeta.icon;

  return (
    <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col justify-between p-4 gap-4">
      {/* Top header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            handleStop();
            onNavigateHome();
          }}
          className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#261A16]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Salir
        </button>

        <div className="inline-flex items-center gap-2 rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] px-3 py-1.5 font-mono text-xs font-bold shadow-[3px_3px_0_#261A16]">
          <span className="text-[#665249]">CAM</span>
          <span className="text-[#1E6FA8] tracking-widest">{cleanSessionId}</span>
        </div>
      </div>

      {/* Main Lotería Card */}
      <div className="loteria-card w-full max-w-md mx-auto flex-1 flex flex-col">
        <div className="loteria-card-inner border-[#1E6FA8] p-3.5 flex-1 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-xl font-black leading-tight text-[#261A16]">
              Cámara remota
            </h1>
            <div
              className={`inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${statusMeta.bg}`}
            >
              <StatusIcon className="h-3 w-3" />
              {statusMeta.label}
            </div>
          </div>

          {/* Local preview */}
          <div className="relative flex-1 min-h-[260px] overflow-hidden rounded-[4px] border-2 border-[#261A16] bg-[#1C1412] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''} ${
                streaming ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {!streaming && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-[#FBF7EE]">
                <Camera className="h-10 w-10 text-[#E5A91A]" />
                <p className="text-sm font-bold">
                  Usa este celular como cámara para la pantalla de la MacBook
                </p>
                <p className="text-xs text-[#FBF7EE]/75 leading-relaxed">
                  Apóyalo a ~1.5–2 m frente a ti apuntando a tus hombros y manos.
                </p>
              </div>
            )}
            {streaming && (
              <div className="absolute bottom-2 left-2 rounded bg-[#261A16]/85 px-2 py-1 font-mono text-[10px] font-bold uppercase text-[#FBF7EE]">
                {facing === 'user' ? 'Cámara frontal' : 'Cámara trasera'}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-[4px] border-2 border-[#C82829] bg-[#C82829]/12 px-3 py-2 text-xs font-bold text-[#9B1C1C]">
              {errorMsg}
            </div>
          )}

          {/* Actions */}
          <div className="space-y-2">
            {!streaming ? (
              <button
                type="button"
                onClick={handleStart}
                className="loteria-btn w-full inline-flex items-center justify-center gap-2 rounded-[4px] border-2 border-[#261A16] bg-[#2A7B4F] px-4 py-3.5 text-sm font-extrabold uppercase tracking-wider text-[#FBF7EE]"
              >
                <Camera className="h-4 w-4" />
                Transmitir cámara a la pantalla
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStop}
                className="loteria-btn w-full inline-flex items-center justify-center gap-2 rounded-[4px] border-2 border-[#261A16] bg-[#C82829] px-4 py-3.5 text-sm font-extrabold uppercase tracking-wider text-[#FBF7EE]"
              >
                <CameraOff className="h-4 w-4" />
                Detener transmisión
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleFacing}
              disabled={switching}
              className="loteria-btn w-full inline-flex items-center justify-center gap-2 rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#261A16] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${switching ? 'animate-spin' : ''}`} />
              Cambiar a cámara {facing === 'user' ? 'trasera' : 'frontal'}
            </button>
          </div>
        </div>
      </div>

      <p className="text-center text-[11px] font-semibold text-[#665249]">
        El video va directo por WebRTC a tu MacBook · Mantén esta pestaña abierta.
      </p>
    </div>
  );
};
