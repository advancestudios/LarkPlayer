# Lark Player (PC) — beta 0.5.0

## Ejecutar
```bash
npm install
npm start          # como app de escritorio
npm run build:win  # genera el .exe portátil en dist/ (en Linux necesita Wine)
```

## Qué hace
- Lee título, artista, álbum, carátula y letra de MP3, FLAC y M4A.
- Canciones, Videos, Favoritos, Listas y Carpetas.
- Visualizador de frecuencias (40 Hz – 16 kHz) con estilos Harmony, Bounce, Rise y Flow.
- Menú ⋮ junto al corazón: visualizador, editar (nombre, artista, álbum, portada), compartir, listas, velocidad,
  temporizador, ecualizador, letra e información. Las ediciones se guardan en la biblioteca, no en el archivo.
- Cola, aleatorio, repetir (todo / una), volumen, ecualizador.
- Letras sincronizadas (`.lrc` con el mismo nombre que la canción), con movimiento Suave, Elástico o Elastic In Out,
  la frase completa se enciende en su segundo, clic para saltar y ajuste de desfase por canción.
- Guarda biblioteca, listas y ajustes. En escritorio guarda la ruta, no copia los archivos.
- Arrastrar y soltar archivos.

## Atajos
| Tecla | Acción |
|---|---|
| Espacio | Reproducir / pausa |
| ← / → | Retroceder / avanzar 5 s |
| Ctrl + ← / → | Canción anterior / siguiente |
| ↑ / ↓ | Volumen |
| M | Silenciar |
| Ctrl + F | Buscar |

## Diseño
Colores, radios y medidas base: `css/theme.css`. Disposición: `css/styles.css`. Iconos: `index.html` y `assets/`.
