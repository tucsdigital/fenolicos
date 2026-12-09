"use client";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
// Nota: columnsPresupuestos y columnsVentas no se usan en este componente
// import {
//   columnsPresupuestos,
//   columnsVentas,
// } from "../(invoice)/invoice-list/invoice-list-table/components/columns-enhanced";
// Nota: DataTableEnhanced no se usa en este componente
// import { DataTableEnhanced } from "@/components/ui/data-table-enhanced";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { Loader2, CheckCircle, AlertCircle, Trash2, X, AlertTriangle, Info } from "lucide-react";
import { db } from "@/lib/firebase";
import {
  collection,
  getDocs,
  addDoc,
  doc,
  updateDoc,
  increment,
  serverTimestamp,
  query,
  where,
  limit,
  orderBy,
  startAfter,
  onSnapshot,
} from "firebase/firestore";
// Nota: useRouter y useParams no se usan en este componente
// import { useRouter, useParams } from "next/navigation";
import { Icon } from "@iconify/react";
import { useAuth } from "@/provider/auth.provider";
import { getPrecioVenta } from "@/lib/producto-utils";
import { computeTotals, computeDocumentTotals } from "@/lib/pricing";
import EditorProductosTabla from "@/components/shared/EditorProductosTabla";

function FormularioVentaPresupuesto({ tipo, onClose, onSubmit }) {
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState(null);
  const [submitMessage, setSubmitMessage] = useState("");

  const normUnidad = (u) => (u || "").toString().trim().toUpperCase();
  const DEBUG_PRECIOS = process.env.NODE_ENV !== "production";

  // Esquema Yup para presupuesto
  const schemaPresupuesto = yup.object().shape({
    fecha: yup.string().required("La fecha es obligatoria"),
    cliente: yup.object().shape({
      nombre: yup.string().required("Obligatorio"),
      email: yup.string().email("Email inválido").notRequired(),
      telefono: yup.string().required("Obligatorio"),
      direccion: yup.string().required("Obligatorio"),
      cuit: yup.string().notRequired(),
    }),
    items: yup
      .array()
      .of(
        yup.object().shape({
          descripcion: yup.string().required("Obligatorio"),
          cantidad: yup.number().min(1, "Mínimo 1").required("Obligatorio"),
          precio: yup
            .number()
            .min(0, "No puede ser negativo")
            .required("Obligatorio"),
          unidad: yup.string().required("Obligatorio"),
          moneda: yup.string().required("Obligatorio"),
          descuento: yup.number().min(0).max(100),
        })
      )
      .min(1, "Agrega al menos un ítem"),
    tipoEnvio: yup.string().required("Selecciona el tipo de envío"),
    costoEnvio: yup
      .number()
      .transform((value, originalValue) =>
        originalValue === "" || originalValue === undefined ? undefined : value
      )
      .nullable()
      .when("tipoEnvio", {
        is: (val) => val && val !== "retiro_local",
        then: (s) => s.required("La cotización del envío es obligatoria"),
        otherwise: (s) => s.notRequired(),
      }),
  });

  // Esquema Yup para venta
  const schemaVenta = yup.object().shape({
    fecha: yup.string().required("La fecha es obligatoria"),
    clienteId: yup.string().required("Debe seleccionar un cliente"),
    cliente: yup.object().shape({
      nombre: yup.string().required("Obligatorio"),
      email: yup.string().email("Email inválido").notRequired(),
      telefono: yup.string().required("Obligatorio"),
      direccion: yup.string().required("Obligatorio"),
      cuit: yup.string().notRequired(),
    }),
    items: yup
      .array()
      .of(
        yup.object().shape({
          descripcion: yup.string().required("Obligatorio"),
          cantidad: yup.number().min(1, "Mínimo 1").required("Obligatorio"),
          precio: yup
            .number()
            .min(0, "No puede ser negativo")
            .required("Obligatorio"),
          unidad: yup.string().required("Obligatorio"),
          moneda: yup.string().required("Obligatorio"),
          descuento: yup.number().min(0).max(100),
        })
      )
      .min(1, "Agrega al menos un ítem"),
    formaPago: yup.string().required("Selecciona la forma de pago"),
    pagoParcial: yup.boolean(),
    pagoPendiente: yup.boolean(),
    montoAbonado: yup
      .number()
      .transform((value, originalValue) =>
        originalValue === "" ? undefined : value
      )
      .when(["pagoParcial", "pagoPendiente"], {
        is: (pagoParcial, pagoPendiente) => Boolean(pagoParcial) && !Boolean(pagoPendiente),
        then: (s) =>
          s
            .typeError("Debe ingresar un monto")
            .min(1, "Debe ingresar un monto")
            .required("Obligatorio"),
        otherwise: (s) => s.notRequired().nullable(true),
      }),
    tipoEnvio: yup.string().required("Selecciona el tipo de envío"),
    usarDireccionCliente: yup.boolean().default(true),
    fechaEntrega: yup.string().when("tipoEnvio", {
      is: (val) => val && val !== "retiro_local",
      then: (s) => s.required("La fecha de entrega es obligatoria"),
      otherwise: (s) => s.notRequired(),
    }),
    rangoHorario: yup.string().when("tipoEnvio", {
      is: (val) => val && val !== "retiro_local",
      then: (s) => s.notRequired().nullable(true),
      otherwise: (s) => s.notRequired().nullable(true),
    }),
    costoEnvio: yup
      .number()
      .transform((value, originalValue) =>
        originalValue === "" || originalValue === undefined ? undefined : value
      )
      .nullable()
      .notRequired(),
    observaciones: yup.string().notRequired(),
    direccionEnvio: yup.string().when(["tipoEnvio", "usarDireccionCliente"], {
      is: (tipoEnvio, usarDireccionCliente) =>
        tipoEnvio && tipoEnvio !== "retiro_local" && !usarDireccionCliente,
      then: (s) => s.required("La dirección de envío es obligatoria"),
      otherwise: (s) => s.notRequired(),
    }),
    localidadEnvio: yup.string().when(["tipoEnvio", "usarDireccionCliente"], {
      is: (tipoEnvio, usarDireccionCliente) =>
        tipoEnvio && tipoEnvio !== "retiro_local" && !usarDireccionCliente,
      then: (s) => s.required("La localidad es obligatoria"),
      otherwise: (s) => s.notRequired(),
    }),
  });

  const schema = tipo === "presupuesto" ? schemaPresupuesto : schemaVenta;

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
    watch,
  } = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      fecha: new Date().toISOString().split("T")[0],
      clienteId: "",
      cliente: { nombre: "", email: "", telefono: "", direccion: "", cuit: "" },
      items: [],
      usarDireccionCliente: true,
    },
  });

  const items = watch("items");
  const tipoEnvio = watch("tipoEnvio");
  const costoEnvio = watch("costoEnvio");
  const pagoParcial = watch("pagoParcial");
  const pagoPendiente = watch("pagoPendiente");
  const [clienteId, setClienteId] = useState("");
  const [clientesState, setClientesState] = useState([]);
  const [clientesLoading, setClientesLoading] = useState(true);
  const clienteSeleccionado = clientesState.find((c) => c.id === clienteId);
  const [openNuevoCliente, setOpenNuevoCliente] = useState(false);
  const [nuevoCliente, setNuevoCliente] = useState({
    nombre: "",
    cuit: "",
    direccion: "",
    telefono: "",
    email: "",
    localidad: "",
    esClienteViejo: false,
  });

  const [productosSeleccionados, setProductosSeleccionados] = useState([]);
  const [productosState, setProductosState] = useState([]);
  const [productosPorCategoria, setProductosPorCategoria] = useState({});
  const [categoriasState, setCategoriasState] = useState([]);
  const [descuentoExtraTipo, setDescuentoExtraTipo] = useState("none"); // "none" | "porcentaje" | "monto"
  const [descuentoExtraValor, setDescuentoExtraValor] = useState("");
  const [ivaTipo, setIvaTipo] = useState("none"); // "none" | "porcentaje"
  const [ivaPorcentaje, setIvaPorcentaje] = useState("21");
  const [productosLoading, setProductosLoading] = useState(true);
  // Búsqueda en memoria: no usamos búsqueda remota ni carga global aparte

  // Helpers de precio para catálogo unificado (M2 vs Unidad)
  const parseNumberLoose = (value) => {
    if (value === null || value === undefined) return 0;
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    const raw = String(value).trim();
    if (!raw) return 0;
    let s = raw.replace(/\s+/g, "").replace(/[^\d,.-]/g, "");
    if (!s) return 0;
    const hasComma = s.includes(",");
    const hasDot = s.includes(".");
    if (hasComma && hasDot) {
      const lastComma = s.lastIndexOf(",");
      const lastDot = s.lastIndexOf(".");
      if (lastComma > lastDot) {
        s = s.replace(/\./g, "").replace(",", ".");
      } else {
        s = s.replace(/,/g, "");
      }
    } else if (hasComma) {
      s = s.replace(",", ".");
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  };

  // Convierte medidas a metros intentando respetar el Excel/CSV:
  // - Si el valor es >=1000 => mm
  // - Si el valor es <100 => cm (incluye decimales tipo 64,2)
  // - Si está entre 100..999, se decide por contexto: si el otro lado es >=1000 => mm, sino cm
  const toMeters = (v, otherSide) => {
    const n = parseNumberLoose(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    const other = parseNumberLoose(otherSide);

    if (n >= 1000) return n / 1000; // mm
    if (n < 100) return n / 100; // cm

    // 100..999: contexto
    if (other >= 1000) return n / 1000; // mm
    return n / 100; // cm
  };

  const totalM2AltoLargo = (p) => {
    const altoM = toMeters(p?.alto, p?.largo);
    const largoM = toMeters(p?.largo, p?.alto);
    const cant = Number(p?.cantidad) || 1;
    if (!altoM || !largoM) return 0;
    const area = altoM * largoM * cant;
    return Number.isFinite(area) && area > 0 ? area : 0;
  };

  const totalM3AltoAnchoLargo = (p) => {
    const altoM = toMeters(p?.alto, p?.largo);
    const anchoM = toMeters(p?.ancho, p?.largo);
    const largoM = toMeters(p?.largo, p?.alto);
    if (!altoM || !anchoM || !largoM) return 0;
    const vol = altoM * anchoM * largoM;
    return Number.isFinite(vol) && vol > 0 ? vol : 0;
  };

  const areaM2Producto = (p) => {
    const l = toMeters(p?.largo, p?.ancho);
    const a = toMeters(p?.ancho, p?.largo);
    if (!l || !a) return null;
    const area = l * a;
    return Number.isFinite(area) && area > 0 ? area : null;
  };

  const getPrecioUnitarioProducto = (p) => {
    const unidad = normUnidad(p?.unidadMedida || p?.unidad || "");
    const base = getPrecioVenta(p); // precioVenta | valorVenta | precioCalculado (parseado)
    if (DEBUG_PRECIOS && unidad === "M2" && !base) {
      // Log puntual para diagnosticar "todo en cero"
      // eslint-disable-next-line no-console
      console.warn("[DEBUG_PRECIOS] base=0 para M2", {
        id: p?.id,
        nombre: p?.nombre,
        unidadMedida: p?.unidadMedida,
        precioVenta: p?.precioVenta,
        valorVenta: p?.valorVenta,
        precioCalculado: p?.precioCalculado,
        precioUnidad: p?.precioUnidad,
        precioUnidadVenta: p?.precioUnidadVenta,
        precioUnidadHerraje: p?.precioUnidadHerraje,
        precioUnidadQuimico: p?.precioUnidadQuimico,
        precioUnidadHerramienta: p?.precioUnidadHerramienta,
      });
    }
    if (!base) return 0;
    // Precio SIEMPRE unitario. La unidad "M2" se usa solo para mostrar/calc de m² necesarios.
    return base;
  };

  // Suscripción en tiempo real a todos los productos (idéntico a productos/page.jsx)
  useEffect(() => {
    setProductosLoading(true);
    const qRef = query(collection(db, "productos"), orderBy("nombre"));
    const unsubscribe = onSnapshot(
      qRef,
      (snap) => {
      const productos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setProductosState(productos);
      const agrupados = {};
      productos.forEach((p) => {
        if (!agrupados[p.categoria]) agrupados[p.categoria] = [];
        agrupados[p.categoria].push(p);
      });
      setProductosPorCategoria(agrupados);
      setCategoriasState(Object.keys(agrupados));
      setProductosLoading(false);
      },
      () => setProductosLoading(false)
    );
    return () => unsubscribe();
  }, []);

  // Estados de filtros y categoría (deben declararse antes de efectos que los usan)
  const [categoriaId, setCategoriaId] = useState("");
  const [busquedaProducto, setBusquedaProducto] = useState("");
  const [filtroTipoMadera, setFiltroTipoMadera] = useState("");
  const [filtroSubCategoria, setFiltroSubCategoria] = useState("");

  // Búsqueda local con debounce + deferred (sin endpoint)
  const [busquedaDebounced, setBusquedaDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setBusquedaDebounced(busquedaProducto), 100);
    return () => clearTimeout(id);
  }, [busquedaProducto]);
  const busquedaDefer = React.useDeferredValue(busquedaDebounced);

  // Sin carga global extra: la suscripción ya provee todo el catálogo

  // Sin búsqueda remota: todo se filtra en memoria

  

  // Sin cache por categoría: se deriva desde la suscripción global

  

  // Estados para paginación
  const [paginaActual, setPaginaActual] = useState(1);
  const [productosPorPagina] = useState(12); // Mostrar 12 productos por página
  // Mejora de fluidez al paginar
  const [isPending, startTransition] = React.useTransition();

  // Al escribir en el input ya se actualiza busquedaDebounced; no se requiere botón

  const handleAgregarProducto = useCallback((producto) => {
    // Intentar resolver el producto real desde distintas fuentes locales (estado inicial o agrupación por categoría)
    let real = productosState.find((p) => p.id === producto.id);
    if (!real && categoriaId && productosPorCategoria[categoriaId]) {
      real = (productosPorCategoria[categoriaId] || []).find((p) => p.id === producto.id);
    }
    // Si aún no se encontró, usar el objeto recibido (proviene del catálogo remoto)
    if (!real) {
      real = producto;
    }

    const unidadRaw =
      real.unidadMedida ||
      real.unidadVenta ||
      real.unidadVentaHerraje ||
      real.unidadVentaQuimico ||
      real.unidadVentaHerramienta ||
      real.unidad ||
      "";
    const unidadNorm = normUnidad(unidadRaw);
    const unidadDisplay =
      unidadNorm === "UNIDAD"
        ? "Unidad"
        : unidadNorm === "M2"
          ? "M2"
          : unidadRaw.toString().trim();
    if (!productosSeleccionados.some((p) => p.id === real.id)) {
      const precioCatalogo = getPrecioVenta(real);

      if (DEBUG_PRECIOS && normUnidad(unidadRaw) === "M2" && (!precioCatalogo || Number(precioCatalogo) === 0)) {
        // eslint-disable-next-line no-console
        console.warn("[DEBUG_PRECIOS] handleAgregarProducto M2 precio=0", {
          id: real?.id,
          nombre: real?.nombre,
          categoria: real?.categoria,
          unidadRaw,
          unidadMedida: real?.unidadMedida,
          ancho: real?.ancho,
          largo: real?.largo,
          alto: real?.alto,
          espesor: real?.espesor,
          precioVenta: real?.precioVenta,
          valorVenta: real?.valorVenta,
          precioCalculado: real?.precioCalculado,
          precioUnidad: real?.precioUnidad,
          precioUnidadVenta: real?.precioUnidadVenta,
          base: getPrecioVenta(real),
        });
      }

      const precioBaseMadera =
        real.categoria === "Maderas"
          ? Number(real.precioPorPie) || Number(precioCatalogo) || 0
          : 0;
      const altoInicial =
        unidadNorm === "M2"
          ? Number(real.ancho) || Number(real.alto) || 0
          : Number(real.alto) || Number(real.espesor) || 0;
      const anchoInicial = Number(real.ancho) || 0;
      const largoInicial = Number(real.largo) || 0;

      let precio = Number(producto?.precio);
      if (!Number.isFinite(precio) || precio < 0) {
        if (real.categoria === "Maderas") {
          if (unidadNorm === "UNIDAD") {
            precio = Math.round(precioBaseMadera / 100) * 100;
          } else if (unidadNorm === "M2") {
            precio = calcularPrecioMachimbre({
              alto: altoInicial,
              largo: largoInicial,
              cantidad: 1,
              precioPorPie: precioBaseMadera,
            });
          } else {
            precio = calcularPrecioCorteMadera({
              alto: altoInicial,
              ancho: anchoInicial,
              largo: largoInicial,
              precioPorPie: precioBaseMadera,
            });
          }
        } else {
          precio = precioCatalogo;
        }
      }

      setProductosSeleccionados([
        ...productosSeleccionados,
        {
          id: real.id,
          nombre: real.nombre,
          detalle: real.detalle || "",
          precio,
          unidad: unidadDisplay,
          stock: real.stock,
          cantidad: 1, // Cantidad de paquetes (siempre empieza en 1)
          descuento: 0,
          descuentoMonto: 0,
          descuentoTipo: "porcentaje",
          categoria: real.categoria,
          // Para M2, usamos "alto" como ANCHO (según Excel/CSV: ancho×largo = m² por tabla)
          // Para el resto, mantenemos alto/espesor como venía.
          alto: altoInicial,
          ancho: anchoInicial,
          largo: largoInicial,
          espesor: Number(real.espesor) || 0,
          // Se mantiene por compat (pero NO se usa para calcular precio automáticamente)
          precioPorPie: precioBaseMadera,
          tipoMadera: real.tipoMadera || "",
          subcategoria: real.subcategoria || "",
        },
      ]);
    }
  }, [productosState, productosSeleccionados, productosPorCategoria, categoriaId]);
  const handleQuitarProducto = (id) => {
    setProductosSeleccionados(
      productosSeleccionados.filter((p) => p.id !== id)
    );
  };
  // Función helper para manejar valores numéricos
  const parseNumericValue = (value) => {
    if (value === "" || value === null || value === undefined) {
      return "";
    }
    const num = Number(value);
    return isNaN(num) ? "" : num;
  };

  const handleCantidadChange = (id, cantidad) => {
    const parsedCantidad = parseNumericValue(cantidad);

    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (p.id === id) {
          // Para otros productos, solo cambiar cantidad
          return { ...p, cantidad: parsedCantidad === "" ? 1 : parsedCantidad };
        }
        return p;
      })
    );
  };
  const handleIncrementarCantidad = (id) => {
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (p.id === id) {
          const nuevaCantidad = Number(p.cantidad) + 1;
          // Para otros productos, solo cambiar cantidad
          return { ...p, cantidad: nuevaCantidad };
        }
        return p;
      })
    );
  };
  const handleDecrementarCantidad = (id) => {
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (p.id === id) {
          const nuevaCantidad = Math.max(1, Number(p.cantidad) - 1);
          // Para otros productos, solo cambiar cantidad
          return { ...p, cantidad: nuevaCantidad };
        }
        return p;
      })
    );
  };
  const handleDescuentoChange = (id, valor) => {
    const parsed = parseNumericValue(valor);
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (p.id !== id) return p;
        const tipo = p.descuentoTipo || "porcentaje";
        if (tipo === "monto") {
          return { ...p, descuentoMonto: parsed === "" ? 0 : parsed, descuento: 0 };
        }
        return { ...p, descuento: parsed === "" ? 0 : parsed, descuentoMonto: 0 };
      })
    );
  };
  const handleDescuentoTipoChange = (id, tipo) => {
    setProductosSeleccionados(
      productosSeleccionados.map((p) => (p.id === id ? { ...p, descuentoTipo: tipo } : p))
    );
  };
  const handleNombreChange = (id, nombre) => {
    setProductosSeleccionados(
      productosSeleccionados.map((p) =>
        p.id === id ? { ...p, nombre: nombre } : p
      )
    );
  };
  const handlePrecioChange = (id, precio) => {
    const parsedPrecio = parseNumericValue(precio);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) =>
        p.id === id ? { ...p, precio: parsedPrecio === "" ? 0 : parsedPrecio } : p
      )
    );
  };

  const handlePrecioPorPieChange = (id, nuevoPrecioPorPie) => {
    const parsedPrecioPorPie = parseNumericValue(nuevoPrecioPorPie);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (p.id === id && p.categoria === "Maderas") {
          let precioBase;

          if (normUnidad(p.unidad) === "M2") {
            precioBase = calcularPrecioMachimbre({
              alto: p.alto,
              largo: p.largo,
              cantidad: p.cantidad || 1,
              precioPorPie: parsedPrecioPorPie === "" ? 0 : parsedPrecioPorPie,
            });
          } else {
            precioBase = calcularPrecioCorteMadera({
              alto: p.alto,
              ancho: p.ancho,
              largo: p.largo,
              precioPorPie: parsedPrecioPorPie === "" ? 0 : parsedPrecioPorPie,
            });
          }

          const precioFinal = precioBase;

          // Redondear a centenas (múltiplos de 100)
          const precioRedondeado = Math.round(precioFinal / 100) * 100;

          return {
            ...p,
            precioPorPie: parsedPrecioPorPie,
            precio: precioRedondeado,
          };
        }
        return p;
      })
    );
  };

  // Función para manejar cambios en alto para machimbre/deck
  const handleAltoChange = (id, nuevoAlto) => {
    const parsedAlto = parseNumericValue(nuevoAlto);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (p.id === id && normUnidad(p.unidad) === "M2") {
          // Para Maderas/M2 recalculamos; para otras categorías solo guardamos la dimensión.
          if (p.categoria === "Maderas") {
            const precioBase = calcularPrecioMachimbre({
              alto: parsedAlto === "" ? 0 : parsedAlto,
              largo: p.largo,
              cantidad: p.cantidad || 1,
              precioPorPie: p.precioPorPie,
            });

            const precioFinal = precioBase;

            const precioRedondeado = Math.round(precioFinal / 100) * 100;

            return {
              ...p,
              alto: parsedAlto,
              precio: precioRedondeado,
            };
          }

          return {
            ...p,
            alto: parsedAlto,
          };
        }
        return p;
      })
    );
  };

  // Función para manejar cambios en ancho para machimbre/deck
  const handleAnchoChange = (id, nuevoAncho) => {
    const parsedAncho = parseNumericValue(nuevoAncho);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (
          p.id === id &&
          p.categoria === "Maderas" &&
          normUnidad(p.unidad) === "M2"
        ) {
          const precioBase = calcularPrecioMachimbre({
            alto: p.alto,
            largo: p.largo,
            cantidad: p.cantidad || 1,
            precioPorPie: p.precioPorPie,
          });

          const precioFinal = precioBase;

          const precioRedondeado = Math.round(precioFinal / 100) * 100;

          return {
            ...p,
            ancho: parsedAncho,
            precio: precioRedondeado,
          };
        }
        return p;
      })
    );
  };

  // Función para manejar cambios en largo para machimbre/deck
  const handleLargoChange = (id, nuevoLargo) => {
    const parsedLargo = parseNumericValue(nuevoLargo);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (p.id === id && normUnidad(p.unidad) === "M2") {
          if (p.categoria === "Maderas") {
            const precioBase = calcularPrecioMachimbre({
              alto: p.alto,
              largo: parsedLargo === "" ? 0 : parsedLargo,
              cantidad: p.cantidad || 1,
              precioPorPie: p.precioPorPie,
            });

            const precioFinal = precioBase;

            const precioRedondeado = Math.round(precioFinal / 100) * 100;

            return {
              ...p,
              largo: parsedLargo,
              precio: precioRedondeado,
            };
          }

          return {
            ...p,
            largo: parsedLargo,
          };
        }
        return p;
      })
    );
  };

  // Funciones para manejar cambios en dimensiones para maderas normales (no machimbres/deck)
  const handleAltoChangeMadera = (id, nuevoAlto) => {
    const parsedAlto = parseNumericValue(nuevoAlto);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (
          p.id === id &&
          p.categoria === "Maderas" &&
          p.unidad !== "M2"
        ) {
          const precioBase = calcularPrecioCorteMadera({
            alto: parsedAlto === "" ? 0 : parsedAlto,
            ancho: p.ancho,
            largo: p.largo,
            precioPorPie: p.precioPorPie,
          });

          const precioFinal = precioBase;

          const precioRedondeado = Math.round(precioFinal / 100) * 100;

          return {
            ...p,
            alto: parsedAlto,
            precio: precioRedondeado,
          };
        }
        return p;
      })
    );
  };

  const handleAnchoChangeMadera = (id, nuevoAncho) => {
    const parsedAncho = parseNumericValue(nuevoAncho);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (
          p.id === id &&
          p.categoria === "Maderas" &&
          p.unidad !== "M2"
        ) {
          const precioBase = calcularPrecioCorteMadera({
            alto: p.alto,
            ancho: parsedAncho === "" ? 0 : parsedAncho,
            largo: p.largo,
            precioPorPie: p.precioPorPie,
          });

          const precioFinal = precioBase;

          const precioRedondeado = Math.round(precioFinal / 100) * 100;

          return {
            ...p,
            ancho: parsedAncho,
            precio: precioRedondeado,
          };
        }
        return p;
      })
    );
  };

  const handleLargoChangeMadera = (id, nuevoLargo) => {
    const parsedLargo = parseNumericValue(nuevoLargo);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (
          p.id === id &&
          p.categoria === "Maderas" &&
          p.unidad !== "M2"
        ) {
          const precioBase = calcularPrecioCorteMadera({
            alto: p.alto,
            ancho: p.ancho,
            largo: parsedLargo === "" ? 0 : parsedLargo,
            precioPorPie: p.precioPorPie,
          });

          const precioFinal = precioBase;

          const precioRedondeado = Math.round(precioFinal / 100) * 100;

          return {
            ...p,
            largo: parsedLargo,
            precio: precioRedondeado,
          };
        }
        return p;
      })
    );
  };

  const handlePrecioPorPieChangeMadera = (id, nuevoPrecioPorPie) => {
    const parsedPrecioPorPie = parseNumericValue(nuevoPrecioPorPie);
    
    setProductosSeleccionados(
      productosSeleccionados.map((p) => {
        if (
          p.id === id &&
          p.categoria === "Maderas" &&
          p.unidad !== "M2"
        ) {
          const precioBase = calcularPrecioCorteMadera({
            alto: p.alto,
            ancho: p.ancho,
            largo: p.largo,
            precioPorPie: parsedPrecioPorPie === "" ? 0 : parsedPrecioPorPie,
          });

          const precioFinal = precioBase;

          const precioRedondeado = Math.round(precioFinal / 100) * 100;

          return {
            ...p,
            precioPorPie: parsedPrecioPorPie,
            precio: precioRedondeado,
          };
        }
        return p;
      })
    );
  };

  // Obtener tipos de madera únicos (memoizado)
  const tiposMadera = useMemo(() => {
    return [
    ...new Set(
      productosState
        .filter((p) => p.categoria === "Maderas" && p.tipoMadera)
        .map((p) => p.tipoMadera)
    ),
  ].filter(Boolean);
  }, [productosState]);

  // Obtener subcategorías de ferretería únicas (memoizado)
  const subCategoriasFerreteria = useMemo(() => {
    return [
    ...new Set(
      productosState
        .filter((p) => p.categoria === "Ferretería" && p.subCategoria)
        .map((p) => p.subCategoria)
    ),
  ].filter(Boolean);
  }, [productosState]);

  const costoEnvioCalculado =
    tipoEnvio &&
    tipoEnvio !== "retiro_local" &&
    costoEnvio !== undefined &&
    costoEnvio !== "" &&
    !isNaN(Number(costoEnvio))
      ? Number(costoEnvio)
      : 0;
  const {
    subtotal: subtotalBase,
    descuentoItems,
    descuentoExtraMonto,
    descuentoTotal,
    subtotalTrasDescuentoExtra,
    descuentoEfectivo,
    ivaTotal,
    total,
  } = computeDocumentTotals(productosSeleccionados, {
    descuentoExtraTipo,
    descuentoExtraValor,
    envio: costoEnvioCalculado,
    ivaTipo,
    ivaPorcentaje,
  });

  const handleClienteChange = (val) => {
    if (val === "nuevo") {
      setOpenNuevoCliente(true);
    } else {
      setClienteId(val);
      setValue("clienteId", val);
      const clienteObj = clientesState.find((c) => c.id === val);
      if (clienteObj) {
        setValue("cliente", {
          nombre: (clienteObj.nombre || "").toUpperCase(),
          email: (clienteObj.email || "").toUpperCase(),
          telefono: (clienteObj.telefono || "").toUpperCase(),
          direccion: (clienteObj.direccion || "").toUpperCase(),
          cuit: (clienteObj.cuit || "").toUpperCase(),
        });
      }
    }
  };

  React.useEffect(() => {
    if (clienteSeleccionado) {
      setValue("cliente", {
        nombre: (clienteSeleccionado.nombre || "").toUpperCase(),
        email: (clienteSeleccionado.email || "").toUpperCase(),
        telefono: (clienteSeleccionado.telefono || "").toUpperCase(),
        direccion: (clienteSeleccionado.direccion || "").toUpperCase(),
        cuit: (clienteSeleccionado.cuit || "").toUpperCase(),
      });
    }
  }, [clienteSeleccionado, setValue]);

  React.useEffect(() => {
    setValue(
      "items",
      productosSeleccionados.map((p) => ({
        descripcion: p.nombre,
        descripcionItem: p.detalle || "",
        cantidad: p.cantidad,
        precio: p.precio,
        unidad: p.unidad,
        moneda: "$",
        descuento: p.descuento || 0,
        descuentoMonto: p.descuentoMonto || 0,
        descuentoTipo: p.descuentoTipo || "porcentaje",
        categoria: p.categoria,
        // Agregar propiedades específicas de madera
        ...(p.categoria === "Maderas" && {
          alto: Number(p.alto) || 0,
          ancho: Number(p.ancho) || 0,
          largo: Number(p.largo) || 0,
          precioPorPie: Number(p.precioPorPie) || 0,
        }),
      }))
    );
  }, [productosSeleccionados, setValue]);

  useEffect(() => {
    const fetchClientes = async () => {
      setClientesLoading(true);
      const snap = await getDocs(collection(db, "clientes"));
      setClientesState(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      setClientesLoading(false);
    };
    fetchClientes();
  }, []);

  const [hasSubmitted, setHasSubmitted] = useState(false);

  const handleFormSubmit = async (data) => {
    setHasSubmitted(true);
    console.log("[DEBUG] handleFormSubmit - data recibida:", data);
    setSubmitStatus(null);
    setSubmitMessage("");

    if (!clienteId) {
      setSubmitStatus("error");
      setSubmitMessage("Debe seleccionar un cliente");
      return;
    }
    if (productosSeleccionados.length === 0) {
      setSubmitStatus("error");
      setSubmitMessage("Debe agregar al menos un producto");
      return;
    }
    const productosInvalidos = productosSeleccionados.filter(
      (p) => p.cantidad <= 0
    );
    if (productosInvalidos.length > 0) {
      setSubmitStatus("error");
      setSubmitMessage(
        "Todos los productos deben tener una cantidad mayor a 0"
      );
      return;
    }
    const productosConPrecioInvalido = productosSeleccionados.filter(
      (p) => Number(p.precio) < 0 || Number.isNaN(Number(p.precio))
    );
    if (productosConPrecioInvalido.length > 0) {
      setSubmitStatus("error");
      setSubmitMessage(
        "Todos los productos deben tener un precio válido mayor o igual a 0"
      );
      return;
    }
    setIsSubmitting(true);
    try {
      const productosLimpios = productosSeleccionados.map((p) => {
        const obj = {
          id: p.id,
          nombre: p.nombre,
          detalle: p.detalle || "",
          cantidad: p.cantidad,
          precio: p.precio,
          unidad: p.unidad,
          descuento: p.descuento || 0,
          descuentoMonto: p.descuentoMonto || 0,
          descuentoTipo: p.descuentoTipo || "porcentaje",
          categoria: p.categoria,
        };
        if (p.categoria === "Maderas") {
          obj.alto = Number(p.alto) || 0;
          obj.ancho = Number(p.ancho) || 0;
          obj.largo = Number(p.largo) || 0;
          obj.precioPorPie = Number(p.precioPorPie) || 0;
        }
        return obj;
      });
      let cleanData = { ...data };
      if (cleanData.tipoEnvio === "retiro_local") {
        cleanData.direccionEnvio = undefined;
        cleanData.localidadEnvio = undefined;
        cleanData.costoEnvio = undefined;
      }

      // Lógica para manejar montoAbonado y estado de pago
      let montoAbonadoFinal = parseNumberLoose(cleanData.montoAbonado);
      let estadoPagoFinal = "pendiente";

      if (tipo === "venta") {
        const esPagoParcial = cleanData.pagoParcial || false;
        const esPagoPendiente = cleanData.pagoPendiente || false;

        if (esPagoPendiente) {
          // Forzar pendiente: no tomar montoAbonado y marcar 0
          montoAbonadoFinal = 0;
          estadoPagoFinal = "pendiente";
        } else if (!esPagoParcial) {
          // Si NO es pago parcial → montoAbonado = total y estado = "pagado"
          montoAbonadoFinal = total;
          estadoPagoFinal = "pagado";
        } else {
          // Si ES pago parcial → usar el valor del formulario
          montoAbonadoFinal = parseNumberLoose(cleanData.montoAbonado);
          if (montoAbonadoFinal < 0) montoAbonadoFinal = 0;
          if (montoAbonadoFinal > total) montoAbonadoFinal = total;
          if (montoAbonadoFinal >= total) {
            estadoPagoFinal = "pagado";
          } else if (montoAbonadoFinal > 0) {
            estadoPagoFinal = "parcial";
          } else {
            estadoPagoFinal = "pendiente";
          }
        }
      }

      const formData =
        tipo === "presupuesto"
          ? {
              fecha: cleanData.fecha,
              cliente: cleanData.cliente,
              items: productosLimpios,
              productos: productosLimpios,
              subtotal: subtotalBase,
              descuentoTotal: descuentoTotal,
              descuentoEfectivo: 0,
              pagoEnEfectivo: false,
              descuentoExtraTipo: descuentoExtraTipo,
              descuentoExtraValor: descuentoExtraValor,
              descuentoExtraMonto: descuentoExtraMonto,
              ivaTipo,
              ivaPorcentaje: Number(parseNumberLoose(ivaPorcentaje)) || 21,
              ivaTotal,
              total: total,
              fechaCreacion: new Date().toISOString(),
              tipo: tipo,
              vendedor: user?.email || "Usuario no identificado",
              // Agregar campos de envío
              tipoEnvio: cleanData.tipoEnvio || "",
              costoEnvio:
                cleanData.tipoEnvio && cleanData.tipoEnvio !== "retiro_local"
                  ? cleanData.costoEnvio !== undefined &&
                    cleanData.costoEnvio !== ""
                    ? Number(cleanData.costoEnvio)
                    : undefined
                  : undefined,
            }
          : {
              ...cleanData,
              clienteId: clienteId || cleanData.clienteId,
              productos: productosLimpios,
              subtotal: subtotalBase,
              descuentoTotal: descuentoTotal,
              descuentoEfectivo: 0,
              pagoEnEfectivo: false,
              descuentoExtraTipo: descuentoExtraTipo,
              descuentoExtraValor: descuentoExtraValor,
              descuentoExtraMonto: descuentoExtraMonto,
              ivaTipo,
              ivaPorcentaje: Number(parseNumberLoose(ivaPorcentaje)) || 21,
              ivaTotal,
              total: total,
              montoAbonado: montoAbonadoFinal,
              estadoPago: estadoPagoFinal,
              fechaCreacion: new Date().toISOString(),
              tipo: tipo,
              vendedor: user?.email || "Usuario no identificado",
            };
      console.log("Datos preparados para envío:", formData);
      await onSubmit(formData);
      // Dejar la navegación al onSubmit de la página caller; no cerrar aquí
      setSubmitStatus("success");
      setSubmitMessage(`${tipo === "presupuesto" ? "Presupuesto" : "Venta"} guardado exitosamente`);
    } catch (error) {
      console.error("Error al guardar:", error);
      setSubmitStatus("error");
      setSubmitMessage(`Error al guardar: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!isSubmitting && onClose) {
      onClose();
    }
  };

  // Función para normalizar texto (reutilizable)
  const normalizarTexto = (texto) => {
    return (texto || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // quitar acentos/diacríticos
      .replace(/\s+/g, "");
  };

  // Función para filtrar productos optimizada con useMemo
  const productosFiltrados = useMemo(() => {
    let fuente;
    const hayBusqueda = !!(busquedaDefer && busquedaDefer.trim() !== "");
    if (hayBusqueda) {
      if (categoriaId) {
        const localCat = productosPorCategoria[categoriaId] || [];
        fuente = localCat;
      } else {
        fuente = productosState;
      }
    } else if (categoriaId) {
      fuente = productosPorCategoria[categoriaId];
    }
    if (!fuente) return [];

    // Normalizar el término de búsqueda una sola vez
    const busquedaNormalizada = normalizarTexto(busquedaDefer);

    return fuente
      .filter((prod) => {
        // Normalizar campos buscables (nombre, código, descripción, unidad)
        const nombreNormalizado = normalizarTexto(prod.nombre);
        const codigoNormalizado = normalizarTexto(prod.codigo || "");
        const descripcionNormalizada = normalizarTexto(prod.detalle || "");
        const unidadNormalizada = normalizarTexto(prod.unidadMedida || "");

        // Filtro por búsqueda de texto: nombre, código, descripción y unidad
        let cumpleBusqueda = busquedaNormalizada === "";

        if (busquedaNormalizada !== "") {
          const busq = busquedaNormalizada.endsWith(".")
            ? busquedaNormalizada.slice(0, -1)
            : busquedaNormalizada;
          const isStrict = busquedaNormalizada.endsWith(".");

          const matchCampo = (norm) =>
            isStrict ? norm.startsWith(busq) : norm.includes(busq);

          cumpleBusqueda =
            matchCampo(nombreNormalizado) ||
            matchCampo(codigoNormalizado) ||
            matchCampo(descripcionNormalizada) ||
            matchCampo(unidadNormalizada);
        }

        // Filtro por categoría seleccionada (si existe)
        const cumpleCategoria = !categoriaId || prod.categoria === categoriaId;

        // Filtro específico por tipo de madera
        const cumpleTipoMadera =
          categoriaId !== "Maderas" ||
          filtroTipoMadera === "" ||
          prod.tipoMadera === filtroTipoMadera;

        // Filtro específico por subcategoría de ferretería
        const cumpleSubCategoria =
          categoriaId !== "Ferretería" ||
          filtroSubCategoria === "" ||
          prod.subCategoria === filtroSubCategoria;

        return (
          cumpleCategoria &&
          cumpleBusqueda &&
          cumpleTipoMadera &&
          cumpleSubCategoria
        );
      })
      .sort((a, b) => {
        // 1) Primero los con stock, después los sin stock
        const stockA = Number(a.stock) || 0;
        const stockB = Number(b.stock) || 0;
        if (stockA > 0 && stockB === 0) return -1;
        if (stockA === 0 && stockB > 0) return 1;

        // 2) Entre los que tienen stock: más stock primero (descendente)
        if (stockA > 0 && stockB > 0 && stockA !== stockB) return stockB - stockA;

        // 3) Si hay búsqueda: priorizar coincidencias al inicio (nombre/código)
        if (busquedaNormalizada && !busquedaNormalizada.endsWith(".")) {
          const busq = busquedaNormalizada;
          const score = (p) => {
            const n = normalizarTexto(p.nombre);
            const c = normalizarTexto(p.codigo || "");
            if (n.startsWith(busq) || c.startsWith(busq)) return 2;
            if (n.includes(busq) || c.includes(busq)) return 1;
            return 0;
          };
          const sa = score(a);
          const sb = score(b);
          if (sa !== sb) return sb - sa;
        }

        // 4) Orden estable por nombre
        return (a.nombre || "").localeCompare(b.nombre || "", "es", { sensitivity: "base" });
      });
  }, [
    productosPorCategoria,
    productosState,
    categoriaId,
    busquedaDefer,
    filtroTipoMadera,
    filtroSubCategoria,
  ]);

  // Obtener productos filtrados y paginados optimizado
  const totalProductos = productosFiltrados.length;
  const totalPaginas = Math.ceil(totalProductos / productosPorPagina);

  // Calcular productos para la página actual con useMemo
  const productosPaginados = useMemo(() => {
    const inicio = (paginaActual - 1) * productosPorPagina;
    const fin = inicio + productosPorPagina;
    return productosFiltrados.slice(inicio, fin);
  }, [productosFiltrados, paginaActual, productosPorPagina]);

  // Función para cambiar de página con transición no bloqueante
  const cambiarPagina = useCallback(
    (nuevaPagina) => {
      startTransition(() => {
      setPaginaActual(Math.max(1, Math.min(nuevaPagina, totalPaginas)));
      });
    },
    [totalPaginas, startTransition]
  );

  // Resetear página cuando cambian los filtros (usar valor debounced/deferred para evitar saltos)
  useEffect(() => {
    setPaginaActual(1);
  }, [categoriaId, busquedaDefer, filtroTipoMadera, filtroSubCategoria]);

  const [tipoEnvioSeleccionado, setTipoEnvioSeleccionado] = useState("");
  const [esConFactura, setEsConFactura] = useState(false);
  const vendedores = ["coco", "damian", "lauti", "jose"];

  function calcularPrecioCorteMadera({
    alto,
    ancho,
    largo,
    precioPorPie,
    factor = 0.2734,
  }) {
    if (
      [alto, ancho, largo, precioPorPie].some(
        (v) => typeof v !== "number" || v <= 0
      )
    ) {
      return 0;
    }
    const precio = factor * alto * ancho * largo * precioPorPie;
    // Redondear a centenas (múltiplos de 100)
    return Math.round(precio / 100) * 100;
  }

  // Función para calcular precio de machimbre (precio por pie × ancho × largo × cantidad)
  function calcularPrecioMachimbre({ alto, largo, cantidad, precioPorPie }) {
    if (
      [alto, largo, cantidad, precioPorPie].some(
        (v) => typeof v !== "number" || v <= 0
      )
    ) {
      return 0;
    }
    // Nueva fórmula: (alto × largo) × precioPorPie × cantidad
    const metrosCuadrados = alto * largo;
    const precio = metrosCuadrados * precioPorPie * cantidad;
    // Redondear a centenas (múltiplos de 100)
    return Math.round(precio / 100) * 100;
  }

  // Formateador memoizado para números en formato argentino
  const numberFormatter = React.useMemo(() => new Intl.NumberFormat("es-AR"), []);
  const formatearNumeroArgentino = (numero) => {
    if (numero === null || numero === undefined || isNaN(numero)) return "0";
    return numberFormatter.format(Number(numero));
  };

  const [busquedaCliente, setBusquedaCliente] = useState("");
  // Debounce para búsqueda de clientes (dropdown)
  const [busquedaClienteDebounced, setBusquedaClienteDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setBusquedaClienteDebounced(busquedaCliente), 300);
    return () => clearTimeout(id);
  }, [busquedaCliente]);
  const [dropdownClientesOpen, setDropdownClientesOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("datos");
  const clientesFiltrados = clientesState.filter((c) => {
    const term = (busquedaClienteDebounced || "").toLowerCase();
    const nombre = (c?.nombre || "").toLowerCase();
    const telefono = (c?.telefono || "").toLowerCase();
    return nombre.includes(term) || telefono.includes(term);
  });

  const generarId = (tipo) => {
    const num = Math.floor(1000 + Math.random() * 9000);
    return tipo === "presupuesto" ? `PRESU-${num}` : `VENTA-${num}`;
  };
  const [usarDireccionCliente, setUsarDireccionCliente] = useState(true);
  const [fechaEntrega, setFechaEntrega] = useState("");
  const [rangoHorario, setRangoHorario] = useState("");
  const [observaciones, setObservaciones] = useState("");

  React.useEffect(() => {
    if (!pagoParcial || pagoPendiente) {
      setValue("montoAbonado", "");
    }
  }, [pagoParcial, pagoPendiente, setValue]);

  React.useEffect(() => {
    if (tipoEnvio === "retiro_local") {
      setValue("costoEnvio", "");
    }
  }, [tipoEnvio, setValue]);

  React.useEffect(() => {
    if (tipoEnvio === "retiro_local") {
      setValue("direccionEnvio", "");
      setValue("localidadEnvio", "");
      setValue("costoEnvio", "");
    } else if (tipoEnvio && tipoEnvio !== "retiro_local") {
      setValue("fechaEntrega", new Date().toISOString().split("T")[0]);
    }
  }, [tipoEnvio, setValue]);

  return (
    <>
      <div className="mb-2">
        <h2 className="text-2xl font-bold text-primary flex items-center gap-2">
          <Icon
            icon={
              tipo === "presupuesto"
                ? "heroicons:document-plus"
                : "heroicons:shopping-cart"
            }
            className="w-6 h-6"
          />
          {tipo === "presupuesto" ? "Nuevo Presupuesto" : "Nueva Venta"}
        </h2>
        <p className="text-base text-default-600">
          Complete todos los campos requeridos para crear un nuevo {""}
          {tipo === "presupuesto" ? "presupuesto" : "venta"}.
        </p>
      </div>

      {submitStatus && (
        <div
          className={`mb-4 p-4 rounded-lg flex items-center gap-3 text-base font-medium shadow border ${
            submitStatus === "success"
              ? "bg-green-50 border-green-200 text-green-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {submitStatus === "success" ? (
            <CheckCircle className="w-5 h-5 text-green-600" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600" />
          )}
          <span>{submitMessage}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit(handleFormSubmit)}
        className="flex flex-col gap-6"
      >
        <div className="px-1 pb-6">
          <div className="flex flex-col gap-8">
            <input
              type="hidden"
              {...register("fecha")}
              value={new Date().toISOString().split("T")[0]}
              readOnly
            />

            {/* Sección Cliente */}
            <section className="bg-card rounded-xl p-6 border border-default-200 shadow flex flex-col gap-4 mb-2">
              <label className="font-semibold text-lg flex items-center gap-2">
                <Icon
                  icon="heroicons:user"
                  className="w-5 h-5 text-primary dark:text-primary-300"
                />{" "}
                Cliente
              </label>
              <div className="relative w-full">
                <div
                  className="w-full flex items-center cursor-pointer bg-card border border-default-300 rounded-lg h-10 px-3 text-sm justify-between transition duration-300 focus-within:border-default-500/50 focus-within:outline-none disabled:bg-default-200 disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => setDropdownClientesOpen(true)}
                  tabIndex={0}
                  role="button"
                  aria-haspopup="listbox"
                  aria-expanded={dropdownClientesOpen}
                >
                  <span className="flex-1 truncate">
                    {clienteSeleccionado
                      ? `${(
                          clienteSeleccionado.nombre || ""
                        ).toUpperCase()} - ${(
                          clienteSeleccionado.cuit || ""
                        ).toUpperCase()} - ${(
                          clienteSeleccionado.localidad || ""
                        ).toUpperCase()}`
                      : "Seleccionar cliente..."}
                  </span>
                  <Icon
                    icon="heroicons:chevron-down"
                    className="w-5 h-5 ml-2 text-default-600"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-primary dark:text-primary-300 font-semibold ml-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenNuevoCliente(true);
                    }}
                    disabled={isSubmitting}
                  >
                    <Icon icon="heroicons:user-plus" className="w-4 h-4 mr-1" />{" "}
                    Nuevo
                  </Button>
                </div>
                {dropdownClientesOpen && (
                  <div className="absolute z-50 min-w-[8rem] overflow-hidden rounded-md border border-solid border-default-300 bg-card text-default-900 shadow-md mt-1 max-h-72 w-full animate-fade-in">
                    <div className="p-2">
                      <Input
                        type="text"
                        placeholder="Buscar por nombre o teléfono..."
                        value={busquedaCliente}
                        onChange={(e) => setBusquedaCliente(e.target.value)}
                        className="w-full mb-2"
                        autoFocus
                        disabled={clientesLoading || isSubmitting}
                      />
                      <div className="divide-y divide-gray-100">
                        {clientesFiltrados.length === 0 && (
                          <div className="p-2 text-gray-400 dark:text-default-500 text-sm">
                            No hay clientes
                          </div>
                        )}
                        {clientesFiltrados.map((c) => (
                          <div
                            key={c.id}
                            className="relative flex w-full cursor-pointer select-none items-center rounded-sm py-1.5 px-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                            onClick={() => {
                              handleClienteChange(c.id);
                              setDropdownClientesOpen(false);
                            }}
                            role="option"
                            tabIndex={0}
                          >
                            {(c?.nombre || "").toUpperCase()} - {(c?.telefono || "")}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              {errors.clienteId && (
                <span className="text-red-500 dark:text-red-400 text-xs mt-1">
                  {errors.clienteId.message}
                </span>
              )}
              <div className="space-y-2 bg-card p-4 border border-default-100 shadow-sm">
                <div className="text-base font-semibold pb-1 flex items-center gap-2">
                  <Icon
                    icon="heroicons:identification"
                    className="w-4 h-4 text-primary dark:text-primary-300"
                  />{" "}
                  Datos del cliente
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Input
                      value={(clienteSeleccionado?.nombre || "").toUpperCase()}
                      placeholder="Nombre del cliente"
                      readOnly
                      className="w-full bg-gray-50 dark:bg-default-800 border border-default-200 rounded-md dark:text-default-100"
                    />
                    {errors.cliente?.nombre && (
                      <span className="text-red-500 dark:text-red-400 text-xs">
                        {errors.cliente?.nombre.message}
                      </span>
                    )}
                  </div>
                  <div>
                    <Input
                      value={(clienteSeleccionado?.cuit || "").toUpperCase()}
                      placeholder="CUIT"
                      readOnly
                      className="w-full bg-gray-50 dark:bg-default-800 border border-default-200 rounded-md dark:text-default-100"
                    />
                    {errors.cliente?.cuit && (
                      <span className="text-red-500 dark:text-red-400 text-xs">
                        {errors.cliente?.cuit.message}
                      </span>
                    )}
                  </div>
                  <div>
                    <Input
                      value={(
                        clienteSeleccionado?.direccion || ""
                      ).toUpperCase()}
                      placeholder="Dirección"
                      readOnly
                      className="w-full bg-gray-50 dark:bg-default-800 border border-default-200 rounded-md dark:text-default-100"
                    />
                    {errors.cliente?.direccion && (
                      <span className="text-red-500 dark:text-red-400 text-xs">
                        {errors.cliente?.direccion.message}
                      </span>
                    )}
                  </div>
                  <div>
                    <Input
                      value={(
                        clienteSeleccionado?.telefono || ""
                      ).toUpperCase()}
                      placeholder="Teléfono"
                      readOnly
                      className="w-full bg-gray-50 dark:bg-default-800 border border-default-200 rounded-md dark:text-default-100"
                    />
                    {errors.cliente?.telefono && (
                      <span className="text-red-500 dark:text-red-400 text-xs">
                        {errors.cliente?.telefono.message}
                      </span>
                    )}
                  </div>
                  <div>
                    <Input
                      value={(clienteSeleccionado?.email || "").toUpperCase()}
                      placeholder="Email"
                      readOnly
                      className="w-full bg-gray-50 dark:bg-default-800 border border-default-200 rounded-md dark:text-default-100"
                    />
                    {errors.cliente?.email && (
                      <span className="text-red-500 dark:text-red-400 text-xs">
                        {errors.cliente?.email.message}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Sección Productos - Diseño Mejorado */}
            <section className="bg-card rounded-xl border border-default-200 shadow-sm overflow-hidden">
              {/* Header con estadísticas */}
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                      <svg
                        className="w-6 h-6 text-blue-600 dark:text-blue-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
                        />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                        Productos
                      </h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        Selecciona los productos para tu venta
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                      const productoEjemplo = {
                        id: "ejemplo-" + Date.now(),
                        nombre: "Producto de Ejemplo",
                        precio: 15000,
                        unidad: "unidad",
                        stock: 100,
                        cantidad: 1,
                        descuento: 0,
                        categoria: "Eventual",
                        esEditable: true, // Marca que es un producto editable
                      };
                        setProductosSeleccionados([
                          ...productosSeleccionados,
                          productoEjemplo,
                        ]);
                      }}
                      disabled={isSubmitting}
                      className="text-xs px-3 py-1 bg-green-50 text-green-700 border-green-200 hover:bg-green-100"
                    >
                      <Icon
                        icon="heroicons:plus-circle"
                        className="w-3 h-3 mr-1"
                      />
                      Agregar Ejemplo
                    </Button>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                        {productosSeleccionados.length}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        productos agregados
                      </div>
                    </div>
                    {/* Indicador de rendimiento */}
                    <div className="text-right">
                      <div className="text-sm font-medium text-gray-600 dark:text-gray-400">
                        {productosFiltrados.length} /{" "}
                        {productosPorCategoria[categoriaId]?.length || 0}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        productos filtrados
                      </div>
                    </div>
                  </div>
                </div>

                {/* Filtros mejorados */}
                <div className="flex flex-col gap-3">
                  {/* Filtro de categorías */}
                  <div className="flex-1">
                    <div className="flex bg-white dark:bg-gray-800 rounded-lg p-1 shadow-sm border border-gray-200 dark:border-gray-600">
                      {categoriasState.map((categoria) => (
                        <button
                          key={categoria}
                          type="button"
                          className={`rounded-full px-4 py-1 text-sm flex items-center gap-2 transition-all ${
                            categoriaId === categoria
                              ? "bg-blue-600 text-white"
                              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                          }`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (categoriaId === categoria) {
                              setCategoriaId("");
                              setFiltroTipoMadera("");
                              setFiltroSubCategoria("");
                            } else {
                              setCategoriaId(categoria);
                              setFiltroTipoMadera("");
                              setFiltroSubCategoria("");
                            }
                          }}
                          disabled={isSubmitting}
                        >
                          {categoria}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Buscador mejorado - siempre visible */}
                  <div className="w-full">
                    <div className="relative flex items-center gap-2">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <svg
                          className="h-5 w-5 text-gray-400"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                          />
                        </svg>
                      </div>
                      <input
                        type="text"
                        placeholder="Buscar productos..."
                        value={busquedaProducto}
                        onChange={(e) => setBusquedaProducto(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                          }
                        }}
                        className="w-full pl-10 pr-10 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 bg-card"
                      />
                      {/* Búsqueda en memoria: no se necesita indicador remoto ni botón */}
                    </div>
                  </div>

                  {/* Filtros específicos por categoría */}
                  <div className="flex flex-col gap-3">
                    {/* Filtro de tipo de madera */}
                    {categoriaId === "Maderas" && tiposMadera.length > 0 && (
                      <div className="w-full">
                        <div className="flex flex-wrap gap-2 bg-white dark:bg-gray-800 rounded-lg p-2 shadow-sm border border-gray-200 dark:border-gray-600">
                          <button
                            type="button"
                            className={`rounded-full px-4 py-1.5 text-sm flex items-center gap-2 transition-all ${
                              filtroTipoMadera === ""
                                ? "bg-orange-600 text-white"
                                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                            }`}
                            onClick={() => setFiltroTipoMadera("")}
                            disabled={isSubmitting}
                          >
                            Todos los tipos
                          </button>
                          {tiposMadera.map((tipo) => (
                            <button
                              key={tipo}
                              type="button"
                              className={`rounded-md px-4 py-1.5 text-sm flex items-center gap-2 transition-all ${
                                filtroTipoMadera === tipo
                                  ? "bg-orange-600 text-white"
                                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                              }`}
                              onClick={() => setFiltroTipoMadera(tipo)}
                              disabled={isSubmitting}
                            >
                              {tipo}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Filtro de subcategoría de ferretería */}
                    {categoriaId === "Ferretería" &&
                      subCategoriasFerreteria.length > 0 && (
                        <div className="w-full">
                          <div className="flex flex-wrap gap-2 bg-white dark:bg-gray-800 rounded-lg p-2 shadow-sm border border-gray-200 dark:border-gray-600 overflow-x-auto">
                            <button
                              type="button"
                              className={`rounded-full px-4 py-1.5 text-sm flex items-center gap-2 transition-all whitespace-nowrap ${
                                filtroSubCategoria === ""
                                  ? "bg-blue-600 text-white"
                                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                              }`}
                              onClick={() => setFiltroSubCategoria("")}
                              disabled={isSubmitting}
                            >
                              Todas las subcategorías
                            </button>
                            {subCategoriasFerreteria.map((subCategoria) => (
                              <button
                                key={subCategoria}
                                type="button"
                                className={`rounded-md px-4 py-1.5 text-sm flex items-center gap-2 transition-all whitespace-nowrap ${
                                  filtroSubCategoria === subCategoria
                                    ? "bg-blue-600 text-white"
                                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                }`}
                                onClick={() =>
                                  setFiltroSubCategoria(subCategoria)
                                }
                                disabled={isSubmitting}
                              >
                                {subCategoria}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                </div>
              </div>

              {/* Lista de productos */}
              <div className="max-h-150 overflow-y-auto">
                {categoriasState.length === 0 ? (
                  <div className="p-8 text-center">
                    <div className="w-16 h-16 mx-auto mb-4 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center">
                      <svg
                        className="w-8 h-8 text-gray-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
                        />
                      </svg>
                    </div>
                    <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-2">
                      No hay categorías disponibles
                    </h3>
                    <p className="text-gray-500 dark:text-gray-400">
                      Agrega productos a las categorías para comenzar
                    </p>
                  </div>
                ) : (!categoriaId && (!busquedaDefer || busquedaDefer.trim() === "")) ? (
                  <div className="p-8 text-center">
                    <div className="w-16 h-16 mx-auto mb-4 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center">
                      <svg
                        className="w-8 h-8 text-blue-600 dark:text-blue-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                    </div>
                    <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-2">
                      Selecciona una categoría
                    </h3>
                    <p className="text-gray-500 dark:text-gray-400">
                      Elige una categoría para ver los productos disponibles
                    </p>
                  </div>
                ) : productosFiltrados.length === 0 ? (
                  <div className="p-8 text-center">
                    <div className="w-16 h-16 mx-auto mb-4 bg-yellow-100 dark:bg-yellow-900/30 rounded-full flex items-center justify-center">
                      <svg
                        className="w-8 h-8 text-yellow-600 dark:text-yellow-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                        />
                      </svg>
                    </div>
                    <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-2">
                      No se encontraron productos
                    </h3>
                    <p className="text-gray-500 dark:text-gray-400">
                      Intenta cambiar los filtros o la búsqueda
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Grid de productos paginados */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-4 relative">
                      {/* Overlay de carga durante la paginación */}
                      {isPending && (
                        <div className="absolute inset-0 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm z-10 flex items-center justify-center rounded-lg">
                          <div className="flex items-center gap-3 bg-white dark:bg-gray-700 px-4 py-3 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600">
                            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                              Cargando productos...
                            </span>
                          </div>
                        </div>
                      )}

                      {productosPaginados.map((prod) => {
                        const yaAgregado = productosSeleccionados.some(
                          (p) => p.id === prod.id
                        );
                        const itemAgregado = productosSeleccionados.find((p) => p.id === prod.id);
                        const cantidadActual = itemAgregado?.cantidad || 0;
                        const precio = (() => {
                          // Precio SIEMPRE unitario (Firestore).
                          return getPrecioUnitarioProducto(prod);
                        })();

                        if (
                          DEBUG_PRECIOS &&
                          normUnidad(prod?.unidadMedida || prod?.unidad) === "M2" &&
                          (!precio || Number(precio) === 0)
                        ) {
                          // eslint-disable-next-line no-console
                          console.warn("[DEBUG_PRECIOS] tarjeta producto M2 precio=0", {
                            id: prod?.id,
                            nombre: prod?.nombre,
                            categoria: prod?.categoria,
                            unidadMedida: prod?.unidadMedida,
                            ancho: prod?.ancho,
                            largo: prod?.largo,
                            precioVenta: prod?.precioVenta,
                            valorVenta: prod?.valorVenta,
                            precioCalculado: prod?.precioCalculado,
                            precioUnidad: prod?.precioUnidad,
                            precioUnidadVenta: prod?.precioUnidadVenta,
                            precioUnidadHerraje: prod?.precioUnidadHerraje,
                            precioUnidadQuimico: prod?.precioUnidadQuimico,
                            precioUnidadHerramienta: prod?.precioUnidadHerramienta,
                            base: getPrecioVenta(prod),
                          });
                        }

                        return (
                          <div
                            key={prod.id}
                            className={`group relative dark:bg-gray-800 rounded-lg border-2 transition-all duration-200 hover:shadow-md h-full flex flex-col ${
                              yaAgregado
                                ? "border-green-200 bg-green-50 dark:bg-green-900/20 dark:border-green-700"
                                : "border-gray-200 dark:border-gray-600 hover:border-blue-300 dark:hover:border-blue-500"
                            }`}
                          >
                            <div className="p-4 flex flex-col h-full">
                              <div className="flex items-start justify-between mb-3">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-3 mb-2">
                                    <div
                                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                                        prod.categoria === "Maderas"
                                          ? "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400"
                                          : "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
                                      }`}
                                    >
                                      {prod.categoria === "Maderas"
                                        ? "🌲"
                                        : "🔧"}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                                        {prod.nombre}
                                      </h4>
                                      {/* Información específica por categoría */}
                                      {prod.categoria === "Maderas" &&
                                        prod.tipoMadera && (
                                          <div className="flex items-center gap-1 mt-1">
                                            <span className="text-xs text-orange-600 dark:text-orange-400 font-medium">
                                              🌲 {prod.tipoMadera}
                                            </span>
                                          </div>
                                        )}
                                      {prod.categoria === "Ferretería" &&
                                        prod.subCategoria && (
                                          <div className="flex items-center gap-1 mt-1">
                                            <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                                              🔧 {prod.subCategoria}
                                            </span>
                                          </div>
                                        )}
                                    </div>
                                    {yaAgregado && (
                                      <div className="flex items-center gap-1 text-green-600 dark:text-green-400">
                                        <svg
                                          className="w-4 h-4"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                        <span className="text-xs font-medium">
                                          Agregado
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Información del producto */}
                              <div className="flex-1 space-y-2">
                                {/* Precio */}
                                <div className="flex items-center justify-between">
                                  <span className="text-xs text-gray-500 dark:text-gray-400">
                                    Precio:
                                  </span>
                                  <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                                    ${formatearNumeroArgentino(precio)}
                                  </span>
                                </div>

                                {/* Unidad de medida */}
                                {prod.unidadMedida && (
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs text-gray-500 dark:text-gray-400">
                                      Unidad:
                                    </span>
                                    <span className="text-xs text-gray-700 dark:text-gray-300">
                                      {prod.unidadMedida}
                                    </span>
                                  </div>
                                )}

                                {/* Stock */}
                                {prod.stock !== undefined && (
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs text-gray-500 dark:text-gray-400">
                                      Stock:
                                    </span>
                                    <span
                                      className={`text-xs font-medium ${
                                        prod.stock > 10
                                          ? "text-green-600 dark:text-green-400"
                                          : prod.stock > 0
                                          ? "text-yellow-600 dark:text-yellow-400"
                                          : "text-red-600 dark:text-red-400"
                                      }`}
                                    >
                                      {prod.stock} unidades
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Botón de agregar */}
                              <div className="mt-4">
                                {yaAgregado ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (cantidadActual > 1) {
                                          handleDecrementarCantidad(prod.id);
                                        } else {
                                          handleQuitarProducto(prod.id);
                                        }
                                      }}
                                      disabled={isSubmitting}
                                      className="flex-1 bg-red-500 text-white py-2 px-3 rounded-md text-sm font-medium hover:bg-red-600 transition-colors disabled:opacity-50"
                                    >
                                      −
                                    </button>
                                    <div className="flex-1 text-center">
                                      <div className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 py-2 px-3 rounded-md text-sm font-bold">
                                        {cantidadActual}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        handleIncrementarCantidad(prod.id);
                                      }}
                                      disabled={isSubmitting}
                                      className="flex-1 bg-green-500 text-white py-2 px-3 rounded-md text-sm font-medium hover:bg-green-600 transition-colors disabled:opacity-50"
                                    >
                                      +
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      if (prod.categoria === "Maderas") {
                                        const unidadRaw =
                                          prod.unidadMedida ||
                                          prod.unidadVenta ||
                                          prod.unidadVentaHerraje ||
                                          prod.unidadVentaQuimico ||
                                          prod.unidadVentaHerramienta ||
                                          prod.unidad ||
                                          "";
                                        const unidadNorm = normUnidad(unidadRaw);
                                        const alto =
                                          unidadNorm === "M2"
                                            ? Number(prod.ancho) || Number(prod.alto) || 0
                                            : Number(prod.alto) || Number(prod.espesor) || 0;
                                        const ancho = Number(prod.ancho) || 0;
                                        const largo = Number(prod.largo) || 0;
                                        const precioPorPie =
                                          Number(prod.precioPorPie) || Number(getPrecioVenta(prod)) || 0;

                                        if (unidadNorm === "UNIDAD") {
                                          if (precioPorPie > 0) {
                                            const precioUnidad = Math.round(precioPorPie / 100) * 100;
                                            handleAgregarProducto({
                                              id: prod.id,
                                              nombre: prod.nombre,
                                              precio: precioUnidad,
                                              unidad: "Unidad",
                                              stock: prod.stock,
                                              alto,
                                              ancho,
                                              largo,
                                              precioPorPie,
                                            });
                                          } else {
                                            setSubmitStatus("error");
                                            setSubmitMessage("El producto de madera por unidad no tiene un precio válido.");
                                            return;
                                          }
                                        } else if (unidadNorm === "M2") {
                                          if (alto > 0 && largo > 0 && precioPorPie > 0) {
                                            const precioM2 = calcularPrecioMachimbre({
                                              alto,
                                              largo,
                                              cantidad: 1,
                                              precioPorPie,
                                            });
                                            handleAgregarProducto({
                                              id: prod.id,
                                              nombre: prod.nombre,
                                              precio: precioM2,
                                              unidad: "M2",
                                              stock: prod.stock,
                                              alto,
                                              largo,
                                              precioPorPie,
                                            });
                                          } else {
                                            setSubmitStatus("error");
                                            setSubmitMessage(
                                              "El producto machimbre/deck no tiene dimensiones válidas en la base de datos."
                                            );
                                            return;
                                          }
                                        } else {
                                          if (alto > 0 && ancho > 0 && largo > 0 && precioPorPie > 0) {
                                            const precioCorte = calcularPrecioCorteMadera({
                                              alto,
                                              ancho,
                                              largo,
                                              precioPorPie,
                                            });
                                            handleAgregarProducto({
                                              id: prod.id,
                                              nombre: prod.nombre,
                                              precio: precioCorte,
                                              unidad: unidadRaw,
                                              stock: prod.stock,
                                              alto,
                                              ancho,
                                              largo,
                                              precioPorPie,
                                            });
                                          } else {
                                            setSubmitStatus("error");
                                            setSubmitMessage(
                                              "El producto de madera no tiene dimensiones válidas en la base de datos."
                                            );
                                            return;
                                          }
                                        }
                                      } else {
                                        handleAgregarProducto({
                                          id: prod.id,
                                          nombre: prod.nombre,
                                          precio: precio,
                                          unidad:
                                            prod.unidadMedida ||
                                            prod.unidadVenta ||
                                            prod.unidadVentaHerraje ||
                                            prod.unidadVentaQuimico ||
                                            prod.unidadVentaHerramienta,
                                          stock: prod.stock,
                                        });
                                      }
                                    }}
                                    disabled={isSubmitting}
                                    className="w-full py-2 px-3 rounded-md text-sm font-medium transition-colors bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 disabled:opacity-50"
                                  >
                                    Agregar
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Controles de paginación */}
                    {totalPaginas > 1 && (
                      <div className="flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700">
                        {/* Información de página */}
                        <div className="text-sm text-gray-700 dark:text-gray-300 flex items-center gap-2">
                          {isPending && (
                            <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-blue-600"></div>
                          )}
                          <span>
                            Mostrando {paginaActual}-
                            {Math.min(
                              paginaActual + productosPorPagina - 1,
                              totalProductos
                            )}{" "}
                            de {totalProductos} productos
                          </span>
                        </div>

                        {/* Controles de navegación */}
                        <div className="flex items-center gap-2">
                          {/* Botón primera página */}
                          <button
                            onClick={() => cambiarPagina(1)}
                            disabled={paginaActual === 1 || isPending}
                            className={`p-2 rounded-md transition-all duration-200 ${
                              isPending
                                ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
                                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                            }`}
                            title="Primera página"
                          >
                            <svg
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M11 19l-7-7 7-7m8 14l-7-7 7-7"
                              />
                            </svg>
                          </button>

                          {/* Botón página anterior */}
                          <button
                            onClick={() => cambiarPagina(paginaActual - 1)}
                            disabled={paginaActual === 1 || isPending}
                            className={`p-2 rounded-md transition-all duration-200 ${
                              isPending
                                ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
                                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                            }`}
                            title="Página anterior"
                          >
                            <svg
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M15 19l-7-7 7-7"
                              />
                            </svg>
                          </button>

                          {/* Números de página */}
                          <div className="flex items-center gap-1">
                            {Array.from(
                              { length: Math.min(5, totalPaginas) },
                              (_, i) => {
                                let pageNum;
                                if (totalPaginas <= 5) {
                                  pageNum = i + 1;
                                } else if (paginaActual <= 3) {
                                  pageNum = i + 1;
                                } else if (paginaActual >= totalPaginas - 2) {
                                  pageNum = totalPaginas - 4 + i;
                                } else {
                                  pageNum = paginaActual - 2 + i;
                                }

                                return (
                                  <button
                                    key={pageNum}
                                    onClick={() => cambiarPagina(pageNum)}
                                    disabled={isPending}
                                    className={`px-3 py-1 text-sm rounded-md transition-colors ${
                                      isPending
                                        ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
                                        : paginaActual === pageNum
                                        ? "bg-blue-600 text-white"
                                        : "text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                                    }`}
                                  >
                                    {pageNum}
                                  </button>
                                );
                              }
                            )}
                          </div>

                          {/* Botón página siguiente */}
                          <button
                            onClick={() => cambiarPagina(paginaActual + 1)}
                            disabled={paginaActual === totalPaginas || isPending}
                            className={`p-2 rounded-md transition-all duration-200 ${
                              isPending
                                ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
                                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                            }`}
                            title="Página siguiente"
                          >
                            <svg
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M9 5l7 7-7 7"
                              />
                            </svg>
                          </button>

                          {/* Botón última página */}
                          <button
                            onClick={() => cambiarPagina(totalPaginas)}
                            disabled={paginaActual === totalPaginas || isPending}
                            className={`p-2 rounded-md transition-all duration-200 ${
                              isPending
                                ? "text-gray-300 dark:text-gray-600 cursor-not-allowed"
                                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                            }`}
                            title="Última página"
                          >
                            <svg
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M13 5l7 7-7 7m-8 0l7-7-7-7"
                              />
                            </svg>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Tabla de productos seleccionados (unificada) */}
            {productosSeleccionados.length > 0 && (
              <EditorProductosTabla
                productos={productosSeleccionados}
                loading={isSubmitting}
                handlers={{
                  onNombreChange: handleNombreChange,
                  onAltoChange: handleAltoChange,
                  onLargoChange: handleLargoChange,
                  onPrecioPorPieChange: handlePrecioPorPieChange,
                  onPrecioPorPieChangeMadera: handlePrecioPorPieChangeMadera,
                  onAltoChangeMadera: handleAltoChangeMadera,
                  onLargoChangeMadera: handleLargoChangeMadera,
                  onAnchoChangeMadera: handleAnchoChangeMadera,
                  onCantidadChange: handleCantidadChange,
                  onIncrementarCantidad: handleIncrementarCantidad,
                  onDecrementarCantidad: handleDecrementarCantidad,
                  onDescuentoChange: handleDescuentoChange,
                  onDescuentoTipoChange: handleDescuentoTipoChange,
                  onPrecioChange: handlePrecioChange,
                  onEliminar: handleQuitarProducto,
                }}
                config={{
                  tipo,
                  mostrarDescuento: true,
                  mostrarPrecioEfectivo: true,
                  mostrarSubtotal: true,
                }}
              />
            )}

            {/* Sección condiciones y envío */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {tipo === "venta" && (
                <>
                  <div className="space-y-2 bg-card rounded-lg p-4 border border-default-200 shadow-sm">
                    <div className="text-base font-semibold pb-1">
                      Información de envío
                    </div>
                    <select
                      {...register("tipoEnvio")}
                      value={tipoEnvioSeleccionado}
                      onChange={(e) => {
                        setTipoEnvioSeleccionado(e.target.value);
                        setValue("tipoEnvio", e.target.value, {
                          shouldValidate: true,
                        });
                      }}
                      className="w-full px-3 flex justify-between items-center read-only:bg-background disabled:cursor-not-allowed disabled:opacity-50 transition duration-300 border-default-300 text-default-500 focus:outline-hidden focus:border-default-500/50 disabled:bg-default-200 placeholder:text-accent-foreground/50 [&>svg]:stroke-default-600 border rounded-lg h-10 text-sm"
                      disabled={isSubmitting}
                    >
                      <option value="">Tipo de envío...</option>
                      <option value="retiro_local">Retiro en local</option>
                      <option value="envio_domicilio">Envío a domicilio</option>
                      <option value="flete_externo">Envío por flete externo</option>
                    </select>
                    {errors.tipoEnvio && (
                      <span className="text-red-500 dark:text-red-400 text-xs">
                        {errors.tipoEnvio.message}
                      </span>
                    )}
                    {tipoEnvioSeleccionado && (
                      <>
                        {tipoEnvioSeleccionado !== "retiro_local" && (
                          <>
                            <div className="flex items-center gap-2 mb-2">
                              <input
                                type="checkbox"
                                checked={usarDireccionCliente}
                                onChange={(e) =>
                                  setUsarDireccionCliente(e.target.checked)
                                }
                                id="usarDireccionCliente"
                              />
                              <label
                                htmlFor="usarDireccionCliente"
                                className="text-sm"
                              >
                                Usar dirección del cliente
                              </label>
                            </div>
                            {!usarDireccionCliente && (
                              <>
                                <Input
                                  {...register("direccionEnvio")}
                                  placeholder="Dirección de envío"
                                  className="w-full"
                                  disabled={isSubmitting}
                                />
                                <Input
                                  {...register("localidadEnvio")}
                                  placeholder="Localidad/Ciudad"
                                  className="w-full"
                                  disabled={isSubmitting}
                                />
                                {errors.direccionEnvio && (
                                  <span className="text-red-500 dark:text-red-400 text-xs">
                                    {errors.direccionEnvio.message}
                                  </span>
                                )}
                                {errors.localidadEnvio && (
                                  <span className="text-red-500 dark:text-red-400 text-xs">
                                    {errors.localidadEnvio.message}
                                  </span>
                                )}
                              </>
                            )}
                            {usarDireccionCliente && clienteSeleccionado && (
                              <>
                                <Input
                                  value={clienteSeleccionado.direccion || ""}
                                  readOnly
                                  className="w-full"
                                />
                                <Input
                                  value={clienteSeleccionado.localidad || ""}
                                  readOnly
                                  className="w-full"
                                />
                              </>
                            )}
                          </>
                        )}
                        {tipoEnvioSeleccionado !== "retiro_local" && (
                          <Input
                            {...register("costoEnvio")}
                            placeholder={
                              tipo === "presupuesto"
                                ? "Costo estimado de envío"
                                : "Costo de envío"
                            }
                            type="number"
                            className="w-full"
                            disabled={isSubmitting}
                            min={0}
                          />
                        )}
                        {errors.costoEnvio && (
                          <span className="text-red-500 dark:text-red-400 text-xs">
                            {errors.costoEnvio.message}
                          </span>
                        )}
                        <Input
                          {...register("fechaEntrega")}
                          placeholder={
                            tipoEnvioSeleccionado === "retiro_local"
                              ? "Fecha de retiro (opcional)"
                              : "Fecha de entrega"
                          }
                          type="date"
                          className="w-full"
                          disabled={isSubmitting}
                          value={
                            watch("fechaEntrega")
                              ? new Date(watch("fechaEntrega"))
                                  .toISOString()
                                  .split("T")[0]
                              : ""
                          }
                        />
                        {errors.fechaEntrega && (
                          <span className="text-red-500 dark:text-red-400 text-xs">
                            {errors.fechaEntrega.message}
                          </span>
                        )}
                        <Input
                          {...register("rangoHorario")}
                          placeholder={
                            tipoEnvioSeleccionado === "retiro_local"
                              ? "Horario de retiro (opcional)"
                              : "Rango horario (ej: 8-12, 14-18)"
                          }
                          className="w-full"
                          disabled={isSubmitting}
                        />
                        {errors.rangoHorario && (
                          <span className="text-red-500 dark:text-red-400 text-xs">
                            {errors.rangoHorario.message}
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  <div className="space-y-2 bg-card rounded-lg p-4 border border-default-200 shadow-sm">
                    <div className="text-base font-semibold pb-1">
                      Información adicional
                    </div>
                    <div className="text-sm text-gray-600 bg-gray-50 p-2 rounded">
                      <strong>Vendedor:</strong>{" "}
                      {user?.email || "Usuario no identificado"}
                    </div>
                    <Textarea
                      {...register("observaciones")}
                      placeholder="Observaciones adicionales"
                      className="w-full"
                      disabled={isSubmitting}
                    />
                    {errors.observaciones && (
                      <span className="text-red-500 dark:text-red-400 text-xs">
                        {errors.observaciones.message}
                      </span>
                    )}
                  </div>
                </>
              )}
              {tipo === "presupuesto" && (
                <div className="space-y-2 bg-card rounded-lg p-4 border border-default-200 shadow-sm">
                  <div className="text-base font-semibold pb-1">
                    Información de envío
                  </div>
                  <select
                    {...register("tipoEnvio")}
                    className="w-full px-3 flex justify-between items-center read-only:bg-background disabled:cursor-not-allowed disabled:opacity-50 transition duration-300 border-default-300 text-default-500 focus:outline-hidden focus:border-default-500/50 disabled:bg-default-200 placeholder:text-accent-foreground/50 [&>svg]:stroke-default-600 border rounded-lg h-10 text-sm"
                    disabled={isSubmitting}
                  >
                    <option value="">Tipo de envío...</option>
                    <option value="retiro_local">Retiro en local</option>
                    <option value="envio_domicilio">Envío a domicilio</option>
                    <option value="flete_externo">Envío por flete externo</option>
                  </select>
                  {errors.tipoEnvio && (
                    <span className="text-red-500 dark:text-red-400 text-xs">
                      {errors.tipoEnvio.message}
                    </span>
                  )}
                  {tipoEnvio &&
                    tipoEnvio !== "retiro_local" && (
                      <Input
                        {...register("costoEnvio")}
                        placeholder="Costo de envío"
                        type="number"
                        className="w-full"
                        disabled={isSubmitting}
                        min={0}
                      />
                    )}
                  {errors.costoEnvio && (
                    <span className="text-red-500 dark:text-red-400 text-xs">
                      {errors.costoEnvio.message}
                    </span>
                  )}
                  {tipoEnvio && (
                    <>
                      <Input
                        {...register("fechaEntrega")}
                        placeholder={
                          tipoEnvio === "retiro_local"
                            ? "Fecha de retiro (opcional)"
                            : "Fecha de entrega"
                        }
                        type="date"
                        className="w-full"
                        disabled={isSubmitting}
                        value={
                          watch("fechaEntrega")
                            ? new Date(watch("fechaEntrega"))
                                .toISOString()
                                .split("T")[0]
                            : ""
                        }
                      />
                      {errors.fechaEntrega && (
                        <span className="text-red-500 dark:text-red-400 text-xs">
                          {errors.fechaEntrega.message}
                        </span>
                      )}
                      <Input
                        {...register("rangoHorario")}
                        placeholder={
                          tipoEnvio === "retiro_local"
                            ? "Horario de retiro (opcional)"
                            : "Rango horario (ej: 8-12, 14-18)"
                        }
                        className="w-full"
                        disabled={isSubmitting}
                      />
                      {errors.rangoHorario && (
                        <span className="text-red-500 dark:text-red-400 text-xs">
                          {errors.rangoHorario.message}
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}
            </section>

            {/* Sección Condiciones de pago y entrega - ÚLTIMA */}
            {tipo === "venta" && (
              <section className="bg-card rounded-xl p-6 border border-default-200 dark:border-default-700 shadow flex flex-col gap-4 mb-2">
                <label className="font-semibold text-base flex items-center gap-2">
                  <Icon
                    icon="heroicons:credit-card"
                    className="w-5 h-5 text-primary dark:text-primary-300"
                  />{" "}
                  Condiciones de pago y entrega
                </label>
                <div className="space-y-2 bg-card rounded-lg p-4 border border-default-200 shadow-sm">
                  <select
                    {...register("formaPago")}
                    className="w-full px-3 flex justify-between items-center read-only:bg-background disabled:cursor-not-allowed disabled:opacity-50 transition duration-300 border-default-300 text-default-500 focus:outline-hidden focus:border-default-500/50 disabled:bg-default-200 placeholder:text-accent-foreground/50 [&>svg]:stroke-default-600 border rounded-lg h-10 text-sm"
                    disabled={isSubmitting}
                  >
                    <option value="">Forma de pago...</option>
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                    <option value="tarjeta">Tarjeta</option>
                    <option value="cheque">Cheque</option>
                    <option value="otro">Otro</option>
                  </select>
                  {errors.formaPago && (
                    <span className="text-red-500 dark:text-red-400 text-xs">
                      {errors.formaPago.message}
                    </span>
                  )}
                  <div className="flex items-center gap-4 mt-2">
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" id="pagoPendiente" {...register("pagoPendiente")} />
                      <span className="text-sm">¿Pago pendiente?</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="pagoParcial"
                        {...register("pagoParcial")}
                        disabled={watch("pagoPendiente")}
                      />
                      <span className="text-sm">¿Pago parcial?</span>
                    </label>
                  </div>
                  {watch("pagoParcial") && !watch("pagoPendiente") && (
                    <>
                      <Input
                        type="number"
                        min={0}
                        placeholder="Monto abonado"
                        {...register("montoAbonado")}
                        className="w-full"
                        disabled={isSubmitting}
                      />
                      <div className="text-sm text-gray-600">
                        Resta: $
                        {(total - (watch("montoAbonado") || 0)).toFixed(2)}
                      </div>
                      {errors.montoAbonado && (
                        <span className="text-red-500 dark:text-red-400 text-xs">
                          {errors.montoAbonado.message}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Totales y acciones - bloque normal */}
        <div className="bg-card space-y-4 rounded-b-xl border-t border-default-100 p-3 md:p-4">
          <div className="flex flex-col items-end gap-2">
            <div className="bg-primary/5 dark:bg-primary/10 border border-primary/20 rounded-lg px-6 py-3 flex flex-col md:flex-row gap-4 md:gap-8 text-lg shadow-sm w-full md:w-auto font-semibold">
              <div>
                Subtotal:{" "}
                <span className="font-bold">
                  ${formatearNumeroArgentino(subtotalBase)}
                </span>
              </div>
              <div>
                Descuento:{" "}
                <span className="font-bold">
                  ${formatearNumeroArgentino(descuentoTotal)}
                </span>
              </div>
              <div className="flex flex-col gap-1 min-w-[220px]">
                <div className="text-sm font-semibold text-default-700 dark:text-default-200">
                  Descuento adicional
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={descuentoExtraTipo}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDescuentoExtraTipo(v);
                      if (v === "none") setDescuentoExtraValor("");
                    }}
                    className="h-9 rounded-md border border-default-300 bg-white dark:bg-gray-800 px-2 text-sm"
                    disabled={isSubmitting}
                  >
                    <option value="none">Sin</option>
                    <option value="porcentaje">%</option>
                    <option value="monto">$</option>
                  </select>
                  <Input
                    value={descuentoExtraValor}
                    onChange={(e) => setDescuentoExtraValor(e.target.value)}
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder={descuentoExtraTipo === "porcentaje" ? "0-100" : "0"}
                    className="h-9 w-[140px]"
                    disabled={isSubmitting || descuentoExtraTipo === "none"}
                  />
                </div>
                {descuentoExtraTipo !== "none" && (
                  <div className="text-xs text-default-600 dark:text-default-300">
                    Aplica:{" "}
                    <span className="font-bold">
                      ${formatearNumeroArgentino(descuentoExtraMonto)}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1 min-w-[220px]">
                <div className="text-sm font-semibold text-default-700 dark:text-default-200">
                  IVA
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={ivaTipo}
                    onChange={(e) => setIvaTipo(e.target.value)}
                    className="h-9 rounded-md border border-default-300 bg-white dark:bg-gray-800 px-2 text-sm"
                    disabled={isSubmitting}
                  >
                    <option value="none">Sin</option>
                    <option value="porcentaje">%</option>
                  </select>
                  <Input
                    value={ivaPorcentaje}
                    onChange={(e) => setIvaPorcentaje(e.target.value)}
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    placeholder="0-100"
                    className="h-9 w-[140px]"
                    disabled={isSubmitting || ivaTipo === "none"}
                  />
                </div>
                {ivaTipo !== "none" && (
                  <div className="text-xs text-default-600 dark:text-default-300">
                    Aplica:{" "}
                    <span className="font-bold">
                      ${formatearNumeroArgentino(ivaTotal)}
                    </span>
                  </div>
                )}
              </div>
              {costoEnvioCalculado > 0 && (
                <div>
                  Costo de envío:{" "}
                  <span className="font-bold">
                    ${formatearNumeroArgentino(costoEnvioCalculado)}
                  </span>
                </div>
              )}
              <div>
                Total:{" "}
                <span className="font-bold text-primary">
                  ${formatearNumeroArgentino(total)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-end pt-4 bg-card">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              className="w-full sm:w-auto hover:bg-gray-100 dark:hover:bg-default-700 rounded-md px-4 sm:px-6 py-2 text-sm sm:text-base"
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="default"
              className="w-full sm:w-auto shadow-md min-w-[160px] rounded-md px-4 sm:px-6 py-2 text-sm sm:text-base font-semibold"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Guardando...
                </>
              ) : (
                `Guardar ${tipo === "presupuesto" ? "Presupuesto" : "Venta"}`
              )}
            </Button>
          </div>
        </div>
      </form>

      <Dialog open={openNuevoCliente} onOpenChange={setOpenNuevoCliente}>
        <DialogContent className="w-[95vw] max-w-[600px] max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <Icon icon="heroicons:user-plus" className="w-6 h-6" />
              Agregar Cliente
            </DialogTitle>
            <DialogDescription className="text-base text-default-600">
              Complete los datos del nuevo cliente para agregarlo al sistema.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col h-full">
            {/* Pestañas */}
            <div className="flex border-b border-gray-200 mb-4">
              <button
                type="button"
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === "datos"
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
                onClick={() => setActiveTab("datos")}
              >
                Datos Básicos
              </button>
              <button
                type="button"
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === "ubicacion"
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
                onClick={() => setActiveTab("ubicacion")}
              >
                Ubicación
              </button>
              <button
                type="button"
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === "adicional"
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
                onClick={() => setActiveTab("adicional")}
              >
                Adicional
              </button>
            </div>

            {/* Contenido de las pestañas */}
            <div className="flex-1 overflow-y-auto">
              {activeTab === "datos" && (
                <div className="space-y-4">
                  {/* Checkbox para cliente antiguo */}
                  <div className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                    <input
                      type="checkbox"
                      id="esClienteViejo"
                      checked={nuevoCliente.esClienteViejo}
                      onChange={(e) =>
                        setNuevoCliente({
                          ...nuevoCliente,
                          esClienteViejo: e.target.checked,
                        })
                      }
                      className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
                    />
                    <label
                      htmlFor="esClienteViejo"
                      className="text-sm font-medium text-blue-800 dark:text-blue-200"
                    >
                      ¿Es un cliente antiguo?
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Nombre *
                      </label>
                      <Input
                        placeholder="Nombre completo"
                        className="w-full"
                        value={nuevoCliente.nombre}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            nombre: e.target.value,
                          })
                        }
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        CUIT / DNI
                      </label>
                      <Input
                        placeholder="CUIT o DNI"
                        className="w-full"
                        value={nuevoCliente.cuit || ""}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            cuit: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Teléfono *
                      </label>
                      <Input
                        placeholder="Teléfono"
                        className="w-full"
                        value={nuevoCliente.telefono}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            telefono: e.target.value,
                          })
                        }
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Email
                      </label>
                      <Input
                        placeholder="Email"
                        type="email"
                        className="w-full"
                        value={nuevoCliente.email}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            email: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Dirección *
                      </label>
                      <Input
                        placeholder="Dirección completa"
                        className="w-full"
                        value={nuevoCliente.direccion}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            direccion: e.target.value,
                          })
                        }
                        required
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "ubicacion" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Localidad
                      </label>
                      <Input
                        placeholder="Localidad"
                        className="w-full"
                        value={nuevoCliente.localidad || ""}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            localidad: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Partido
                      </label>
                      <Input
                        placeholder="Partido"
                        className="w-full"
                        value={nuevoCliente.partido || ""}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            partido: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Barrio
                      </label>
                      <Input
                        placeholder="Barrio"
                        className="w-full"
                        value={nuevoCliente.barrio || ""}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            barrio: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Área
                      </label>
                      <Input
                        placeholder="Área"
                        className="w-full"
                        value={nuevoCliente.area || ""}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            area: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Lote
                      </label>
                      <Input
                        placeholder="Lote"
                        className="w-full"
                        value={nuevoCliente.lote || ""}
                        onChange={(e) =>
                          setNuevoCliente({
                            ...nuevoCliente,
                            lote: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "adicional" && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Descripción
                    </label>
                    <Textarea
                      placeholder="Información adicional sobre el cliente"
                      className="w-full min-h-[120px]"
                      value={nuevoCliente.descripcion || ""}
                      onChange={(e) =>
                        setNuevoCliente({
                          ...nuevoCliente,
                          descripcion: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Navegación y botones */}
            <div className="flex items-center justify-between pt-4 border-t border-gray-200">
              <div className="flex gap-2">
                {activeTab !== "datos" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (activeTab === "ubicacion") setActiveTab("datos");
                      if (activeTab === "adicional") setActiveTab("ubicacion");
                    }}
                    className="text-sm"
                  >
                    Anterior
                  </Button>
                )}
                {activeTab !== "adicional" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (activeTab === "datos") setActiveTab("ubicacion");
                      if (activeTab === "ubicacion") setActiveTab("adicional");
                    }}
                    disabled={
                      (activeTab === "datos" &&
                        (!nuevoCliente.nombre ||
                          !nuevoCliente.direccion ||
                          !nuevoCliente.telefono)) ||
                      (activeTab === "ubicacion" &&
                        (!nuevoCliente.nombre ||
                          !nuevoCliente.direccion ||
                          !nuevoCliente.telefono))
                    }
                    className="text-sm"
                  >
                    Siguiente
                  </Button>
                )}
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => setOpenNuevoCliente(false)}
                  className="text-sm"
                >
                  Cancelar
                </Button>
                <Button
                  variant="default"
                  onClick={async () => {
                    if (
                      !nuevoCliente.nombre ||
                      !nuevoCliente.direccion ||
                      !nuevoCliente.telefono
                    ) {
                      alert("Nombre, dirección y teléfono son obligatorios");
                      return;
                    }
                    const clienteObj = {
                      nombre: nuevoCliente.nombre,
                      cuit: nuevoCliente.cuit || "",
                      direccion: nuevoCliente.direccion,
                      telefono: nuevoCliente.telefono,
                      email: nuevoCliente.email || "",
                      localidad: nuevoCliente.localidad || "",
                      partido: nuevoCliente.partido || "",
                      barrio: nuevoCliente.barrio || "",
                      area: nuevoCliente.area || "",
                      lote: nuevoCliente.lote || "",
                      descripcion: nuevoCliente.descripcion || "",
                      esClienteViejo: nuevoCliente.esClienteViejo || false,
                    };
                    const docRef = await addDoc(
                      collection(db, "clientes"),
                      clienteObj
                    );
                    setClientesState([
                      ...clientesState,
                      { ...clienteObj, id: docRef.id },
                    ]);
                    setClienteId(docRef.id);
                    setNuevoCliente({
                      nombre: "",
                      cuit: "",
                      direccion: "",
                      telefono: "",
                      email: "",
                      localidad: "",
                      partido: "",
                      barrio: "",
                      area: "",
                      lote: "",
                      descripcion: "",
                      esClienteViejo: false,
                    });
                    setOpenNuevoCliente(false);
                    setDropdownClientesOpen(false);
                  }}
                  disabled={
                    !nuevoCliente.nombre ||
                    !nuevoCliente.direccion ||
                    !nuevoCliente.telefono
                  }
                  className="text-sm"
                >
                  Guardar Cliente
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export { FormularioVentaPresupuesto };
