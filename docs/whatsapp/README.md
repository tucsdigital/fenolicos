# Maderas Caballero · API comercial para WhatsApp

Base privada: `/api/v2/whatsapp`. [OpenAPI 3.0](../../app/api/docs/whatsapp/openapi/route.ts) disponible en `/api/docs/whatsapp/openapi`, separado de la referencia pública v1. El servidor interpreta las reglas de venta. El bot conserva la conversación, identifica la intención y presenta las opciones. No hay conexión con Meta, campañas, cobros, reservas ni pedidos.

## Activación y permisos

1. Desplegar primero en un proyecto Firebase aislado con `WHATSAPP_API_ENABLED` ausente o `0`. La ruta comercial responde 404 antes de cargar Firebase Admin. V1 conserva su comportamiento, incluso con v2 habilitada.
2. En el servidor, configurar `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` mediante el mecanismo de Firebase Admin existente. Usar una empresa por instancia y proyecto (`WHATSAPP_EMPRESA`). Los productos históricos sin empresa se consideran de esa instancia. Los datos con `empresa` o `empresaId` de otra empresa se excluyen. No habilitar sobre un catálogo compartido sin identificar sus propietarios.
3. En Firebase Auth, emitir **un ID token por identidad de cliente**, con claims de servidor `whatsapp: true`, `empresa: "<WHATSAPP_EMPRESA>"`. El `uid` delimita el acceso a presupuestos. El bot debe asociar cada conversación al cliente autenticado y no compartir un token global. Para consultar pendientes, un operador requiere además `ventas: true`. Se comprueban firma y revocación con `verifyIdToken(token, true)`; no se usa el bypass de desarrollo. Proteger los tokens y excluir `Authorization`, consultas libres y cuerpos de los logs del proxy.
4. Confirmar las reglas de Firestore e IAM **antes de activar**. Denegar acceso de SDK cliente a `waCotizaciones` y `waReintentos`; limitar `leads` al personal autorizado del CRM. El SDK Admin omite las reglas de cliente. El CRM actual lee `leads` con `onSnapshot` sin filtro por empresa: verificar el aislamiento del proyecto y las reglas antes de ingresar contactos. Las consultas usan IDs e igualdades con índices automáticos. Verificar en el entorno de pruebas que el proyecto permita la consulta de pendientes.
5. Montar el archivo de aprobaciones validado en una ruta privada de solo lectura, indicar su ruta absoluta con `WHATSAPP_CONFIG`. Si falta la variable, no se habilitan importes. No publicar este archivo en `public/`. En el servidor configurar `WHATSAPP_API_ENABLED=1` y reiniciar. Habilitar primero las identidades de prueba, luego grupos de clientes mediante los claims. Vigilar 4xx/5xx, motivos de revisión, lecturas, conflictos de revalidación y latencias p50/p95.
6. Para volver atrás: `WHATSAPP_API_ENABLED=0` y reiniciar todas las instancias. Desactivar el canal en el bot. Se preservan cotizaciones, reintentos y oportunidades. No hay migración obligatoria ni cambios en productos históricos. Eliminar datos personales requiere una política de retención aprobada aparte.

## Catálogo y mantenimiento

El formulario en `app/[lang]/(dashboard)/productos/page.jsx` normaliza dimensiones, precio y stock y elimina varios campos históricos. `lib/api/catalogo.ts` filtra los campos de v1; la ausencia de stock en esa respuesta no demuestra que esté agotado. V2 lee `productos` directamente y conserva la fuente original de precio y stock. El archivo privado agrega atributos por **ID**, reglas de publicación, procedencia y políticas. La búsqueda usa un mapa en memoria y filtros antes de paginar, con desempate por ID. La lectura completa se comparte hasta 15 segundos por instancia. Stock individual, comparación, simulación y guardado vuelven a la fuente por lote. Las reservas activas se descuentan según `reservasStock`. Para catálogos mayores revisar las lecturas de reservas y el tamaño del mapa.

Se excluyen productos internos, privados, restringidos, inactivos o con aprobación de ficha vencida. Sin estado se exige aprobación explícita. `estadoTienda` no restringe el canal. Sin ficha aprobada, una referencia activa puede aparecer por nombre, código, categoría, material y medidas declaradas. Las descripciones extendidas, usos, enlaces HTTPS, relaciones, tratamientos fiscales y precios necesitan validación. La empresa debe comprobar que los nombres y códigos originales son publicables. El cálculo no intercambia los lados originales ni infiere las pulgadas históricas de PIE.

### Auditoría de solo lectura

Desde la raíz, con Node 24 y dependencias instaladas:

```powershell
npm run wa:catalogo -- auditar docs/whatsapp/catalogo.demo.json
```

La exportación local tiene formato `{ "empresa": "...", "total": 2, "productos": [{ "id": "...", "datos": {} }, ...] }`. `total` es el recuento independiente de la fuente. Para una lectura directa autorizada, usar `npm run wa:catalogo -- auditar --firestore` en una terminal con las credenciales de Admin, `WHATSAPP_EMPRESA`, `FIREBASE_PROJECT_ID` y `WHATSAPP_LECTURA` igual al ID del proyecto autorizado. El comando no carga `.env.local` automáticamente. Lee la colección completa sin paginación y nunca modifica Firestore. Para pruebas usar exclusivamente datos sintéticos o un emulador.

`WHATSAPP_DIR` define el directorio de trabajo (por defecto `data/whatsapp`, ignorado por Git). `auditoria.json` y `auditoria.csv` son internos. Incluyen cobertura, errores y observaciones por ID. Si falla la fuente, se repite un ID, hay registros omitidos o difiere el total, la salida es parcial y el proceso termina con código 2. Revisar la exportación antes de aprobar cambios. La comparación por familia y los extremos respecto de la mediana por unidad son alertas orientativas. Los borradores no son aprobaciones. No se fusionan códigos.

### Importación local y reversión

`plantilla.json` es el punto de partida. `catalogo.demo.json` y `fichas.demo.json` son ficticios. Cada archivo de aprobaciones **reemplaza** la configuración local completa. Conservar una copia externa del historial. Ejecutar en serie desde una cuenta con permisos restringidos.

```powershell
npm run wa:catalogo -- importar docs/whatsapp/catalogo.demo.json docs/whatsapp/fichas.demo.json
npm run wa:catalogo -- importar docs/whatsapp/catalogo.demo.json docs/whatsapp/fichas.demo.json --aplicar
npm run wa:catalogo -- importar docs/whatsapp/catalogo.demo.json docs/whatsapp/fichas.demo.json --aplicar
npm run wa:catalogo -- revertir docs/whatsapp/catalogo.demo.json -
npm run wa:catalogo -- revertir docs/whatsapp/catalogo.demo.json - --aplicar
```

La simulación valida empresa, IDs, relaciones y estructura. `--aplicar` registra el cambio, conserva la versión anterior y reemplaza `config.json` por renombrado. Repetir un archivo idéntico conserva el respaldo. La reversión exige que coincida la huella de la última importación. Para publicar la configuración, revisar el resultado, distribuir el archivo privado a todas las instancias y reiniciarlas. No copiar la demostración como política real.

El esquema completo está en `lib/whatsapp/modelo.ts`. `aprobados[id]` exige `fuente`, `verificadoEl`, `hasta` y `publicar`. En `venta` se verifica por separado la autorización, vigencia, condiciones, mínimos, múltiplos, descuentos e IVA. `descuentoPb: 0` confirma explícitamente ausencia de descuento; omitirlo deja la condición pendiente. `tasaPb` y `descuentoPb` se expresan en puntos básicos: 100 equivale a 1 %. `stockActualizadoEl` debe provenir de inventario como ISO o Timestamp; una edición genérica del producto no acredita stock. Configurar `stockMaxMinutos`, `umbralBajo`, `bajoPedido` y `plazo` según corresponda. Cada entrada de `politicas` requiere `{ "texto": "...", "fuente": "...", "verificadoEl": "...", "hasta": "..." }`. Los temas admitidos figuran en `temas` del esquema; una política ausente o vencida responde `CONSULTAR`.

## Referencia de integración

La API devuelve `{success:true,data,meta:{version:"2.0"}}`. En errores: `{success:false,error:{code,message,details?}}`. Se admiten 120 solicitudes por minuto y UID por instancia. JSON de hasta 32 KiB, hasta 50 líneas sin IDs repetidos, máximo 10.000 por línea. El motor cotiza piezas enteras para Unidad, M2, ML y PIE; para otras unidades directas admite hasta tres decimales según múltiplo aprobado. Los precios se expresan en ARS. La modalidad actual es única.

- `GET /productos/buscar`: `q`, `codigo`, `categoria`, `material`, `espesorMm`, `cantidad`, `elegido`, `previo`, `pagina`, `limite` (4 por defecto, máximo 20). `siguientePagina` permite continuar. Una búsqueda no confirma la selección. Con `1005` se devuelven todas las coincidencias paginadas. El bot presenta las diferencias y espera el ID que el cliente elija. Para dimensiones sin unidad se admite la convención de consulta de lados decimales en metros o enteros de tres o más cifras en mm. Las medidas de la fuente siempre requieren unidades declaradas. Usar `espesorMm` cuando el mensaje sea ambiguo.
- `GET /productos/{id}`, `/productos/{id}/stock`, `/productos/{id}/alternativas`: admiten `cantidad`. Las alternativas y complementos requieren relaciones aprobadas. No afirmar equivalencia estructural. `GET /categorias` expone taxonomía y filtros.
- `POST /productos/comparar`: entre 2 y 5 IDs únicos. La diferencia es el importe base de cada opción menos el de la primera, antes de ajustes, solo para condiciones comparables. `GET /politicas-comerciales` devuelve textos aprobados por tema.
- `POST /cotizaciones/calcular`: cada línea tiene `id` y `cantidad` con `medidas` opcionales, o `id` y `cubrirM2` con `desperdicioPct` opcional. Para placas verificadas el mínimo es el techo de la superficie requerida dividida por la superficie de la placa. El desperdicio adicional se informa aparte. La cobertura teórica no resuelve un plano de corte.
- `POST /cotizaciones`: mismos `items`, `revision` devuelta por el cálculo y `borrador` opcional. La transacción relee la fuente. Ante `409 RECONFIRMAR`, mostrar las nuevas condiciones de `error.details` y esperar confirmación antes de reenviar. `GET /cotizaciones/{id}` recupera la instantánea propia. Revisar su vigencia antes de utilizarla.
- `POST /leads`: requiere `motivo`; para ampliar la misma oportunidad, enviar también `oportunidadId` y los datos adicionales. `GET /leads` lista hasta 50 oportunidades nuevas, sin teléfonos, para ventas. El equipo continúa el seguimiento en `leads`. `registrado: true` no confirma notificación del vendedor.
- Ambos POST persistentes exigen `Idempotency-Key`, única por empresa, UID y operación. Reintentar con la misma clave y contenido. Cada cambio intencional requiere una clave nueva. Conflictos de clave devuelven 409. `waReintentos` conserva los resultados; no purgar mientras existan reintentos posibles.

**Decisión comercial.** `REQUIERE_REVISION` bloquea el importe ante precio sospechoso, privado o vencido, geometría insuficiente, cantidades incompatibles u otras restricciones. `ESTIMACION` permite informar únicamente una referencia autorizada con sus pendientes. `COTIZABLE` permite presentar el desglose y la vigencia. Respetar `puedeMostrarPrecio`, `puedeEstimar`, `puedeCotizar`, `requiereAsesor` y `siguienteAccion`. Si una línea queda pendiente, `resumen.totalFinal` es nulo. No reconstruir importes bloqueados desde v1. En IVA incluido el impuesto se extrae del subtotal; en adicional se suma una sola vez. El redondeo opera por pieza, descuento e impuesto en centavos. Los valores de stock posibles son `DISPONIBLE`, `STOCK_BAJO`, `AGOTADO`, `BAJO_PEDIDO`, `CONSULTAR` y `DESCONTINUADO`. Con `STOCK_INSUFICIENTE` no prometer la cantidad solicitada.

**Errores técnicos.** 400 entrada inválida, 401 credencial ausente o inválida, 403 permisos, 404 ruta apagada o referencia inaccesible, 409 reconfirmación o conflicto de idempotencia, 413 tamaño, 415 formato, 422 solo borrador, 429 límite, 503 servicio no disponible. Ante un fallo de la fuente de productos no prometer disponibilidad ni cotizar con datos antiguos.

### Ejemplos en PowerShell

Para un entorno de **pruebas** con identidad y catálogo controlados. Sustituir el token ficticio y los IDs. Las dos últimas escrituras crean registros en ese entorno.

```powershell
$base = "http://127.0.0.1:3000/api/v2/whatsapp"
$h = @{Authorization="Bearer TOKEN_FIREBASE_FICTICIO"}
Invoke-RestMethod "$base/productos/buscar?q=film%20negro%2018mm" -Headers $h
Invoke-RestMethod "$base/productos/buscar?codigo=1005" -Headers $h
Invoke-RestMethod "$base/productos/placa-a?cantidad=30" -Headers $h
Invoke-RestMethod "$base/productos/comparar" -Headers $h -Method Post -ContentType application/json -Body '{"ids":["placa-a","placa-b"],"cantidad":30}'
$lineas = @{items=@(@{id="placa-a";cantidad=30})}
$sim = Invoke-RestMethod "$base/cotizaciones/calcular" -Headers $h -Method Post -ContentType application/json -Body ($lineas | ConvertTo-Json -Depth 5)
$lineas.revision = $sim.data.revision
$lineas.borrador = $true
$h["Idempotency-Key"] = "demo-presupuesto-001"
$cot = Invoke-RestMethod "$base/cotizaciones" -Headers $h -Method Post -ContentType application/json -Body ($lineas | ConvertTo-Json -Depth 5)
Invoke-RestMethod "$base/cotizaciones/$($cot.data.id)" -Headers $h
$h["Idempotency-Key"] = "demo-oportunidad-001"
Invoke-RestMethod "$base/leads" -Headers $h -Method Post -ContentType application/json -Body (@{motivo="Confirmar entrega";cotizacionId=$cot.data.id} | ConvertTo-Json)
```

### Conversación de prueba

`node --import tsx scripts/wa-conversacion.ts` imprime las solicitudes y los objetos `data` completos de ambos recorridos con un repositorio local. Los siguientes fragmentos seleccionan campos de esas respuestas.

**Cliente:** «¿Tenés fenólico negro de 18?»  
`GET /productos/buscar?q=%C2%BFten%C3%A9s%20fen%C3%B3lico%20negro%20de%2018%3F`

```json
{"items":[{"id":"placa-a","nombre":"Film Negro RIV1"},{"id":"placa-b","nombre":"Film Negro RIV2"}],"total":2,"siguienteAccion":"SELECCIONAR"}
```

**Bot:** «Tengo dos referencias de 18 mm: RIV1 y RIV2. ¿Cuál querés cotizar?»  
**Cliente:** «RIV1». El bot guarda `placa-a` bajo la clave empresa, UID y conversación. Al cerrar o cambiar de conversación borra esa selección.  
**Cliente:** «Pasame por 30». `GET /productos/buscar?q=pasame%20por%2030&previo=placa-a` devuelve `{"cantidad":30,"total":1}`. Sin selección previa, pedir el producto. El bot envía `POST /cotizaciones/calcular`:

```json
{"items":[{"id":"placa-a","cantidad":30}]}
```
```json
{"resumen":{"estado":"COTIZABLE","moneda":"ARS","importeBase":1677000,"totalFinal":1677000,"vigencia":"2030-01-01T00:00:00.000Z"}}
```

**Bot:** «Las 30 placas RIV1 suman $1.677.000 con IVA incluido. ¿Querés que guarde el presupuesto?»  
Si el cliente elige **RIV2**, usar `previo=placa-b` exclusivamente en esa conversación. El mismo cálculo con `{"items":[{"id":"placa-b","cantidad":30}]}` devuelve:

```json
{"resumen":{"estado":"ESTIMACION","moneda":"ARS","importeBase":1647000,"totalFinal":null,"vigencia":"2030-01-01T00:00:00.000Z"}}
```

**Bot:** «Para 30 placas RIV2, la referencia es $1.647.000. Falta confirmar IVA y disponibilidad. ¿Querés que ventas lo revise?» Con consentimiento, guardar solo un borrador y registrar la oportunidad. No enviar información de contacto al modelo salvo necesidad y autorización.

## Registro de verificación local

Entorno de referencia: Node 24, npm, Next.js 14.1.3. Se mantuvieron las dependencias existentes. `package.json` agrega `wa:catalogo`. La entrada HTTP está en `app/api/v2/whatsapp/[...ruta]/route.ts`. Los módulos de `lib/whatsapp/` contienen validación, búsqueda, decisiones, transacciones, autenticación y auditoría. `scripts/wa-catalogo.ts` y `scripts/wa-conversacion.ts` se ejecutan con `tsx`.

```powershell
npm run test:api
npm run lint
.\node_modules\.bin\eslint.cmd lib/whatsapp scripts/wa-catalogo.ts scripts/wa-conversacion.ts tests/api/*test.ts app/api/v2 app/api/docs/whatsapp --ext .ts
.\node_modules\.bin\tsc.cmd --noEmit --incremental false --pretty false
.\node_modules\.bin\tsc.cmd --noEmit --incremental false --target es2015 --pretty false
git diff --check
```

- Línea base: 8 pruebas aprobadas. `tests/api/contrato-v1.test.ts` agregó 2 casos antes de implementar v2. Resultado final: 20 pruebas aprobadas, incluidos los casos de `tests/api/whatsapp.test.ts`. La paginación recorre 70 IDs **sintéticos**. Se usaron dobles para autenticación y transacciones serializadas. Queda pendiente probar permisos, reintentos reales y concurrencia contra Firebase en un proyecto de prueba.
- `npm run wa:catalogo -- auditar docs/whatsapp/catalogo.demo.json`: 3/3 registros de demostración, 31 observaciones, una crítica por ARS 1. La prueba de importación aplica dos veces el mismo archivo y revierte el cambio en un directorio temporal. No se auditó el catálogo productivo.
- ESLint de los archivos nuevos y TypeScript con destino ES2015 pasan. El lint global ya fallaba en el frontend. El chequeo predeterminado de tipos conserva `TS2802` en `lib/security/rateLimit.ts:20`.
- Compilación en una copia sin `.env.local` con proyecto ficticio: la primera ejecución agotó la memoria predeterminada. La compilación con 4096 MB pasó. Para repetir en una copia aislada con las dependencias instaladas:

```powershell
$env:NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-local"
$env:NEXT_PUBLIC_FIREBASE_API_KEY = "demo-local"
$env:NEXT_TELEMETRY_DISABLED = "1"
$env:NODE_OPTIONS = "--max-old-space-size=4096"
node node_modules/next/dist/bin/next build
```

La compilación del proyecto omite ESLint y comprobación de tipos según `next.config.js`; por eso se ejecutan por separado. No se modificaron rutas v1, frontend ni documentos productivos.
