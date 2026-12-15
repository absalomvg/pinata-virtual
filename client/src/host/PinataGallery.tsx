import React, { useRef, useState } from 'react';
import { Music2, Sparkles, Upload, Wand2, X } from 'lucide-react';
import {
  DEFAULT_YOUTUBE_VIDEO_ID,
  type CustomPinataShape,
  type DurabilityPreset,
  type EvasionDifficulty,
  type FeedbackSound,
  type PinataConfig,
  type PinataPresetId,
  type StrikeZoneMode,
  type TurnMode,
} from '../../../shared/types';
import { buildCustomPinataFromImage, fileToDataUrl } from '../lib/imageToPinata';
import { MobileFeedbackEngine } from '../controller/hapticAudio';
import { extractYouTubeVideoId } from './YouTubeSongPlayer';

interface PinataGalleryProps {
  config: PinataConfig;
  aiStylizeAvailable: boolean;
  onUpdateConfig: (patch: Partial<PinataConfig>) => void;
  onClose: () => void;
}

const PRESETS: Array<{
  id: PinataPresetId;
  name: string;
  subtitle: string;
  colors: string[];
  emoji: string;
}> = [
  {
    id: 'figma',
    name: 'Figma Artesanal',
    subtitle: '5 módulos papel crepé + serpentinas',
    colors: ['#F24E1E', '#FF7262', '#A259FF', '#1ABCFE', '#0ACF83'],
    emoji: '🎨',
  },
  {
    id: 'star7',
    name: 'Estrella 7 Picos',
    subtitle: 'Clásica piñata mexicana con flecos',
    colors: ['#EC4899', '#FACC15', '#1ABCFE', '#A259FF'],
    emoji: '⭐',
  },
  {
    id: 'burrito',
    name: 'Burrito Arcoíris',
    subtitle: 'Tradicional con bandas de colores',
    colors: ['#EC4899', '#FACC15', '#0ACF83', '#1ABCFE'],
    emoji: '🫏',
  },
  {
    id: 'taco',
    name: 'Taco Festivo',
    subtitle: 'Dorado con relleno de papel crepé',
    colors: ['#FACC15', '#0ACF83', '#F24E1E', '#EC4899'],
    emoji: '🌮',
  },
  {
    id: 'heart',
    name: 'Corazón Metálico',
    subtitle: 'Acabado brillante con flecos',
    colors: ['#EC4899', '#FF7262', '#FACC15', '#A259FF'],
    emoji: '💖',
  },
];

const SHAPES: Array<{ id: CustomPinataShape; label: string }> = [
  { id: 'drum', label: 'Tambor redondo' },
  { id: 'silhouette', label: 'Marco silueta' },
  { id: 'star_badge', label: 'Estrella' },
  { id: 'heart', label: 'Corazón' },
];

export const PinataGallery: React.FC<PinataGalleryProps> = ({
  config,
  aiStylizeAvailable,
  onUpdateConfig,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<MobileFeedbackEngine | null>(null);
  if (!previewAudioRef.current) {
    previewAudioRef.current = new MobileFeedbackEngine();
    previewAudioRef.current.setPreferences({ soundEnabled: true, vibrateEnabled: false });
  }
  const [customShape, setCustomShape] = useState<CustomPinataShape>(
    config.customData?.shape ?? 'drum',
  );
  const [crepeIntensity, setCrepeIntensity] = useState<number>(
    config.customData?.crepeIntensity ?? 0.65,
  );
  const [rawUploadedUrl, setRawUploadedUrl] = useState<string | null>(null);
  const [useAiStylize, setUseAiStylize] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [youtubeInput, setYoutubeInput] = useState(
    `https://www.youtube.com/watch?v=${config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID}`,
  );
  const [youtubeError, setYoutubeError] = useState<string | null>(null);

  const handleApplyYoutube = () => {
    const id = extractYouTubeVideoId(youtubeInput);
    if (!id) {
      setYoutubeError('Link o ID de YouTube no válido.');
      return;
    }
    setYoutubeError(null);
    onUpdateConfig({ turnYoutubeVideoId: id });
  };

  const processAndApplyImage = async (
    dataUrl: string,
    shape: CustomPinataShape,
    crepe: number,
    tryAi: boolean,
  ) => {
    setProcessing(true);
    setStatusMsg(tryAi ? 'Estilizando con IA en modo piñata...' : 'Generando textura de papel crepé 3D...');
    try {
      let workingUrl = dataUrl;
      if (tryAi && aiStylizeAvailable) {
        const res = await fetch('/api/pinata/stylize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: dataUrl, mimeType: 'image/png' }),
        });
        const json = (await res.json()) as { ok: boolean; mode?: string; imageDataUrl?: string };
        if (json.ok && json.mode === 'ai' && json.imageDataUrl) {
          workingUrl = json.imageDataUrl;
        }
      }

      const customData = await buildCustomPinataFromImage(workingUrl, {
        shape,
        crepeIntensity: crepe,
        label: 'Piñata Personalizada',
      });

      onUpdateConfig({
        presetId: 'custom',
        customData,
      });
      setStatusMsg('¡Piñata 3D lista en el escenario!');
    } catch {
      setStatusMsg('Error al procesar la imagen. Intenta con otro archivo PNG/JPG.');
    } finally {
      setProcessing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    setRawUploadedUrl(dataUrl);
    await processAndApplyImage(dataUrl, customShape, crepeIntensity, useAiStylize);
  };

  const handleShapeOrCrepeChange = async (nextShape: CustomPinataShape, nextCrepe: number) => {
    setCustomShape(nextShape);
    setCrepeIntensity(nextCrepe);
    const source = rawUploadedUrl || config.customData?.imageDataUrl;
    if (source) {
      await processAndApplyImage(source, nextShape, nextCrepe, false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-3xl bg-[#160e29] border border-white/15 shadow-2xl p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black tracking-tight">Personalizar Piñata y Reglas</h2>
            <p className="text-sm text-white/65">
              Elige una piñata 3D detallada o sube cualquier imagen de referencia.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 transition"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preset Gallery */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Piñatas 3D Predefinidas
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {PRESETS.map((p) => {
              const selected = config.presetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onUpdateConfig({ presetId: p.id })}
                  className={`text-left rounded-2xl p-3.5 border transition ${
                    selected
                      ? 'bg-white/14 border-amber-400 shadow-lg shadow-amber-500/15'
                      : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-2xl">{p.emoji}</span>
                    <div className="flex -space-x-1">
                      {p.colors.slice(0, 4).map((c) => (
                        <span
                          key={c}
                          className="w-3.5 h-3.5 rounded-full ring-2 ring-[#160e29]"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="font-bold text-sm">{p.name}</div>
                  <div className="text-[11px] text-white/60 leading-snug mt-0.5">{p.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hybrid Reference Image Generator */}
        <div className="rounded-2xl bg-gradient-to-br from-purple-500/15 via-orange-500/10 to-cyan-500/10 border border-white/15 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-orange-400" />
                Generar Piñata desde Imagen de Referencia
              </h3>
              <p className="text-xs text-white/65">
                Sube un logo, mascota o foto y la convertimos al instante en una piñata 3D con
                papel crepé y paleta automática.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F24E1E] to-[#A259FF] text-sm font-bold shadow-lg active:scale-95 transition disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {processing ? 'Procesando...' : 'Subir Imagen'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                Forma 3D de la piñata
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {SHAPES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void handleShapeOrCrepeChange(s.id, crepeIntensity)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      customShape === s.id
                        ? 'bg-white text-black border-white'
                        : 'bg-black/25 text-white/75 border-white/10'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-white/60">
                  Relieve papel crepé
                </span>
                <span className="font-mono text-amber-300">{Math.round(crepeIntensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={crepeIntensity}
                onChange={(e) => void handleShapeOrCrepeChange(customShape, Number(e.target.value))}
                className="w-full accent-orange-500"
              />
              {aiStylizeAvailable && (
                <label className="flex items-center gap-2 text-xs text-purple-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAiStylize}
                    onChange={(e) => setUseAiStylize(e.target.checked)}
                    className="accent-purple-500"
                  />
                  <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                  Mejorar foto con IA antes de texturizar
                </label>
              )}
            </div>
          </div>

          {statusMsg && (
            <p className="text-xs text-emerald-300 font-medium">{statusMsg}</p>
          )}
        </div>

        {/* Game Rules */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-bold uppercase tracking-wider text-white/65">
              Zona de golpe (círculos de activación)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'classic',
                    label: '🎯 Clásico',
                    desc: '1 círculo grande al centro',
                  },
                  {
                    id: 'small',
                    label: '🔴 Precisión',
                    desc: '1 círculo pequeño al centro',
                  },
                  {
                    id: 'triple',
                    label: '✨ 3 Puntos',
                    desc: '3 círculos que cambian cada turno',
                  },
                ] as Array<{ id: StrikeZoneMode; label: string; desc: string }>
              ).map((opt) => {
                const selected = (config.strikeZoneMode ?? 'classic') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateConfig({ strikeZoneMode: opt.id })}
                    className={`text-left px-3 py-2.5 rounded-xl border transition ${
                      selected
                        ? 'bg-emerald-400/20 border-emerald-400 text-emerald-100 shadow-sm'
                        : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{opt.label}</div>
                    <div className="text-[11px] opacity-75 mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-white/65">
              Movimiento de evasión (cuerda)
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'off', label: 'Quieta' },
                  { id: 'easy', label: 'Suave' },
                  { id: 'normal', label: 'Fiesta' },
                  { id: 'hard', label: 'Difícil' },
                ] as Array<{ id: EvasionDifficulty; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ evasion: opt.id })}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    config.evasion === opt.id
                      ? 'bg-emerald-400/20 border-emerald-400 text-emerald-200'
                      : 'bg-white/5 border-white/10 text-white/65'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-white/65">
              Resistencia aleatoria (golpes)
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'quick', label: 'Rápida (8-14)' },
                  { id: 'classic', label: 'Clásica (15-26)' },
                  { id: 'epic', label: 'Épica (25-38)' },
                ] as Array<{ id: DurabilityPreset; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ durability: opt.id })}
                  className={`py-2 px-1.5 rounded-xl text-xs font-bold border transition ${
                    config.durability === opt.id
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-white/65'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-white/65">
              Modo de turnos
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'queue', label: 'Cola (varios celulares)' },
                  { id: 'pass_phone', label: 'Pasar un celular' },
                ] as Array<{ id: TurnMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ turnMode: opt.id })}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                    config.turnMode === opt.id
                      ? 'bg-cyan-400/20 border-cyan-400 text-cyan-200'
                      : 'bg-white/5 border-white/10 text-white/65'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-white/65">
              Sonido por defecto en celular
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'boxing_bell', label: '🔔 Campana' },
                  { id: 'party_horn', label: '🎺 Corneta' },
                  { id: 'cowbell', label: '🥁 Cencerro' },
                ] as Array<{ id: FeedbackSound; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onUpdateConfig({ defaultSound: opt.id });
                    previewAudioRef.current?.unlock();
                    previewAudioRef.current?.playHitFeedback('hit', opt.id, 0.85);
                  }}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    config.defaultSound === opt.id
                      ? 'bg-purple-400/20 border-purple-400 text-purple-200'
                      : 'bg-white/5 border-white/10 text-white/65'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Turn Song YouTube URL */}
        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2">
          <label className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Music2 className="w-3.5 h-3.5" />
            Canción de cada turno (YouTube)
          </label>
          <p className="text-[11px] text-white/60">
            El turno dura exactamente lo que dura este video al presionar "Iniciar turno".
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={youtubeInput}
              onChange={(e) => setYoutubeInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=4zpwneFV0CQ"
              className="flex-1 rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={handleApplyYoutube}
              className="px-3.5 py-2 rounded-xl bg-amber-400 text-black text-xs font-black hover:bg-amber-300 transition shrink-0"
            >
              Aplicar
            </button>
          </div>
          {youtubeError && <p className="text-[11px] text-red-300">{youtubeError}</p>}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-white text-black font-black text-sm hover:bg-amber-300 transition"
          >
            Listo, ¡a jugar!
          </button>
        </div>
      </div>
    </div>
  );
};
