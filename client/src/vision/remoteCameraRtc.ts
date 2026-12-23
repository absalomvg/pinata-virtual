import type { Socket } from 'socket.io-client';
import { normalizeRoomCode } from '../../../shared/types';
import { getSocket } from '../lib/socket';

export type RemoteRtcStatus = 'idle' | 'waiting' | 'connecting' | 'connected' | 'error';
export type CameraFacing = 'user' | 'environment';

export type SignalData =
  | { type: 'offer'; sdp: string }
  | { type: 'answer'; sdp: string }
  | { type: 'ice'; candidate: RTCIceCandidateInit };

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function ensureSocketConnected(socket: Socket): Promise<void> {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('No se pudo conectar al servidor de señalización.'));
    }, 8000);
    const onConnect = () => {
      cleanup();
      resolve();
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
    };
    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
    socket.connect();
  });
}

export interface RemoteCameraReceiverCallbacks {
  onStatusChange?: (status: RemoteRtcStatus) => void;
  onRemoteStream?: (stream: MediaStream) => void;
  onPeerDisconnected?: (reason?: string) => void;
  onError?: (message: string) => void;
}

/**
 * Runs on the MacBook / Host screen inside /webcam-lab.
 * Creates a temporary signaling session and receives live WebRTC video
 * from a phone that scans the QR code.
 */
export class RemoteCameraReceiver {
  private socket: Socket = getSocket();
  private sessionId: string | null = null;
  private pc: RTCPeerConnection | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private callbacks: RemoteCameraReceiverCallbacks;
  private bound = false;

  constructor(callbacks: RemoteCameraReceiverCallbacks = {}) {
    this.callbacks = callbacks;
  }

  getSessionId(): string | null {
    return this.sessionId;
  }

  private handleSenderJoined = () => {
    this.callbacks.onStatusChange?.('connecting');
  };

  private handlePeerDisconnected = (payload?: { reason?: string }) => {
    this.closePeer();
    this.callbacks.onPeerDisconnected?.(payload?.reason);
    if (this.sessionId) {
      this.callbacks.onStatusChange?.('waiting');
    } else {
      this.callbacks.onStatusChange?.('idle');
    }
  };

  private handleSignal = async (payload: { sessionId: string; data: SignalData }) => {
    if (!this.sessionId || normalizeRoomCode(payload.sessionId) !== this.sessionId) return;
    const data = payload.data;
    if (!data) return;

    try {
      if (data.type === 'offer') {
        this.closePeer();
        this.pendingIce = [];
        this.callbacks.onStatusChange?.('connecting');

        const pc = new RTCPeerConnection(RTC_CONFIG);
        this.pc = pc;

        pc.ontrack = (event) => {
          const stream = event.streams[0] ?? new MediaStream([event.track]);
          this.callbacks.onRemoteStream?.(stream);
        };

        pc.onicecandidate = (event) => {
          if (event.candidate && this.sessionId) {
            this.socket.emit('cam:signal', {
              sessionId: this.sessionId,
              data: { type: 'ice', candidate: event.candidate.toJSON() } satisfies SignalData,
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (this.pc !== pc) return;
          if (pc.connectionState === 'connected') {
            this.callbacks.onStatusChange?.('connected');
          } else if (pc.connectionState === 'connecting' || pc.connectionState === 'new') {
            this.callbacks.onStatusChange?.('connecting');
          } else if (
            pc.connectionState === 'disconnected' ||
            pc.connectionState === 'failed' ||
            pc.connectionState === 'closed'
          ) {
            this.callbacks.onStatusChange?.('waiting');
          }
        };

        await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
        await this.flushPendingIce(pc);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        if (this.sessionId && answer.sdp) {
          this.socket.emit('cam:signal', {
            sessionId: this.sessionId,
            data: { type: 'answer', sdp: answer.sdp } satisfies SignalData,
          });
        }
      } else if (data.type === 'ice') {
        if (!this.pc || !this.pc.remoteDescription) {
          this.pendingIce.push(data.candidate);
          return;
        }
        await this.pc.addIceCandidate(data.candidate);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error negociando video WebRTC.';
      this.callbacks.onError?.(msg);
      this.callbacks.onStatusChange?.('error');
    }
  };

  private async flushPendingIce(pc: RTCPeerConnection): Promise<void> {
    while (this.pendingIce.length > 0) {
      const cand = this.pendingIce.shift()!;
      try {
        await pc.addIceCandidate(cand);
      } catch {
        // Ignore stale ICE candidates from previous negotiation
      }
    }
  }

  private bindSocketListeners(): void {
    if (this.bound) return;
    this.bound = true;
    this.socket.on('cam:sender_joined', this.handleSenderJoined);
    this.socket.on('cam:signal', this.handleSignal);
    this.socket.on('cam:peer_disconnected', this.handlePeerDisconnected);
  }

  private unbindSocketListeners(): void {
    if (!this.bound) return;
    this.bound = false;
    this.socket.off('cam:sender_joined', this.handleSenderJoined);
    this.socket.off('cam:signal', this.handleSignal);
    this.socket.off('cam:peer_disconnected', this.handlePeerDisconnected);
  }

  async startSession(): Promise<string> {
    await ensureSocketConnected(this.socket);
    this.bindSocketListeners();
    this.callbacks.onStatusChange?.('waiting');

    if (this.sessionId) {
      this.socket.emit('cam:host_close', { sessionId: this.sessionId });
      this.sessionId = null;
    }

    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('Tiempo agotado creando sesión de cámara remota.'));
      }, 6000);

      this.socket.emit('cam:host_create', (res: { ok: boolean; sessionId?: string }) => {
        window.clearTimeout(timer);
        if (!res?.ok || !res.sessionId) {
          this.callbacks.onStatusChange?.('error');
          reject(new Error('No se pudo crear la sesión de cámara remota.'));
          return;
        }
        this.sessionId = normalizeRoomCode(res.sessionId);
        this.callbacks.onStatusChange?.('waiting');
        resolve(this.sessionId);
      });
    });
  }

  private closePeer(): void {
    this.pendingIce = [];
    if (this.pc) {
      this.pc.ontrack = null;
      this.pc.onicecandidate = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }
  }

  dispose(): void {
    this.closePeer();
    if (this.sessionId) {
      this.socket.emit('cam:host_close', { sessionId: this.sessionId });
      this.sessionId = null;
    }
    this.unbindSocketListeners();
    this.callbacks.onStatusChange?.('idle');
  }
}

export interface RemoteCameraSenderCallbacks {
  onStatusChange?: (status: RemoteRtcStatus) => void;
  onPeerDisconnected?: (reason?: string) => void;
  onError?: (message: string) => void;
}

async function openCameraWithFallback(facing: CameraFacing): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Este navegador no soporta cámara web (asegúrate de abrir por HTTPS).');
  }

  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
        facingMode: { ideal: facing },
      },
      audio: false,
    },
    { video: { facingMode: facing }, audio: false },
    { video: true, audio: false },
  ];

  let lastErr: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No se pudo abrir la cámara del celular.');
}

/**
 * Runs on the iPhone / Android phone inside /webcam-sender/:sessionId.
 * Captures the phone camera and streams it directly over WebRTC to the MacBook.
 */
export class RemoteCameraSender {
  private socket: Socket = getSocket();
  private sessionId: string | null = null;
  private stream: MediaStream | null = null;
  private pc: RTCPeerConnection | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private callbacks: RemoteCameraSenderCallbacks;
  private bound = false;

  constructor(callbacks: RemoteCameraSenderCallbacks = {}) {
    this.callbacks = callbacks;
  }

  private handlePeerDisconnected = (payload?: { reason?: string }) => {
    this.closePeer();
    this.callbacks.onPeerDisconnected?.(payload?.reason);
    this.callbacks.onStatusChange?.('error');
  };

  private handleSignal = async (payload: { sessionId: string; data: SignalData }) => {
    if (!this.sessionId || normalizeRoomCode(payload.sessionId) !== this.sessionId) return;
    const data = payload.data;
    if (!data || !this.pc) return;

    try {
      if (data.type === 'answer') {
        await this.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        await this.flushPendingIce(this.pc);
      } else if (data.type === 'ice') {
        if (!this.pc.remoteDescription) {
          this.pendingIce.push(data.candidate);
          return;
        }
        await this.pc.addIceCandidate(data.candidate);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error estableciendo conexión WebRTC.';
      this.callbacks.onError?.(msg);
      this.callbacks.onStatusChange?.('error');
    }
  };

  private async flushPendingIce(pc: RTCPeerConnection): Promise<void> {
    while (this.pendingIce.length > 0) {
      const cand = this.pendingIce.shift()!;
      try {
        await pc.addIceCandidate(cand);
      } catch {
        // Ignore stale candidates
      }
    }
  }

  private bindSocketListeners(): void {
    if (this.bound) return;
    this.bound = true;
    this.socket.on('cam:signal', this.handleSignal);
    this.socket.on('cam:peer_disconnected', this.handlePeerDisconnected);
  }

  private unbindSocketListeners(): void {
    if (!this.bound) return;
    this.bound = false;
    this.socket.off('cam:signal', this.handleSignal);
    this.socket.off('cam:peer_disconnected', this.handlePeerDisconnected);
  }

  async startStreaming(
    rawSessionId: string,
    videoEl: HTMLVideoElement,
    facing: CameraFacing,
  ): Promise<MediaStream> {
    const sessionId = normalizeRoomCode(rawSessionId);
    this.sessionId = sessionId;
    this.callbacks.onStatusChange?.('connecting');

    this.stop(videoEl);
    this.sessionId = sessionId;

    const stream = await openCameraWithFallback(facing);
    this.stream = stream;

    videoEl.srcObject = stream;
    videoEl.playsInline = true;
    videoEl.muted = true;
    await videoEl.play();

    await ensureSocketConnected(this.socket);
    this.bindSocketListeners();

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('Tiempo agotado uniéndose a la sesión de cámara.'));
      }, 6000);
      this.socket.emit(
        'cam:sender_join',
        { sessionId },
        (res: { ok: boolean; error?: string }) => {
          window.clearTimeout(timer);
          if (!res?.ok) {
            reject(new Error(res?.error || 'Sesión de cámara no encontrada.'));
            return;
          }
          resolve();
        },
      );
    });

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc = pc;
    this.pendingIce = [];

    for (const track of stream.getVideoTracks()) {
      pc.addTrack(track, stream);
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && this.sessionId) {
        this.socket.emit('cam:signal', {
          sessionId: this.sessionId,
          data: { type: 'ice', candidate: event.candidate.toJSON() } satisfies SignalData,
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'connected') {
        this.callbacks.onStatusChange?.('connected');
      } else if (pc.connectionState === 'connecting' || pc.connectionState === 'new') {
        this.callbacks.onStatusChange?.('connecting');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        this.callbacks.onStatusChange?.('error');
        this.callbacks.onError?.('Se interrumpió la conexión de video. Toca para reconectar.');
      }
    };

    const offer = await pc.createOffer({ offerToReceiveVideo: false, offerToReceiveAudio: false });
    await pc.setLocalDescription(offer);

    if (offer.sdp) {
      this.socket.emit('cam:signal', {
        sessionId,
        data: { type: 'offer', sdp: offer.sdp } satisfies SignalData,
      });
    }

    return stream;
  }

  async switchFacing(facing: CameraFacing, videoEl: HTMLVideoElement): Promise<MediaStream | null> {
    if (!this.sessionId) return null;
    return this.startStreaming(this.sessionId, videoEl, facing);
  }

  private closePeer(): void {
    this.pendingIce = [];
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }
  }

  stop(videoEl?: HTMLVideoElement | null): void {
    this.closePeer();
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
    this.callbacks.onStatusChange?.('idle');
  }

  dispose(videoEl?: HTMLVideoElement | null): void {
    this.stop(videoEl);
    this.unbindSocketListeners();
    this.sessionId = null;
  }
}
