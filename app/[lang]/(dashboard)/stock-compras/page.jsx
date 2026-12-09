"use client";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Plus, ArrowDown, ArrowUp, RefreshCw, Loader2, CheckCircle, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { db, auth, onAuthStateChangedFirebase } from "@/lib/firebase";
import { collection, addDoc, doc, updateDoc, increment, serverTimestamp, onSnapshot, query, orderBy, getDoc, runTransaction } from "firebase/firestore";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import { exportRowsToFile } from "@/lib/utils";
import { shouldHideStockActions } from "@/lib/access-control";
import ExportFormatDialog from "@/components/ui/export-format-dialog";

const padDatePart = (value) => String(value).padStart(2, "0");
const formatDateInputLocal = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;
};
const parseIsoDateStart = (isoDate) => {
  if (!isoDate) return null;
  const [year, month, day] = String(isoDate).split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 0, 0, 0, 0);
};
const parseIsoDateEnd = (isoDate) => {
  if (!isoDate) return null;
  const [year, month, day] = String(isoDate).split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 23, 59, 59, 999);
};
const normalizeMovementDate = (value) => {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date?.getTime?.()) ? null : date;
};

function StockComprasPage() {
  const params = useParams();
  const lang = params?.lang || "es";
  const searchParams = useSearchParams();
  const [tab, setTab] = useState("inventario");
  const [openMov, setOpenMov] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [filtroMov, setFiltroMov] = useState("");
  const [productos, setProductos] = useState([]);
  const [ventas, setVentas] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [loadingProd, setLoadingProd] = useState(true);
  const [loadingMov, setLoadingMov] = useState(true);
  const [error, setError] = useState(null);
  
  // Formulario movimiento
  const [movProductoId, setMovProductoId] = useState("");
  const [movTipo, setMovTipo] = useState("entrada");
  const [movCantidad, setMovCantidad] = useState("");
  const [movObs, setMovObs] = useState("");
  const [movStatus, setMovStatus] = useState(null);
  const [movMsg, setMovMsg] = useState("");
  const [movLoading, setMovLoading] = useState(false);
  // Ajuste avanzado
  const [ajusteAbsoluto, setAjusteAbsoluto] = useState(false);
  const [stockFinal, setStockFinal] = useState("");
  const [movMotivo, setMovMotivo] = useState("");
  // Usuario autenticado
  const [usuario, setUsuario] = useState(null);
  const hideStockActions = shouldHideStockActions(usuario);

  // Estado para proveedores y buscador dinámico
  const [proveedores, setProveedores] = useState([]);
  const [buscadorMov, setBuscadorMov] = useState("");

  // Estado para modal de detalle de producto
  const [detalleProducto, setDetalleProducto] = useState(null);
  const [detalleMovimientos, setDetalleMovimientos] = useState([]);
  const [detalleOpen, setDetalleOpen] = useState(false);

  // Estados para filtros avanzados
  const [categoriaId, setCategoriaId] = useState("");
  const [filtroTipoMadera, setFiltroTipoMadera] = useState("");
  const [filtroSubCategoria, setFiltroSubCategoria] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");

  // Estados para paginación optimizada
  const [paginaActual, setPaginaActual] = useState(1);
  const [productosPorPagina] = useState(20);
  const [isLoadingPagination, setIsLoadingPagination] = useState(false);

  // Estados para paginación de movimientos
  const [paginaActualMov, setPaginaActualMov] = useState(1);
  const [movimientosPorPagina, setMovimientosPorPagina] = useState(15);
  const [isLoadingPaginationMov, setIsLoadingPaginationMov] = useState(false);
  const [exportDialog, setExportDialog] = useState({ open: false, type: null });
  const [exportingFormat, setExportingFormat] = useState(null);
  const fechaHoyISO = useMemo(() => formatDateInputLocal(new Date()), []);
  const fechaInicioMesISO = useMemo(() => {
    const now = new Date();
    return formatDateInputLocal(new Date(now.getFullYear(), now.getMonth(), 1));
  }, []);
  const [fechaDesdeMov, setFechaDesdeMov] = useState(fechaInicioMesISO);
  const [fechaHastaMov, setFechaHastaMov] = useState(fechaHoyISO);
  const [rangoRapidoMov, setRangoRapidoMov] = useState("month");

  // Cargar productos en tiempo real
  useEffect(() => {
    setLoadingProd(true);
    const q = query(collection(db, "productos"), orderBy("nombre"));
    const unsub = onSnapshot(q, (snap) => {
      setProductos(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      setLoadingProd(false);
    }, (err) => {
      setError("Error al cargar productos: " + err.message);
      setLoadingProd(false);
    });
    return () => unsub();
  }, []);

  // Filtrar automáticamente cuando hay parámetro producto en la URL
  useEffect(() => {
    const productoId = searchParams.get("producto");
    if (productoId && productos.length > 0) {
      // Buscar el producto por ID
      const producto = productos.find(p => p.id === productoId);
      if (producto) {
        // Establecer el nombre del producto en el filtro para que se vea en el input
        const nombreProducto = producto.nombre || "";
        setFiltro(nombreProducto);
        // Cambiar a la pestaña de inventario si no está ahí
        setTab("inventario");
        // Resetear página a la primera para asegurar que el producto sea visible
        setPaginaActual(1);
        // Limpiar otros filtros que puedan interferir
        setCategoriaId("");
        setFiltroTipoMadera("");
        setFiltroSubCategoria("");
        setFiltroEstado("");
        
        // Hacer scroll al input de búsqueda después de un pequeño delay para que se renderice
        setTimeout(() => {
          const inputElement = document.querySelector('input[placeholder="Buscar producto..."]');
          if (inputElement) {
            inputElement.focus();
            inputElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 150);
      }
    } else if (!productoId && filtro) {
      // Si se elimina el parámetro producto de la URL, limpiar el filtro solo si fue establecido automáticamente
      // Esto evita limpiar el filtro si el usuario está buscando manualmente
    }
  }, [searchParams, productos]);

  // Cargar movimientos en tiempo real
  useEffect(() => {
    setLoadingMov(true);
    const q = query(collection(db, "movimientos"), orderBy("fecha", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setMovimientos(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      setLoadingMov(false);
    }, (err) => {
      setError("Error al cargar movimientos: " + err.message);
      setLoadingMov(false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, "ventas"));
    const unsub = onSnapshot(q, (snap) => {
      setVentas(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return () => unsub();
  }, []);

  // Escuchar usuario autenticado
  useEffect(() => {
    const unsub = onAuthStateChangedFirebase((u) => setUsuario(u));
    return () => unsub && unsub();
  }, []);

  // Cargar proveedores
  useEffect(() => {
    const q = query(collection(db, "proveedores"));
    const unsub = onSnapshot(q, (snap) => {
      setProveedores(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return () => unsub();
  }, []);

  // Cantidad numérica parseada (evita que "" se convierta en 0)
  const movCantidadNum = movCantidad === "" ? NaN : Number(movCantidad);

  // Al seleccionar producto, prellenar costo
  useEffect(() => {
    const prod = productos.find(p => p.id === movProductoId);
    // setMovCosto(prod ? prod.costo : ""); // Eliminado
  }, [movProductoId, productos]);

  // Función profesional para registrar movimiento y actualizar stock
  async function registrarMovimiento({ productoId, tipo, cantidad, usuario, observaciones, modoAjuste, stockFinalDeseado, motivo }) {
    if (hideStockActions) {
      throw new Error("No tenés permisos para modificar stock.");
    }
    try {
      const productoRef = doc(db, "productos", productoId);
      await runTransaction(db, async (t) => {
        const snap = await t.get(productoRef);
        if (!snap.exists()) throw new Error("Producto no encontrado");
        const producto = snap.data();
        const stockActual = Number(producto.stock) || 0;

        let delta = 0;
        if (tipo === "entrada") {
          delta = Math.abs(Number(cantidad));
        } else if (tipo === "salida") {
          delta = -Math.abs(Number(cantidad));
        } else if (tipo === "ajuste") {
          if (modoAjuste === "absoluto") {
            const final = Math.max(0, Number(stockFinalDeseado));
            delta = final - stockActual;
          } else {
            delta = Number(cantidad);
          }
        }

        const nuevoStock = stockActual + delta;
        if (nuevoStock < 0) throw new Error("El stock resultante no puede ser negativo");

        const movRef = doc(collection(db, "movimientos"));
        const nowTs = serverTimestamp();
        t.set(movRef, {
          productoId,
          tipo,
          cantidad: Number(cantidad) || 0,
          modoAjuste: tipo === "ajuste" ? (modoAjuste || "delta") : null,
          stockAntes: stockActual,
          stockDelta: delta,
          stockDespues: nuevoStock,
          stockActualProducto: nuevoStock,
          stockFinalDeseado: modoAjuste === "absoluto" ? Number(stockFinalDeseado) : null,
          motivo: motivo || "",
          usuario: usuario?.displayName || usuario?.email || "Sistema",
          usuarioUid: usuario?.uid || "",
          usuarioEmail: usuario?.email || "",
          observaciones,
          fecha: nowTs,
          categoria: producto.categoria,
          nombreProducto: producto.nombre,
          numeroPedido: null,
          importeProducto:
            Math.abs(Number(cantidad) || 0) *
            Number(
              producto.precioVenta ??
                producto.valorVenta ??
                producto.precioPorPie ??
                0
            ),
          costoUnitario: Number(
            producto.costo ??
              producto.valorCompra ??
              producto.Costo ??
              0
          ),
          costoTotal:
            Math.abs(Number(cantidad) || 0) *
            Number(
              producto.costo ??
                producto.valorCompra ??
                producto.Costo ??
                0
            ),
          origen: "manual",
        });

        t.update(productoRef, {
          stock: nuevoStock,
          fechaActualizacion: nowTs,
        });
      });

      return true;
    } catch (e) {
      throw e;
    }
  }

  // Resetear página cuando cambian los filtros
  useEffect(() => {
    setPaginaActual(1);
  }, [categoriaId, filtro, filtroTipoMadera, filtroSubCategoria, filtroEstado]);

  // Función para normalizar texto (eliminar espacios y convertir a minúsculas)
  const normalizarTexto = useCallback((texto) => {
    if (!texto) return "";
    return texto.toLowerCase().replace(/\s+/g, '');
  }, []);
  const toNumberLoose = useCallback((value) => {
    if (value === null || value === undefined) return 0;
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    if (typeof value === "string") {
      const raw = value.trim();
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
      } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
        s = s.replace(/\./g, "");
      }
      const parsed = Number(s);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }, []);
  const obtenerUsuarioMostrado = useCallback((usuarioValor, usuarioEmailValor) => {
    const email = String(usuarioEmailValor || usuarioValor || "").trim().toLowerCase();
    if (email === "esteban@nativarevestimientos.com.ar") return "Esteban";
    if (email === "javier@nativarevestimientos.com.ar") return "Javier";
    if (email && email.includes("@")) return "Sistema";
    const usuarioTexto = String(usuarioValor || "").trim();
    if (!usuarioTexto) return "Sistema";
    const normalizado = usuarioTexto.toLowerCase();
    if (normalizado === "esteban") return "Esteban";
    if (normalizado === "javier") return "Javier";
    if (usuarioTexto.includes("@")) return "Sistema";
    return "Sistema";
  }, []);
  const formatearStockMovimiento = (movimiento) => {
    const stockInferido = stockInferidoPorMovimiento.get(movimiento?.id);
    const stockCatalogoActual = Number.isFinite(Number(movimiento?.stockCatalogoActual))
      ? Number(movimiento.stockCatalogoActual)
      : null;
    const stockDelta = Number.isFinite(Number(movimiento?.stockDeltaReal))
      ? Number(movimiento?.stockDeltaReal)
      : Number.isFinite(Number(movimiento?.stockDelta))
        ? Number(movimiento?.stockDelta)
        : movimiento?.tipo === "entrada"
          ? Math.abs(Number(movimiento?.cantidad) || 0)
          : movimiento?.tipo === "salida"
            ? -Math.abs(Number(movimiento?.cantidad) || 0)
            : movimiento?.tipo === "ajuste"
              ? Number(movimiento?.cantidad) || 0
              : null;
    const stockDespues = Number.isFinite(Number(movimiento?.stockDespuesReal))
      ? Number(movimiento?.stockDespuesReal)
      : Number.isFinite(Number(stockInferido?.stockDespues))
        ? Number(stockInferido.stockDespues)
        : Number.isFinite(Number(movimiento?.stockDespues))
          ? Number(movimiento?.stockDespues)
          : Number.isFinite(Number(movimiento?.stockActualProductoReal))
            ? Number(movimiento?.stockActualProductoReal)
            : Number.isFinite(Number(movimiento?.stockActualProducto))
              ? Number(movimiento?.stockActualProducto)
              : null;
    const stockAntes = Number.isFinite(Number(movimiento?.stockAntesReal))
      ? Number(movimiento?.stockAntesReal)
      : Number.isFinite(Number(stockInferido?.stockAntes))
        ? Number(stockInferido.stockAntes)
        : Number.isFinite(Number(movimiento?.stockAntes))
          ? Number(movimiento?.stockAntes)
          : (Number.isFinite(Number(stockDespues)) && Number.isFinite(Number(stockDelta)))
            ? Number(stockDespues) - Number(stockDelta)
            : null;
    const cantidad = Math.abs(Number(movimiento?.cantidad) || 0);
    if (movimiento?.tipo === "salida" && Number.isFinite(Number(stockCatalogoActual))) {
      const quedo = Number(stockCatalogoActual);
      const habia = quedo + cantidad;
      return `Salió ${cantidad} | Había ${habia} | Quedó ${quedo}`;
    }
    if (Number.isFinite(Number(stockAntes)) && Number.isFinite(Number(stockDespues))) {
      if (movimiento?.tipo === "entrada" || movimiento?.tipo === "salida") {
        return `${movimiento?.tipo === "salida" ? "Salió" : "Ingresó"} ${cantidad} | Había ${stockAntes} | Quedó ${stockDespues}`;
      }
      return `${stockAntes} → ${stockDespues}`;
    }
    if (Number.isFinite(Number(stockDelta))) return `${stockDelta >= 0 ? "+" : ""}${stockDelta}`;
    return "-";
  };
  const obtenerDeltaCantidadOriginal = (movimiento) => {
    if (Number.isFinite(Number(movimiento?.stockDeltaReal))) return Number(movimiento.stockDeltaReal);
    if (Number.isFinite(Number(movimiento?.stockDelta))) return Number(movimiento.stockDelta);
    if (movimiento?.tipo === "entrada") return Math.abs(Number(movimiento?.cantidad) || 0);
    if (movimiento?.tipo === "salida") return -Math.abs(Number(movimiento?.cantidad) || 0);
    if (movimiento?.tipo === "ajuste") return Number(movimiento?.cantidad) || 0;
    return null;
  };

  // Inferencia de stock por movimiento usando el stock actual del producto como ancla
  const stockInferidoPorMovimiento = useMemo(() => {
    const productoPorId = new Map(productos.map((p) => [p.id, p]));
    const movimientosPorProducto = new Map();

    const obtenerFechaMs = (m) => {
      const fecha = m?.fecha?.toDate ? m.fecha.toDate() : (m?.fecha ? new Date(m.fecha) : null);
      const ms = fecha?.getTime?.();
      return Number.isFinite(ms) ? ms : 0;
    };

    const obtenerDelta = (m) => {
      if (Number.isFinite(Number(m?.stockDeltaReal))) return Number(m.stockDeltaReal);
      if (Number.isFinite(Number(m?.stockDelta))) return Number(m.stockDelta);
      if (m?.tipo === "entrada") return Math.abs(Number(m?.cantidad) || 0);
      if (m?.tipo === "salida") return -Math.abs(Number(m?.cantidad) || 0);
      if (m?.tipo === "ajuste") return Number(m?.cantidad) || 0;
      return null;
    };

    for (const m of movimientos) {
      if (!m?.id || !m?.productoId) continue;
      const delta = obtenerDelta(m);
      if (!Number.isFinite(Number(delta))) continue;
      if (!movimientosPorProducto.has(m.productoId)) movimientosPorProducto.set(m.productoId, []);
      movimientosPorProducto.get(m.productoId).push({
        id: m.id,
        fechaMs: obtenerFechaMs(m),
        delta: Number(delta),
      });
    }

    const inferidos = new Map();
    for (const [productoId, lista] of movimientosPorProducto.entries()) {
      lista.sort((a, b) => (b.fechaMs - a.fechaMs) || String(b.id).localeCompare(String(a.id)));
      const stockActualProducto = Number(productoPorId.get(productoId)?.stock ?? 0);
      let stockDespuesCursor = Number.isFinite(Number(stockActualProducto)) ? Number(stockActualProducto) : 0;

      for (const item of lista) {
        const stockDespues = stockDespuesCursor;
        const stockAntes = stockDespues - item.delta;
        inferidos.set(item.id, { stockAntes, stockDespues });
        stockDespuesCursor = stockAntes;
      }
    }

    return inferidos;
  }, [movimientos, productos]);

  // Inventario filtrado optimizado con useMemo
  const productosFiltrados = useMemo(() => {
    // Obtener productoId de la URL para filtrado directo por ID
    const productoIdFromUrl = searchParams.get("producto");
    
    return productos.filter((p) => {
      // Si hay un productoId en la URL, filtrar directamente por ID (prioridad máxima)
      // Ignorar todos los demás filtros cuando hay productoId en URL
      if (productoIdFromUrl) {
        return p.id === productoIdFromUrl;
      }
      
      // Si no hay productoId en URL, usar el filtro de búsqueda normal
      // Normalizar el término de búsqueda
      const filtroNormalizado = normalizarTexto(filtro || "");
      
      // Normalizar el nombre del producto
      const nombreNormalizado = normalizarTexto(p.nombre || "");
      
      // Normalizar el código del producto
      const codigoNormalizado = normalizarTexto(p.codigo || "");

      // Filtro por categoría
      const cumpleCategoria = categoriaId ? p.categoria === categoriaId : true;

      // Filtro por búsqueda de texto con lógica mejorada
      let cumpleFiltro = !filtro;
      
      if (filtro) {
        // Si la búsqueda termina con punto, usar búsqueda dinámica (starts with)
        if (filtroNormalizado.endsWith('.')) {
          const busquedaSinPunto = filtroNormalizado.slice(0, -1);
          cumpleFiltro = 
            nombreNormalizado.startsWith(busquedaSinPunto) ||
            codigoNormalizado.startsWith(busquedaSinPunto);
        } else {
          // Búsqueda normal: incluye el texto en cualquier parte
          cumpleFiltro = 
            nombreNormalizado.includes(filtroNormalizado) ||
            codigoNormalizado.includes(filtroNormalizado);
        }
      }

      // Filtro específico por tipo de madera
      const cumpleTipoMadera =
        categoriaId !== "Maderas" ||
        filtroTipoMadera === "" ||
        p.tipoMadera === filtroTipoMadera;

      // Filtro específico por subcategoría de ferretería
      const cumpleSubCategoria =
        categoriaId !== "Ferretería" ||
        filtroSubCategoria === "" ||
        p.subCategoria === filtroSubCategoria;

      // Filtro por estado de stock
      const cumpleEstado = !filtroEstado || (() => {
        const stock = Number(p.stock) || 0;
        const min = Number(p.min) || 0;
        
        switch (filtroEstado) {
          case "sin_stock":
            return stock === 0;
          case "bajo_stock":
            return stock > 0 && stock <= min;
          case "ok_stock":
            return stock > min;
          default:
            return true;
        }
      })();

      return cumpleCategoria && cumpleFiltro && cumpleTipoMadera && cumpleSubCategoria && cumpleEstado;
    }).sort((a, b) => {
      // Si hay un productoId en la URL, poner ese producto primero
      if (productoIdFromUrl) {
        if (a.id === productoIdFromUrl) return -1;
        if (b.id === productoIdFromUrl) return 1;
      }
      
      // Ordenar por stock: primero los que tienen stock, luego los que no
      const stockA = Number(a.stock) || 0;
      const stockB = Number(b.stock) || 0;
      
      if (stockA > 0 && stockB === 0) return -1; // a tiene stock, b no
      if (stockA === 0 && stockB > 0) return 1;  // b tiene stock, a no
      
      // Si ambos tienen stock o ambos no tienen stock, mantener orden original
      return 0;
    });
  }, [productos, categoriaId, filtro, filtroTipoMadera, filtroSubCategoria, filtroEstado, normalizarTexto, searchParams]);

  // Productos paginados optimizados
  const productosPaginados = useMemo(() => {
    const inicio = (paginaActual - 1) * productosPorPagina;
    const fin = inicio + productosPorPagina;
    return productosFiltrados.slice(inicio, fin);
  }, [productosFiltrados, paginaActual, productosPorPagina]);

  // Cálculo de totales optimizados
  const totalProductos = productosFiltrados.length;
  const totalPaginas = Math.ceil(totalProductos / productosPorPagina);

  // Función para cambiar página con feedback visual
  const cambiarPagina = useCallback((nuevaPagina) => {
    if (nuevaPagina < 1 || nuevaPagina > totalPaginas) return;
    
    setIsLoadingPagination(true);
    setPaginaActual(nuevaPagina);
    
    // Simular un pequeño delay para mostrar el feedback visual
    setTimeout(() => {
      setIsLoadingPagination(false);
    }, 300);
  }, [totalPaginas]);

  // Movimientos con join de nombre de producto optimizados
  const movimientosFiltrados = useMemo(() => {
    const inicioDia = parseIsoDateStart(fechaDesdeMov);
    const finDia = parseIsoDateEnd(fechaHastaMov);
    const inicioMs = inicioDia ? inicioDia.getTime() : null;
    const finMs = finDia ? finDia.getTime() : null;
    const ventasMap = new Map(ventas.map(v => [v.id, v]));
    const movimientosVentaKeys = new Set(
      movimientos
        .filter((m) =>
          (m.referencia === "venta" || m.referencia === "edicion_venta") &&
          m.referenciaId &&
          m.productoId
        )
        .map((m) => `${m.referenciaId}::${m.productoId}`)
    );
    const movimientosReconstruidos = ventas.flatMap((venta) => {
      const lineas = Array.isArray(venta?.productos) && venta.productos.length > 0
        ? venta.productos
        : (Array.isArray(venta?.items) ? venta.items : []);
      return lineas
        .filter((linea) => linea?.id)
        .filter((linea) => !movimientosVentaKeys.has(`${venta.id}::${linea.id}`))
        .map((linea) => ({
          id: `virtual-${venta.id}-${linea.id}`,
          productoId: linea.id,
          tipo: "salida",
          cantidad: Number(linea.cantidad) || 0,
          usuario: venta?.vendedor || "Sistema",
          fecha: venta?.fechaCreacion ? new Date(venta.fechaCreacion) : (venta?.fecha ? new Date(venta.fecha) : null),
          referencia: "venta",
          referenciaId: venta.id,
          observaciones: "Salida por venta (reconstruida)",
          productoNombre: linea?.nombre,
          numeroPedido: venta?.numeroPedido || null,
          importeProducto:
            Math.abs(Number(linea?.cantidad) || 0) *
            Number(
              linea?.precio ??
              linea?.precioVenta ??
              linea?.valorVenta ??
              linea?.precioPorPie ??
              0
            ),
        }));
    });

    const calcularImporteFallback = (movimiento) => {
      const venta = ventasMap.get(movimiento.referenciaId);
      if (!venta) return null;
      const lineas = Array.isArray(venta.productos) && venta.productos.length > 0
        ? venta.productos
        : (venta.items || []);
      const linea = lineas.find((l) => l?.id === movimiento.productoId);
      if (!linea) return null;

      const cantidadMovimiento = Math.abs(Number(movimiento.cantidad) || 0);
      if (typeof linea.subtotal === "number" && Number.isFinite(linea.subtotal)) {
        const cantidadLinea = Math.abs(Number(linea.cantidad) || 0);
        if (cantidadLinea > 0) return Number(linea.subtotal) / cantidadLinea * cantidadMovimiento;
      }

      const precioUnitario = Number(
        linea.precio ??
        linea.precioVenta ??
        linea.valorVenta ??
        linea.precioPorPie ??
        0
      );
      return Number.isFinite(precioUnitario) ? precioUnitario * cantidadMovimiento : null;
    };

    return [...movimientos, ...movimientosReconstruidos]
      .map(m => ({
        ...m,
        cantidadNum: Number(m.cantidad) || 0,
        stockDeltaReal:
          Number.isFinite(Number(m.stockDelta))
            ? Number(m.stockDelta)
            : m.tipo === "entrada"
              ? Math.abs(Number(m.cantidad) || 0)
              : m.tipo === "salida"
                ? -Math.abs(Number(m.cantidad) || 0)
                : m.tipo === "ajuste"
                  ? Number(m.cantidad) || 0
                  : 0,
        stockActualProductoReal:
          Number.isFinite(Number(m.stockActualProducto))
            ? Number(m.stockActualProducto)
            : Number.isFinite(Number(m.stockDespues))
              ? Number(m.stockDespues)
              : null,
        stockDespuesReal:
          Number.isFinite(Number(m.stockDespues))
            ? Number(m.stockDespues)
            : Number.isFinite(Number(m.stockActualProducto))
              ? Number(m.stockActualProducto)
              : null,
        stockAntesReal:
          Number.isFinite(Number(m.stockAntes))
            ? Number(m.stockAntes)
            : (
                (Number.isFinite(Number(m.stockDespues)) || Number.isFinite(Number(m.stockActualProducto))) &&
                Number.isFinite(Number(m.stockDelta))
              )
              ? (
                  (Number.isFinite(Number(m.stockDespues))
                    ? Number(m.stockDespues)
                    : Number(m.stockActualProducto)) - Number(m.stockDelta)
                )
              : null,
        productoNombre: productos.find(p => p.id === m.productoId)?.nombre || "(eliminado)",
        stockCatalogoActual: Number(productos.find(p => p.id === m.productoId)?.stock),
        numeroPedidoReal:
          m.numeroPedido ||
          (m.referencia === "venta" ? ventasMap.get(m.referenciaId)?.numeroPedido : null) ||
          "-",
        clienteNombre:
          (m.referencia === "venta" || m.referencia === "edicion_venta")
            ? (ventasMap.get(m.referenciaId)?.cliente?.nombre || "")
            : "",
        pedidoEtiqueta:
          (m.referencia === "venta" || m.referencia === "edicion_venta")
            ? `VENTA ${ (m.numeroPedido || ventasMap.get(m.referenciaId)?.numeroPedido) || "-" }${ (ventasMap.get(m.referenciaId)?.cliente?.nombre ? ` - ${ventasMap.get(m.referenciaId)?.cliente?.nombre}` : "") }`
            : (m.referencia === "presupuesto"
              ? `PRESUP ${ (m.numeroPedido || "-") }`
              : (m.numeroPedido || "-")),
        entidadEtiqueta:
          (m.referencia === "venta" || m.referencia === "edicion_venta")
            ? `${(ventasMap.get(m.referenciaId)?.cliente?.nombre || "PROVEEDOR")} - ${m.numeroPedido || ventasMap.get(m.referenciaId)?.numeroPedido || "-"}`
            : (m.numeroPedido || "PROVEEDOR"),
        importeProductoReal:
          Number.isFinite(Number(m.importeProducto))
            ? Number(m.importeProducto)
            : m.referencia === "venta"
              ? calcularImporteFallback(m)
              : null,
        costoUnitarioReal:
          toNumberLoose(m.costoUnitario) > 0
            ? toNumberLoose(m.costoUnitario)
            : toNumberLoose(
                productos.find(p => p.id === m.productoId)?.costo ??
                productos.find(p => p.id === m.productoId)?.valorCompra ??
                productos.find(p => p.id === m.productoId)?.Costo ??
                0
              ),
        costoTotalReal:
          toNumberLoose(m.costoTotal) > 0
            ? toNumberLoose(m.costoTotal)
            : Math.abs(Number(m.cantidad) || 0) *
              (toNumberLoose(m.costoUnitario) > 0
                ? toNumberLoose(m.costoUnitario)
                : toNumberLoose(
                    productos.find(p => p.id === m.productoId)?.costo ??
                    productos.find(p => p.id === m.productoId)?.valorCompra ??
                    productos.find(p => p.id === m.productoId)?.Costo ??
                    0
                  )),
        usuarioMostrado: obtenerUsuarioMostrado(m.usuario, m.usuarioEmail),
        detalleHref:
          m.referenciaId && (m.referencia === "venta" || m.referencia === "edicion_venta")
            ? `/${lang}/ventas/${m.referenciaId}`
            : m.referenciaId && m.referencia === "presupuesto"
              ? `/${lang}/presupuestos/${m.referenciaId}`
              : null,
      }))
      .filter(m => {
        const filtroNormalizado = normalizarTexto(filtroMov || "");
        const nombreNormalizado = normalizarTexto(m.productoNombre || "");
        const usuarioNormalizado = normalizarTexto(m.usuarioMostrado || m.usuario || "");
        const entidadNormalizada = normalizarTexto(m.entidadEtiqueta || "");
        const pedidoNormalizado = normalizarTexto(m.numeroPedidoReal || "");
        const observacionesNormalizadas = normalizarTexto(m.observaciones || "");
        const tipoNormalizado = normalizarTexto(m.tipo || "");

        const coincideTexto = !filtroNormalizado || (
          nombreNormalizado.includes(filtroNormalizado) ||
          usuarioNormalizado.includes(filtroNormalizado) ||
          entidadNormalizada.includes(filtroNormalizado) ||
          pedidoNormalizado.includes(filtroNormalizado) ||
          observacionesNormalizadas.includes(filtroNormalizado) ||
          tipoNormalizado.includes(filtroNormalizado)
        );

        const fechaMovimiento = normalizeMovementDate(m.fecha);
        const fechaMovimientoMs = fechaMovimiento ? fechaMovimiento.getTime() : null;
        const coincideDesde =
          inicioMs === null ||
          (fechaMovimientoMs !== null && fechaMovimientoMs >= inicioMs);
        const coincideHasta =
          finMs === null ||
          (fechaMovimientoMs !== null && fechaMovimientoMs <= finMs);

        return coincideTexto && coincideDesde && coincideHasta;
      });
  }, [movimientos, productos, ventas, filtroMov, normalizarTexto, fechaDesdeMov, fechaHastaMov, lang, obtenerUsuarioMostrado, toNumberLoose]);

  const exportarInventario = async () => {
    setExportDialog({ open: true, type: "inventario" });
  };

  const exportarMovimientos = async () => {
    setExportDialog({ open: true, type: "movimientos" });
  };

  // Movimientos paginados optimizados
  const movimientosPaginados = useMemo(() => {
    const inicio = (paginaActualMov - 1) * movimientosPorPagina;
    const fin = inicio + movimientosPorPagina;
    return movimientosFiltrados.slice(inicio, fin);
  }, [movimientosFiltrados, paginaActualMov, movimientosPorPagina]);

  // Cálculo de totales de movimientos optimizados
  const totalMovimientos = movimientosFiltrados.length;
  const totalPaginasMov = Math.max(1, Math.ceil(totalMovimientos / movimientosPorPagina));
  const movimientoDesde = totalMovimientos === 0
    ? 0
    : (paginaActualMov - 1) * movimientosPorPagina + 1;
  const movimientoHasta = Math.min(
    paginaActualMov * movimientosPorPagina,
    totalMovimientos
  );
  const paginasMovVisibles = useMemo(() => {
    if (totalPaginasMov <= 7) {
      return Array.from({ length: totalPaginasMov }, (_, index) => index + 1);
    }

    const pages = new Set([1, totalPaginasMov, paginaActualMov - 1, paginaActualMov, paginaActualMov + 1]);
    const orderedPages = Array.from(pages)
      .filter((page) => page >= 1 && page <= totalPaginasMov)
      .sort((a, b) => a - b);

    const result = [];
    for (let i = 0; i < orderedPages.length; i += 1) {
      const current = orderedPages[i];
      const previous = orderedPages[i - 1];
      if (previous && current - previous > 1) {
        result.push("ellipsis-" + current);
      }
      result.push(current);
    }
    return result;
  }, [paginaActualMov, totalPaginasMov]);
  const estadisticasMov = useMemo(() => {
    return movimientosFiltrados.reduce(
      (acc, m) => {
        acc.cantidad += Math.abs(Number(m.cantidadNum || m.cantidad || 0));
        acc.stock += Number(m.stockDeltaReal || 0);
        acc.importe += Number(m.importeProductoReal || 0);
        return acc;
      },
      { cantidad: 0, stock: 0, importe: 0 }
    );
  }, [movimientosFiltrados]);

  // Función para cambiar página de movimientos con feedback visual
  const cambiarPaginaMov = useCallback((nuevaPagina) => {
    if (nuevaPagina < 1 || nuevaPagina > totalPaginasMov) return;
    
    setIsLoadingPaginationMov(true);
    setPaginaActualMov(nuevaPagina);
    
    // Simular un pequeño delay para mostrar el feedback visual
    setTimeout(() => {
      setIsLoadingPaginationMov(false);
    }, 300);
  }, [totalPaginasMov]);

  // Resetear página de movimientos cuando cambia el filtro
  useEffect(() => {
    setPaginaActualMov(1);
  }, [filtroMov, fechaDesdeMov, fechaHastaMov, movimientosPorPagina]);

  useEffect(() => {
    const to = formatDateInputLocal(new Date());
    let from = fechaInicioMesISO;
    if (rangoRapidoMov === "today") {
      from = to;
    } else if (rangoRapidoMov === "7d") {
      from = formatDateInputLocal(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
    } else if (rangoRapidoMov === "30d") {
      from = formatDateInputLocal(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000));
    } else if (rangoRapidoMov === "ytd") {
      const y = new Date().getFullYear();
      from = formatDateInputLocal(new Date(y, 0, 1));
    } else if (rangoRapidoMov === "custom") {
      return;
    }
    setFechaDesdeMov(from);
    setFechaHastaMov(to);
  }, [rangoRapidoMov, fechaInicioMesISO]);

  // Obtener categorías únicas
  const categoriasUnicas = useMemo(() => {
    return [...new Set(productos.map(p => p.categoria))].sort();
  }, [productos]);

  // Obtener tipos de madera únicos
  const tiposMaderaUnicos = useMemo(() => {
    if (!productos.length || categoriaId !== "Maderas") return [];
    const tipos = new Set();
    productos.forEach(p => {
      if (p.categoria === "Maderas" && p.tipoMadera) {
        tipos.add(p.tipoMadera);
      }
    });
    return Array.from(tipos).sort();
  }, [productos, categoriaId]);

  // Obtener subcategorías de ferretería únicas
  const subCategoriasFerreteria = useMemo(() => {
    if (!productos.length || categoriaId !== "Ferretería") return [];
    const subcats = new Set();
    productos.forEach(p => {
      if (p.categoria === "Ferretería" && p.subCategoria) {
        subcats.add(p.subCategoria);
      }
    });
    return Array.from(subcats).sort();
  }, [productos, categoriaId]);

  // Filtrar productos en buscador dinámico
  const productosMovFiltrados = productos.filter(p => {
    // Normalizar el término de búsqueda
    const buscadorNormalizado = normalizarTexto(buscadorMov || "");
    
    // Normalizar el nombre del producto
    const nombreNormalizado = normalizarTexto(p.nombre || "");
    
    // Normalizar el ID del producto
    const idNormalizado = normalizarTexto(p.id || "");

    return nombreNormalizado.includes(buscadorNormalizado) ||
           idNormalizado.includes(buscadorNormalizado);
  });

  // Handlers para formularios
  const handleMovGuardar = async () => {
    setMovStatus(null); 
    setMovMsg("");

    if (hideStockActions) {
      setMovStatus("error");
      setMovMsg("No tenés permisos para registrar movimientos de stock.");
      return;
    }
    
    // Validaciones inteligentes
    if (!movProductoId) {
      setMovStatus("error"); 
      setMovMsg("Debe seleccionar un producto."); 
      return;
    }
    
    const qty = movCantidad === "" ? NaN : Number(movCantidad);
    if (movTipo !== "ajuste" && !(qty > 0)) {
      setMovStatus("error"); 
      setMovMsg("La cantidad debe ser mayor a 0."); 
      return;
    }

    // Validación especial para salidas
    if (movTipo === "salida") {
      const producto = productos.find(p => p.id === movProductoId);
      if (producto && Number(producto.stock) < Number(qty || 0)) {
        setMovStatus("error"); 
        setMovMsg(`Stock insuficiente. Stock actual: ${producto.stock}, intenta vender: ${movCantidad}`);
        return;
      }
    }

    // Validación para ajustes
    if (movTipo === "ajuste") {
      const producto = productos.find(p => p.id === movProductoId);
      if (!ajusteAbsoluto) {
        const nuevoStock = calcularStockResultante(Number(producto.stock) || 0, movTipo, Number(qty || 0));
        if (nuevoStock < 0) {
          setMovStatus("error"); 
          setMovMsg(`Ajuste inválido. El stock no puede ser negativo. Stock actual: ${producto.stock}`);
          return;
        }
      } else {
        const finalNum = stockFinal === "" ? NaN : Number(stockFinal);
        if (Number.isNaN(finalNum) || finalNum < 0) {
          setMovStatus("error");
          setMovMsg("Stock final inválido para ajuste absoluto.");
          return;
        }
      }
    }

    // Motivo obligatorio en ajuste
    if (movTipo === "ajuste" && !movMotivo) {
      setMovStatus("error");
      setMovMsg("Seleccione un motivo para el ajuste.");
      return;
    }

    setMovLoading(true);
    try {
      // Registrar movimiento y stock
      await registrarMovimiento({
        productoId: movProductoId,
        tipo: movTipo,
        cantidad: Number(movCantidad || 0),
        usuario: usuario,
        observaciones: movObs || `Movimiento ${movTipo} registrado manualmente`,
        modoAjuste: movTipo === "ajuste" ? (ajusteAbsoluto ? "absoluto" : "delta") : undefined,
        stockFinalDeseado: movTipo === "ajuste" && ajusteAbsoluto ? Number(stockFinal || 0) : undefined,
        motivo: movMotivo,
      });
      
      setMovStatus("success"); 
      setMovMsg(`Movimiento de ${movTipo} registrado exitosamente. Stock actualizado.`);
      
      setTimeout(() => { 
        setOpenMov(false); 
        setMovProductoId(""); 
        setMovTipo("entrada"); 
        setMovCantidad(""); 
        setMovObs(""); 
        setAjusteAbsoluto(false);
        setStockFinal("");
        setMovMotivo("");
        setMovStatus(null); 
        setMovLoading(false); 
      }, 1500);
    } catch (e) {
      setMovStatus("error"); 
      setMovMsg("Error: " + e.message); 
      setMovLoading(false);
    }
  };

  // Función para calcular stock resultante
  const calcularStockResultante = (stockActual, tipo, cantidad) => {
    if (tipo === "entrada") {
      return stockActual + cantidad;
    } else if (tipo === "salida") {
      return stockActual - cantidad;
    } else if (tipo === "ajuste") {
      return stockActual + cantidad; // cantidad puede ser positiva o negativa
    }
    return stockActual;
  };

  // Función para prellenar datos inteligentemente
  const handleSeleccionarProducto = (productoId) => {
    setMovProductoId(productoId);
    const producto = productos.find(p => p.id === productoId);
    
    // Prellenar observaciones según el tipo de producto
    if (producto) {
      let observacionSugerida = "";
      if (producto.stock === 0) {
        observacionSugerida = "Reposición de stock agotado";
      } else if (producto.stock <= (producto.min || 0)) {
        observacionSugerida = "Reposición de stock bajo";
      } else {
        observacionSugerida = "Movimiento de stock";
      }
      setMovObs(observacionSugerida);
    }
  };

  // Acción para ver detalle de producto
  const handleVerDetalleProducto = (producto) => {
    setDetalleProducto(producto);
    const movs = movimientos.filter(m => m.productoId === producto.id);
    setDetalleMovimientos(movs);
    setDetalleOpen(true);
  };

  const generarFilasInventario = useCallback(
    () =>
      productosFiltrados.map((p) => ({
        ID: p.id,
        Nombre: p.nombre || "",
        Categoria: p.categoria || "",
        SubCategoria: p.subCategoria || p.subcategoria || "",
        Unidad: p.unidadVenta || p.unidadMedida || p.unidad || "",
        Stock: Number(p.stock || 0),
        PrecioVenta: Number(
          p.precioUnidadVenta ||
            p.precioVenta ||
            p.valorVenta ||
            p.precioUnidad ||
            0
        ),
      })),
    [productosFiltrados]
  );

  const generarFilasMovimientos = useCallback(
    () =>
      movimientosFiltrados.map((m) => ({
        Fecha: m.fecha?.toDate ? m.fecha.toDate().toISOString() : "",
        Producto: m.productoNombre || "",
        Tipo: m.tipo || "",
        Cantidad: m.cantidad || 0,
        StockAnterior: m.stockAntesReal ?? "",
        StockNuevo: m.stockDespuesReal ?? "",
        Balance: m.stockDeltaReal ?? "",
        NumeroPedido: m.numeroPedidoReal || "",
        Cliente: m.clienteNombre || "",
        Importe: Number(m.importeProductoReal || 0),
        CostoUnitario: Number(m.costoUnitarioReal || 0),
        CostoTotal: Number(m.costoTotalReal || 0),
        Usuario: m.usuarioMostrado || "",
        Observaciones: m.observaciones || "",
      })),
    [movimientosFiltrados]
  );

  const cerrarDialogoExportacion = () => {
    if (exportingFormat) return;
    setExportDialog({ open: false, type: null });
  };

  const handleSeleccionFormatoExportacion = async (format) => {
    const isInventario = exportDialog.type === "inventario";
    const rows = isInventario
      ? generarFilasInventario()
      : generarFilasMovimientos();

    if (rows.length === 0) {
      alert(
        isInventario
          ? "No hay productos para exportar"
          : "No hay movimientos para exportar"
      );
      setExportDialog({ open: false, type: null });
      return;
    }

    try {
      setExportingFormat(format);
      await exportRowsToFile({
        filename: isInventario ? "inventario_filtrado" : "movimientos_filtrados",
        rows,
        format,
        sheetName: isInventario ? "Inventario" : "Movimientos",
      });
      setExportDialog({ open: false, type: null });
    } catch (error) {
      console.error("Error al exportar:", error);
      alert("No se pudo generar la exportación.");
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <TooltipProvider>
      <div className="py-8 px-2 max-w-8xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Stock y Compras</h1>
          <p className="text-lg text-gray-500">Controla el inventario, repón productos y gestiona los movimientos de stock de tu maderera.</p>
        </div>
        <Tabs value={tab} onValueChange={setTab} className="mb-6">
          <TabsList className="mb-4">
            <TabsTrigger value="inventario">Inventario</TabsTrigger>
            <TabsTrigger value="movimientos">Movimientos</TabsTrigger>
          </TabsList>
          <TabsContent value="inventario">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-4">
                <CardTitle>Inventario</CardTitle>
                <div className="flex gap-2 items-center">
                  <Input placeholder="Buscar producto..." value={filtro} onChange={e => setFiltro(e.target.value)} className="w-48" />
                  <Button variant="default" onClick={exportarInventario}>Exportar</Button>
                </div>
              </CardHeader>
              <CardContent>
                {/* Filtros avanzados */}
                <div className="mb-6 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Filtro por categoría */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Categoría
                      </label>
                      <select
                        value={categoriaId}
                        onChange={(e) => setCategoriaId(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                      >
                        <option value="">Todas las categorías</option>
                        {categoriasUnicas.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Filtro por tipo de madera */}
                    {categoriaId === "Maderas" && tiposMaderaUnicos.length > 0 && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                          Tipo de Madera
                        </label>
                        <select
                          value={filtroTipoMadera}
                          onChange={(e) => setFiltroTipoMadera(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        >
                          <option value="">Todos los tipos</option>
                          {tiposMaderaUnicos.map((tipo) => (
                            <option key={tipo} value={tipo}>
                              {tipo}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Filtro por subcategoría de ferretería */}
                    {categoriaId === "Ferretería" && subCategoriasFerreteria.length > 0 && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                          Subcategoría
                        </label>
                        <select
                          value={filtroSubCategoria}
                          onChange={(e) => setFiltroSubCategoria(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                        >
                          <option value="">Todas las subcategorías</option>
                          {subCategoriasFerreteria.map((subCat) => (
                            <option key={subCat} value={subCat}>
                              {subCat}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Filtro por estado de stock */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Estado de Stock
                      </label>
                      <select
                        value={filtroEstado}
                        onChange={(e) => setFiltroEstado(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-800 dark:text-white"
                      >
                        <option value="">Todos los estados</option>
                        <option value="sin_stock">Sin stock</option>
                        <option value="bajo_stock">Bajo stock</option>
                        <option value="ok_stock">Stock OK</option>
                      </select>
                    </div>
                  </div>

                  {/* Información de resultados */}
                  <div className="flex justify-between items-center text-sm text-gray-600 dark:text-gray-400">
                    <span>
                      Mostrando {productosPaginados.length} de {totalProductos} productos
                    </span>
                    <span>
                      Página {paginaActual} de {totalPaginas}
                    </span>
                  </div>
                                </div>
              </CardContent>
              <CardContent className="overflow-x-auto">
                {loadingProd ? (
                  <div className="flex justify-center items-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
                ) : error ? (
                  <div className="text-red-600 py-4 text-center">{error}</div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto</TableHead>
                        <TableHead>Categoría</TableHead>
                        <TableHead>Stock</TableHead>
                        <TableHead>Unidad</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {productosPaginados.map(p => (
                        <TableRow key={p.id} className={p.stock <= (p.min || 0) ? "bg-yellow-50" : ""}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{p.nombre}</span>
                              {p.stock === 0 && <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded text-xs">Sin stock</span>}
                              {p.stock > 0 && p.stock <= (p.min || 0) && <span className="bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded text-xs">Bajo</span>}
                              {p.stock > (p.min || 0) && <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded text-xs">OK</span>}
                            </div>
                          </TableCell>
                          <TableCell>{p.categoria}</TableCell>
                          <TableCell>
                            <Tooltip content={`Última actualización: ${p.fechaActualizacion?.toDate ? p.fechaActualizacion.toDate().toLocaleString("es-AR") : "-"}`}>
                              <span>{p.stock}</span>
                            </Tooltip>
                          </TableCell>
                          <TableCell>{p.unidadMedida || p.unidadVenta || p.unidadVentaHerraje || p.unidadVentaQuimico || p.unidadVentaHerramienta}</TableCell>
                          <TableCell>
                            {p.stock === 0 ? <span className="text-red-700 font-semibold">Sin stock</span> : p.stock <= (p.min || 0) ? <span className="text-yellow-700 font-semibold">Bajo</span> : <span className="text-green-600 font-semibold">OK</span>}
                          </TableCell>
                          <TableCell>
                            {!hideStockActions && (
                              <Button size="sm" variant="ghost" onClick={() => { setOpenMov(true); handleSeleccionarProducto(p.id); }}><RefreshCw className="w-4 h-4 mr-1" />Movimientos</Button>
                            )}
                            <Button size="sm" variant="soft" onClick={() => handleVerDetalleProducto(p)}><Plus className="w-4 h-4 mr-1" />Ver detalle</Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="movimientos">
            <Card>
              <CardHeader className="space-y-5 border-b bg-slate-50/60">
                <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                  <div>
                    <CardTitle className="text-xl font-semibold tracking-tight">Movimientos de Stock</CardTitle>
                    <p className="mt-1 text-sm text-gray-500">
                      Consultá rápidamente por fecha, producto, usuario, pedido o referencia.
                    </p>
                  </div>
                  <div className="rounded-xl border bg-white p-1 shadow-sm border-border!">
                    <div className="flex flex-wrap gap-1">
                    <Button
                      variant={rangoRapidoMov === "today" ? "default" : "outline"}
                      onClick={() => setRangoRapidoMov("today")}
                        size="sm"
                        className="rounded-lg"
                    >
                      Hoy
                    </Button>
                    <Button
                      variant={rangoRapidoMov === "month" ? "default" : "outline"}
                      onClick={() => setRangoRapidoMov("month")}
                        size="sm"
                        className="rounded-lg"
                    >
                      Mes
                    </Button>
                    <Button
                      variant={rangoRapidoMov === "7d" ? "default" : "outline"}
                      onClick={() => setRangoRapidoMov("7d")}
                        size="sm"
                        className="rounded-lg"
                    >
                      7d
                    </Button>
                    <Button
                      variant={rangoRapidoMov === "30d" ? "default" : "outline"}
                      onClick={() => setRangoRapidoMov("30d")}
                        size="sm"
                        className="rounded-lg"
                    >
                      30d
                    </Button>
                    <Button
                      variant={rangoRapidoMov === "ytd" ? "default" : "outline"}
                      onClick={() => setRangoRapidoMov("ytd")}
                        size="sm"
                        className="rounded-lg"
                    >
                      Año actual
                    </Button>
                    <Button
                      variant={rangoRapidoMov === "custom" ? "default" : "outline"}
                      onClick={() => setRangoRapidoMov("custom")}
                        size="sm"
                        className="rounded-lg"
                    >
                      Personalizado
                    </Button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border! bg-white p-4 shadow-sm xl:grid-cols-[minmax(0,1.4fr)_220px_220px_auto]">
                  <div className="space-y-1">
                    <label className="text-xs font-medium uppercase tracking-wide text-gray-500">
                      Buscar
                    </label>
                    <Input
                      placeholder="Producto, usuario, pedido u observaciones..."
                      value={filtroMov}
                      onChange={(e) => setFiltroMov(e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium uppercase tracking-wide text-gray-500">
                      Desde
                    </label>
                    <Input
                      type="date"
                      value={fechaDesdeMov}
                      onChange={(e) => {
                        setRangoRapidoMov("custom");
                        setFechaDesdeMov(e.target.value);
                      }}
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium uppercase tracking-wide text-gray-500">
                      Hasta
                    </label>
                    <Input
                      type="date"
                      value={fechaHastaMov}
                      onChange={(e) => {
                        setRangoRapidoMov("custom");
                        setFechaHastaMov(e.target.value);
                      }}
                      className="bg-white"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <Button
                      variant="outline"
                      className="flex-1 xl:flex-none"
                      onClick={() => {
                        setRangoRapidoMov("custom");
                        setFechaDesdeMov("");
                        setFechaHastaMov("");
                      }}
                    >
                      Limpiar
                    </Button>
                    <Button variant="default" className="flex-1 xl:flex-none" onClick={exportarMovimientos}>
                      Exportar
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="rounded-2xl border bg-white px-4 py-4 shadow-sm border-border!">
                    <div className="text-xs uppercase tracking-wide text-gray-500">Resultados</div>
                    <div className="mt-1 text-2xl font-semibold tracking-tight">{totalMovimientos.toLocaleString("es-AR")}</div>
                    <div className="text-sm text-gray-500">
                      Mostrando {movimientoDesde} a {movimientoHasta} de {totalMovimientos.toLocaleString("es-AR")}
                    </div>
                  </div>
                  <div className="rounded-2xl border bg-white px-4 py-4 shadow-sm border-border!">
                    <div className="text-xs uppercase tracking-wide text-gray-500">Cantidad Movida</div>
                    <div className="mt-1 text-2xl font-semibold tracking-tight">{estadisticasMov.cantidad.toLocaleString("es-AR")}</div>
                    <div className={`text-sm ${estadisticasMov.stock >= 0 ? "text-green-700" : "text-red-700"}`}>
                      Balance {estadisticasMov.stock >= 0 ? "+" : ""}{estadisticasMov.stock.toLocaleString("es-AR")}
                    </div>
                  </div>
                  <div className="rounded-2xl border bg-white px-4 py-4 shadow-sm border-border!">
                    <div className="text-xs uppercase tracking-wide text-gray-500">Importe Total</div>
                    <div className="mt-1 text-2xl font-semibold tracking-tight">
                      ${estadisticasMov.importe.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-sm text-gray-500">
                      Página {paginaActualMov} de {totalPaginasMov}
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {loadingMov ? (
                  <div className="flex justify-center items-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
                ) : error ? (
                  <div className="text-red-600 py-4 text-center">{error}</div>
                ) : (
                  <div className={`overflow-x-auto rounded-md border border-border! transition-opacity ${isLoadingPaginationMov ? "opacity-60" : "opacity-100"}`}>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Fecha</TableHead>
                          <TableHead>Entidad</TableHead>
                          <TableHead>Producto</TableHead>
                          <TableHead>Tipo</TableHead>
                          <TableHead>Cantidad</TableHead>
                          <TableHead className="min-w-[280px] w-[320px]">Stock</TableHead>
                          <TableHead>Importe</TableHead>
                          <TableHead>Costo</TableHead>
                          <TableHead>Usuario</TableHead>
                          <TableHead>Observaciones</TableHead>
                          <TableHead>Acciones</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movimientosPaginados.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={11} className="py-10 text-center text-sm text-gray-500">
                              No hay movimientos para los filtros seleccionados.
                            </TableCell>
                          </TableRow>
                        ) : (
                          movimientosPaginados.map(m => {
                            const delta = obtenerDeltaCantidadOriginal(m);
                            const deltaValido = Number.isFinite(Number(delta));
                            const deltaNumero = deltaValido ? Number(delta) : 0;
                            const stockAntes = Number.isFinite(Number(m.stockAntesReal)) ? Number(m.stockAntesReal) : null;
                            const stockDespues = Number.isFinite(Number(m.stockDespuesReal)) ? Number(m.stockDespuesReal) : null;
                            const tipoLabel =
                              m.tipo === "entrada" ? "Entrada" :
                              m.tipo === "salida" ? "Salida" :
                              m.tipo === "ajuste" ? "Ajuste" :
                              (m.tipo || "-");
                            const tipoClase =
                              m.tipo === "entrada" ? "bg-green-100 text-green-700" :
                              m.tipo === "salida" ? "bg-red-100 text-red-700" :
                              m.tipo === "ajuste" ? "bg-amber-100 text-amber-700" :
                              "bg-gray-100 text-gray-700";

                            return (
                              <TableRow key={m.id}>
                                <TableCell>{normalizeMovementDate(m.fecha)?.toLocaleString("es-AR") || "-"}</TableCell>
                                <TableCell>
                                  {m.detalleHref && m.entidadEtiqueta && m.entidadEtiqueta !== "-" ? (
                                    <Link href={m.detalleHref} className="text-primary underline underline-offset-2 hover:opacity-80">
                                      {m.entidadEtiqueta}
                                    </Link>
                                  ) : (
                                    (m.entidadEtiqueta || "-")
                                  )}
                                </TableCell>
                                <TableCell className="font-medium">{m.productoNombre}</TableCell>
                                <TableCell>
                                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${tipoClase}`}>
                                    {tipoLabel}
                                  </span>
                                </TableCell>
                                <TableCell>{Number(m.cantidad) || 0}</TableCell>
                                <TableCell className="min-w-[280px] w-[320px]">
                                  <div className="space-y-1">
                                    <div className="text-sm">{formatearStockMovimiento(m)}</div>
                                    <div className="text-xs text-gray-500">
                                      Antes: {stockAntes ?? "-"} | Balance:{" "}
                                      <span className={deltaNumero > 0 ? "text-green-700 font-semibold" : deltaNumero < 0 ? "text-red-700 font-semibold" : "font-semibold text-gray-700"}>
                                        {deltaValido ? `${deltaNumero > 0 ? "+" : ""}${deltaNumero}` : "-"}
                                      </span>
                                      {" "} | Después: {stockDespues ?? "-"}
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  {Number.isFinite(Number(m.importeProductoReal))
                                    ? `$${Number(m.importeProductoReal).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                    : "-"}
                                </TableCell>
                                <TableCell>
                                  {Number.isFinite(Number(m.costoTotalReal))
                                    ? `$${Number(m.costoTotalReal).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                    : "-"}
                                </TableCell>
                                <TableCell>{m.usuarioMostrado}</TableCell>
                                <TableCell className="max-w-[280px] whitespace-normal break-words">{m.observaciones || "-"}</TableCell>
                                <TableCell>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleVerDetalleProducto(productos.find(p => p.id === m.productoId))}
                                  >
                                    Ver
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                        {totalMovimientos > 0 && (
                          <TableRow className="bg-default-50 font-semibold">
                            <TableCell colSpan={4}>
                              Totales filtrados · {totalMovimientos.toLocaleString("es-AR")}
                            </TableCell>
                            <TableCell>{estadisticasMov.cantidad.toLocaleString("es-AR")}</TableCell>
                            <TableCell className={estadisticasMov.stock >= 0 ? "text-green-700" : "text-red-700"}>
                              {estadisticasMov.stock >= 0 ? "+" : ""}
                              {estadisticasMov.stock.toLocaleString("es-AR")}
                            </TableCell>
                            <TableCell>
                              ${estadisticasMov.importe.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell>-</TableCell>
                            <TableCell>-</TableCell>
                            <TableCell>-</TableCell>
                            <TableCell>-</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                )}
                {!loadingMov && !error && (
                  <div className="flex flex-col gap-4 rounded-2xl border border-border! bg-slate-50/70 p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
                      <div className="text-sm text-gray-600">
                        Mostrando <span className="font-semibold text-gray-900">{movimientoDesde}</span> a{" "}
                        <span className="font-semibold text-gray-900">{movimientoHasta}</span> de{" "}
                        <span className="font-semibold text-gray-900">{totalMovimientos.toLocaleString("es-AR")}</span> movimientos
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-gray-600">Por página</span>
                        <select
                          value={movimientosPorPagina}
                          onChange={(e) => setMovimientosPorPagina(Number(e.target.value))}
                          className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 shadow-sm outline-none transition focus:border-primary"
                        >
                          {[10, 15, 25, 50, 100].map((size) => (
                            <option key={size} value={size}>
                              {size}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                      <div className="flex flex-wrap items-center gap-1">
                        {paginasMovVisibles.map((page) =>
                          String(page).startsWith("ellipsis-") ? (
                            <span
                              key={page}
                              className="flex h-9 min-w-9 items-center justify-center px-2 text-sm text-gray-400"
                            >
                              ...
                            </span>
                          ) : (
                            <Button
                              key={page}
                              variant={page === paginaActualMov ? "default" : "outline"}
                              size="sm"
                              className="min-w-9 rounded-lg"
                              onClick={() => cambiarPaginaMov(Number(page))}
                            >
                              {page}
                            </Button>
                          )
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => cambiarPaginaMov(paginaActualMov - 1)}
                        disabled={paginaActualMov <= 1}
                        className="rounded-lg"
                      >
                        <ChevronLeft className="mr-1 h-4 w-4" />
                        Anterior
                      </Button>
                      <div className="min-w-[120px] text-center text-sm font-medium">
                        Página {paginaActualMov} de {totalPaginasMov}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => cambiarPaginaMov(paginaActualMov + 1)}
                        disabled={paginaActualMov >= totalPaginasMov}
                        className="rounded-lg"
                      >
                        Siguiente
                        <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
        <ExportFormatDialog
          open={exportDialog.open}
          onOpenChange={(open) => {
            if (!open) {
              cerrarDialogoExportacion();
            }
          }}
          onSelectFormat={handleSeleccionFormatoExportacion}
          loadingFormat={exportingFormat}
          title={
            exportDialog.type === "inventario"
              ? "Exportar inventario"
              : "Exportar movimientos"
          }
          description="Elegí CSV o XLSX para descargar los datos filtrados con columnas separadas correctamente en Excel."
        />
        {/* Modal de Movimiento */}
        <Dialog open={openMov} onOpenChange={setOpenMov}>
          <DialogContent className="w-[95vw] max-w-[500px] max-h-[90vh] p-0 overflow-hidden flex flex-col">
            <DialogHeader className="px-6 pt-6 pb-3 border-b">
              <DialogTitle>Registrar Movimiento de Stock</DialogTitle>
              <DialogDescription>Gestiona el inventario del producto seleccionado.</DialogDescription>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div className="flex flex-col gap-4">
              {movStatus && (
                <div className={`mb-2 p-3 rounded-lg flex items-center gap-2 text-sm ${movStatus === 'success' ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-red-50 text-red-800 border border-red-200'}`}>
                  {movStatus === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                  {movMsg}
                </div>
              )}
              
              {/* Información del producto seleccionado */}
              {movProductoId && (
                <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-semibold text-blue-900 dark:text-blue-100">Producto Seleccionado</h4>
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      productos.find(p => p.id === movProductoId)?.stock === 0 
                        ? 'bg-red-100 text-red-800' 
                        : productos.find(p => p.id === movProductoId)?.stock <= (productos.find(p => p.id === movProductoId)?.min || 0)
                        ? 'bg-yellow-100 text-yellow-800'
                        : 'bg-green-100 text-green-800'
                    }`}>
                      {productos.find(p => p.id === movProductoId)?.stock === 0 
                        ? 'Sin stock' 
                        : productos.find(p => p.id === movProductoId)?.stock <= (productos.find(p => p.id === movProductoId)?.min || 0)
                        ? 'Stock bajo'
                        : 'Stock OK'
                      }
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div><span className="font-medium">Nombre:</span> {productos.find(p => p.id === movProductoId)?.nombre}</div>
                    <div><span className="font-medium">Categoría:</span> {productos.find(p => p.id === movProductoId)?.categoria}</div>
                    <div><span className="font-medium">Stock actual:</span> <span className="font-bold">{productos.find(p => p.id === movProductoId)?.stock || 0}</span></div>
                    <div><span className="font-medium">Stock mínimo:</span> {productos.find(p => p.id === movProductoId)?.min || 0}</div>
                  </div>
                </div>
              )}

              {/* Tipo de movimiento */}
              <div>
                <label className="font-semibold text-sm mb-2 block">Tipo de movimiento</label>
                <select 
                  className="border rounded-lg px-3 py-2 w-full focus:ring-2 focus:ring-blue-500 focus:border-blue-500" 
                  value={movTipo} 
                  onChange={e => setMovTipo(e.target.value)}
                >
                  <option value="entrada">📥 Entrada (Aumentar stock)</option>
                  <option value="salida">📤 Salida (Disminuir stock)</option>
                  <option value="ajuste">⚖️ Ajuste (Corregir stock)</option>
              </select>
              </div>

              {/* Cantidad con validación visual */}
              <div>
                <label className="font-semibold text-sm mb-2 block">
                  Cantidad
                  {movTipo === "salida" && movProductoId && (
                    <span className="text-xs text-gray-500 ml-2">
                      (Máx: {productos.find(p => p.id === movProductoId)?.stock || 0})
                    </span>
                  )}
                </label>
                <Input 
                  type="text"
                  inputMode="numeric"
                  className={`w-full ${movTipo === "salida" && Number(movCantidad || 0) > (productos.find(p => p.id === movProductoId)?.stock || 0) ? 'border-red-500 focus:border-red-500' : ''}`}
                  value={movCantidad}
                  onChange={e => {
                    const raw = e.target.value;
                    const esAjuste = movTipo === "ajuste" && !ajusteAbsoluto;
                    const valid = raw === "" || (esAjuste ? /^-?\d*$/.test(raw) : /^\d*$/.test(raw));
                    if (valid) setMovCantidad(raw);
                  }}
                  disabled={movTipo === "ajuste" && ajusteAbsoluto}
                  placeholder={movTipo === "ajuste" ? "0" : "1"}
                />
                {movTipo === "salida" && Number(movCantidad || 0) > (productos.find(p => p.id === movProductoId)?.stock || 0) && (
                  <p className="text-red-600 text-xs mt-1">⚠️ Cantidad excede el stock disponible</p>
                )}
              </div>

              {/* Ajuste absoluto y motivo */}
              {movTipo === "ajuste" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex items-center gap-2">
                    <input id="ajusteAbs" type="checkbox" checked={ajusteAbsoluto} onChange={(e) => setAjusteAbsoluto(e.target.checked)} />
                    <label htmlFor="ajusteAbs" className="text-sm">Ajustar a stock final</label>
                  </div>
                  <div>
                    <label className="font-semibold text-sm mb-2 block">Stock final deseado</label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={stockFinal}
                      onChange={(e) => { const r = e.target.value; if (r === "" || /^\d*$/.test(r)) setStockFinal(r); }}
                      disabled={!ajusteAbsoluto}
                      placeholder="Ej: 120"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="font-semibold text-sm mb-2 block">Motivo</label>
                    <select
                      className="border rounded-lg px-3 py-2 w-full focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      value={movMotivo}
                      onChange={(e) => setMovMotivo(e.target.value)}
                    >
                      <option value="">Seleccionar motivo</option>
                      <option value="conteo">Conteo físico</option>
                      <option value="rotura">Rotura</option>
                      <option value="merma">Merma</option>
                      <option value="carga_inicial">Carga inicial</option>
                      <option value="otros">Otros</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Observaciones */}
              <div>
                <label className="font-semibold text-sm mb-2 block">Observaciones</label>
                <Input 
                  type="text" 
                  className="w-full" 
                  value={movObs} 
                  onChange={e => setMovObs(e.target.value)}
                  placeholder="Motivo del movimiento..."
                />
              </div>

              {/* Resumen del movimiento */}
              {movProductoId && ((movCantidad !== "" && Number(movCantidad) > 0) || movTipo === "ajuste") && (
                <div className="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">
                  <h5 className="font-medium text-sm mb-2">Resumen del movimiento:</h5>
                  <div className="text-sm">
                    <p><span className="font-medium">Stock actual:</span> {productos.find(p => p.id === movProductoId)?.stock || 0}</p>
                    <p>
                      <span className="font-medium">Movimiento:</span>{" "}
                      {movTipo === "ajuste" && ajusteAbsoluto
                        ? `→ Ajuste a ${stockFinal !== "" ? stockFinal : "?"}`
                        : `${movTipo === "entrada" ? "+" : movTipo === "salida" ? "-" : "±"} ${movCantidad || 0}`}
                    </p>
                    <p><span className="font-medium">Stock resultante:</span> 
                      <span className={`font-bold ml-1 ${
                        movTipo === "entrada" 
                          ? "text-green-600" 
                          : movTipo === "salida" 
                          ? "text-red-600" 
                          : "text-blue-600"
                      }`}>
                        {movTipo === "ajuste" && ajusteAbsoluto
                          ? (stockFinal === "" ? "?" : Number(stockFinal))
                          : calcularStockResultante(productos.find(p => p.id === movProductoId)?.stock || 0, movTipo, Number(movCantidad || 0))}
                      </span>
                    </p>
                  </div>
                </div>
              )}
              </div>
            </div>
            <DialogFooter className="px-6 py-4 border-t bg-background">
              <Button variant="outline" onClick={() => setOpenMov(false)}>Cancelar</Button>
              <Button 
                variant="default" 
                onClick={handleMovGuardar} 
                disabled={(() => {
                  const prod = productos.find(p => p.id === movProductoId);
                  const stockAct = Number(prod?.stock) || 0;
                  const qty = movCantidad === "" ? NaN : Number(movCantidad);
                  const isSalidaOver = movTipo === "salida" && Number(qty || 0) > stockAct;
                  const isEntradaInvalid = movTipo === "entrada" && !(qty > 0);
                  const isAjusteDeltaInvalid = movTipo === "ajuste" && !ajusteAbsoluto && (Number.isNaN(qty) || stockAct + qty < 0);
                  const finalNum = stockFinal === "" ? NaN : Number(stockFinal);
                  const isAjusteAbsInvalid = movTipo === "ajuste" && ajusteAbsoluto && (Number.isNaN(finalNum) || finalNum < 0);
                  const basics = loadingProd || movLoading || !movProductoId;
                  return hideStockActions || basics || isSalidaOver || isEntradaInvalid || isAjusteDeltaInvalid || isAjusteAbsInvalid;
                })()}
              >
                {movLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Registrar Movimiento
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* Modal de detalle de producto */}
        <Dialog open={detalleOpen} onOpenChange={setDetalleOpen}>
          <DialogContent className="w-[95vw] max-w-[600px] max-h-[90vh] p-0 overflow-hidden flex flex-col">
            <DialogHeader className="px-6 pt-6 pb-3 border-b">
              <DialogTitle>Detalle del Producto</DialogTitle>
            </DialogHeader>
            {detalleProducto && (
              <div className="flex-1 overflow-y-auto px-6 py-4">
                <div className="flex flex-col gap-2">
                <div className="font-bold text-lg mb-2">{detalleProducto.nombre}</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
                  <div><b>Categoría:</b> {detalleProducto.categoria}</div>
                  <div><b>Unidad:</b> {detalleProducto.unidadMedida || detalleProducto.unidadVenta || detalleProducto.unidadVentaHerraje || detalleProducto.unidadVentaQuimico || detalleProducto.unidadVentaHerramienta}</div>
                  <div><b>Stock actual:</b> {detalleProducto.stock}</div>
                  <div><b>Mínimo:</b> {detalleProducto.min || "-"}</div>
                  <div><b>Estado:</b> {detalleProducto.stock === 0 ? "Sin stock" : detalleProducto.stock <= (detalleProducto.min || 0) ? "Bajo" : "OK"}</div>
                  <div><b>Última actualización:</b> {detalleProducto.fechaActualizacion?.toDate ? detalleProducto.fechaActualizacion.toDate().toLocaleString("es-AR") : "-"}</div>
                </div>
                <div className="mt-2">
                  <b>Historial de movimientos:</b>
                  {detalleMovimientos.length === 0 ? (
                    <div className="text-gray-500 text-sm">No hay movimientos registrados.</div>
                  ) : (
                    <div className="mt-2 max-h-[42vh] overflow-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Fecha</TableHead>
                            <TableHead>Tipo</TableHead>
                            <TableHead>Cantidad</TableHead>
                            <TableHead>Stock</TableHead>
                            <TableHead>Usuario</TableHead>
                            <TableHead>Observaciones</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detalleMovimientos.map(m => (
                            <TableRow key={m.id}>
                              <TableCell>{m.fecha?.toDate ? m.fecha.toDate().toLocaleString("es-AR") : "-"}</TableCell>
                              <TableCell>
                                {m.tipo === "entrada" && <span className="text-green-600 font-semibold flex items-center"><ArrowDown className="w-4 h-4 mr-1" />Entrada</span>}
                                {m.tipo === "salida" && <span className="text-red-600 font-semibold flex items-center"><ArrowUp className="w-4 h-4 mr-1" />Salida</span>}
                                {m.tipo === "ajuste" && <span className="text-blue-600 font-semibold flex items-center"><RefreshCw className="w-4 h-4 mr-1" />Ajuste</span>}
                              </TableCell>
                              <TableCell>{m.cantidad}</TableCell>
                              <TableCell>{formatearStockMovimiento(m)}</TableCell>
                              <TableCell>{obtenerUsuarioMostrado(m.usuario, m.usuarioEmail)}</TableCell>
                              <TableCell>{m.observaciones}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}

export default StockComprasPage; 
