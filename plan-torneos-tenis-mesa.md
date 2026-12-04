# Plan de aplicación de torneos (tipo Challonge) para tenis de mesa

## 1. Resumen ejecutivo

Aplicación web personal para organizar torneos de tenis de mesa entre amigos, sin inscripciones públicas.

Características principales:

- Round robin, grupos y eliminación simple o doble.
- Torneos de dos fases: grupos round robin y después eliminación.
- Vista de árbol de cruces y partidos.
- Alta de jugadores en bloque.
- Siembra manual o aleatoria.
- Resultados por sets con formato libre: se añaden sets manualmente según se juegan.
- Resultado global del partido expresado en sets ganados (por ejemplo, `3 - 1`).
- Individuales de momento; modelo preparado para equipos y dobles.
- Fase 1 local con SPA + IndexedDB.
- Fase 2 multidispositivo en red local con Docker + Fastify + SQLite.

Decisiones ya tomadas con el usuario:

- Solo el organizador introduce resultados de momento.
- La SPA se hará con Svelte 5 + Vite + TypeScript.
- Fastify no se usa en fase 1; entra en fase 2 como capa de sincronización y backup.
- El formato de sets es libre, no un best-of fijo.
- La UI de fase 1 será solo para individuales, pero el modelo soportará equipos.

---

## 2. Librerías y versiones de referencia

Verificado sobre las versiones actuales:

- `brackets-manager` **1.11.1**
- `brackets-viewer` **1.9.1**
- `brackets-model` **1.7.0**

Capacidades relevantes:

- `round_robin`, `single_elimination`, `double_elimination`.
- Grupos dentro del round robin con `settings.groupCount`.
- Round robin simple o doble con `settings.roundRobinMode`.
- Múltiples fases por torneo mediante `tournamentId` y `stage.number`.
- BYEs automáticos: redondeo al siguiente power of two y balanceo.
- `brackets-viewer` renderiza todas las fases seguidas.
- `onMatchClick` para abrir el modal de resultado.
- `showRankingTable` para mostrar la clasificación de grupos.
- `manager.get.finalStandings(stageId, opciones)` para obtener clasificados.
- `manager.update.seeding(stageId, seedingIds)` para sembrar la eliminatoria.
- `manager.get.currentRound(stageId)` devuelve `null` cuando la fase de grupos termina.

Limitación principal:

- La librería **no avanza automáticamente** de grupos a eliminatoria. El puente se implementa en nuestra capa de dominio.

---

## 3. Arquitectura

### 3.1 Separación dominio / almacenamiento

```text
UI (Svelte + Vite + TS)
   │  comandos: crear torneo, guardar set, finalizar partido, generar eliminatoria…
   ▼
Core (reglas + brackets-manager + validación tenis de mesa)
   │
   ▼
TournamentStore
   ├── IndexedDbStore   → fase 1, local
   └── ApiStore         → fase 2, Fastify + SQLite
```

- `core/`: TypeScript puro, sin DOM. Creación de fases, validación de sets, clasificación, cruces y agregación de resultados.
- `client/`: SPA Svelte. En fase 1 ejecuta el core en el navegador y guarda el registro completo en IndexedDB.
- `server/` (fase 2): Fastify + SQLite. Como solo edita el organizador, el servidor actúa como capa de sincronización y backup; el core sigue en el cliente.

### 3.2 Interfaz de almacenamiento

```ts
interface TournamentStore {
  list(): Promise<TournamentSummary[]>
  load(id: string): Promise<TournamentRecord>
  save(record: TournamentRecord): Promise<void>
  remove(id: string): Promise<void>
}
```

Implementaciones:

- `IndexedDbStore`: fase 1. Guarda el registro completo por torneo.
- `ApiStore`: fase 2. `save()` hace `PUT` con versión; `load()` trae el registro; se suscribe a SSE para refrescar.
- `FileStore` (opcional): export/import JSON.

---

## 4. Modelo de datos

### 4.1 Registro de torneo

```json
{
  "schemaVersion": 1,
  "id": "uuid",
  "name": "Torneo de tenis de mesa",
  "participantType": "individual",
  "status": "groups | playoffs | finished",
  "createdAt": "2026-12-04T...",
  "updatedAt": "2026-12-04T...",
  "config": {
    "format": "groups_then_elimination",
    "groupCount": 4,
    "qualifiersPerGroup": 2,
    "roundRobinMode": "simple",
    "elimination": "single",
    "grandFinal": "simple",
    "consolationFinal": false,
    "scoring": {
      "pointsToWin": 11,
      "winBy": 2,
      "allowInvalidSets": false,
      "allowDrawsInGroups": true
    },
    "crossing": "first_vs_second_other_group"
  },
  "db": {
    "participant": [],
    "stage": [],
    "group": [],
    "round": [],
    "match": [],
    "match_game": []
  }
}
```

`db` es exactamente lo que devuelve `manager.export()`.

### 4.2 Participantes

```ts
type ParticipantExtra = {
  kind: 'individual' | 'team'
  members?: string[]
  club?: string
}
```

En fase 1 la UI solo crea `kind: 'individual'`. El parser y el modelo aceptan equipos para activar dobles más adelante sin migración.

### 4.3 Partido y sets

No se usan `match_game` para los sets. Se guardan como campo extra del partido para permitir formato libre.

```ts
type SetScore = { a: number; b: number }

type MatchExtra = {
  sets: SetScore[]
  finished: boolean
  walkover?: 'a' | 'b'
  note?: string
}
```

El resultado global se pasa a la librería como sets ganados:

```ts
const a = sets.filter(s => s.a > s.b).length
const b = sets.filter(s => s.b > s.a).length

await manager.update.match({
  id,
  opponent1: {
    score: a,
    result: a > b ? 'win' : a < b ? 'loss' : 'draw',
  },
  opponent2: {
    score: b,
    result: b > a ? 'win' : b < a ? 'loss' : 'draw',
  },
  sets,
  finished: true,
})
```

Ventajas:

- Formato realmente libre: se añaden sets según se juegan.
- El árbol muestra el global `3 - 1`.
- El detalle de sets vive en nuestro modal y en la lista de partidos.
- No se pelea con el umbral de best-of de la librería.

---

## 5. Diseño de sets para tenis de mesa

### 5.1 Interfaz del modal

- Cabecera con los dos jugadores y el resultado global en sets.
- Filas de sets:
  - Número de set.
  - Puntos jugador A.
  - Puntos jugador B.
  - Ganador resaltado.
  - Botón para eliminar el set.
- Botón `+ Añadir set`.
- Botón `Finalizar partido`.
- Botón `W/O` / retirada.
- Campo de nota opcional.

### 5.2 Reglas de validación

- Un set debe tener ambos marcadores.
- No se permiten empates en un set.
- Set válido estándar:
  - Gana el primero que llega a `pointsToWin` (11 por defecto).
  - Debe ganar por diferencia de `winBy` (2 por defecto).
  - Deuce permitido: 12-10, 13-11, etc.
- Si el marcador no cumple y `allowInvalidSets` es `false`, se avisa y no se guarda.
- Si `allowInvalidSets` es `true`, se avisa pero se permite guardar (modo amistoso).
- `Finalizar partido`:
  - Requiere al menos un set completo.
  - Gana quien tenga más sets ganados.
  - En grupos se permite empate si `allowDrawsInGroups` es `true`.
  - En eliminación no se permite empate: se pide un set extra o elegir ganador manualmente.
- `W/O`: marca forfeit y muestra `W/O` en el árbol.

### 5.3 Visualización

- Árbol: `3 - 1`.
- Modal: detalle completo de sets.
- Pestaña de partidos: `3-1 (11-9, 8-11, 11-6, 11-9)`.
- Clasificación: partidos ganados, diferencia de sets y diferencia de puntos.

### 5.4 Clasificación

La librería calcula `wins`, `draws`, `losses`, `scoreFor` y `scoreAgainst`, pero con los sets como marcador. Para tenis de mesa se implementa un módulo propio `standings.ts`:

1. Partidos ganados.
2. Diferencia de sets.
3. Diferencia de puntos.
4. Enfrentamiento directo (si se implementa).

Para el MVP se puede usar `manager.get.finalStandings()` con una `rankingFormula`; el módulo propio se añade después.

---

## 6. Flujo funcional

### 6.1 Crear torneo

1. Nombre.
2. Formato:
   - Solo round robin.
   - Solo eliminación.
   - Grupos + eliminación.
3. Jugadores en bloque:
   - Una línea por jugador.
   - Limpieza, trim y deduplicado.
   - Soporte opcional de `Nombre;Equipo` o pegado desde CSV/Excel.
4. Siembra:
   - Manual con reordenación.
   - Aleatoria con Fisher-Yates.
5. Opciones:
   - Número de grupos.
   - Clasificados por grupo.
   - Round robin simple o doble.
   - Eliminación simple o doble.
   - Gran final simple o doble.
   - Tercer puesto.
   - Puntos por set y diferencia.

### 6.2 Fase de grupos

- Crear stage:

```ts
await manager.create.stage({
  tournamentId,
  name: 'Fase de grupos',
  type: 'round_robin',
  seeding: shuffledPlayers,
  settings: {
    groupCount,
    roundRobinMode,
    seedOrdering: ['groups.effort_balanced'],
  },
})
```

- Renderizar grupos y tablas de clasificación.
- Introducir resultados por sets.
- Detectar fin de fase con `manager.get.currentRound(stageId) === null`.

### 6.3 Transición a eliminación

1. Calcular clasificados:

```ts
const standings = await manager.get.finalStandings(stageId, {
  rankingFormula: (item) => 3 * item.wins + 1 * item.draws,
  maxQualifiedParticipantsPerGroup: qualifiersPerGroup,
})
```

2. Mostrar preview de cruces.
3. Avisar si hay empates en el corte y permitir resolverlos manualmente.
4. Crear la eliminatoria con los IDs de los clasificados:

```ts
await manager.create.stage({
  tournamentId,
  name: 'Eliminatoria',
  type: elimination,
  seedingIds: qualifiedIds,
  settings: {
    seedOrdering: ['natural'],
    balanceByes: true,
    grandFinal,
    consolationFinal,
    manualOrdering: [bracketSlotOrder],
  },
})
```

5. Renderizar el árbol.

### 6.4 Cruces configurables

- **Cruce estándar**: 1ºA vs 2ºB, 1ºC vs 2ºD, etc.
- **Siembra clásica**: 1 vs último, 2 vs penúltimo.
- **Manual**: arrastrar clasificados a posiciones.

Se implementa calculando el orden de slots y pasándolo como `manualOrdering`. Hay que cubrirlo con tests.

---

## 7. Fase 1: SPA + IndexedDB

### 7.1 Stack

- Svelte 5.
- Vite.
- TypeScript.
- `brackets-manager`, `brackets-viewer`, `brackets-memory-db`.
- `idb` para IndexedDB.

### 7.2 Pantallas

- **Inicio**: lista de torneos, crear, importar.
- **Wizard**: formato → jugadores → siembra/opciones.
- **Torneo**:
  - Grupos.
  - Eliminatoria.
  - Partidos.
  - Ajustes.
- **Modal de resultado**.
- **Vista solo lectura** opcional.

### 7.3 Persistencia local

- `IndexedDbStore` guarda `TournamentRecord` por `id`.
- Autosave tras cada cambio, con debounce.
- Historial de instantáneas para deshacer (últimas N).
- Export/import JSON con `schemaVersion`.
- Copia de seguridad manual desde Ajustes.

### 7.4 Limitación de fase 1

IndexedDB es local a cada navegador. No hay multidispositivo real hasta la fase 2. Para pasar un torneo a otro dispositivo se usa export/import JSON.

---

## 8. Fase 2: Docker + Fastify + SQLite

### 8.1 Enfoque

Como solo edita el organizador, el servidor no necesita ejecutar `brackets-manager`. Actúa como:

- Almacén canónico del registro completo.
- Backup.
- Sincronización para dispositivos de solo lectura.
- Notificaciones en vivo por SSE.

El cliente sigue ejecutando el core y envía el registro completo al guardar.

Si en el futuro varios amigos editan a la vez, se migra a endpoints de comandos y el core se mueve al servidor.

### 8.2 API

```text
GET    /api/tournaments
POST   /api/tournaments
GET    /api/tournaments/:id
PUT    /api/tournaments/:id      (If-Match: version)
DELETE /api/tournaments/:id
GET    /api/tournaments/:id/events   (SSE)
```

`PUT`:

```sql
UPDATE tournaments
SET data_json = ?, config_json = ?, name = ?, status = ?,
    version = version + 1, updated_at = ?
WHERE id = ? AND version = ?
```

Si no se actualiza ninguna fila, devolver `409` y el cliente recarga.

### 8.3 Esquema SQLite

```sql
PRAGMA journal_mode = WAL;

CREATE TABLE tournaments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  config_json TEXT NOT NULL,
  data_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

### 8.4 Docker

```yaml
services:
  app:
    build: .
    ports:
      - "8080:8080"
    volumes:
      - ./data:/data
    environment:
      - DATABASE_PATH=/data/tournaments.sqlite
      - PORT=8080
```

Notas:

- `better-sqlite3` para SQLite.
- Imagen Node 22 slim; instalar herramientas de compilación en la etapa de build si hiciera falta.
- Fastify sirve la SPA y la API en el mismo puerto, sin CORS.
- Volumen `./data` para persistencia.
- Backup diario del `.sqlite`.

### 8.5 Caddy/nginx

Se añade más adelante:

- Proxy inverso a `localhost:8080`.
- HTTPS.
- Auth básica o sesión simple si se expone fuera de la red local.
- SSE requiere desactivar buffering en el proxy.

---

## 9. Estructura de carpetas

```text
tournaments/
  package.json
  tsconfig.json
  vite.config.ts
  index.html
  src/
    core/
      types.ts
      commands.ts
      tennis.ts        # validación de sets
      standings.ts
      seeding.ts
      crossings.ts     # cruces grupos → eliminatoria
      record.ts        # creación/validación del TournamentRecord
    client/
      main.ts
      stores/
        tournamentStore.ts
        indexedDbStore.ts
        apiStore.ts    # fase 2
        fileStore.ts   # export/import
      ui/
        Home.svelte
        Wizard.svelte
        TournamentView.svelte
        GroupsPanel.svelte
        BracketPanel.svelte
        MatchesPanel.svelte
        MatchDialog.svelte
        SettingsPanel.svelte
    server/            # fase 2
      index.ts
      db.ts
      routes.ts
      sse.ts
      locks.ts
  data/                # volumen SQLite
  Dockerfile
  docker-compose.yml
```

---

## 10. Hitos de implementación

### M0. Esqueleto

- Proyecto Svelte + Vite + TS.
- Tipos del dominio.
- Interfaz `TournamentStore`.
- `IndexedDbStore` mínimo.
- Datos de ejemplo.

### M1. Core de torneos

- Creación de torneo.
- Parseo de jugadores en bulk.
- Siembra aleatoria y manual.
- Creación de round robin con grupos.
- Creación de eliminación simple/doble.
- Export/import del `db` de la librería.

### M2. UI principal

- Home.
- Wizard.
- Vista de torneo con pestañas.
- Render de grupos y árbol con `brackets-viewer`.

### M3. Resultados y sets

- Modal de sets libre.
- Añadir/eliminar sets.
- Validación de tenis de mesa.
- Finalizar partido y W/O.
- Actualización del árbol.

### M4. Transición de fases

- Detección de fin de grupos.
- Clasificación.
- Preview de cruces.
- Creación de eliminatoria.
- Resolución manual de empates en el corte.

### M5. Persistencia y pulido

- Autosave.
- Historial/deshacer.
- Export/import JSON.
- Responsive.
- Tests del core.

### M6. Multidispositivo

- Fastify + SQLite.
- `ApiStore`.
- SSE.
- Docker Compose.
- Backup.

### M7. Exposición segura (opcional)

- Caddy/nginx.
- HTTPS.
- Auth simple.

---

## 11. Pruebas

### Unitarias (Vitest)

- Agregación de sets y ganador global.
- Validación de sets (11 puntos, diferencia de 2, deuce).
- Siembra aleatoria y manual.
- Distribución de grupos.
- Cruces grupos → eliminatoria.
- Clasificación y desempates.
- Serialización/deserialización del registro.

### Integración

- Crear torneo de 8 jugadores.
- Jugar fase de grupos.
- Generar eliminatoria.
- Completar eliminatoria.
- Verificar campeón y standings.

### Manual

- Alta de 16 jugadores en bulk.
- Torneo con 4 grupos y 2 clasificados.
- Editar un resultado ya guardado.
- Exportar, borrar IndexedDB e importar.
- Ver el torneo en otro dispositivo en fase 2.

---

## 12. Riesgos y limitaciones

- **Puente grupos → eliminatoria**: no lo hace la librería; hay que implementarlo y testearlo.
- **Tie-breakers**: la librería no trae head-to-head; se resuelve con módulo propio o intervención manual.
- **Editar partidos completados**: puede resetear partidos posteriores o fallar si están bloqueados. Hay que ofrecer “reabrir” y probarlo.
- **Empates en eliminación**: prohibidos por la librería; la UI debe forzar desempate.
- **Formato libre de sets**: no usa `match_game`; el popover nativo del viewer no mostrará los sets. Se compensa con modal y pestaña de partidos.
- **IndexedDB**: local por navegador; sin sincronización hasta fase 2.
- **SSE detrás de proxy**: puede requerir desactivar buffering.
- **better-sqlite3 en Docker**: vigilar herramientas de compilación.
- **Dobles**: modelo preparado, UI oculta en fase 1.

---

## 13. Decisiones abiertas

- Número de grupos y clasificados por defecto en el wizard.
- Cruce por defecto: estándar o siembra clásica.
- ¿Tercer puesto activado por defecto?
- ¿Permitir sets inválidos por defecto o bloquearlos?
- ¿Vista pública solo lectura en fase 2?
- ¿Nombre del torneo y lista de jugadores con formato CSV concreto?
- ¿Se necesita historial de auditoría por partido o basta con snapshots?

---

## 14. Criterio de éxito

- Se puede crear un torneo de 8 a 32 jugadores en menos de 2 minutos.
- Se pueden pegar los jugadores en bloque y aleatorizar la siembra.
- La fase de grupos se juega y clasifica correctamente.
- La eliminatoria se genera con los cruces esperados.
- Cada partido muestra sets y resultado global.
- El torneo sobrevive a recargas y se puede exportar/importar.
- En fase 2, varios dispositivos ven el mismo estado actualizado.
