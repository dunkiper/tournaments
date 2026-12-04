# Torneos de tenis de mesa

Aplicación web local para organizar torneos de tenis de mesa entre amigos:
grupos round robin, eliminación simple o doble, fase doble (grupos → eliminatoria),
cuadro visual y resultados por sets.

Sin cuentas, sin inscripciones públicas y sin servidor: los torneos se guardan en
el navegador (IndexedDB) y se pueden exportar/importar como JSON.

## Arranque

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. Para exponerlo en la red local, Vite ya escucha en
`0.0.0.0`; usa la IP del equipo anfitrión desde el móvil u otro ordenador.

Otros comandos:

```bash
npm run build     # build de producción en dist/
npm run preview   # sirve el build
npm test          # tests del núcleo (Vitest)
npm run check     # svelte-check + TypeScript
```

## Funcionalidad

- Alta de jugadores en bloque, una línea por jugador, con deduplicación.
- Siembra aleatoria opcional (Fisher-Yates con `crypto`).
- Formatos:
  - solo round robin (con grupos),
  - eliminación simple,
  - eliminación doble,
  - grupos + eliminatoria.
- Sets libres: se añaden los sets jugados y el resultado global se calcula como
  sets ganados (`3-1`). Validación configurable de puntos y diferencia.
- Eliminatorias con cualquier número de participantes: el cuadro se amplía a la
  potencia de dos siguiente y los huecos se rellenan automáticamente con BYEs.
- Empates permitidos en grupos, prohibidos en eliminatoria.
- Walkover por incomparecencia.
- Cuadro interactivo con `brackets-viewer`; clic en un partido para editar sets.
- Clasificación de grupos y generación del cuadro final con los clasificados.
- Proyección del cuadro de eliminatoria mientras se disputa el round robin,
  calculada con la clasificación actual de los grupos.
- Podio final con oro, plata y bronce; bronce compartido si no hay partido por
  el tercer puesto.
- Exportación e importación de torneos en JSON.

## Arquitectura

- **Svelte 5 + Vite + TypeScript** para la SPA.
- **`brackets-manager`** gestiona participantes, fases, rondas, partidos y
  propagación de ganadores.
- **`brackets-viewer`** dibuja el cuadro. Se carga como bundle UMD desde
  `public/vendor/` porque el paquete npm no publica su entrypoint ESM.
- Los sets no usan `match_game`; se guardan como campo extra `sets` en cada
  partido (`match.sets`) y los sets ganados se pasan como `score` a la librería.
- Persistencia: IndexedDB mediante `idb`.
- El núcleo (`src/core/`) es independiente de la UI y está cubierto por tests.

## Estructura

```
src/
  core/                 lógica del torneo, sets, clasificación y persistencia del modelo
  client/
    stores/             IndexedDB y export/import JSON
    ui/                 pantallas y componentes Svelte
    viewer.ts           acción Svelte que monta brackets-viewer
tests/                  tests unitarios del núcleo
scripts/copy-vendor.mjs copia el bundle del visor a public/vendor
```

## Siguiente fase (servidor)

El plan contempla un modo multidispositivo con Fastify + SQLite:

- guardar el registro completo del torneo como blob versionado,
- sincronización por SSE y `PUT` con `If-Match`,
- servir la SPA y la API desde el mismo proceso,
- Docker Compose con volumen `./data:/data`.

Como solo el organizador edita, este enfoque evita reimplementar toda la lógica
de `brackets-manager` en el servidor.
