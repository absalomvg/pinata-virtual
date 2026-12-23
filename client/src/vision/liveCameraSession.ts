import { RemoteCameraReceiver, type RemoteRtcStatus } from './remoteCameraRtc';
import { WebcamPoseTracker, type TrackerDelegate } from './webcamPoseTracker';

export type CameraInputStatus = 'idle' | 'loading' | 'active' | 'error';
export type CameraInputSource = 'local' | 'remote' | null;

export interface LiveCameraSnapshot {
  status: CameraInputStatus;
  source: CameraInputSource;
  error: string | null;
  remoteSessionId: string | null;
  remoteStatus: RemoteRtcStatus;
  delegate: TrackerDelegate;
  hasStream: boolean;
}

const INITIAL_SNAPSHOT: LiveCameraSnapshot = {
  status: 'idle',
  source: null,
  error: null,
  remoteSessionId: null,
  remoteStatus: 'idle',
  delegate: 'GPU',
  hasStream: false,
};

/**
 * Module-level singleton that preserves the active webcam / WebRTC phone
 * camera stream and initialized MediaPipe models across SPA route transitions
 * (e.g. HostView <-> /webcam-lab calibration) so the user never has to re-scan
 * the QR code just to tweak stick calibration.
 */
export class LiveCameraSessionManager {
  private tracker = new WebcamPoseTracker();
  private remoteReceiver: RemoteCameraReceiver | null = null;
  private stream: MediaStream | null = null;
  private attachedVideo: HTMLVideoElement | null = null;
  private snapshot: LiveCameraSnapshot = { ...INITIAL_SNAPSHOT };
  private listeners = new Set<(snap: LiveCameraSnapshot) => void>();

  getSnapshot(): LiveCameraSnapshot {
    return { ...this.snapshot };
  }

  subscribe(listener: (snap: LiveCameraSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getTracker(): WebcamPoseTracker {
    return this.tracker;
  }

  private emit(patch: Partial<LiveCameraSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  /**
   * Attaches the live MediaStream (if any) to the currently mounted <video>
   * element without stopping tracks or interrupting WebRTC.
   */
  attachVideo(videoEl: HTMLVideoElement | null): void {
    if (!videoEl) return;
    this.attachedVideo = videoEl;
    if (this.stream) {
      if (videoEl.srcObject !== this.stream) {
        videoEl.srcObject = this.stream;
      }
      videoEl.playsInline = true;
      videoEl.muted = true;
      this.tracker.resetVideoCursor();
      void videoEl.play?.().catch?.(() => {});
    }
  }

  /**
   * Detaches a <video> element on view unmount while keeping the underlying
   * MediaStream and WebRTC connection alive for the next view.
   */
  detachVideo(videoEl: HTMLVideoElement | null): void {
    if (!videoEl || this.attachedVideo !== videoEl) return;
    videoEl.srcObject = null;
    this.attachedVideo = null;
  }

  /**
   * Test / advanced helper to inject a pre-acquired stream cleanly.
   */
  setExternalStream(stream: MediaStream, source: Exclude<CameraInputSource, null>): void {
    this.stopTracksOnly();
    this.stream = stream;
    if (this.attachedVideo) {
      this.attachedVideo.srcObject = stream;
      this.attachedVideo.playsInline = true;
      this.attachedVideo.muted = true;
      this.tracker.resetVideoCursor();
      void this.attachedVideo.play?.().catch?.(() => {});
    }
    this.emit({
      status: 'active',
      source,
      error: null,
      hasStream: true,
    });
  }

  private stopTracksOnly(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.tracker.stopCamera(this.attachedVideo);
    if (this.attachedVideo) {
      this.attachedVideo.srcObject = null;
    }
  }

  async startLocal(videoEl?: HTMLVideoElement | null, preloadHands = false): Promise<void> {
    if (videoEl) {
      this.attachedVideo = videoEl;
    }
    if (this.remoteReceiver) {
      this.remoteReceiver.dispose();
      this.remoteReceiver = null;
    }
    this.stopTracksOnly();
    this.emit({
      status: 'loading',
      source: null,
      error: null,
      remoteSessionId: null,
      remoteStatus: 'idle',
      hasStream: false,
    });

    try {
      const delegate = await this.tracker.init();
      if (preloadHands) {
        void this.tracker.ensureHands();
      }
      if (!this.attachedVideo) {
        throw new Error('No hay elemento de video disponible para la cámara local.');
      }
      const stream = await this.tracker.startCamera(this.attachedVideo);
      this.stream = stream;
      this.emit({
        status: 'active',
        source: 'local',
        error: null,
        delegate,
        hasStream: true,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la cámara local o cargar MediaPipe.';
      this.emit({
        status: 'error',
        source: null,
        error: msg,
        hasStream: false,
      });
    }
  }

  async startRemote(preloadHands = false): Promise<string> {
    this.stopTracksOnly();
    if (this.remoteReceiver) {
      this.remoteReceiver.dispose();
      this.remoteReceiver = null;
    }
    this.emit({
      error: null,
      source: null,
      remoteSessionId: null,
      remoteStatus: 'waiting',
      hasStream: false,
    });

    const receiver = new RemoteCameraReceiver({
      onStatusChange: (remoteStatus) => {
        this.emit({ remoteStatus });
      },
      onRemoteStream: async (stream) => {
        try {
          this.emit({ status: 'loading', error: null });
          const delegate = await this.tracker.init();
          if (preloadHands) {
            void this.tracker.ensureHands();
          }
          this.stream = stream;
          if (this.attachedVideo) {
            this.attachedVideo.srcObject = stream;
            this.attachedVideo.playsInline = true;
            this.attachedVideo.muted = true;
            this.tracker.resetVideoCursor();
            await this.attachedVideo.play?.();
          }
          this.emit({
            status: 'active',
            source: 'remote',
            error: null,
            delegate,
            hasStream: true,
          });
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'No se pudo iniciar el tracking sobre el video del celular.';
          this.emit({
            status: 'error',
            source: null,
            error: msg,
            hasStream: false,
          });
        }
      },
      onPeerDisconnected: () => {
        this.stopTracksOnly();
        this.emit({
          status: 'idle',
          source: null,
          hasStream: false,
        });
      },
      onError: (msg) => {
        this.emit({ error: msg });
      },
    });
    this.remoteReceiver = receiver;

    try {
      const id = await receiver.startSession();
      this.emit({ remoteSessionId: id, remoteStatus: 'waiting' });
      return id;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo abrir la sesión de cámara remota.';
      this.emit({
        error: msg,
        remoteStatus: 'error',
      });
      throw err;
    }
  }

  /**
   * Explicitly stops all tracks and closes any WebRTC phone session.
   * Only called on user stop, room close, or exiting to Home without returnTo.
   */
  stop(): void {
    if (this.remoteReceiver) {
      this.remoteReceiver.dispose();
      this.remoteReceiver = null;
    }
    this.stopTracksOnly();
    this.emit({ ...INITIAL_SNAPSHOT, delegate: this.snapshot.delegate });
  }
}

export const liveCameraSession = new LiveCameraSessionManager();
