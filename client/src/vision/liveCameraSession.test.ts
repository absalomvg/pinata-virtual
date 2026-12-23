import { describe, expect, it, vi } from 'vitest';
import { LiveCameraSessionManager } from './liveCameraSession';

function makeFakeStream() {
  const track = { stop: vi.fn() };
  return {
    track,
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
  };
}

function makeFakeVideo() {
  return {
    srcObject: null as MediaStream | null,
    playsInline: false,
    muted: false,
    play: vi.fn(() => Promise.resolve()),
  } as unknown as HTMLVideoElement;
}

describe('LiveCameraSessionManager', () => {
  it('preserves active stream and tracks when detaching and re-attaching across views', () => {
    const manager = new LiveCameraSessionManager();
    const { stream, track } = makeFakeStream();
    const hostVideo = makeFakeVideo();
    const labVideo = makeFakeVideo();

    manager.attachVideo(hostVideo);
    manager.setExternalStream(stream, 'remote');
    expect(manager.getSnapshot().status).toBe('active');
    expect(manager.getSnapshot().source).toBe('remote');
    expect(hostVideo.srcObject).toBe(stream);

    // Navigate HostView -> WebcamLabView: detach must NOT stop track or clear active state
    manager.detachVideo(hostVideo);
    expect(hostVideo.srcObject).toBeNull();
    expect(track.stop).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe('active');
    expect(manager.getSnapshot().hasStream).toBe(true);

    // Re-attach inside WebcamLabView
    manager.attachVideo(labVideo);
    expect(labVideo.srcObject).toBe(stream);
    expect(labVideo.play).toHaveBeenCalled();

    // Navigate back WebcamLabView -> HostView
    manager.detachVideo(labVideo);
    expect(track.stop).not.toHaveBeenCalled();
    manager.attachVideo(hostVideo);
    expect(hostVideo.srcObject).toBe(stream);

    // Explicit stop tears down tracks and resets state
    manager.stop();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(hostVideo.srcObject).toBeNull();
    expect(manager.getSnapshot().status).toBe('idle');
    expect(manager.getSnapshot().source).toBeNull();
  });
});
