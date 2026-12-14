# Piñata Virtual 🪅

Aplicación web interactiva de doble pantalla donde una **piñata 3D artesanal** cuelga en tu TV o laptop y los celulares de los invitados se convierten en **"el palo"** usando el giroscopio y acelerómetro vía código QR.

## Características
- **Piñatas 3D detalladas con papel crepé en capas y flecos:** incluye la piñata artesanal del **logo de Figma** por defecto, además de *Estrella de 7 picos*, *Burrito*, *Taco* y *Corazón metálico*.
- **Generador híbrido desde imagen de referencia:** sube cualquier logo o foto para crear al instante una piñata 3D de tambor/silueta con paleta extraída y relieve de papel crepé (más estilizado opcional con IA si configuras `GEMINI_API_KEY`).
- **Controlador móvil con giroscopio + feedback:** escanea el QR, agita el teléfono para golpear y recibe vibración (Android) + **campana de box** / sonido de palo / *whoosh* sintetizados con Web Audio API (compatible con iPhone y Android) + respaldo táctil.
- **Física de péndulo y evasión aleatoria:** la cuerda balancea y jala la piñata para esquivar golpes según la dificultad elegida.
- **Límite aleatorio de golpes, cola de turnos y festejo final:** durabilidad aleatoria por ronda, turnos automáticos para varios celulares (o modo pasar un teléfono) y explosión final de dulces 3D, confeti y música festiva.

## Desarrollo Local

```bash
npm install
npm run dev
```

- Pantalla principal (Host): `http://localhost:5173`
- Controlador móvil (prueba local): `http://localhost:5173/play/CODIGO`
- Tecla `Espacio` en la pantalla principal para lanzar un golpe de prueba sin celular.

### Probar con celulares reales (HTTPS obligatorio para giroscopio)

iOS Safari y Android Chrome requieren **HTTPS** para habilitar el giroscopio. Puedes abrir un túnel HTTPS temporal en segundos con Cloudflare Tunnel:

```bash
cloudflared tunnel --url http://localhost:5173
```

Abre la URL `https://*.trycloudflare.com` en tu laptop/TV y escanea el QR desde tu celular.

## Producción (HTTPS nativo)

El `Dockerfile` incluido compila frontend + backend en un solo servicio Node.js (puerto `3001`) listo para **Render, Railway o Fly.io** con HTTPS y WebSockets seguros nativos.

### Estilizado opcional con IA
Define la variable de entorno `GEMINI_API_KEY` en el servidor para habilitar la casilla **"Mejorar foto con IA"** en el personalizador. Sin esta variable, el generador local instantáneo funciona al 100%.
