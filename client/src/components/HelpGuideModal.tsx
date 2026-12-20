import React, { useEffect, useState } from 'react';
import {
  HelpCircle,
  Keyboard,
  Music2,
  Play,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
  Timer,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useI18n, type Locale } from '../i18n';

interface HelpGuideModalProps {
  audience: 'host' | 'guest';
  onClose: () => void;
}

interface GuideStep {
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  title: string;
  description: React.ReactNode;
}

const HOST_STEPS: Record<Locale, GuideStep[]> = {
  es: [
    {
      icon: QrCode,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'Invita a todos',
      description: (
        <>
          Comparte el <strong>código QR</strong> o el link de la sala. Funciona igual de bien
          en reuniones presenciales o por videollamada remota.
        </>
      ),
    },
    {
      icon: Music2,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: 'Personaliza la piñata y el ambiente',
      description: (
        <>
          Cambia el modelo en <strong>Elige la piñata</strong>, ajusta dificultad y puntos de golpe en{' '}
          <strong>Ajustes</strong>, y pasa el cursor sobre <strong>Música</strong> para ver la pista
          actual, pausar o pasar a la siguiente.
        </>
      ),
    },
    {
      icon: Play,
      accent: 'bg-[#C82829] text-[#FBF7EE]',
      title: 'Inicia la ronda y controla la fila',
      description: (
        <>
          Cuando entre el primer jugador verás <strong>Iniciar ronda</strong>: suena la intro, la
          cuenta <strong>5 → 0</strong> arranca el 1er turno en automático y se ocultan el QR y los
          puntos de golpe. Los turnos siguientes solo empiezan al pulsar{' '}
          <strong>Iniciar turno de…</strong>.
        </>
      ),
    },
    {
      icon: Smartphone,
      accent: 'bg-[#D91E63] text-[#FBF7EE]',
      title: 'Controla desde tu celular (opcional)',
      description: (
        <>
          En la tarjeta del QR o dentro de <strong>Ajustes</strong> abre{' '}
          <strong>Control anfitrión (celular)</strong> para generar un QR privado de un solo uso y
          manejar turnos, piñata, música, ajustes e incluso jugar en la fila.
        </>
      ),
    },
    {
      icon: Keyboard,
      accent: 'bg-[#E5A91A] text-[#261A16]',
      title: 'Atajo rápido',
      description: (
        <>
          Presiona la barra <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Espacio</kbd>{' '}
          en tu computadora para dar un golpe de prueba <strong>antes de iniciar la ronda</strong>.
        </>
      ),
    },
  ],
  en: [
    {
      icon: QrCode,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'Invite everyone',
      description: (
        <>
          Share the <strong>QR code</strong> or room link. It works great for both in-person
          parties and remote video calls.
        </>
      ),
    },
    {
      icon: Music2,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: 'Customize the piñata & vibe',
      description: (
        <>
          Swap designs in <strong>Choose piñata</strong>, tweak difficulty and strike zones in{' '}
          <strong>Settings</strong>, and hover over <strong>Music</strong> to view the current
          track, pause, or skip ahead.
        </>
      ),
    },
    {
      icon: Play,
      accent: 'bg-[#C82829] text-[#FBF7EE]',
      title: 'Start the round & run the line',
      description: (
        <>
          Once the first player joins, click <strong>Start round</strong>: the intro plays, the{' '}
          <strong>5 → 0</strong> countdown starts Turn 1 automatically, and the QR &amp; strike
          panel auto-hide. Subsequent turns only begin when you press{' '}
          <strong>Start …’s turn</strong>.
        </>
      ),
    },
    {
      icon: Smartphone,
      accent: 'bg-[#D91E63] text-[#FBF7EE]',
      title: 'Control from your phone (optional)',
      description: (
        <>
          From the QR card or inside <strong>Settings</strong>, open{' '}
          <strong>Host remote (phone)</strong> to generate a private single-use QR and manage
          turns, piñata, music, settings, and even join the line.
        </>
      ),
    },
    {
      icon: Keyboard,
      accent: 'bg-[#E5A91A] text-[#261A16]',
      title: 'Quick shortcut',
      description: (
        <>
          Press <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Space</kbd>{' '}
          on your computer for a test swing <strong>before starting the round</strong>.
        </>
      ),
    },
  ],
};

const HOST_HOW_TO_PLAY: Record<Locale, GuideStep[]> = {
  es: [
    {
      icon: Target,
      accent: 'bg-[#C82829] text-[#FBF7EE]',
      title: 'Objetivo',
      description: (
        <>
          Golpea la piñata justo cuando pase por el círculo objetivo (<strong>zona de golpe</strong>)
          hasta debilitarla y romperla.
        </>
      ),
    },
    {
      icon: Timer,
      accent: 'bg-[#E5A91A] text-[#261A16]',
      title: 'Tiempo de turno',
      description: (
        <>
          Cada turno dura <strong>19 segundos</strong> de golpeo con <em>“¡Dale, dale, dale!”</em>; al
          terminar el cierre de la pista (<strong>0:24</strong>) se habilita el siguiente participante.
        </>
      ),
    },
    {
      icon: Zap,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'Cómo golpear',
      description: (
        <>
          Escanea el <strong>código QR</strong> para vincular tu celular como palo de piñata y
          agítalo, toca o desliza el panel táctil, o presiona{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Espacio</kbd>{' '}
          desde computadora.
        </>
      ),
    },
    {
      icon: Sparkles,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: 'Puntos de golpe',
      description: (
        <>
          Elige entre <strong>Clásico</strong> (1 objetivo grande), <strong>Precisión</strong> (1
          objetivo pequeño) y <strong>3 Puntos</strong> (3 objetivos dinámicos por turno).
        </>
      ),
    },
  ],
  en: [
    {
      icon: Target,
      accent: 'bg-[#C82829] text-[#FBF7EE]',
      title: 'Goal',
      description: (
        <>
          Swing right when the piñata crosses the target ring (<strong>strike zone</strong>)
          until you weaken and smash it open.
        </>
      ),
    },
    {
      icon: Timer,
      accent: 'bg-[#E5A91A] text-[#261A16]',
      title: 'Turn timer',
      description: (
        <>
          Each turn gives <strong>19 seconds</strong> of hitting during <em>“¡Dale, dale, dale!”</em>;
          after the track outro (<strong>0:24</strong>), the next player is ready to go.
        </>
      ),
    },
    {
      icon: Zap,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'How to swing',
      description: (
        <>
          Scan the <strong>QR code</strong> to link your phone as a piñata stick and shake it,
          tap or swipe the touch pad, or press{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Space</kbd>{' '}
          on your computer.
        </>
      ),
    },
    {
      icon: Sparkles,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: 'Strike zones',
      description: (
        <>
          Choose between <strong>Classic</strong> (1 large target), <strong>Precision</strong> (1
          small target), and <strong>3 Targets</strong> (3 dynamic targets per turn).
        </>
      ),
    },
  ],
};

const GUEST_HOW_TO_PLAY: Record<Locale, GuideStep[]> = {
  es: [
    {
      icon: Users,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'Anota tu turno',
      description: (
        <>
          Entra con el <strong>QR</strong> o <strong>PIN</strong> de la sala, escribe tu nombre y
          elige el color de tu ficha.
        </>
      ),
    },
    {
      icon: Timer,
      accent: 'bg-[#E5A91A] text-[#261A16]',
      title: 'Espera tu turno en la fila',
      description: (
        <>
          Verás tu posición en la pantalla. Cuando sea tu momento, tu pantalla y tu celular te
          avisarán para que estés listo.
        </>
      ),
    },
    {
      icon: Target,
      accent: 'bg-[#C82829] text-[#FBF7EE]',
      title: 'Golpea al pasar por la zona',
      description: (
        <>
          Sincroniza tus golpes cuando la piñata pase por el círculo objetivo durante los{' '}
          <strong>19 segundos</strong> de tu turno. ¡Más al centro es <strong>golpazo</strong>!
        </>
      ),
    },
    {
      icon: Sparkles,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: '¡A romperla!',
      description: (
        <>
          Entre todos van debilitando la piñata hasta que exploten los dulces y celebren al ganador.
        </>
      ),
    },
  ],
  en: [
    {
      icon: Users,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'Join the line',
      description: (
        <>
          Enter with the room <strong>QR</strong> or <strong>PIN</strong>, type your name, and
          pick your token color.
        </>
      ),
    },
    {
      icon: Timer,
      accent: 'bg-[#E5A91A] text-[#261A16]',
      title: 'Wait your turn in line',
      description: (
        <>
          You’ll see your spot on screen. When it’s your turn, your screen and phone will alert
          you so you’re ready to swing.
        </>
      ),
    },
    {
      icon: Target,
      accent: 'bg-[#C82829] text-[#FBF7EE]',
      title: 'Hit inside the target ring',
      description: (
        <>
          Time your swings as the piñata crosses the target ring during your{' '}
          <strong>19-second</strong> turn. Dead center scores a <strong>smash!</strong>
        </>
      ),
    },
    {
      icon: Sparkles,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: 'Break it open!',
      description: (
        <>
          Everyone works together to weaken the piñata until candy explodes and we celebrate the
          winner.
        </>
      ),
    },
  ],
};

const GUEST_CONTROLS: Record<Locale, GuideStep[]> = {
  es: [
    {
      icon: Keyboard,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'Desde computadora',
      description: (
        <>
          Ves la piñata 3D en vivo. En tu turno presiona{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Espacio</kbd>{' '}
          o el botón rojo para golpear. Arriba puedes silenciar la canción (si ya la escuchas en
          Meet/Zoom), cambiar tu sonido de golpe o ceder turno.
        </>
      ),
    },
    {
      icon: QrCode,
      accent: 'bg-[#D91E63] text-[#FBF7EE]',
      title: 'Vincula tu celular (QR personal)',
      description: (
        <>
          En computadora toca el botón <strong>QR</strong> arriba a la derecha y escanéalo con tu
          teléfono. Así usas el giroscopio como palo de piñata{' '}
          <strong>sin perder tu lugar en la fila</strong>, y puedes usar celular y{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Espacio</kbd>{' '}
          a la vez.
        </>
      ),
    },
    {
      icon: ShieldCheck,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: 'Desde celular',
      description: (
        <>
          Mantén la pantalla encendida y abierta, activa el giroscopio (o desliza/toca el panel),
          ajusta la sensibilidad (<strong>Suave / Normal / Fuerte</strong>) y sujeta firme tu
          teléfono al agitarlo.
        </>
      ),
    },
  ],
  en: [
    {
      icon: Keyboard,
      accent: 'bg-[#1E6FA8] text-[#FBF7EE]',
      title: 'From a computer',
      description: (
        <>
          You watch the live 3D piñata. On your turn press{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Space</kbd>{' '}
          or the red button to swing. Up top you can mute the song (if you hear it on Meet/Zoom),
          change your hit sound, or pass your turn.
        </>
      ),
    },
    {
      icon: QrCode,
      accent: 'bg-[#D91E63] text-[#FBF7EE]',
      title: 'Pair your phone (personal QR)',
      description: (
        <>
          On a computer, click the <strong>QR</strong> button at the top right and scan it with
          your phone. Use the gyroscope as a piñata stick{' '}
          <strong>without losing your spot in line</strong>—phone and{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/40 text-[10px] font-mono font-bold">Space</kbd>{' '}
          both work simultaneously.
        </>
      ),
    },
    {
      icon: ShieldCheck,
      accent: 'bg-[#2A7B4F] text-[#FBF7EE]',
      title: 'From a phone',
      description: (
        <>
          Keep the screen awake and open, enable the gyroscope (or swipe/tap the pad), adjust
          sensitivity (<strong>Soft / Normal / Hard</strong>), and hold your phone firmly when
          swinging.
        </>
      ),
    },
  ],
};

const StepList: React.FC<{ steps: GuideStep[]; numbered?: boolean }> = ({
  steps,
  numbered = false,
}) => (
  <div className="space-y-2.5">
    {steps.map((step, idx) => {
      const Icon = step.icon;
      return (
        <div
          key={step.title}
          className="flex items-start gap-3 rounded-[6px] bg-[#FBF7EE] border-[1.5px] border-[#261A16] p-3"
        >
          <div
            className={`w-8 h-8 rounded-[5px] border-[1.5px] border-[#261A16] flex items-center justify-center shrink-0 ${step.accent}`}
          >
            {numbered ? (
              <span className="font-mono text-xs font-extrabold">{idx + 1}</span>
            ) : (
              <Icon className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <h4 className="text-xs sm:text-sm font-extrabold text-[#261A16] leading-snug">
              {step.title}
            </h4>
            <p className="text-[11px] sm:text-xs text-[#665249] leading-relaxed">
              {step.description}
            </p>
          </div>
        </div>
      );
    })}
  </div>
);

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({ audience, onClose }) => {
  const { locale, t } = useI18n();
  const isHost = audience === 'host';
  const [activeTab, setActiveTab] = useState<'primary' | 'secondary'>('primary');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const primaryLabel = isHost ? t('help.tabHost') : t('help.tabHowToPlay');
  const secondaryLabel = isHost ? t('help.tabHowToPlay') : t('help.tabControls');
  const primarySteps = isHost ? HOST_STEPS[locale] : GUEST_HOW_TO_PLAY[locale];
  const secondarySteps = isHost ? HOST_HOW_TO_PLAY[locale] : GUEST_CONTROLS[locale];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('help.title')}
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] loteria-card flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="loteria-card-inner border-[#1E6FA8] p-4 sm:p-5 overflow-y-auto overflow-x-hidden space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between gap-2.5 border-b-2 border-[#261A16] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-[5px] bg-[#1E6FA8] text-[#FBF7EE] flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-xl font-black text-[#261A16] leading-tight">
                  {t('help.title')}
                </h3>
                <p className="text-[11px] text-[#665249]">
                  {isHost ? t('help.subtitleHost') : t('help.subtitleGuest')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="loteria-btn p-2 rounded-[5px] bg-[#F6ECD6] text-[#261A16] shrink-0"
              title={t('help.closeAria')}
              aria-label={t('help.closeAria')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 2-Tab Selector */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-[6px] bg-[#F6ECD6] border-2 border-[#261A16]">
            {(
              [
                { id: 'primary', label: primaryLabel },
                { id: 'secondary', label: secondaryLabel },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center justify-center py-2 px-2 rounded-[4px] text-[11px] sm:text-xs font-extrabold uppercase tracking-wide transition min-w-0 ${
                    selected
                      ? 'bg-[#261A16] text-[#FBF7EE]'
                      : 'text-[#261A16] hover:bg-[#EFE4CC]'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Stable-height overlapping tab panels */}
          <div className="grid grid-cols-1 w-full min-w-0 overflow-hidden rounded-[8px] bg-[#F6ECD6] border-2 border-[#261A16] p-3 sm:p-3.5">
            <div
              aria-hidden={activeTab !== 'primary'}
              inert={activeTab !== 'primary'}
              className={`col-start-1 row-start-1 min-w-0 w-full ${
                activeTab === 'primary'
                  ? 'visible opacity-100'
                  : 'invisible pointer-events-none select-none'
              }`}
            >
              <StepList steps={primarySteps} numbered={isHost} />
            </div>

            <div
              aria-hidden={activeTab !== 'secondary'}
              inert={activeTab !== 'secondary'}
              className={`col-start-1 row-start-1 min-w-0 w-full ${
                activeTab === 'secondary'
                  ? 'visible opacity-100'
                  : 'invisible pointer-events-none select-none'
              }`}
            >
              <StepList steps={secondarySteps} numbered={!isHost} />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="loteria-btn px-6 py-2.5 rounded-[4px] bg-[#1E6FA8] text-[#FBF7EE] font-extrabold text-sm uppercase tracking-wider"
            >
              {t('help.gotIt')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
