# Torneos de tenis de mesa

Aplicación web para organizar torneos de tenis de mesa entre amigos:
grupos round robin, eliminación simple o doble, fase doble (grupos → eliminatoria),
cuadro visual, resultados por sets y torneos de dobles/equipos.

Sin cuentas ni inscripciones públicas. Puede funcionar de dos maneras:

- **Modo local**: los torneos se guardan en IndexedDB, en el navegador.
- **Modo servidor**: Fastify + SQLite guardan el registro completo versionado y
  sincronizan los dispositivos por SSE. La SPA detecta el servidor
  automáticamente; si no está disponible, vuelve al modo local.

## Arranque

### Solo local

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. Para exponerlo en la red local, Vite ya escucha en
`0.0.0.0`; usa la IP del equipo anfitrión desde el móvil u otro ordenador.

### Desarrollo con servidor

En dos terminales:

```bash
npm run dev:server   # API + SQLite en http://localhost:8080
npm run dev          # SPA con proxy /api en http://localhost:5173
```

### Docker Compose

```bash
docker compose up --build -d
```

Abre `http://localhost:8080` desde cualquier dispositivo de la red local. La base
de datos queda en `./data/tournaments.sqlite` y sobrevive a reinicios y
reconstrucciones del contenedor.

### Otros comandos

```bash
npm run build:all      # SPA en dist/ y servidor en dist-server/
npm run preview        # sirve el build de la SPA
npm test               # tests del núcleo y de la API (Vitest)
npm run check          # svelte-check + TypeScript del cliente
npm run check:server   # TypeScript del servidor
```

## Funcionalidad

- Alta de participantes en bloque, una línea por participante, con deduplicación.
- **Individuales o equipos**: en el asistente se elige el tipo de participante.
  - Individuales: una línea por jugador.
  - Equipos (dobles por defecto, tamaño configurable de 2 a 8 para otros deportes):
    `Ana; Luis` (sin nombre) o `Pareja 1; Ana; Luis` (con nombre). Si no hay
    nombre de equipo, se muestra directamente `Ana / Luis` en el cuadro.
    Se valida que cada equipo tenga exactamente el tamaño configurado.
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
- Sincronización multidispositivo con versión por torneo y actualización en vivo.

## Arquitectura

- **Svelte 5 + Vite + TypeScript** para la SPA.
- **`brackets-manager`** gestiona participantes, fases, rondas, partidos y
  propagación de ganadores.
- **`brackets-viewer`** dibuja el cuadro. Se carga como bundle UMD desde
  `public/vendor/` porque el paquete npm no publica su entrypoint ESM.
- Los sets no usan `match_game`; se guardan como campo extra `sets` en cada
  partido (`match.sets`) y los sets ganados se pasan como `score` a la librería.
- **Persistencia local**: IndexedDB mediante `idb`.
- **Persistencia compartida**: Fastify + SQLite (`better-sqlite3`) con el
  registro completo como blob versionado y SSE para notificar cambios.
- El núcleo (`src/core/`) es independiente de la UI y está cubierto por tests.

## Estructura

```
src/
  core/                 lógica del torneo, sets, clasificación y validación
  client/
    stores/             IndexedDB, API y export/import JSON
    ui/                 pantallas y componentes Svelte
    viewer.ts           acción Svelte que monta brackets-viewer
  server/
    index.ts            arranque de Fastify y servicio de la SPA
    db.ts               SQLite, versiones e instantáneas
    routes.ts           API REST y endpoints SSE
    events.ts           reparto de eventos a las conexiones SSE
tests/                  tests del núcleo y de la API
scripts/copy-vendor.mjs copia el bundle del visor a public/vendor
Dockerfile              build de SPA + servidor
docker-compose.yml      servicio con volumen ./data:/data
```

## Autenticación (fase 3)

La API (`/api/*`) está protegida con sesión: cookie `session-id` httpOnly,
`SameSite=Lax`, firmada con `SESSION_SECRET`. La SPA pública no requiere login.

- `POST /api/login` con `{user, password}` → crea sesión en SQLite.
- `POST /api/logout` y `GET /api/session` para comprobar/cerrar sesión.
- Las credenciales salen de variables de entorno: `ADMIN_USER` y
  `ADMIN_PASSWORD_HASH` (bcrypt; en `.env` escapa los `$` como `$$` porque
  Docker Compose interpreta `$` como variable). Ver `.env.example`.
- La conexión SSE admite la sesión por query `?session=...` porque
  `EventSource` no puede enviar cabeceras.

## Sincronización (fase 2)

El servidor no ejecuta `brackets-manager`: el core sigue en el cliente y envía el
registro completo al guardar. El servidor actúa como almacén canónico, backup y
fuente de eventos.

### API

```text
GET    /api/health
GET    /api/tournaments
POST   /api/tournaments
GET    /api/tournaments/:id
PUT    /api/tournaments/:id      (If-Match: "version")
DELETE /api/tournaments/:id
GET    /api/events               (SSE global)
GET    /api/tournaments/:id/events (SSE de un torneo)
```

- Cada torneo tiene una `version` que empieza en 1.
- `PUT` exige `If-Match` con la versión actual. Si no coincide, devuelve `409` y
  la versión vigente para que el cliente recargue.
- Cada actualización guarda una instantánea del estado anterior en SQLite
  (se conservan las últimas 50 por torneo).
- `GET /api/events` emite `created`, `updated` y `deleted`; la SPA recarga el
  torneo abierto y la lista cuando detecta una versión más nueva.
- La primera vez que un navegador conecta con el servidor, sube los torneos
  locales que aún no existan allí. Después, el servidor manda.

### Limitaciones actuales

- Solo el organizador edita; el servidor no resuelve conflictos de negocio, solo
  evita sobrescribir versiones antiguas.
