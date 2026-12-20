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
  // === IA (01–10) ===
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
    subtitle: 'Chispa 4 colores en papel crepé brillante',
    colors: ['#4285F4', '#EA4335', '#FBBC04', '#34A853'],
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
    id: 'codex',
    num: '04',
    name: 'Codex',
    subtitle: 'Mascota nube azul con terminal >_',
    colors: ['#4B7BF5', '#2E56C8', '#14204D', '#7CE8FF'],
    emoji: '☁️',
  },
  {
    id: 'cursor',
    num: '05',
    name: 'Cursor',
    subtitle: 'Cubo isométrico oscuro con flecha 3D',
    colors: ['#F8FAFC', '#6B6B6B', '#3A3A3A', '#1C1B18'],
    emoji: '🖱️',
  },
  {
    id: 'google',
    num: '06',
    name: 'Google',
    subtitle: 'Letra G 3D en cuatro colores',
    colors: ['#EA4335', '#FBBC04', '#34A853', '#4285F4'],
    emoji: '🌈',
  },
  {
    id: 'grok_bot',
    num: '07',
    name: 'Grok Bot',
    subtitle: 'Esfera negra 3D con ojos blancos',
    colors: ['#141519', '#2A2D35', '#FFFFFF', '#9CA3AF'],
    emoji: '⚫',
  },
  {
    id: 'muse',
    num: '08',
    name: 'Muse',
    subtitle: 'Peluche crema saludando con rubor',
    colors: ['#E6D6BE', '#F5E7D2', '#F2B8A8', '#261A16'],
    emoji: '🧸',
  },
  {
    id: 'deepseek',
    num: '09',
    name: 'DeepSeek',
    subtitle: 'Ballena azul con flecos de papel crepé',
    colors: ['#4D6BFE', '#3B56E8', '#FFFFFF', '#93AEFF'],
    emoji: '🐋',
  },
  {
    id: 'copilot',
    num: '10',
    name: 'GitHub Copilot',
    subtitle: 'Casco turquesa con goggles de aviador',
    colors: ['#2DD4BF', '#22C55E', '#2563EB', '#F8FAFC'],
    emoji: '🤖',
  },

  // === Navidad (11–13) ===
  {
    id: 'star7',
    num: '11',
    name: 'Estrella 7 Picos',
    subtitle: 'Clásica mexicana con conos y flecos',
    colors: ['#EC4899', '#FACC15', '#1ABCFE', '#A259FF'],
    emoji: '⭐',
  },
  {
    id: 'grinch',
    num: '12',
    name: 'El Grinch',
    subtitle: 'Verde travieso con gorro navideño',
    colors: ['#6AB023', '#C82829', '#FBF7EE', '#261A16'],
    emoji: '🎄',
  },
  {
    id: 'diablito',
    num: '13',
    name: 'El Diablito',
    subtitle: 'Capa negra, cuernos y tridente dorado',
    colors: ['#C82829', '#E5A91A', '#261A16', '#F08A1A'],
    emoji: '😈',
  },

  // === Año Nuevo (14–18) ===
  {
    id: 'year2027',
    num: '14',
    name: 'Año 2027',
    subtitle: '20 arriba y 27 abajo en dorado y negro',
    colors: ['#FACC15', '#E5A91A', '#18181B', '#FBF7EE'],
    emoji: '🎆',
  },
  {
    id: 'champagne_2027',
    num: '15',
    name: 'Botella Hello 2027',
    subtitle: 'Champaña cilíndrica negra y dorada',
    colors: ['#18181B', '#EAB308', '#FBF7EE', '#D4D4D8'],
    emoji: '🍾',
  },
  {
    id: 'star_2027',
    num: '16',
    name: 'Estrella 2027',
    subtitle: '5 picos dorados · Feliz Año Nuevo 2027',
    colors: ['#FACC15', '#18181B', '#E5A91A', '#FDE047'],
    emoji: '🌟',
  },
  {
    id: 'top_hat_2027',
    num: '17',
    name: 'Sombrero 2027',
    subtitle: 'Happy New Year con 2027 en franja dorada',
    colors: ['#18181B', '#FACC15', '#FBF7EE', '#E5A91A'],
    emoji: '🎩',
  },
  {
    id: 'ano_viejo',
    num: '18',
    name: 'El Año Viejo',
    subtitle: 'Sombrero, banda 2026 y bastón',
    colors: ['#C95232', '#E5A91A', '#1E4E8C', '#FBF7EE'],
    emoji: '🎩',
  },

  // === Resto en orden aleatorio fijo (19–34) ===
  {
    id: 'labubu',
    num: '19',
    name: 'Labubu',
    subtitle: 'Peluche pastel arcoíris con sonrisa traviesa',
    colors: ['#F6B0C6', '#F9DF92', '#8ED39E', '#8FC7F2'],
    emoji: '🐰',
  },
  {
    id: 'burrito',
    num: '20',
    name: 'Burrito Arcoíris',
    subtitle: 'Clásico de arcoíris con silla de estrellas',
    colors: ['#E51D2E', '#FF6B1A', '#FCD116', '#0EA5E9'],
    emoji: '🫏',
  },
  {
    id: 'spiderman',
    num: '21',
    name: 'Spider-Man',
    subtitle: 'Telarañas pintadas y traje clásico',
    colors: ['#D62828', '#1D4ED8', '#FBF7EE', '#18181B'],
    emoji: '🕷️',
  },
  {
    id: 'hello_kitty',
    num: '22',
    name: 'Hello Kitty',
    subtitle: 'Moño rosa fucsia, bigotes y overol',
    colors: ['#FFFFFF', '#E91E63', '#FACC15', '#18181B'],
    emoji: '🎀',
  },
  {
    id: 'chicken_jockey',
    num: '23',
    name: 'Chicken Jockey',
    subtitle: 'Mini zombi montado en gallina cúbica',
    colors: ['#5E9147', '#F2EEDB', '#F59E0B', '#3B6EA5'],
    emoji: '🐔',
  },
  {
    id: 'luchador',
    num: '24',
    name: 'El Luchador',
    subtitle: 'Máscara azul/roja, capa y cinturón',
    colors: ['#1E4E8C', '#C82829', '#E5A91A', '#FBF7EE'],
    emoji: '🤼',
  },
  {
    id: 'unicorn',
    num: '25',
    name: 'Unicornio',
    subtitle: 'Melena arcoíris y cuerno dorado brillante',
    colors: ['#FFFFFF', '#FACC15', '#F472B6', '#38BDF8'],
    emoji: '🦄',
  },
  {
    id: 'taco',
    num: '26',
    name: 'Taco Festivo',
    subtitle: 'Dorado con relleno de papel crepé',
    colors: ['#FACC15', '#0ACF83', '#F24E1E', '#EC4899'],
    emoji: '🌮',
  },
  {
    id: 'anya',
    num: '27',
    name: 'Anya Forger',
    subtitle: 'Cabello rosa, conos dorados y vestido',
    colors: ['#F48FB1', '#2B2B30', '#E5B94C', '#2E7D32'],
    emoji: '🥜',
  },
  {
    id: 'dragon',
    num: '28',
    name: 'El Dragón',
    subtitle: 'Escamas jade, alas rojas y cuernos',
    colors: ['#1E7A4C', '#C82829', '#E5A91A', '#F08A1A'],
    emoji: '🐉',
  },
  {
    id: 'mermaid',
    num: '29',
    name: 'La Sirena',
    subtitle: 'Cabello rosa, estrellas y cola tornasol',
    colors: ['#F451A4', '#9333EA', '#2DD4BF', '#FACC15'],
    emoji: '🧜‍♀️',
  },
  {
    id: 'bluey',
    num: '30',
    name: 'Bluey',
    subtitle: 'Cachorrita azul en papel crepé',
    colors: ['#59A5E8', '#2C5FA8', '#F2C58A', '#1E325C'],
    emoji: '🐾',
  },
  {
    id: 'sailor_moon',
    num: '31',
    name: 'Sailor Moon',
    subtitle: 'Coletas largas doradas, tiara y moño rojo',
    colors: ['#FACC15', '#1D4ED8', '#E11D48', '#FBF7EE'],
    emoji: '🌙',
  },
  {
    id: 'heart',
    num: '32',
    name: 'Corazón Metálico',
    subtitle: 'Acabado brillante con flecos',
    colors: ['#EC4899', '#FF7262', '#FACC15', '#A259FF'],
    emoji: '💖',
  },
  {
    id: 'kpop_hunters',
    num: '33',
    name: 'K-Pop Hunters',
    subtitle: 'Estrella neón con trío chibi y brillos',
    colors: ['#F43FA8', '#1FB6FF', '#8B5CF6', '#FACC15'],
    emoji: '🌟',
  },
  {
    id: 'teddy_bear',
    num: '34',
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
