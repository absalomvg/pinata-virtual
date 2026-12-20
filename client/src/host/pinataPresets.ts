import type { PinataPresetId } from '../../../shared/types';

export interface PinataPresetMeta {
  id: PinataPresetId;
  num: string;
  name: string;
  subtitle: string;
  colors: string[];
  emoji: string;
}

export const PINATA_PRESETS: PinataPresetMeta[] = [
  {
    id: 'figma',
    num: '01',
    name: 'Figma Artesanal',
    subtitle: '5 módulos papel crepé + serpentinas',
    colors: ['#F24E1E', '#FF7262', '#A259FF', '#1ABCFE'],
    emoji: '🎨',
  },
  {
    id: 'gemini',
    num: '02',
    name: 'Gemini',
    subtitle: 'Estrella chispa en papel crepé metálico',
    colors: ['#4285F4', '#9B72CB', '#24C1E0', '#D96570'],
    emoji: '✨',
  },
  {
    id: 'claude_code',
    num: '03',
    name: 'Claude Code',
    subtitle: 'Mascota pixelada terracota con flecos',
    colors: ['#D97757', '#C66343', '#F4DFC8', '#1D1917'],
    emoji: '🤖',
  },
  {
    id: 'star7',
    num: '04',
    name: 'Estrella 7 Picos',
    subtitle: 'Clásica mexicana con conos y flecos',
    colors: ['#EC4899', '#FACC15', '#1ABCFE', '#A259FF'],
    emoji: '⭐',
  },
  {
    id: 'burrito',
    num: '05',
    name: 'Burrito Arcoíris',
    subtitle: 'Clásico de arcoíris con silla de estrellas',
    colors: ['#E51D2E', '#FF6B1A', '#FCD116', '#0EA5E9'],
    emoji: '🫏',
  },
  {
    id: 'taco',
    num: '06',
    name: 'Taco Festivo',
    subtitle: 'Dorado con relleno de papel crepé',
    colors: ['#FACC15', '#0ACF83', '#F24E1E', '#EC4899'],
    emoji: '🌮',
  },
  {
    id: 'heart',
    num: '07',
    name: 'Corazón Metálico',
    subtitle: 'Acabado brillante con flecos',
    colors: ['#EC4899', '#FF7262', '#FACC15', '#A259FF'],
    emoji: '💖',
  },
  {
    id: 'luchador',
    num: '08',
    name: 'El Luchador',
    subtitle: 'Máscara azul/roja, capa y cinturón',
    colors: ['#1E4E8C', '#C82829', '#E5A91A', '#FBF7EE'],
    emoji: '🤼',
  },
  {
    id: 'dragon',
    num: '09',
    name: 'El Dragón',
    subtitle: 'Escamas jade, alas rojas y cuernos',
    colors: ['#1E7A4C', '#C82829', '#E5A91A', '#F08A1A'],
    emoji: '🐉',
  },
  {
    id: 'grinch',
    num: '10',
    name: 'El Grinch',
    subtitle: 'Verde travieso con gorro navideño',
    colors: ['#6AB023', '#C82829', '#FBF7EE', '#261A16'],
    emoji: '🎄',
  },
  {
    id: 'spiderman',
    num: '11',
    name: 'Spider-Man',
    subtitle: 'Telarañas pintadas y traje clásico',
    colors: ['#D62828', '#1D4ED8', '#FBF7EE', '#18181B'],
    emoji: '🕷️',
  },
  {
    id: 'bluey',
    num: '12',
    name: 'Bluey',
    subtitle: 'Cachorrita azul en papel crepé',
    colors: ['#59A5E8', '#2C5FA8', '#F2C58A', '#1E325C'],
    emoji: '🐾',
  },
  {
    id: 'diablito',
    num: '13',
    name: 'El Diablito',
    subtitle: 'Capa negra, cuernos y tridente dorado',
    colors: ['#C82829', '#E5A91A', '#261A16', '#F08A1A'],
    emoji: '😈',
  },
  {
    id: 'year2027',
    num: '14',
    name: 'Año 2027',
    subtitle: 'Números 3D con flecos y estrella',
    colors: ['#D91E63', '#E5A91A', '#1E6FA8', '#2A7B4F'],
    emoji: '🎆',
  },
  {
    id: 'ano_viejo',
    num: '15',
    name: 'El Año Viejo',
    subtitle: 'Sombrero, banda 2026 y bastón',
    colors: ['#C95232', '#E5A91A', '#1E4E8C', '#FBF7EE'],
    emoji: '🎩',
  },
  {
    id: 'teddy_bear',
    num: '16',
    name: 'Oso de Peluche',
    subtitle: 'Osito caramelo con moño festivo',
    colors: ['#B56B35', '#ECCCA2', '#C82829', '#4A2B18'],
    emoji: '🧸',
  },
];

export function findPresetIndex(presetId?: string): number {
  if (!presetId) return 0;
  const idx = PINATA_PRESETS.findIndex((p) => p.id === presetId);
  return idx >= 0 ? idx : 0;
}
