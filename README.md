# Amaranto

**La memoria que te protege.**

> Cuando no puedes recordar, explicar o hablar, tu historial habla por ti.

Amaranto unifica el historial médico disperso de una persona, la acompaña durante sus
consultas y entrega la información crítica a quien la auxilie en una emergencia.

El nombre viene del amaranto, la flor que no se marchita (*amárantos*, "que no muere" en
griego) — y que además es, literalmente, un tono púrpura. El nombre, el significado y la
paleta son la misma idea.

---

## Qué hace, en una frase por función

| Momento | Qué hace |
|---|---|
| **Antes** | Convierte fotos de recetas, PDF, exámenes y notas de voz en una línea de tiempo médica única y comprensible. |
| **Durante una consulta** | Escucha con autorización explícita, transcribe, detecta medicamentos y dosis, los contrasta con el historial y genera las preguntas que conviene hacer antes de salir. |
| **En una emergencia** | Un QR da acceso sin sesión a la información crítica mínima, guía la evaluación de primeros auxilios y genera un triage preliminar con instrucciones habladas. |

Amaranto **no diagnostica, no prescribe y no sustituye a un profesional**. Señala, muestra
la evidencia y pide confirmación. Esa frontera está codificada en los tipos: toda alerta
está obligada a llevar `evidence`, `recommendedAction` y `disclaimer`.

---

## La decisión de arquitectura que gobierna todo lo demás

**El sistema funciona entero sin inteligencia artificial.**

Los motores clínicos son deterministas: reglas locales, puras y auditables. Misma entrada,
misma salida, siempre. La IA es una capa opcional que solo puede **añadir** información —
nunca eliminar una alerta ni rebajar su gravedad.

No es una limitación del MVP. Es la decisión correcta para un producto que se usa en
emergencias, donde la cobertura es lo primero que falla.

```
Documento / transcripción
        │
        ├──► Motor determinista  ──┐
        │    (siempre corre)       ├──► Fusión (unión, nunca intersección) ──► Revisión humana ──► Historial
        └──► Claude (si hay clave) ┘
```

### Los motores

| Servicio | Responsabilidad |
|---|---|
| `services/medication-safety` | Conflictos con alergias (directo, misma familia, reactividad cruzada), duplicados, discrepancias de dosis y frecuencia, interacciones, contraindicaciones por diagnóstico. |
| `services/medical-comparison` | Compara un registro nuevo con el historial: duplicados, contradicciones, tendencias de laboratorio y preguntas sugeridas. |
| `services/document-intelligence` | Extractor determinista de recetas y laboratorios en español + adaptador Claude multimodal. |
| `services/triage` | Triage de emergencia por reglas ordenadas por gravedad, con acciones prohibidas y guion para síntesis de voz. |
| `services/consultation-assistant` | Análisis incremental de la transcripción durante la consulta. |

---

## Seguridad: cinco capas

El proyecto maneja información de salud. La seguridad se trató como requisito funcional,
no como una lista de comprobación al final.

### Capa 1 · Perímetro — `src/proxy.ts`
CSP estricta con nonce y `strict-dynamic`, HSTS con preload, `frame-ancestors 'none'`,
`Permissions-Policy` que apaga todas las capacidades del navegador salvo micrófono, cámara
y ubicación (las tres que el producto sí usa, y solo en el propio origen), allowlist de
métodos HTTP, bloqueo de rutas de sondeo y `no-store` obligatorio en toda ruta de
emergencia, API o panel médico.

### Capa 2 · Frecuencia y abuso — `src/lib/security/rate-limit.ts`
Ventana deslizante **persistida en Postgres** (un contador en memoria no limita nada en
serverless, donde cada petición puede caer en otra instancia) con bloqueo progresivo:
1 min → 5 min → 30 min → 2 h → 12 h. Políticas distintas por escenario; la de escaneo de QR
es deliberadamente permisiva con un rescatista real y dura con quien enumera
identificadores.

> Decisión consciente: si la base de datos no responde, el limitador **permite** la
> petición y registra el fallo. Dejar a un rescatista fuera del historial de una persona
> inconsciente porque el limitador tuvo un problema es peor que aceptar tráfico de más.

### Capa 3 · Autorización — `src/lib/security/authz.ts`
La fuga habitual en aplicaciones médicas no es una inyección SQL: es un `findUnique` con un
id sacado de la URL que nadie comprobó (IDOR). Aquí no se puede escribir por accidente,
porque no hay forma de obtener un `patientId` sin pasar por una guarda que devuelve el tipo
nominal `AuthorizedPatientId`. Un profesional no accede "porque es médico": necesita una
sesión de emergencia abierta y vigente. Los intentos fallidos responden `NOT_FOUND`, nunca
`FORBIDDEN`, para no confirmar qué perfiles existen.

### Capa 4 · Entrada y archivos — `src/lib/security/validation.ts`
Validación con Zod en cada frontera. Neutralización de caracteres invisibles y marcas
bidireccionales (*Trojan Source*: un texto que se muestra de una forma y se guarda de otra;
inaceptable en un campo de dosis). Los archivos se validan por **magic bytes**, no por el
`Content-Type` que envía el cliente. El texto que alimenta un prompt de IA se sanea aparte:
un documento subido por un tercero es contenido no confiable que puede llevar instrucciones
dirigidas al modelo.

**Sobre inyección SQL**, que era la preocupación explícita del encargo: Prisma compila cada
operación a una consulta parametrizada; la concatenación de cadenas no existe como opción.
Las dos vías por las que podría reaparecer (`$queryRawUnsafe`, `$executeRawUnsafe`) están
prohibidas y `npm run audit:sql` rompe el build si alguien las introduce.

### Capa 5 · Cifrado y auditoría — `src/lib/security/crypto.ts`, `audit.ts`
Cifrado de campos con **AES-256-GCM** y subclaves derivadas por contexto: comprometer el
contexto de documentos no compromete el de pólizas. El contexto entra como dato autenticado,
así que un valor cifrado no se puede reutilizar en otro campo. Los archivos se cifran
**antes** de subirse al blob.

El identificador del QR son 160 bits aleatorios en base32 sin caracteres ambiguos, y en la
base solo vive su hash: un volcado de la tabla no entrega ningún QR activo.

La auditoría se encadena por hash — cada entrada incluye el hash de la anterior. Alterar o
borrar una fila rompe la cadena y `verifyAuditChain()` lo detecta. No impide la
manipulación; impide que ocurra **sin dejar rastro**, que es lo que se le exige a una
auditoría. Las IP y los user-agent se seudonimizan: se puede detectar que alguien está
probando 300 identificadores sin registrar quién auxilió a quién.

---

## Diseño

Se descartó por completo la paleta azul del brief original. El sistema se llama **Amatista
Clínica** y vive en `src/app/globals.css`.

- **El violeta está en la luz, no en el ruido.** Los fondos son neutros teñidos con croma
  ≤ 0.038; el color saturado se reserva para acentos, bordes y resplandores. El negro puro
  contra un violeta vivo deslumbra: la base se levantó a propósito para que descanse la
  vista sin perder profundidad.
- **Cuatro tipografías con cuatro trabajos.** Sora (titulares), Instrument Serif (acentos
  editoriales), Plus Jakarta Sans (cuerpo e interfaz, elegida por su altura de x generosa y
  sus formas abiertas — es la razón por la que alguien de 70 años lee sin esfuerzo) y
  JetBrains Mono (dosis, valores de laboratorio, identificadores).
- **Ninguna animación toca el layout.** Solo `transform` y `opacity`, y todo respeta
  `prefers-reduced-motion`.
- **Sin efectos de cursor.** No hay ningún halo que persiga al puntero. La interacción vive
  dentro de cada elemento: presión física al pulsar, barrido de brillo, inclinación 3D
  contenida, bordes con degradado que se revelan.
- **El contraste es una compuerta de build.** `npm run audit:contrast` convierte los tokens
  OKLCH a sRGB y verifica 44 parejas contra WCAG AA en ambos temas. Ya detectó cuatro fallos
  reales durante el desarrollo, entre ellos texto blanco sobre el rojo de emergencia a
  4.49:1.

---

## Puesta en marcha

```bash
npm install
npm run generate:secrets
```

Copie la salida a `.env.local`, complete el resto a partir de [`.env.example`](.env.example)
y después:

```bash
npm run db:migrate
npm run dev
```

### Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Genera el cliente Prisma y compila para producción |
| `npm run verify` | **Todo:** tipos + SQL + contraste + motores clínicos + lint |
| `npm run test:medical` | Los cinco bancos de pruebas de los motores clínicos |
| `npm run audit:contrast` | Contraste WCAG de los tokens de color |
| `npm run audit:sql` | Comprueba que no hay SQL crudo |
| `npm run generate:secrets` | Genera las claves criptográficas |
| `npm run db:migrate` · `db:deploy` · `db:seed` · `db:studio` | Base de datos |

---

## Pila

Next.js 16 (App Router) · React 19 · TypeScript estricto · Tailwind v4 · shadcn/ui sobre
Radix · Motion · Prisma 7 + PostgreSQL · Auth.js v5 con argon2id y passkeys · Vercel Blob ·
SDK de Anthropic (opcional).

---

## Alcance del catálogo farmacológico

`src/lib/medical/drug-catalog.ts` es un catálogo **curado y acotado**: 33 familias,
interacciones bien documentadas y contraindicaciones por condición, elegidas porque cubren
lo que aparece en una receta de atención primaria en Latinoamérica. No es una base
farmacológica universal, y el archivo lo dice.

Cuando un fármaco no está en el catálogo, el sistema emite un aviso explícito de *"no se
pudo verificar"* en lugar de callar. Un silencio ahí se lee como "es seguro", y eso sería
peor que no tener catálogo.

---

## Responsabilidad

Amaranto es una herramienta de apoyo y organización. No emite diagnósticos, no prescribe y
no sustituye la evaluación de un profesional de la salud. Ante una emergencia real, llame a
los servicios de emergencia de su país.
