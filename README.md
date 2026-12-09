# Nativa - Sistema de Gestión Integral

Bienvenido al sistema de gestión empresarial (ERP) de **Tucs Digital** moderno y completo desarrollado con **Next.js 14**, **Firebase** y **Tailwind CSS**. Este sistema está diseñado para administrar ventas, presupuestos, stock, clientes, proveedores y gastos de manera eficiente, con una interfaz de usuario intuitiva y profesional.

## 🚀 Características Principales

*   **Gestión de Ventas y Presupuestos**: Creación, edición y conversión de presupuestos a ventas. Generación de PDFs para impresión (cliente y empleado).
*   **Control de Stock e Inventario**: Seguimiento en tiempo real del inventario, registro automático de movimientos de stock al realizar ventas, y alertas de stock bajo.
*   **Gestión de Clientes y Proveedores**: Base de datos completa con historial de transacciones.
*   **Finanzas y Gastos**: Registro y categorización de gastos operativos.
*   **Auditoría y Seguridad**: Logs de acciones importantes y sistema de autenticación robusto.
*   **Reportes y Exportación**: Exportación de datos a CSV (ventas, stock, movimientos) con filtros avanzados.
*   **Interfaz Moderna**: Diseño responsivo con modo oscuro/claro, basado en componentes UI reutilizables.
*   **Extensibilidad**: Arquitectura modular preparada para integraciones con APIs externas (ej. Facturación Electrónica ARCA).

---

## 🛠️ Stack Tecnológico

*   **Frontend**: [Next.js 14](https://nextjs.org/) (App Router), [React](https://react.dev/).
*   **Estilos**: [Tailwind CSS](https://tailwindcss.com/), [Radix UI](https://www.radix-ui.com/) (primitivos accesibles).
*   **Base de Datos y Auth**: [Firebase](https://firebase.google.com/) (Firestore, Authentication).
*   **Librerías Clave**:
    *   `react-hook-form` + `zod`: Manejo de formularios y validación.
    *   `@tanstack/react-table`: Tablas de datos avanzadas.
    *   `recharts` / `apexcharts`: Visualización de datos y gráficos.
    *   `lucide-react` / `@iconify/react`: Iconografía.
    *   `jspdf` / `html2canvas`: Generación de PDFs.

---

## ⚙️ Requisitos Previos

Antes de comenzar, asegúrate de tener instalado:

*   [Node.js](https://nodejs.org/) (versión 18 o superior recomendada).
*   [NPM](https://www.npmjs.com/) (gestor de paquetes).
*   Una cuenta de [Google Firebase](https://firebase.google.com/) activa.

---

## 📦 Instalación y Despliegue Local

Sigue estos pasos para levantar el proyecto en tu entorno local:

1.  **Preparar el entorno**:
    Descomprime el archivo `.zip` del proyecto y abre una terminal en la carpeta raíz (`nativa`).

2.  **Instalar dependencias**:
    ```bash
    npm install
    # o si prefieres yarn
    yarn install
    ```

3.  **Configurar Variables de Entorno**:
    Crea un archivo `.env.local` en la raíz del proyecto y configura las siguientes variables (obtenidas de tu consola de Firebase):

    ```env
    # Firebase Client SDK (Requerido para el frontend)
    NEXT_PUBLIC_FIREBASE_API_KEY=tu_api_key
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=tu_project_id.firebaseapp.com
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=tu_project_id
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=tu_project_id.appspot.com
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=tu_sender_id
    NEXT_PUBLIC_FIREBASE_APP_ID=tu_app_id
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=tu_measurement_id

    # Firebase Admin SDK (Opcional, para funciones de servidor avanzadas)
    FIREBASE_PROJECT_ID=tu_project_id
    FIREBASE_CLIENT_EMAIL=tu_client_email
    FIREBASE_PRIVATE_KEY="tu_private_key"
    
    # Integraciones Opcionales (Ejemplo)
    # ARCA_API_URL=https://wswhomo.afip.gov.ar/...
    # ARCA_API_KEY=tu_api_key
    ```

4.  **Ejecutar el servidor de desarrollo**:
    ```bash
    npm run dev
    ```
    Abre [http://localhost:3000](http://localhost:3000) en tu navegador.

---

## 🏗️ Estructura del Proyecto

El proyecto sigue la arquitectura de **Next.js App Router**:

*   `/app`: Rutas de la aplicación (páginas, layouts, API routes).
    *   `[lang]/(dashboard)`: Layout principal del panel de control (sidebar, header). Contiene las secciones principales (`ventas`, `stock-compras`, `gastos`, etc.).
    *   `auth`: Rutas de autenticación (login, recuperación de contraseña).
    *   `api`: Endpoints de backend (Next.js API Routes) - **Ideal para integraciones server-side**.
*   `/components`: Componentes reutilizables de React.
    *   `ui`: Componentes base (botones, inputs, tarjetas) estilizados con Tailwind.
    *   `partials`: Componentes estructurales (Header, Sidebar, Footer).
    *   `ventas`, `gastos`, etc.: Componentes específicos de cada módulo de negocio.
*   `/lib`: Lógica de negocio, utilidades y configuración.
    *   `firebase.js`: Inicialización de Firebase Client.
    *   `firebase-admin.js`: Inicialización de Firebase Admin.
    *   `ventas-stock.js`: Lógica crítica para el cálculo de movimientos de stock.
    *   `pricing.js`: Lógica centralizada de cálculo de precios y descuentos.
*   `/hooks`: Custom Hooks de React (ej. `useAuth`, `useStockNotifications`).
*   `/provider`: Context Providers (Autenticación, Tema, Configuración).

---

## 🔥 Base de Datos (Firebase Firestore)

El sistema utiliza las siguientes colecciones principales en Firestore. Asegúrate de crearlas o permitir que el sistema las cree dinámicamente:

1.  **`productos`**: Catálogo de artículos.
    *   Campos clave: `nombre`, `stock`, `precioVenta`, `categoria`, `min` (stock mínimo).
2.  **`ventas`**: Registro de ventas realizadas.
    *   Campos clave: `items` (array de productos), `total`, `clienteId`, `fecha`, `estadoPago`.
3.  **`presupuestos`**: Cotizaciones que pueden convertirse en ventas.
    *   Estructura similar a `ventas`.
4.  **`movimientos`**: Historial de cambios de stock.
    *   Registra entradas/salidas automáticas por ventas o ajustes manuales.
5.  **`clientes`**: Información de contacto y facturación de clientes.
6.  **`proveedores`**: Datos de proveedores.
7.  **`gastos`**: Registro de egresos financieros.
8.  **`configuracion`**: Configuración general del sistema (si aplica).

### Lógica de Stock
El archivo `lib/ventas-stock.js` maneja la integridad del inventario. Cuando se confirma una venta:
1.  Se calculan los "deltas" (diferencia) de cantidad para cada producto.
2.  Se actualiza atómicamente el documento del producto en `productos`.
3.  Se crea un registro en la colección `movimientos` para auditoría.

---

## 💻 Guía para el Desarrollador: Cómo extender el sistema

### 1. Crear una Nueva Sección (Ej: Reportes)
1.  Crea la ruta: `app/[lang]/(dashboard)/reportes/page.jsx`.
2.  Implementa la página usando componentes de `components/ui`.
3.  Registra la ruta en el menú lateral (`config/menus.js` o `components/partials/sidebar`).

### 2. Integrar un Nuevo Módulo (Ej: Facturación con ARCA/AFIP)
Para integrar servicios externos que requieren secretos o certificados (como ARCA), usa **API Routes** de Next.js para mantener la seguridad en el servidor.

**Pasos recomendados:**

1.  **Backend (API Route)**:
    Crea `app/api/facturacion/emitir/route.js`. Aquí usarás `firebase-admin` para leer la venta y una librería como `afip-nodejs` (o llamadas HTTP directas) para comunicarte con ARCA.
    ```javascript
    // Ejemplo simplificado en route.js
    import { NextResponse } from "next/server";
    import { getAdminAuth } from "@/lib/firebase-admin";

    export async function POST(request) {
      // 1. Verificar autenticación
      // 2. Recibir ID de venta
      // 3. Consultar venta en Firestore
      // 4. Enviar datos a ARCA (AFIP)
      // 5. Guardar CAE devuelto en la venta en Firestore
      return NextResponse.json({ cae: "1234567890" });
    }
    ```

2.  **Frontend (Botón de Acción)**:
    En `app/[lang]/(dashboard)/ventas/[id]/page.jsx`, agrega un botón "Emitir Factura" que llame a tu API Route.
    ```jsx
    const emitirFactura = async () => {
      const res = await fetch('/api/facturacion/emitir', { 
        method: 'POST', 
        body: JSON.stringify({ ventaId: id }) 
      });
      // Manejar respuesta
    };
    ```

3.  **Gestión de Certificados**:
    Guarda los certificados (.crt y .key) de forma segura (variables de entorno o Secret Manager), nunca en el repositorio público.

### Gestión de Estado
*   Se utiliza principalmente el estado local de React (`useState`, `useReducer`) para UI.
*   Para datos globales (usuario, configuración), se usa React Context (`provider/`).
*   Para datos de servidor/Firebase, se recomienda usar hooks o llamadas directas en `useEffect` (o React Query si se implementa a futuro).

### Exportación de Datos
El sistema incluye utilidades para exportar a CSV. Puedes reutilizar la función `exportCSV` ubicada en páginas como `ventas/page.jsx` o `stock-compras/page.jsx`. Asegúrate de formatear los datos (fechas, montos) antes de pasarlos a la función de exportación.

---

## 🚀 Despliegue en Producción

La forma más recomendada de desplegar esta aplicación es **Vercel**, creada por los mismos autores de Next.js.

1.  Sube tu código a GitHub/GitLab/Bitbucket.
2.  Importa el proyecto en Vercel.
3.  Configura las **Variables de Entorno** en el panel de Vercel (copia los valores de tu `.env.local`).
4.  Despliega. Vercel detectará automáticamente la configuración de Next.js.

Alternativamente, puedes hacer el build manual:
```bash
npm run build
npm start
```

---

## 📄 Licencia

Este proyecto es propiedad privada de **Tucs Digital**.