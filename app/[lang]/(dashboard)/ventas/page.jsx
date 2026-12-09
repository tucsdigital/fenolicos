"use client";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import { es } from "date-fns/locale";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  columnsPresupuestos,
  columnsVentas,
} from "../(invoice)/invoice-list/invoice-list-table/components/columns-enhanced";

const DataTableEnhanced = dynamic(
  () => import("@/components/ui/data-table-enhanced").then((m) => ({ default: m.DataTableEnhanced })),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 rounded-xl bg-default-100/50 animate-pulse" aria-hidden />
    ),
  }
);
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { useRouter, useParams } from "next/navigation";
import { Icon } from "@iconify/react";
import { useAuth } from "@/provider/auth.provider";
import ExportFormatDialog from "@/components/ui/export-format-dialog";
import { exportRowsToFile } from "@/lib/utils";

const getLocalDateKey = (value) => {
  if (value == null || value === "") return null;

  let date;
  if (typeof value === "string") {
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (dateOnlyMatch) {
      const [, year, month, day] = dateOnlyMatch;
      const parsed = new Date(Number(year), Number(month) - 1, Number(day));
      if (
        parsed.getFullYear() !== Number(year) ||
        parsed.getMonth() !== Number(month) - 1 ||
        parsed.getDate() !== Number(day)
      ) {
        return null;
      }
      return value;
    }
    date = new Date(value);
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value?.toDate === "function") {
    try {
      date = value.toDate();
    } catch {
      return null;
    }
  } else if (typeof value?.seconds === "number") {
    date = new Date(value.seconds * 1000);
  } else {
    return null;
  }

  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const isDateInRange = (value, from, to) => {
  if (!from && !to) return true;
  const dateKey = getLocalDateKey(value);
  if (!dateKey) return false;
  if (from && dateKey < from) return false;
  if (to && dateKey > to) return false;
  return true;
};

const formatDateForCsv = (value) => {
  const dateKey = getLocalDateKey(value);
  if (!dateKey) return "";
  const [year, month, day] = dateKey.split("-");
  return `${day}/${month}/${year}`;
};

const dateFromLocalDateKey = (dateKey) => {
  if (!dateKey) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return undefined;

  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return undefined;
  }
  return date;
};

const DateFilterPicker = ({ label, value, onChange, ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const selectedDate = dateFromLocalDateKey(value);

  return (
    <label className="flex items-center gap-1.5 text-xs text-gray-600">
      <span>{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-9 w-[142px] justify-start gap-2 bg-white px-2 text-sm font-normal text-gray-900"
            aria-label={ariaLabel}
          >
            <Icon icon="heroicons:calendar-days" className="h-4 w-4 shrink-0 text-gray-500" />
            <span>{value ? formatDateForCsv(value) : "dd/mm/aaaa"}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            locale={es}
            selected={selectedDate}
            onSelect={(date) => {
              onChange(date ? getLocalDateKey(date) : "");
              if (date) setOpen(false);
            }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    </label>
  );
};

const VentasPage = () => {
  const { user } = useAuth();
  const [ventasData, setVentasData] = useState([]);
  const [presupuestosData, setPresupuestosData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState("");
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [deleteType, setDeleteType] = useState("");
  const [fechaDesdeVentas, setFechaDesdeVentas] = useState("");
  const [fechaHastaVentas, setFechaHastaVentas] = useState("");
  const [fechaDesdePres, setFechaDesdePres] = useState("");
  const [fechaHastaPres, setFechaHastaPres] = useState("");
  const [rangoRapidoVentas, setRangoRapidoVentas] = useState("custom");
  const [rangoRapidoPres, setRangoRapidoPres] = useState("custom");
  const [exportDialog, setExportDialog] = useState({ open: false, type: null });
  const [exportingFormat, setExportingFormat] = useState(null);
  const router = useRouter();
  const params = useParams();
  const { lang } = params;

  React.useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [ventasSnap, presupuestosSnap] = await Promise.all([
          getDocs(collection(db, "ventas")),
          getDocs(collection(db, "presupuestos")),
        ]);
        setVentasData(ventasSnap.docs.map((d) => ({ ...d.data(), id: d.id })));
        setPresupuestosData(presupuestosSnap.docs.map((d) => ({ ...d.data(), id: d.id })));
      } catch (error) {
        console.error("Error al cargar datos:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Función para mostrar el diálogo de confirmación
  const showDeleteConfirmation = (id, type, itemName) => {
    setItemToDelete({ id, name: itemName });
    setDeleteType(type);
    setShowDeleteDialog(true);
  };

  // Función para confirmar la eliminación
  const confirmDelete = async () => {
    if (!itemToDelete || !user) {
      setShowDeleteDialog(false);
      return;
    }

    try {
      setDeleting(true);
      setDeleteMessage("");

      const response = await fetch('/api/delete-document', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          documentId: itemToDelete.id,
          collectionName: deleteType === 'venta' ? 'ventas' : 'presupuestos',
          userId: user.uid,
          userEmail: user.email
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || `Error al eliminar ${deleteType}`);
      }

      const result = await response.json();
      
      // Actualizar la lista local
      if (deleteType === 'venta') {
        setVentasData(prev => prev.filter(v => v.id !== itemToDelete.id));
      } else {
        setPresupuestosData(prev => prev.filter(p => p.id !== itemToDelete.id));
      }
      
      setDeleteMessage(`✅ ${result.message}`);
      
      // Limpiar mensaje después de 3 segundos
      setTimeout(() => setDeleteMessage(""), 3000);

    } catch (error) {
      console.error(`Error al eliminar ${deleteType}:`, error);
      setDeleteMessage(`❌ Error: ${error.message}`);
      
      // Limpiar mensaje después de 5 segundos
      setTimeout(() => setDeleteMessage(""), 5000);
    } finally {
      setDeleting(false);
      setShowDeleteDialog(false);
      setItemToDelete(null);
    }
  };

  // Event listeners para los botones de borrado
  useEffect(() => {
    const handleDeletePresupuestoEvent = (event) => {
      const presupuesto = presupuestosData.find(p => p.id === event.detail.id);
      if (presupuesto) {
        showDeleteConfirmation(event.detail.id, 'presupuesto', presupuesto.cliente?.nombre || 'Presupuesto');
      }
    };

    const handleDeleteVentaEvent = (event) => {
      const venta = ventasData.find(v => v.id === event.detail.id);
      if (venta) {
        showDeleteConfirmation(event.detail.id, 'venta', venta.cliente?.nombre || 'Venta');
      }
    };

    window.addEventListener('deletePresupuesto', handleDeletePresupuestoEvent);
    window.addEventListener('deleteVenta', handleDeleteVentaEvent);

    return () => {
      window.removeEventListener('deletePresupuesto', handleDeletePresupuestoEvent);
      window.removeEventListener('deleteVenta', handleDeleteVentaEvent);
    };
  }, [presupuestosData, ventasData]);

  const hoyISO = () => getLocalDateKey(new Date());
  const primerDiaMesISO = () => {
    const d = new Date();
    return getLocalDateKey(new Date(d.getFullYear(), d.getMonth(), 1));
  };
  const haceDiasISO = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return getLocalDateKey(d);
  };
  const inicioAnioISO = () => {
    const d = new Date();
    return getLocalDateKey(new Date(d.getFullYear(), 0, 1));
  };
  const nombreRango = (preset, desde, hasta, base) => {
    switch (preset) {
      case "hoy": return `${base}_hoy`;
      case "7d": return `${base}_ultimos_7_dias`;
      case "30d": return `${base}_ultimos_30_dias`;
      case "mes": return `${base}_este_mes`;
      case "ytd": return `${base}_anio_actual`;
      default: return `${base}_${desde || "todos"}_a_${hasta || "todos"}`;
    }
  };
  const labelRango = (preset) => {
    switch (preset) {
      case "hoy": return "Hoy";
      case "7d": return "Últimos 7 días";
      case "30d": return "Últimos 30 días";
      case "mes": return "Este mes";
      case "ytd": return "Año actual";
      default: return "Rango personalizado";
    }
  };
  const resumenRango = (preset, desde, hasta) => {
    if (preset !== "custom") return labelRango(preset);
    const d = desde ? formatDateForCsv(desde) : "todas";
    const h = hasta ? formatDateForCsv(hasta) : "todas";
    return `${d} — ${h}`;
  };
  const aplicarPreset = (preset, setDesde, setHasta) => {
    const hoy = hoyISO();
    if (preset === "hoy") { setDesde(hoy); setHasta(hoy); return; }
    if (preset === "7d") { setDesde(haceDiasISO(6)); setHasta(hoy); return; }
    if (preset === "30d") { setDesde(haceDiasISO(29)); setHasta(hoy); return; }
    if (preset === "mes") { setDesde(primerDiaMesISO()); setHasta(hoy); return; }
    if (preset === "ytd") { setDesde(inicioAnioISO()); setHasta(hoy); return; }
    // custom
    setDesde(""); setHasta("");
  };

  const generarFilasVentas = useCallback(() => {
    return ventasData.flatMap((v) => {
      const fechaIso = v.fechaCreacion || v.fecha || null;
      if (!isDateInRange(fechaIso, fechaDesdeVentas, fechaHastaVentas)) return [];
      const items = Array.isArray(v.productos) && v.productos.length > 0 ? v.productos : (v.items || []);
      return items.map((p) => ({
        Fecha: fechaIso ? formatDateForCsv(fechaIso) : "",
        NumeroPedido: v.numeroPedido || "",
        Cliente: v.cliente?.nombre || "",
        Vendedor: v.vendedor || "",
        Producto: p.nombre || p.descripcion || "",
        Cantidad: p.cantidad || 0,
        PrecioUnitario: p.precio || p.precioVenta || p.valorVenta || 0,
        DescuentoPct: p.descuento || p.descuentoPorcentaje || p?.discount?.percentage || 0,
        DescuentoMonto: p.descuentoMonto || p?.discount?.amount || 0,
        Subtotal: (p.subtotal != null ? p.subtotal : (Number(p.precio || 0) * Number(p.cantidad || 0))) || 0,
        Tipo: "Venta",
      }));
    });
  }, [ventasData, fechaDesdeVentas, fechaHastaVentas]);
  const exportarVentasItems = () => {
    setExportDialog({ open: true, type: "ventas" });
  };

  const generarFilasPresupuestos = useCallback(() => {
    return presupuestosData.flatMap((ppto) => {
      const fechaIso = ppto.fechaCreacion || ppto.fecha || null;
      if (!isDateInRange(fechaIso, fechaDesdePres, fechaHastaPres)) return [];
      const items = Array.isArray(ppto.productos) && ppto.productos.length > 0 ? ppto.productos : (ppto.items || []);
      return items.map((p) => ({
        Fecha: fechaIso ? formatDateForCsv(fechaIso) : "",
        NumeroPedido: ppto.numeroPedido || "",
        Cliente: ppto.cliente?.nombre || "",
        Vendedor: ppto.vendedor || "",
        Producto: p.nombre || p.descripcion || "",
        Cantidad: p.cantidad || 0,
        PrecioUnitario: p.precio || p.precioVenta || p.valorVenta || 0,
        DescuentoPct: p.descuento || p.descuentoPorcentaje || p?.discount?.percentage || 0,
        DescuentoMonto: p.descuentoMonto || p?.discount?.amount || 0,
        Subtotal: (p.subtotal != null ? p.subtotal : (Number(p.precio || 0) * Number(p.cantidad || 0))) || 0,
        Tipo: "Presupuesto",
      }));
    });
  }, [presupuestosData, fechaDesdePres, fechaHastaPres]);
  const exportarPresupuestosItems = () => {
    setExportDialog({ open: true, type: "presupuestos" });
  };

  const presupuestosFiltrados = useMemo(
    () => presupuestosData.filter((ppto) =>
      isDateInRange(ppto.fechaCreacion || ppto.fecha, fechaDesdePres, fechaHastaPres)
    ),
    [presupuestosData, fechaDesdePres, fechaHastaPres]
  );
  const ventasFiltradas = useMemo(
    () => ventasData.filter((venta) =>
      isDateInRange(venta.fechaCreacion || venta.fecha, fechaDesdeVentas, fechaHastaVentas)
    ),
    [ventasData, fechaDesdeVentas, fechaHastaVentas]
  );

  const cantidadFilasVentas = useMemo(() => generarFilasVentas().length, [generarFilasVentas]);
  const cantidadFilasPres = useMemo(() => generarFilasPresupuestos().length, [generarFilasPresupuestos]);

  const cerrarDialogoExportacion = () => {
    if (exportingFormat) return;
    setExportDialog({ open: false, type: null });
  };

  const handleSeleccionFormatoExportacion = async (format) => {
    const isVentas = exportDialog.type === "ventas";
    const rows = isVentas ? generarFilasVentas() : generarFilasPresupuestos();

    if (rows.length === 0) {
      alert("No hay datos para exportar en el rango seleccionado");
      setExportDialog({ open: false, type: null });
      return;
    }

    const filename = isVentas
      ? nombreRango(
          rangoRapidoVentas,
          fechaDesdeVentas,
          fechaHastaVentas,
          "ventas_items"
        )
      : nombreRango(
          rangoRapidoPres,
          fechaDesdePres,
          fechaHastaPres,
          "presupuestos_items"
        );

    try {
      setExportingFormat(format);
      await exportRowsToFile({
        filename,
        rows,
        format,
        sheetName: isVentas ? "Ventas" : "Presupuestos",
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
    <div className="flex flex-col gap-8 py-8 mx-auto font-sans">
      {/* Mensaje de estado del borrado */}
      {deleteMessage && (
        <div className={`mb-6 p-4 rounded-xl flex items-center gap-3 text-base font-medium shadow-lg border transition-all duration-500 ${
          deleteMessage.startsWith('✅') 
            ? "bg-gradient-to-r from-green-50 to-emerald-50 border-green-200 text-green-800 shadow-green-100" 
            : "bg-gradient-to-r from-red-50 to-rose-50 border-red-200 text-red-800 shadow-red-100"
        }`}>
          {deleteMessage.startsWith('✅') ? (
            <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
              <CheckCircle className="w-6 h-6 text-green-600" />
            </div>
          ) : (
            <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-red-600" />
            </div>
          )}
          <span className="font-semibold">{deleteMessage}</span>
        </div>
      )}

          {/* Botones de acción mejorados */}
    <div className="flex justify-between gap-4 mb-8 px-2">
      <div>
          <Button
          variant="default"
          className="w-full sm:w-auto flex items-center justify-center gap-3 px-6 py-4 text-base font-semibold rounded-xl shadow-lg bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 transition-all duration-300 transform hover:scale-105 hover:shadow-xl"
          onClick={() => router.push(`/${lang}/presupuestos/create`)}
            disabled={deleting}
          >
            <Icon
            icon="heroicons:document-plus"
            className="w-5 h-5"
            />
          <span className="hidden sm:inline">Crear Presupuesto</span>
          <span className="sm:hidden">Presupuesto</span>
          </Button>
        </div>
      <div>
          <Button
            variant="default"
          className="w-full sm:w-auto flex items-center justify-center gap-3 px-6 py-4 text-base font-semibold rounded-xl shadow-lg bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 transition-all duration-300 transform hover:scale-105 hover:shadow-xl"
            onClick={() => router.push(`/${lang}/ventas/create`)}
            disabled={deleting}
          >
            <Icon
              icon="heroicons:shopping-cart"
            className="w-5 h-5"
            />
          <span className="hidden sm:inline">Crear Venta</span>
            <span className="sm:hidden">Venta</span>
          </Button>
        </div>
      </div>

          {/* Tablas mejoradas */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 px-2">
      {/* Tabla de Presupuestos - IZQUIERDA */}
      <Card className="rounded-2xl shadow-2xl border-0 bg-gradient-to-br from-white to-gray-50/50 overflow-hidden">
        <CardHeader className="pb-4 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-t-2xl">
          <CardTitle className="text-2xl font-bold text-gray-900 flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg">
              <Icon
                icon="heroicons:document-text"
                className="w-7 h-7 text-white"
              />
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">Presupuestos</div>
              <div className="text-sm font-medium text-gray-600">Gestión de cotizaciones</div>
            </div>
              {deleting && (
                <div className="flex items-center gap-2 ml-auto">
                <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                </div>
                <span className="text-sm font-medium text-blue-600">Procesando...</span>
                </div>
              )}
            </CardTitle>
          </CardHeader>
        <CardContent className="pt-6 p-0">
          <div className="flex items-center justify-between px-4 pb-4 gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" className="gap-2">
                    <Icon icon="heroicons:calendar-days" className="w-4 h-4" />
                    <span>{labelRango(rangoRapidoPres)}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Rango rápido</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => { setRangoRapidoPres("hoy"); aplicarPreset("hoy", setFechaDesdePres, setFechaHastaPres); }}>
                    Hoy
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoPres("7d"); aplicarPreset("7d", setFechaDesdePres, setFechaHastaPres); }}>
                    Últimos 7 días
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoPres("30d"); aplicarPreset("30d", setFechaDesdePres, setFechaHastaPres); }}>
                    Últimos 30 días
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoPres("mes"); aplicarPreset("mes", setFechaDesdePres, setFechaHastaPres); }}>
                    Este mes
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoPres("ytd"); aplicarPreset("ytd", setFechaDesdePres, setFechaHastaPres); }}>
                    Año actual
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => { setRangoRapidoPres("custom"); aplicarPreset("custom", setFechaDesdePres, setFechaHastaPres); }}>
                    Personalizado
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span className="hidden sm:inline">Rango:</span>
                <span className="font-medium">{resumenRango(rangoRapidoPres, fechaDesdePres, fechaHastaPres)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <DateFilterPicker
                label="Desde"
                value={fechaDesdePres}
                onChange={(value) => {
                  setRangoRapidoPres("custom");
                  setFechaDesdePres(value);
                }}
                ariaLabel="Fecha desde de presupuestos"
              />
              <DateFilterPicker
                label="Hasta"
                value={fechaHastaPres}
                onChange={(value) => {
                  setRangoRapidoPres("custom");
                  setFechaHastaPres(value);
                }}
                ariaLabel="Fecha hasta de presupuestos"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => { setRangoRapidoPres("custom"); setFechaDesdePres(""); setFechaHastaPres(""); }}>
                <Icon icon="heroicons:arrow-path" className="w-4 h-4 mr-1" />
                Limpiar
              </Button>
              <Button variant="default" size="sm" onClick={exportarPresupuestosItems} disabled={cantidadFilasPres === 0} className="flex items-center gap-2">
                <Icon icon="heroicons:arrow-down-tray" className="w-4 h-4" />
                <span>Exportar ítems...</span>
                <span className="inline-flex items-center justify-center rounded-full bg-white/20 px-2 py-0.5 text-xs">
                  {cantidadFilasPres}
                </span>
              </Button>
            </div>
          </div>
          <div className="overflow-hidden rounded-b-2xl">
            <DataTableEnhanced 
              data={presupuestosFiltrados}
              columns={columnsPresupuestos}
              searchPlaceholder="Buscar presupuestos..."
              className="border-0"
              defaultSorting={[{ id: "numeroPedido", desc: true }]}
              onRowClick={(presupuesto) => {
                router.push(`/${lang}/presupuestos/${presupuesto.id}`);
              }}
              compact={true}
            />
          </div>
          </CardContent>
        </Card>

      {/* Tabla de Ventas - DERECHA */}
      <Card className="rounded-2xl shadow-2xl border-0 bg-gradient-to-br from-white to-emerald-50/50 overflow-hidden">
        <CardHeader className="pb-4 border-b border-gray-100 bg-gradient-to-r from-emerald-50 to-teal-50 rounded-t-2xl">
          <CardTitle className="text-2xl font-bold text-gray-900 flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl flex items-center justify-center shadow-lg">
              <Icon
                icon="heroicons:shopping-cart"
                className="w-7 h-7 text-white"
              />
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">Ventas</div>
              <div className="text-sm font-medium text-gray-600">Transacciones realizadas</div>
            </div>
              {deleting && (
                <div className="flex items-center gap-2 ml-auto">
                <div className="w-6 h-6 bg-emerald-100 rounded-full flex items-center justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                </div>
                <span className="text-sm font-medium text-emerald-600">Procesando...</span>
                </div>
              )}
            </CardTitle>
          </CardHeader>
        <CardContent className="pt-6 p-0">
          <div className="flex items-center justify-between px-4 pb-4 gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" className="gap-2">
                    <Icon icon="heroicons:calendar-days" className="w-4 h-4" />
                    <span>{labelRango(rangoRapidoVentas)}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuLabel>Rango rápido</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => { setRangoRapidoVentas("hoy"); aplicarPreset("hoy", setFechaDesdeVentas, setFechaHastaVentas); }}>
                    Hoy
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoVentas("7d"); aplicarPreset("7d", setFechaDesdeVentas, setFechaHastaVentas); }}>
                    Últimos 7 días
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoVentas("30d"); aplicarPreset("30d", setFechaDesdeVentas, setFechaHastaVentas); }}>
                    Últimos 30 días
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoVentas("mes"); aplicarPreset("mes", setFechaDesdeVentas, setFechaHastaVentas); }}>
                    Este mes
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => { setRangoRapidoVentas("ytd"); aplicarPreset("ytd", setFechaDesdeVentas, setFechaHastaVentas); }}>
                    Año actual
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => { setRangoRapidoVentas("custom"); aplicarPreset("custom", setFechaDesdeVentas, setFechaHastaVentas); }}>
                    Personalizado
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span className="hidden sm:inline">Rango:</span>
                <span className="font-medium">{resumenRango(rangoRapidoVentas, fechaDesdeVentas, fechaHastaVentas)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <DateFilterPicker
                label="Desde"
                value={fechaDesdeVentas}
                onChange={(value) => {
                  setRangoRapidoVentas("custom");
                  setFechaDesdeVentas(value);
                }}
                ariaLabel="Fecha desde de ventas"
              />
              <DateFilterPicker
                label="Hasta"
                value={fechaHastaVentas}
                onChange={(value) => {
                  setRangoRapidoVentas("custom");
                  setFechaHastaVentas(value);
                }}
                ariaLabel="Fecha hasta de ventas"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => { setRangoRapidoVentas("custom"); setFechaDesdeVentas(""); setFechaHastaVentas(""); }}>
                <Icon icon="heroicons:arrow-path" className="w-4 h-4 mr-1" />
                Limpiar
              </Button>
              <Button variant="default" size="sm" onClick={exportarVentasItems} disabled={cantidadFilasVentas === 0} className="flex items-center gap-2">
                <Icon icon="heroicons:arrow-down-tray" className="w-4 h-4" />
                <span>Exportar ítems...</span>
                <span className="inline-flex items-center justify-center rounded-full bg-white/20 px-2 py-0.5 text-xs">
                  {cantidadFilasVentas}
                </span>
              </Button>
            </div>
          </div>
          <div className="overflow-hidden rounded-b-2xl">
            <DataTableEnhanced 
              data={ventasFiltradas}
              columns={columnsVentas}
              searchPlaceholder="Buscar ventas..."
              className="border-0"
              defaultSorting={[{ id: "numeroPedido", desc: true }]}
              onRowClick={(venta) => {
                router.push(`/${lang}/ventas/${venta.id}`);
              }}
              compact={true}
            />
          </div>
          </CardContent>
        </Card>
      </div>

      {/* Diálogo de confirmación de eliminación mejorado */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="w-[95vw] max-w-md rounded-2xl border-0 shadow-2xl bg-white">
          <DialogHeader className="text-center pb-4">
            <div className="w-16 h-16 bg-gradient-to-br from-red-100 to-rose-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-8 h-8 text-red-600" />
            </div>
            <DialogTitle className="text-xl font-bold text-gray-900">
              Confirmar Eliminación
            </DialogTitle>
            <DialogDescription className="text-gray-600 mt-2">
              ¿Estás seguro de que quieres eliminar este {deleteType === 'venta' ? 'venta' : 'presupuesto'}?
            </DialogDescription>
          </DialogHeader>

          <div className="bg-gradient-to-r from-red-50 to-rose-50 rounded-xl p-4 mb-6 border border-red-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                <Info className="w-5 h-5 text-red-600" />
              </div>
              <div className="flex-1">
                <div className="font-semibold text-red-800">
                  {itemToDelete?.name || 'Elemento'}
                </div>
                <div className="text-sm text-red-700">
                  {deleteType === 'venta' 
                    ? 'Esta acción eliminará la venta y restaurará el stock de productos.'
                    : 'Esta acción eliminará el presupuesto permanentemente.'
                  }
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row gap-3 pt-4">
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
              className="w-full sm:w-auto px-6 py-3 rounded-xl border-gray-300 text-gray-700 hover:bg-gray-50 hover:border-gray-400 transition-all duration-200 font-medium"
              disabled={deleting}
            >
              <X className="w-4 h-4 mr-2" />
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 shadow-lg hover:shadow-xl transition-all duration-200 font-medium transform hover:scale-105"
              disabled={deleting}
            >
              {deleting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Eliminando...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4 mr-2" />
                  Eliminar
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
          exportDialog.type === "ventas"
            ? "Exportar ítems de ventas"
            : "Exportar ítems de presupuestos"
        }
        description="Elegí el formato de descarga. Ambos mantienen las columnas separadas correctamente en Excel."
      />
    </div>
  );
};

export default VentasPage;
