export type PinataPresetId =
  | 'figma'
  | 'star7'
  | 'burrito'
  | 'taco'
  | 'heart'
  | 'luchador'
  | 'dragon'
  | 'grinch'
  | 'spiderman'
  | 'bluey'
  | 'diablito'
  | 'year2027'
  | 'champagne_2027'
  | 'star_2027'
  | 'top_hat_2027'
  | 'ano_viejo'
  | 'gemini'
  | 'claude_code'
  | 'codex'
  | 'cursor'
  | 'google'
  | 'grok_bot'
  | 'muse'
  | 'deepseek'
  | 'copilot'
  | 'teddy_bear'
  | 'labubu'
  | 'kpop_hunters'
  | 'unicorn'
  | 'sailor_moon'
  | 'anya'
  | 'hello_kitty'
  | 'mermaid'
  | 'chicken_jockey'
  | 'custom';

export type CustomPinataShape = 'drum' | 'silhouette' | 'star_badge' | 'heart';

export type EvasionDifficulty = 'off' | 'easy' | 'normal' | 'hard';

export type StrikeZoneMode = 'classic' | 'small' | 'triple';

export type DurabilityPreset = 'quick' | 'classic' | 'epic';

export type TurnMode = 'queue' | 'pass_phone';

export type FeedbackSound = 'boxing_bell' | 'party_horn' | 'cowbell';

export type GamePhase = 'lobby' | 'playing' | 'broken';

export type HitOutcome = 'hit' | 'critical' | 'miss' | 'break';

export interface CustomPinataData {
  /** Data URL (PNG/JPEG) of the processed or uploaded image */
  imageDataUrl: string;
  /** Extracted palette (3-5 hex colors) for drum sides and hanging streamers */
  palette: string[];
  /** Shape for the extruded 3D body */
  shape: CustomPinataShape;
  /** Optional crepe paper overlay intensity (0-1) */
  crepeIntensity: number;
  /** Display name */
  label: string;
}

export interface PinataConfig {
  presetId: PinataPresetId;
  evasion: EvasionDifficulty;
  strikeZoneMode: StrikeZoneMode;
  durability: DurabilityPreset;
  turnMode: TurnMode;
  swingsPerTurn: number;
  turnSeconds: number;
  /** YouTube video ID played during each active turn ("¡Dale, dale, dale!") */
  turnYoutubeVideoId: string;
  /** When true, player can swing freely until the turn song finishes */
  unlimitedSwingsDuringSong: boolean;
  /** When true, active player can swing continuously without waiting for the Start Turn button */
  continuousMode: boolean;
  /** When true, host can run timed turns and break the piñata without requiring registered players */
  freePlayMode?: boolean;
  defaultSound: FeedbackSound;
  customData?: CustomPinataData | null;
}

export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  connected: boolean;
  hits: number;
  misses: number;
  bestPower: number;
  totalDamage: number;
  joinedAt: number;
  /** Number of currently connected devices (e.g. laptop + paired mobile) */
  linkedDevices?: number;
}

export interface RoundStats {
  totalSwings: number;
  totalHits: number;
  totalMisses: number;
  breakerPlayerId: string | null;
  breakerName: string | null;
  strongestHitPlayer: string | null;
  strongestHitPower: number;
  startedAt: number | null;
  brokenAt: number | null;
}

export interface RoomState {
  code: string;
  title: string;
  phase: GamePhase;
  config: PinataConfig;
  players: PlayerInfo[];
  activePlayerIndex: number;
  activePlayerId: string | null;
  /** Sequential turn counter (1, 2, 3...) when running free-play timed turns with no registered players */
  freePlayTurnNumber?: number;
  /** True only after the Host presses the Start Turn button while the song is playing */
  turnActive: boolean;
  /** True once the round intro has completed and the first turn has started */
  roundStarted: boolean;
  /** Epoch ms when the 16s round intro banner finishes and Turn 1 auto-starts */
  roundIntroEndsAt: number | null;
  /** True after hitting cutoff (19s) while the default turn song plays its outro (19s-24s) */
  turnSongOutro: boolean;
  /** Epoch ms when the turn song outro finishes and advances to the next player */
  turnSongOutroEndsAt: number | null;
  turnStartedAt: number | null;
  turnDurationSec: number | null;
  swingsLeftInTurn: number;
  turnEndsAt: number | null;
  /** Visual damage stage 0 (intact) -> 3 (cracked) -> 4 (broken) */
  damageStage: 0 | 1 | 2 | 3 | 4;
  /** Approximate integrity bucket for subtle UI hints without spoiling exact hit count */
  totalHitsReceived: number;
  stats: RoundStats;
  aiStylizeAvailable: boolean;
}

export interface SwingPayload {
  /** Normalized swing power from 0.25 to 1.0 */
  power: number;
  /** Horizontal swing direction (-1 left, +1 right) */
  dirX: number;
  /** Vertical swing direction (-1 down, +1 up) */
  dirY: number;
  /** Peak angular velocity in deg/s */
  peakOmega: number;
  /** Peak linear acceleration in m/s^2 */
  peakAccel: number;
  /** Input source */
  source: 'gyro' | 'touch' | 'keyboard' | 'webcam';
  timestamp: number;
}

export interface ServerSwingEvent {
  swingId: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  swing: SwingPayload;
}

export interface HostSwingEvaluation {
  swingId: string;
  playerId: string;
  hit: boolean;
  /** Bonus multiplier when hitting dead center / sweet spot */
  sweetSpot: boolean;
  power: number;
}

export interface HostWebcamHitPayload {
  roomCode: string;
  power: number;
  dirX: number;
  dirY: number;
  sweetSpot: boolean;
  source?: 'webcam' | 'keyboard';
}

export interface HitResultPayload {
  swingId: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  outcome: HitOutcome;
  damage: number;
  damageStage: 0 | 1 | 2 | 3 | 4;
  power: number;
  dirX: number;
  dirY: number;
  swingsLeftInTurn: number;
  source?: SwingPayload['source'];
}

export interface JoinPlayerPayload {
  roomCode: string;
  name: string;
  color: string;
  existingPlayerId?: string;
  pairToken?: string;
}

export interface JoinPlayerAck {
  ok: boolean;
  error?: string;
  playerId?: string;
  pairToken?: string;
  playerName?: string;
  playerColor?: string;
  state?: RoomState;
}

export interface CreateRoomPayload {
  title?: string;
  config?: Partial<PinataConfig>;
}

export interface RejoinHostPayload {
  roomCode: string;
  hostToken: string;
}

export interface CreateRoomAck {
  ok: boolean;
  roomCode?: string;
  hostToken?: string;
  state?: RoomState;
  error?: string;
  reason?: 'not_found' | 'unauthorized';
}

export interface CheckRoomAck {
  exists: boolean;
  code?: string;
  title?: string;
  playerCount?: number;
  phase?: GamePhase;
}

export interface CloseRoomAck {
  ok: boolean;
}

export interface RoomClosedPayload {
  roomCode: string;
  reason: string;
}

export interface HostMusicStatePayload {
  roomCode: string;
  paused: boolean;
  currentTrackIndex: number;
  unlocked: boolean;
}

export interface HostMusicControlPayload {
  roomCode: string;
  action: 'toggle_pause' | 'next_track' | 'select_track';
  trackIndex?: number;
}

export interface HostRemotePairAck {
  ok: boolean;
  pairToken?: string;
  expiresAt?: number;
  error?: string;
}

export interface HostRemoteAuthPayload {
  roomCode: string;
  pairToken?: string;
  remoteToken?: string;
}

export interface HostRemoteAuthAck {
  ok: boolean;
  remoteToken?: string;
  state?: RoomState;
  musicState?: HostMusicStatePayload;
  error?: string;
}

export interface PinataPoseSync {
  x: number;
  y: number;
  z: number;
  anchorX: number;
  anchorY: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  inStrikeZone: boolean;
  activeZoneIndex: number;
  isDodging: boolean;
  motionEnergy: number;
  strikeZones: Array<{ x: number; y: number; radius: number }>;
}

export function normalizeRoomCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function formatRoomCode(code: string): string {
  const clean = normalizeRoomCode(code);
  if (/^\d{6}$/.test(clean)) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return clean;
}

export const DEFAULT_YOUTUBE_VIDEO_ID = '4zpwneFV0CQ';
export const DEFAULT_TURN_CUTOFF_SEC = 19;
export const DEFAULT_TURN_SONG_END_SEC = 24;
export const ROUND_INTRO_DURATION_MS = 16_000;
export const ROUND_INTRO_COUNTDOWN_SEC = 5;

export const DEFAULT_PINATA_CONFIG: PinataConfig = {
  presetId: 'burrito',
  evasion: 'hard',
  strikeZoneMode: 'classic',
  durability: 'epic',
  turnMode: 'queue',
  swingsPerTurn: 5,
  turnSeconds: 45,
  turnYoutubeVideoId: DEFAULT_YOUTUBE_VIDEO_ID,
  unlimitedSwingsDuringSong: true,
  continuousMode: false,
  freePlayMode: false,
  defaultSound: 'boxing_bell',
  customData: null,
};

export const STICK_COLORS = [
  '#C82829', // Carmín Lotería
  '#D91E63', // Bugambilia
  '#1E6FA8', // Azul Lotería
  '#2A7B4F', // Verde Hoja
  '#F08A1A', // Cempasúchil
  '#E5A91A', // Maíz
  '#7B3FA0', // Papel Morado
];

export interface UsageDailyPoint {
  day: string;
  sessions: number;
  players: number;
  hits: number;
  broken: number;
}

export interface UsageSessionRow {
  sessionId: string;
  roomCode: string;
  startedAt: number;
  endedAt: number | null;
  durationSec: number;
  uniquePlayers: number;
  peakPlayers: number;
  roundsStarted: number;
  totalHits: number;
  pinatasBroken: number;
  hitsGyro: number;
  hitsTouch: number;
  hitsKeyboard: number;
  hitsWebcam: number;
  lastPresetId: string;
  usedCustomPinata: boolean;
  freePlayMode: boolean;
  closed: boolean;
}

export interface UsageMetricsSummary {
  backend: 'postgres' | 'memory';
  windowDays: number;
  generatedAt: number;
  activeRoomsNow: number;
  activePlayersNow: number;
  totals: {
    sessions: number;
    uniquePlayersTotal: number;
    avgPlayersPerSession: number;
    maxPeakPlayers: number;
    roundsStarted: number;
    pinatasBroken: number;
    totalHits: number;
    freePlaySessions: number;
    remoteCameraSessions: number;
    webcamLabVisits: number;
    remoteCameraPairs: number;
  };
  hitsBySource: {
    gyro: number;
    touch: number;
    keyboard: number;
    webcam: number;
  };
  daily: UsageDailyPoint[];
  topPinatas: Array<{ presetId: string; count: number }>;
  recentSessions: UsageSessionRow[];
}
