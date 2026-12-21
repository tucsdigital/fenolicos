# Implementá la API comercial para WhatsApp de Maderas Caballero

Trabajá como responsable de backend y pruebas de regresión en el repositorio que tenés abierto. Implementá las mejoras en el código real, ejecutá las pruebas y entregá la documentación de integración. Empezá por inspeccionar el proyecto, mostrame un plan breve y continuá con la implementación en la misma sesión. No te detengas al terminar el diagnóstico.

## Objetivo y criterio de éxito

El chatbot debe poder encontrar productos en todo el catálogo, explicar diferencias verificadas, comparar opciones, calcular cantidades e importes, consultar disponibilidad, guardar presupuestos y derivar consultas a ventas. La API decide qué datos son publicables y qué operaciones están permitidas. El modelo de lenguaje interpreta el mensaje y redacta la respuesta.

La condición de entrega es que los consumidores actuales conserven su comportamiento, incluso después de activar la API nueva. Una mejora que exija modificar un cliente actual para que siga funcionando debe quedar aislada en la nueva versión.

## 1. Relevá y protegé lo que funciona

1. Leé las instrucciones locales del proyecto, revisá el estado de Git y respetá los cambios ajenos. Identificá el stack, gestor de paquetes, scripts, rutas, modelos, validadores, autenticación, permisos, almacenamiento, caché, índices y consumidores disponibles. Seguí las convenciones del repositorio. No presupongas que usa un framework o una base de datos en particular.
2. Trazá el recorrido desde la carga o edición del producto hasta su respuesta JSON. Localizá también las reglas de precios, listas, fórmulas, impuestos, stock, descuentos y cotizaciones. Determiná si los campos vacíos provienen de la fuente, del mapeo o de datos sin cargar. Reutilizá la lógica existente donde sea correcta.
3. Antes de cambiar el comportamiento, ejecutá los controles existentes en un entorno local aislado. Registrá comandos, resultados y fallos previos. Creá pruebas de caracterización sobre la implementación actual con datos locales controlados. Si faltan credenciales, usá un emulador, dobles o fixtures y seguí con el trabajo independiente. No conectes las pruebas a producción.
4. Congelá el contrato observado de cada ruta afectada, incluyendo filtros, orden, paginación, códigos HTTP, errores, permisos, tipos, campos nulos, listas vacías, redondeos y valores calculados. La muestra contiene `success`, `data.items`, `data.pagina`, `data.limite`, `data.total`, `data.paginas` y `meta.version: "1.0"`. Verificá la ruta real. El valor de `meta.version` no demuestra que exista un prefijo `/v1`.
5. Conservá las respuestas anteriores sin agregarles campos ni cambiar valores por defecto. Implementá las novedades en rutas versionadas independientes, por ejemplo `/api/v2/whatsapp`, o en el mecanismo equivalente del proyecto. Usá una opción de activación deshabilitada por defecto en producción. Su ausencia debe permitir iniciar y usar la API anterior sin nuevas credenciales, índices ni migraciones.
6. Evitá reescrituras generales, cambios de dependencias sin justificación, modificaciones del frontend y conexiones a proveedores externos innecesarios. No borres trabajo existente, no hagas push, despliegues, envíos de WhatsApp, pedidos reales ni modificaciones de datos productivos. Podés crear y probar localmente código, migraciones y scripts reversibles.

## 2. Auditá todo el catálogo accesible

La muestra original contiene 20 registros de 70, en 4 páginas. Son datos de ejemplo para probar el comportamiento. Obtené los totales de la fuente real autorizada en cada ejecución. No hardcodees el tamaño del catálogo, los IDs, las marcas ni los precios en la lógica de negocio.

| Evidencia de la muestra | Tratamiento esperado |
|---|---|
| Código "1", fenólico eucaliptus C+C+ de 18 mm, precio ARS 1 | Marcar como sospechoso para revisión. Nunca presentarlo como una oferta ni multiplicarlo automáticamente. |
| Código "1005", Film Negro Canadá de ARS 71.000 y Pino Canto Gris de ARS 33.000 | Mantener ambos IDs. Devolver las dos opciones al consultar el código y exigir selección inequívoca. |
| En los 20 registros el IVA figura como PENDIENTE_VERIFICACION | Conservar la incertidumbre. No asumir tasa, inclusión, exención ni total final. |
| Unidades y medidas normalizadas nulas, lados de placas en orden inverso | Derivar conversiones solo de unidades confirmadas. No invertir los campos originales. |
| Ocho productos Film Negro repartidos entre distintas categorías en la muestra | Unificarlos en la búsqueda sin modificar su clasificación histórica. |
| Descripciones breves, imágenes vacías y stock ausente en la respuesta | Distinguir datos faltantes de productos agotados. Buscar primero fuentes internas. |

Creá un comando de auditoría de solo lectura, con instrucciones de ejecución, que recorra todas las páginas o use el repositorio de datos directamente. Detectá duplicados, valores atípicos, fórmulas inconsistentes, unidades faltantes, categorías contradictorias, campos vacíos, precios vencidos, IVA y stock desconocidos. Informá cobertura, registros omitidos, errores, severidad, ID, campo, valor observado y acción sugerida en JSON y en un CSV interno apto para revisión. Si falta una página o falla la lectura, marcá el resultado como parcial.

## 3. Construí una vista comercial separada

Implementá un adaptador tipado o validado que convierta cada producto actual a una representación comercial. Si faltan atributos, guardá el enriquecimiento en una extensión opcional por ID, respetando el aislamiento por empresa si existe. Asegurá que los datos adicionales no aparezcan accidentalmente en serializadores anteriores. No dupliques como dato maestro el precio ni el stock.

Incluí los siguientes grupos en el detalle, con nombres acordes al proyecto. La búsqueda debe devolver una versión breve.

- **Identidad**. ID estable, código como texto conservando ceros iniciales, nombre original, nombre comercial, nombre corto y estado de publicación. Filtrá los productos internos, inactivos o restringidos según las reglas vigentes.
- **Clasificación**. Categoría, subcategoría, tipo, especie, material, terminación, marca, modelo, calidad, caras, cantidad de láminas y espesor cuando estén respaldados. Separá atributos de la categoría. Conservá diferencias como C+C, C+C+, industrial, comercial, primera y scrap. No interpretes números entre paréntesis como unidades de venta sin validación.
- **Contenido**. Descripción comercial breve, características, usos, limitaciones, sinónimos, imagen principal, galería, ficha técnica y relaciones por ID para alternativas y complementos. Usá solo recursos autorizados. Evitá inventar propiedades, resistencia, seguridad estructural, reutilizaciones, rendimiento o usos.
- **Medidas**. Unidades originales y verificadas, largo, ancho y espesor en mm, superficie en m², volumen en m³, texto para mostrar y posibilidad de personalización. Calculá solo lo que permita la geometría confirmada. Para placas rectangulares admití búsqueda por ambos órdenes de los lados cuando corresponda. No apliques esa equivalencia a piezas con orientación relevante.
- **Comercialización**. Moneda, unidad de venta, modalidad, lista autorizada, precio publicable, estado de validación, vigencia, compra mínima, múltiplos, descuentos aplicables, IVA y estado de cotización. Preservá las modalidades y fórmulas existentes aunque la muestra solo tenga DIRECTO. No ejecutes expresiones arbitrarias.
- **Disponibilidad**. Estado, fecha de actualización, posibilidad de reserva, venta bajo pedido y plazo confirmado si existe. Admití DISPONIBLE, STOCK_BAJO, AGOTADO, BAJO_PEDIDO, CONSULTAR y DESCONTINUADO. Devolvé CONSULTAR ante datos ausentes, vencidos o fallos de la fuente. Aplicá umbrales configurados. Protegé las cantidades internas.
- **Decisión comercial**. Exponé indicadores como `puedeMostrarPrecio`, `puedeEstimar`, `puedeCotizar`, `requiereAsesor`, motivos estables y siguiente acción sugerida. Calculalos en un servicio común para búsqueda, detalle, comparación y cotización. Si un importe no puede publicarse, omitilo o devolvé null también en fórmulas, resultados, mensajes y campos derivados de la API nueva.

Creá una vía real de mantenimiento mediante el mecanismo administrativo existente o un importador local validado por ID. Entregá una plantilla editable y un ejemplo ficticio. Registrá procedencia, fecha y verificación de los campos sensibles. Separá sugerencias de datos aprobados. Permití generar borradores con hechos explícitos del catálogo y revisar en lote los faltantes. Nunca marques una inferencia como verificada.

## 4. Implementá las operaciones del chatbot

Usá estas rutas relativas como guía. Adaptalas a las convenciones reales y documentá las rutas finales. Reutilizá módulos existentes para evitar dos fuentes de verdad.

| Método y ruta | Comportamiento |
|---|---|
| GET /productos/buscar | Búsqueda global, filtros combinables, resultados breves, paginación y aclaraciones. |
| GET /productos/{id} | Detalle comercial autorizado y estado de verificación. |
| GET /productos/{id}/stock | Disponibilidad actual para la cantidad solicitada y sucursal si corresponde. |
| GET /productos/{id}/alternativas | Opciones comparables y complementos separados, con motivos verificables. |
| GET /categorias | Taxonomía uniforme y filtros disponibles. |
| POST /productos/comparar | Diferencias por ID, precio por unidad comparable y diferencia para la cantidad indicada. |
| POST /cotizaciones/calcular | Simulación sin guardar, reservar, cobrar ni crear pedidos. |
| POST /cotizaciones | Guardar borrador o cotización validada, con detalle y vigencia. |
| GET /cotizaciones/{id} | Recuperar únicamente una cotización autorizada. |
| GET /politicas-comerciales | Información comercial vigente y aprobada para clientes. |
| POST /leads | Registrar oportunidad y derivación al equipo comercial sin duplicados. |

Separá rutas estáticas como `buscar` de las dinámicas por ID. Aplicá la autenticación y permisos del proyecto, límites de página y cantidad, validación de entradas, aislamiento de datos y errores consistentes. No expongas costos, márgenes, listas privadas, credenciales, teléfonos de otros clientes ni notas internas. Evitá registrar datos personales innecesarios. Documentá los estados de negocio y los errores técnicos por separado.

### Búsqueda, comparación y contexto

- Buscá y filtrá antes de paginar. Usá orden estable con desempate por ID. Evitá cargar el catálogo entero en cada mensaje o llamar una vez por producto. Elegí la solución local más sencilla que cubra el catálogo y documentá cómo se actualiza el índice si lo hay.
- Normalizá tildes, mayúsculas, espacios, variantes de dimensiones y errores frecuentes sin perder signos significativos. Admití «feno», «fenólico», «euca», «film negro», «riv 1», «RIV1», «18mm», «18 mm» y «2,44 x 1,22». Priorizá coincidencias exactas, atributos y sinónimos antes de aproximaciones. La búsqueda aproximada no debe cambiar el espesor solicitado ni seleccionar por sí sola un SKU.
- Aceptá por separado consulta libre, filtros, cantidad, ID elegido y referencias previas de la conversación. Para «pasame precio x 50» reutilizá el ID confirmado en esa conversación o pedí seleccionar un producto. Evitá mezclar sesiones. Si la memoria reside en el bot, documentá cómo pasar el contexto sin acoplar la API al proveedor de WhatsApp.
- Distinguí cantidad, dimensiones y código. Si hay ambigüedad, devolvé opciones con ID, diferencias y una pregunta breve. Para «algo más barato que RIV1» compará precios vigentes y autorizados en condiciones equivalentes. Explicá diferencias de calidad. No garantices equivalencia técnica ni sustitución si faltan datos.
- Devolvé pocas opciones por mensaje y una forma de pedir más resultados. La respuesta debe permitir al bot redactar en español argentino sin enviar al modelo los 70 productos ni datos internos.

## 5. Aplicá reglas comerciales en el servidor

Definí y probá una tabla de decisión. Usá como mínimo estos tres resultados en la API nueva.

| Estado | Cuándo usarlo | Respuesta permitida |
|---|---|---|
| REQUIERE_REVISION | Precio sospechoso, ausente, vencido o privado, producto ambiguo, fórmula inválida o cantidad incompatible. | Motivos y próxima acción. Sin importe engañoso. |
| ESTIMACION | Precio de referencia autorizado y cálculo posible, con condiciones pendientes como IVA o disponibilidad, siempre que la política permita estimar. | Importe de referencia claramente identificado y condiciones pendientes. Total final nulo. |
| COTIZABLE | Producto inequívoco, precio vigente autorizado, unidad, cantidades, impuestos y condiciones de venta resueltos, con disponibilidad o venta bajo pedido permitida. | Desglose, total final, moneda, vigencia y condiciones confirmadas. |

- Usá las reglas comerciales verificadas del sistema. Si faltan, aplicá el estado conservador y documentá qué debe completar la empresa. Diferenciá `null`, `false` y cero. No asumas IVA del 21 %, descuentos, vigencias, flete gratis ni stock disponible. Tratá ARS 1 como alerta revisable en este catálogo sin transformar automáticamente todos los precios bajos en errores.
- Recibí IDs, cantidades y contexto autorizado. Resolvé en el servidor precios, listas, fórmulas, impuestos, descuentos y disponibilidad. Ignorá o rechazá importes, estados de verificación y permisos enviados por el bot. Validá decimales según unidad, mínimos, múltiplos, máximos, cantidades inválidas y líneas duplicadas. Evitá sumar monedas distintas.
- Usá aritmética monetaria decimal o unidades menores y las reglas de redondeo vigentes. Devolvé por línea cantidad, unidad, precio permitido, descuento, subtotal, impuestos y total cuando correspondan. Calculá correctamente IVA incluido, adicional, no aplicable y desconocido. No sumes IVA dos veces. Si una línea queda pendiente, no presentes el subtotal de las demás como total completo.
- Para cobertura de placas rectangulares verificadas calculá el mínimo teórico redondeando hacia arriba. Mostrá superficie por placa, cantidad, superficie cubierta y aclaración sobre cortes y distribución. Aplicá desperdicio únicamente si se solicita o existe una regla explícita, mostrándolo por separado.
- Al guardar, recalculá y revalidá contra la fuente vigente. Si cambió el precio, la disponibilidad o una condición material desde la simulación, devolvé el cambio y requerí reconfirmación. Guardá una instantánea de los importes y reglas aplicadas, fecha, estado, moneda y vigencia. Un borrador nunca equivale a un pedido o reserva.
- Hacé idempotentes las escrituras de presupuestos y leads ante reintentos y concurrencia. Usá clave de idempotencia con alcance por empresa y operación, y control atómico según la base disponible. Devolvé el mismo resultado ante reintentos idénticos y un conflicto si se reutiliza la clave con otro contenido.

## 6. Políticas comerciales y derivación

Integrá una fuente editable y validada de horarios, sucursales, direcciones, zonas de cobertura, envíos, formas de pago, facturación, ventas mayoristas, mínimos, descuentos, cortes, plazos, cambios, devoluciones y preguntas frecuentes. Si una política falta, respondé que requiere consulta. No publiques textos de ejemplo como condiciones reales.

El lead debe admitir captura progresiva de nombre, contacto, localidad, tipo de obra, productos por ID, cantidades, fecha requerida, cotización asociada, motivo de derivación y resumen breve. Reutilizá el CRM si ya existe. Si no existe, implementá persistencia local según el proyecto y una forma autorizada de consultar los pendientes. Diferenciá «registrado para seguimiento» de «vendedor notificado». No envíes mensajes reales ni actives campañas.

## 7. Probá antes de dar por terminado el trabajo

Agregá pruebas unitarias, de integración y de contrato con el framework existente. Usá datos sintéticos o anonimizados. Estas son las comprobaciones mínimas.

| Caso | Resultado esperado |
|---|---|
| API anterior con la función nueva desactivada y activada | Mismos contratos, cálculos, filtros, paginado, permisos y errores que en la línea base. No regeneres resultados esperados para ocultar diferencias. |
| Instalación anterior sin campos nuevos | Inicia y responde sin exigir la migración. Los datos desconocidos no se inventan. |
| 70 registros de prueba, páginas de 20, coincidencia solo en la cuarta | El buscador encuentra el producto. Recorrer las páginas devuelve los 70 IDs sin pérdidas ni duplicados. |
| «tenés feno negro de 18», «film negro 18mm», «riv 1» | Recupera variantes válidas incluso con categorías distintas. Distingue RIV1 de RIV2 y 18 mm de 12 mm. |
| «1005» con dos productos | Devuelve ambas opciones y solicita elección. El ID elegido permite continuar sin confusión. |
| Precio sospechoso de ARS 1 por 100 unidades | Sin presupuesto de ARS 100. La API anterior conserva su contrato. |
| IVA pendiente y stock ausente | No confirma disponibilidad ni total final. Solo muestra referencia cuando está autorizada. |
| Fixture autorizado de RIV2 a ARS 54.900 y RIV1 a ARS 55.900 por 30 unidades | Importes base de ARS 1.647.000 y ARS 1.677.000, con diferencia de ARS 30.000 antes de ajustes. |
| Placa verificada de 2440 × 1220 × 18 mm | 2,9768 m² y 0,0535824 m³. Para cubrir 100 m², mínimo teórico de 34 placas sin desperdicio. Con unidades desconocidas, bloquear el cálculo. |
| IVA incluido, adicional, no aplicable, descuentos y pedido mixto con una línea pendiente | Sin doble imposición ni total final incompleto. Verificar redondeos. |
| «x 50» sin contexto y con selección confirmada | Pide aclaración en el primer caso y usa el ID correcto en el segundo. Nunca hereda el contexto de otro cliente. |
| Stock vencido, agotado, insuficiente o servicio caído | Estados diferenciados, sin promesa de entrega ni reserva automática. |
| Cambio de precio entre simulación y guardado | Solicita reconfirmación. No guarda silenciosamente un importe diferente. |
| Reintentos simultáneos, clave reutilizada con otro cuerpo y acceso de otro cliente | Una sola escritura válida, conflicto ante cuerpo distinto y acceso ajeno denegado. |

Ejecutá los controles de formato, lint, tipos, pruebas y compilación disponibles. Revisá el diff final. Compará con la línea base. Corregí las regresiones que introdujiste y repetí las pruebas. Documentá cualquier comprobación imposible de ejecutar y el motivo. No declares probado un flujo real si solo se validó con dobles.

## 8. Prepará la entrega y la reversión

1. Entregá código funcional, pruebas, auditoría, importador o mecanismo de edición, plantilla de datos y documentación de la API nueva. Si existe OpenAPI, actualizalo. Incluí ejemplos ejecutables con credenciales ficticias para buscar, desambiguar, comparar, calcular, guardar y derivar.
2. Documentá una conversación completa de WhatsApp con sus solicitudes y respuestas JSON, desde «¿tenés fenólico negro de 18?» hasta «pasame por 30». Mostrá tanto el camino cotizable como el caso de IVA pendiente. Incluí las reglas que debe respetar el bot al usar los indicadores de la API.
3. Si hacen falta migraciones, preparalas de forma aditiva, idempotente y por etapas. Usá simulación por defecto, validación previa, registro de cambios y reversión acotada. Probá dos ejecuciones y la reversión sobre una copia local. No impongas unicidad de código mientras existan conflictos ni reasignes códigos automáticamente.
4. Explicá cómo activar primero en pruebas, revisar errores y latencia, habilitar gradualmente para el chatbot y volver al comportamiento anterior desactivando la función. Conservá los presupuestos y leads ya generados. Separá la desactivación del borrado de datos.
5. Cerrá con un resumen en español que liste archivos modificados, rutas finales, comandos exactos, pruebas ejecutadas y resultados, cobertura del catálogo, datos que requieren validación comercial, riesgos residuales y pasos de activación y reversión. Diferenciá lo implementado, lo probado localmente y lo pendiente de integrar.

Si una decisión comercial no se puede deducir del repositorio, dejala configurable y pendiente de verificación. Continuá con todo lo demás. Si solo encontrás el cliente de la API y falta el backend, identificá la dependencia concreta, completá los contratos y pruebas que sí sean posibles y explicá qué repositorio falta. No simules una implementación productiva que no pudiste realizar.
