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

const HOST_STEPS: GuideStep[] = [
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
];

const HOST_HOW_TO_PLAY: GuideStep[] = [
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
];

const GUEST_HOW_TO_PLAY: GuideStep[] = [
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
];

const GUEST_CONTROLS: GuideStep[] = [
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
];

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

  const primaryLabel = isHost ? 'Guía del anfitrión' : 'Cómo se juega';
  const secondaryLabel = isHost ? 'Cómo se juega' : 'Controles y celular';
  const primarySteps = isHost ? HOST_STEPS : GUEST_HOW_TO_PLAY;
  const secondarySteps = isHost ? HOST_HOW_TO_PLAY : GUEST_CONTROLS;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Guía rápida"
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
                  Guía rápida
                </h3>
                <p className="text-[11px] text-[#665249]">
                  {isHost
                    ? 'Indicaciones para organizar la sala y reglas del juego'
                    : 'Aprende a jugar y a vincular tu celular'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="loteria-btn p-2 rounded-[5px] bg-[#F6ECD6] text-[#261A16] shrink-0"
              title="Cerrar guía"
              aria-label="Cerrar guía"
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
              ¡Entendido!
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
