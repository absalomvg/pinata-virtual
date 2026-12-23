# DESIGN.md — Piñata Virtual (Baraja de Lotería + Kermés)

## Dirección visual
**Baraja de Lotería Contemporánea con decoración de Kermés**: cartulina manila cálida, doble marco litográfico numerado, pigmentos planos inspirados en fiestas mexicanas y papel picado animado en la parte superior.

## Reglas anti-slop
- **Sin gradientes neón** (prohibidos los degradados morado/cian/magenta).
- **Sin glassmorphism morado oscuro** (`backdrop-blur` sobre fondos `#160d29`/`#0b0716`).
- **Sin negro puro** para texto o bordes; usar Tinta Café `#261A16`.
- **Sombras físicas/planas** tipo sello o carta impresa (`0 3px 0 #261A16`, `4px 4px 0 #261A16`).
- **Color blocking sólido** con contraste >= 4.5:1 (`#261A16` sobre papel/maíz; `#FBF7EE` sobre carmín/azul/bugambilia/verde hoja).

## Paleta de tokens
| Rol | Nombre | Hex |
| :--- | :--- | :--- |
| Fondo base | Manila | `#EFE4CC` |
| Carta / Panel | Papel Hueso | `#FBF7EE` |
| Pozo cálido | Crema | `#F6ECD6` |
| Pozo frío | Cielo Papel | `#E3EFF5` |
| Escenario 3D | Adobe Nocturno | `#1C1412` |
| Tinta / Bordes | Café Tinta | `#261A16` |
| Texto secundario | Sepia | `#665249` |
| Anfitrión / ¡Buenas! | Carmín | `#C82829` |
| Invitado / PIN / Sala | Azul Lotería | `#1E6FA8` |
| Destacados / Timer | Maíz | `#E5A91A` |
| Papel picado / Crítico | Cempasúchil | `#F08A1A` |
| Estilos / Foto | Bugambilia | `#D91E63` |
| Conectado / Intacta | Verde Hoja | `#2A7B4F` |

## Tipografía (Google Fonts)
- **Display**: `Fraunces` (600, 800, 900) — titulares, banners de carta y callouts.
- **UI / Cuerpo**: `Plus Jakarta Sans` (400, 500, 600, 700, 800).
- **PIN / Números / Timers**: `IBM Plex Mono` (500, 700).

## Motivos artesanales
- Cenefa SVG animada de **papel picado** (`.picado-flag`).
- **Doble marco de Lotería** (`.loteria-card` + `.loteria-card-inner`) con número de carta en la esquina.
- **Cinta inferior de carta** (`.loteria-banner`).
- **Sello rotado de Kermés** (`.kermes-stamp`) y **línea perforada de boleto** (`.kermes-perf`).
- **Fichas / frijolitos de color** (`.frijol`) para identificar jugadores en la lista de turnos.
- **Botones táctiles** (`.loteria-btn`) que se hunden al presionar.

## Reglas de copy / terminología de UI
- **Siempre escribir `"palo de piñata"` / `"palos de piñata"`** en cualquier texto visible de interfaz en español (botones, etiquetas, títulos, tooltips, estados y mensajes de ayuda). **Nunca** usar `"palo"` aislado.
- En textos en inglés, mantener la equivalencia `"piñata stick"` / `"piñata sticks"` cuando corresponda.
