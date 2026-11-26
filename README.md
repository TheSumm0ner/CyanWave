# CyanWave — Reproductor de Música

Reproductor de música inspirado en ZTE Movistar Motion v790 con sincronización de Archive.org, inspección de metadatos ID3 por URL, paleta cromática adaptativa y modo invitado de solo lectura.

## Versión con servidor local (Node.js + SQLite)

Requisitos: Node.js 22+

1. Instala las dependencias:
   ```bash
   npm install
   ```
2. Inicia el servidor de desarrollo (puerto `3000`):
   ```bash
   npm run dev
   ```
3. Compilación de producción:
   ```bash
   npm run build
   npm start
   ```

## Versión estática para GitHub Pages

El proyecto incluye soporte completo 100 % en navegador para GitHub Pages (sin backend Node/Express):
- Base de datos normalizada local en `IndexedDB` (`users`, `playlists`, `tracks`, `artworks`).
- Autenticación local con contraseña cifrada mediante Web Crypto PBKDF2-SHA256 y sesión en memoria.
- Síntesis de audio WAV directa en el navegador para las pistas iniciales.
- Búsqueda e importación directa desde Archive.org e inspección ID3v2 / MP3 en navegador.
- Enlaces compartidos portátiles (`#s=...`) para abrir playlists de solo lectura desde otros dispositivos.

### Generar compilación para GitHub Pages

```bash
npm run build:gh-pages
```

Esto genera la carpeta `dist/` lista para subruta relativa (`./`), con `.nojekyll` incluido.

### Despliegue automático con GitHub Actions

1. Sube este repositorio a GitHub (rama `main` o `master`).
2. En **Settings → Pages → Build and deployment**, selecciona **GitHub Actions**.
3. El flujo `.github/workflows/deploy-pages.yml` ejecutará `npm run build:gh-pages` y publicará `./dist` automáticamente.
