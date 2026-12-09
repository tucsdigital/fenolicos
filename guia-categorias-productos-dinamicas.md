# Guía de cambios: Categorías dinámicas en **/productos**

Este documento resume los cambios realizados para que **categorías y subcategorías** de productos sean **100% dinámicas** (derivadas de Firestore) en:
- Listado y filtros: `/productos`
- Edición: `/productos/{id}`
- Creación/carga: alta manual y cargas masivas en `/productos`

El objetivo es eliminar dependencias a valores hardcodeados (ej: “Maderas”, “Obras”, “Ferretería”) y permitir que el sistema funcione con cualquier conjunto de categorías existentes en tu Firestore.

---

## Colecciones y campos relevantes

### Colecciones
- `productos`: catálogo general.
- `productos_obras`: catálogo de obras (si existe en tu proyecto).

### Campos (normalización)
- Categoría: `categoria` (string).
- Subcategoría: puede venir como:
  - `subcategoria` (minúscula) o
  - `subCategoria` (C mayúscula)

Para UI y filtros se usa una lectura unificada con `getSubcategoria(p)` (soporta ambos campos).

---

## Cambios en `/productos` (listado + filtros)

Archivo principal:
- [page.jsx](file:///c:/Users/Lauti/Documents/GitHub/nativa/app/%5Blang%5D/(dashboard)/productos/page.jsx)

### 1) Categorías del filtro: dinámicas (sin lista fija)
- El `<select>` “Todas las categorías” se construye con las **categorías únicas** presentes en los productos cargados desde Firestore.
- No hay arrays hardcodeados con nombres de categorías.

### 2) Subcategoría aparece solo si la categoría tiene subcategorías
- Al seleccionar una categoría, se calcula `subcategoriasDisponiblesFiltro`:
  - Filtra productos por `categoria`
  - Extrae subcategorías con `getSubcategoria(p)`
  - Si hay valores, se muestra el `<select>` de subcategoría.
- Si la categoría elegida **no** tiene subcategorías, el filtro de subcategoría **no aparece**.
- Al cambiar de categoría, se resetea `filtroSubCategoria` para evitar estados “pegados”.

### 3) Filtrado por subcategoría unificado
- El filtro compara contra `p.subcategoria ?? p.subCategoria` (o vía `getSubcategoria` en algunos lugares).
- Ya no existe lógica especial por “Obras” para subcategorías.

### 4) Link de “Editar” robusto con hint de colección
- El link de edición agrega `?col=...` usando un campo interno `__collection` que se setea al cargar:
  - `productos` → `__collection: "productos"`
  - `productos_obras` → `__collection: "productos_obras"`

Esto reduce ambigüedad si llegaran a existir IDs coincidentes entre colecciones.

---

## Cambios en creación (alta manual) dentro de `/productos`

Archivo:
- [page.jsx](file:///c:/Users/Lauti/Documents/GitHub/nativa/app/%5Blang%5D/(dashboard)/productos/page.jsx) (componente `FormularioProducto`)

### 1) Categoría dinámica (UI)
- El campo “Categoría del Producto” permite **escribir** o seleccionar desde sugerencias (datalist).
- Las sugerencias provienen de las categorías existentes en Firestore (no hay lista fija).

### 2) Tipo de producto oculto / forzado a Catálogo
- Al crear un producto nuevo, se fuerza a que sea de **Catálogo** (colección `productos`).
- No se muestra ninguna opción para elegir otra cosa.

### 3) Carga dinámica de valores por categoría
En creación, los valores de ayuda (subcategorías, tipos de material, unidades, proveedores) se derivan de Firestore filtrando por la categoría escrita/seleccionada.

---

## Cambios en `/productos/{id}` (edición)

Archivo:
- [page.jsx](file:///c:/Users/Lauti/Documents/GitHub/nativa/app/%5Blang%5D/(dashboard)/productos/%5Bid%5D/page.jsx)

### 1) Búsqueda del producto en más de una colección
- La página intenta cargar el producto desde:
  - `productos`
  - `productos_obras`
- Si en el querystring viene `?col=productos_obras` (o `productos`), esa colección se intenta primero.

### 2) Guardado en la colección real
- El update se hace contra la colección donde el producto fue encontrado (`productoCollection`).

### 3) Subcategoría consistente al guardar
- Al guardar:
  - Si el producto está en `productos_obras`, se escribe en `subCategoria` y se limpia `subcategoria`.
  - Si el producto está en `productos`, se escribe en `subcategoria` y se limpia `subCategoria`.

### 4) Cero dependencias a nombres hardcodeados de categorías
- Se eliminó lógica del estilo `categoria === "Maderas" | "Ferretería" | "Obras"` para decidir qué se puede editar o qué UI mostrar.

---

## Cambios en import/export (relacionados a categorías)

Archivo:
- [page.jsx](file:///c:/Users/Lauti/Documents/GitHub/nativa/app/%5Blang%5D/(dashboard)/productos/page.jsx)

### 1) Importación (catálogo general)
- Se eliminó el default silencioso `categoria = "Maderas"`: si un item importado no trae `categoria`, se marca como inválido.
- En la importación “plantilla” (antes llamada ferretería), se eliminó la restricción de “solo categoría X”; ahora acepta cualquier categoría (manteniendo validaciones de campos requeridos para esa plantilla).

### 2) Exportación
- “Exportar Productos” exporta solo los documentos de la colección `productos` (catálogo general).
- “Exportar Categoría” exporta **la categoría seleccionada** en el filtro (`cat`). Si no hay categoría seleccionada, muestra un mensaje para que el usuario la seleccione.

---

## Checklist rápido para migrar estos cambios a una réplica

Copiar/replicar cambios en estos archivos:
- [productos/page.jsx](file:///c:/Users/Lauti/Documents/GitHub/nativa/app/%5Blang%5D/(dashboard)/productos/page.jsx)
- [productos/[id]/page.jsx](file:///c:/Users/Lauti/Documents/GitHub/nativa/app/%5Blang%5D/(dashboard)/productos/%5Bid%5D/page.jsx)

Verificar en la réplica:
- Existe `getSubcategoria` en [producto-utils.js](file:///c:/Users/Lauti/Documents/GitHub/nativa/lib/producto-utils.js) o replicar una función equivalente.
- Firestore contiene `categoria` en los documentos de productos.
- `subcategoria`/`subCategoria` pueden convivir; la UI ya soporta ambos en lectura.
- Si usás `productos_obras` en tu réplica, confirmar que existe y que la ruta de edición lo contempla.

