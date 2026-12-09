"use client";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { db } from "@/lib/firebase";
import {
  collection,
  getDocs,
  updateDoc,
  doc,
  query,
  orderBy,
} from "firebase/firestore";
import { Loader2, Pencil, TrendingUp, Package, Settings, CheckSquare, Square, Info } from "lucide-react";
import { Icon } from "@iconify/react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth } from "@/provider/auth.provider";
import { shouldHideProductCost, shouldRestrictProductPricing } from "@/lib/access-control";
import { getPrecioVenta as getPrecioVentaUnificado } from "@/lib/producto-utils";
import { PricingUtils } from "@/lib/pricing";

const PreciosPage = () => {
  const { user } = useAuth();
  const hideCost = shouldHideProductCost(user);
  const blockPriceEdits = shouldRestrictProductPricing(user);
  const [productos, setProductos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState("");
  const [categoriaSeleccionada, setCategoriaSeleccionada] = useState("");
  const [filtroTipoMadera, setFiltroTipoMadera] = useState("");
  const [filtroSubCategoria, setFiltroSubCategoria] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTipo, setModalTipo] = useState("");
  const [editProd, setEditProd] = useState(null);
  const [editForm, setEditForm] = useState({
    costo: "",
    // UI mantiene el nombre "valorVenta", pero en DB el campo correcto es `precioVenta`
    valorVenta: "",
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [porcentajeAumento, setPorcentajeAumento] = useState("");
  const [tipoMaderaSeleccionado, setTipoMaderaSeleccionado] = useState("");
  const [categoriaGlobalSeleccionada, setCategoriaGlobalSeleccionada] =
    useState("");
  const [proveedorSeleccionado, setProveedorSeleccionado] = useState("");
  const [tipoOperacion, setTipoOperacion] = useState("aumentar"); // "aumentar" o "disminuir"
  const [modoActualizacionGlobal, setModoActualizacionGlobal] =
    useState("porcentaje"); // "porcentaje" o "valor"
  const [valorEspecificoGlobal, setValorEspecificoGlobal] = useState("");
  
  // Nuevos estados para selección múltiple
  const [productosSeleccionados, setProductosSeleccionados] = useState(new Set());
  const [modalSeleccionMultiple, setModalSeleccionMultiple] = useState(false);
  const [porcentajeSeleccionMultiple, setPorcentajeSeleccionMultiple] = useState("");
  const [modoActualizacion, setModoActualizacion] = useState("porcentaje"); // "porcentaje" o "valor"
  const [valorEspecifico, setValorEspecifico] = useState("");

  // Estados para paginación optimizada
  const [paginaActual, setPaginaActual] = useState(1);
  const [productosPorPagina, setProductosPorPagina] = useState(20);
  const [isLoadingPagination, setIsLoadingPagination] = useState(false);

  const moneyFormatter = useMemo(
    () =>
      new Intl.NumberFormat("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    []
  );

  const formatMoney = useCallback(
    (value) => {
      const n = Number(value);
      return moneyFormatter.format(Number.isFinite(n) ? n : 0);
    },
    [moneyFormatter]
  );

  useEffect(() => {
    const fetchProductos = async () => {
      setLoading(true);
      try {
        const q = query(collection(db, "productos"), orderBy("nombre"));
        const snap = await getDocs(q);
        setProductos(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      } catch (error) {
        console.error("Error al cargar productos:", error);
        setMsg("Error al cargar productos: " + error.message);
      } finally {
        setLoading(false);
      }
    };
    fetchProductos();
  }, []);

  // Limpiar selección cuando cambian los filtros
  useEffect(() => {
    setProductosSeleccionados(new Set());
  }, [filtro, categoriaSeleccionada, filtroTipoMadera, filtroSubCategoria]);

  const categorias = [...new Set(productos.map((p) => p.categoria))].filter(
    Boolean
  );
  const tiposMadera = [
    ...new Set(
      productos
        .filter((p) => p.categoria === "Maderas" && p.tipoMadera)
        .map((p) => p.tipoMadera)
    ),
  ].filter(Boolean);
  
  // Obtener subcategorías de ferretería únicas
  const subCategoriasFerreteria = [
    ...new Set(
      productos
        .filter((p) => p.categoria === "Ferretería" && p.subCategoria)
        .map((p) => p.subCategoria)
    ),
  ].filter(Boolean);
  
  const proveedores = [
    ...new Set(productos.filter((p) => p.proveedor).map((p) => p.proveedor)),
  ].filter(Boolean);

  // Función para redondear a centenas (múltiplos de 100) - igual que en ventas
  const redondearDecimal = (numero) => {
    if (typeof numero !== 'number' || isNaN(numero)) return 0;
    
    // Redondear a centenas (múltiplos de 100) para consistencia con el sistema de ventas
    return Math.round(numero / 100) * 100;
  };

  // Función para validar y formatear números de entrada
  const validarNumero = (valor) => {
    if (!valor || valor === "") return null;
    const numero = Number(valor);
    if (isNaN(numero) || numero < 0) return null;
    return redondearDecimal(numero);
  };

  // Función para validar porcentaje
  const validarPorcentaje = (valor) => {
    if (!valor || valor === "") return null;
    const numero = Number(valor);
    if (isNaN(numero) || numero < -100 || numero > 100) return null;
    return numero;
  };

  // Función para calcular el porcentaje necesario para llegar a un valor objetivo
  const calcularPorcentajeParaObjetivo = (valorActual, valorObjetivo) => {
    if (!valorActual || !valorObjetivo || valorActual <= 0) return null;
    const porcentaje = ((valorObjetivo - valorActual) / valorActual) * 100;
    return redondearDecimal(porcentaje);
  };

  // Funciones para manejo de selección múltiple
  const handleSeleccionarProducto = (productoId) => {
    if (!productoId) return;
    
    setProductosSeleccionados(prev => {
      const nuevosSeleccionados = new Set(prev);
      if (nuevosSeleccionados.has(productoId)) {
        nuevosSeleccionados.delete(productoId);
      } else {
        nuevosSeleccionados.add(productoId);
      }
      return nuevosSeleccionados;
    });
  };

  const handleSeleccionarTodos = () => {
    if (productosPaginados.length === 0) return;
    
    setProductosSeleccionados(prev => {
      if (prev.size === productosPaginados.length) {
        return new Set();
      } else {
        return new Set(productosPaginados.map(p => p.id));
      }
    });
  };

  const handleActualizarSeleccionMultiple = async () => {
    if (blockPriceEdits) {
      setMsg("No tenés permisos para modificar precios.");
      return;
    }
    if (productosSeleccionados.size === 0) {
      setMsg("Por favor selecciona productos.");
      return;
    }

    let porcentaje = null;
    let valorObjetivo = null;

    if (modoActualizacion === "porcentaje") {
      if (!porcentajeSeleccionMultiple) {
        setMsg("Por favor ingresa un porcentaje válido.");
        return;
      }
      porcentaje = validarPorcentaje(porcentajeSeleccionMultiple);
      if (porcentaje === null) {
        setMsg("Por favor ingresa un porcentaje válido entre -100 y 100.");
        return;
      }
    } else {
      if (!valorEspecifico) {
        setMsg("Por favor ingresa un valor específico.");
        return;
      }
      valorObjetivo = validarNumero(valorEspecifico);
      if (valorObjetivo === null) {
        setMsg("Por favor ingresa un valor válido mayor a 0.");
        return;
      }
    }

    setSaving(true);
    setMsg("");
    
    try {
      const productosAActualizar = productos.filter(p => productosSeleccionados.has(p.id));
      let actualizados = 0;
      let errores = 0;
      let sinCambios = 0;

      for (const producto of productosAActualizar) {
        try {
          const updates = {};
          
          if (producto.categoria === "Maderas" && producto.precioPorPie) {
            let nuevoPrecio;
            if (modoActualizacion === "porcentaje") {
              const factorAumento = porcentaje / 100;
              const base = PricingUtils.toNumber(producto.precioPorPie);
              nuevoPrecio = redondearDecimal(base * (1 + factorAumento));
            } else {
              nuevoPrecio = redondearDecimal(valorObjetivo);
            }
            if (nuevoPrecio > 0) {
              updates.precioPorPie = nuevoPrecio;
            }
          } else if (producto.precioVenta != null || producto.valorVenta != null) {
            const precioBase = getPrecioVentaUnificado(producto) || 0;
            let nuevoPrecio;
            if (modoActualizacion === "porcentaje") {
              const factorAumento = porcentaje / 100;
              nuevoPrecio = redondearDecimal(precioBase * (1 + factorAumento));
            } else {
              nuevoPrecio = redondearDecimal(valorObjetivo);
            }
            if (nuevoPrecio > 0) {
              updates.precioVenta = nuevoPrecio;
            }
          }

          if (Object.keys(updates).length > 0) {
            await updateDoc(doc(db, "productos", producto.id), updates);
            actualizados++;
          } else {
            sinCambios++;
          }
        } catch (error) {
          console.error(`Error al actualizar producto ${producto.id}:`, error);
          errores++;
        }
      }

      // Mensaje detallado del resultado
      let mensaje = `${actualizados} productos actualizados correctamente.`;
      if (sinCambios > 0) {
        mensaje += ` ${sinCambios} sin cambios (sin precio válido).`;
      }
      if (errores > 0) {
        mensaje += ` ${errores} errores.`;
      }
      setMsg(mensaje);

      // Limpiar selección y recargar productos
      setProductosSeleccionados(new Set());
      setPorcentajeSeleccionMultiple("");
      setValorEspecifico("");

      const q = query(collection(db, "productos"), orderBy("nombre"));
      const snap = await getDocs(q);
      setProductos(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      
      setTimeout(() => {
        setModalSeleccionMultiple(false);
      }, 2000);
    } catch (error) {
      console.error("Error general:", error);
      setMsg("Error al actualizar productos: " + error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleEditarIndividual = (prod) => {
    if (blockPriceEdits) {
      setMsg("No tenés permisos para modificar precios.");
      return;
    }
    if (!prod) return;
    
    setModalTipo("individual");
    setEditProd(prod);
    setEditForm({
      costo: prod.costo != null && prod.costo !== "" ? String(PricingUtils.toNumber(prod.costo)) : "",
      valorVenta:
        (prod.precioVenta != null || prod.valorVenta != null)
          ? String(getPrecioVentaUnificado(prod))
          : "",
    });
    setMsg("");
    setModalOpen(true);
  };

  const handleActualizacionGlobal = (tipo) => {
    if (blockPriceEdits) {
      setMsg("No tenés permisos para modificar precios.");
      return;
    }
    setModalTipo(tipo);
    setEditProd(null);
    setEditForm({ costo: "", valorVenta: "" });
    setPorcentajeAumento("");
    setTipoMaderaSeleccionado("");
    setCategoriaGlobalSeleccionada("");
    setProveedorSeleccionado("");
    setTipoOperacion("aumentar");
    setModoActualizacionGlobal("porcentaje");
    setValorEspecificoGlobal("");
    setMsg("");
    setModalOpen(true);
  };

  // Función para abrir modal de selección múltiple
  const abrirModalSeleccionMultiple = () => {
    setModoActualizacion("porcentaje");
    setPorcentajeSeleccionMultiple("");
    setValorEspecifico("");
    setMsg("");
    setModalSeleccionMultiple(true);
  };

  const handleGuardarIndividual = async () => {
    if (blockPriceEdits) {
      setMsg("No tenés permisos para modificar precios.");
      return;
    }
    if (!editProd) {
      setMsg("Error: No hay producto seleccionado.");
      return;
    }

    setSaving(true);
    setMsg("");
    
    try {
      const updates = {};
      
      if (!hideCost && editForm.costo !== "") {
        const costo = validarNumero(editForm.costo);
        if (costo !== null) {
          updates.costo = redondearDecimal(costo);
        } else {
          setMsg("Por favor ingresa un costo válido (número mayor o igual a 0).");
          setSaving(false);
          return;
        }
      }
      
      if (editForm.valorVenta !== "") {
        const valorVenta = validarNumero(editForm.valorVenta);
        if (valorVenta !== null) {
          updates.precioVenta = redondearDecimal(valorVenta);
        } else {
          setMsg("Por favor ingresa un precio de venta válido (número mayor o igual a 0).");
          setSaving(false);
          return;
        }
      }

      if (Object.keys(updates).length === 0) {
        setMsg("Por favor ingresa al menos un valor válido.");
        setSaving(false);
        return;
      }

      await updateDoc(doc(db, "productos", editProd.id), updates);
      setMsg("Precios actualizados correctamente.");

      const q = query(collection(db, "productos"), orderBy("nombre"));
      const snap = await getDocs(q);
      setProductos(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      
      setTimeout(() => {
        setModalOpen(false);
        setEditProd(null);
      }, 1000);
    } catch (error) {
      console.error("Error al guardar:", error);
      setMsg("Error al guardar: " + error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleGuardarGlobal = async () => {
    if (blockPriceEdits) {
      setMsg("No tenés permisos para modificar precios.");
      return;
    }
    const isCategoria = modalTipo === "categoria";
    const isProveedor = modalTipo === "proveedor";

    if (!isCategoria && !isProveedor) {
      setMsg("Error: tipo de actualización inválido.");
      return;
    }

    if (isCategoria && !categoriaGlobalSeleccionada) {
      setMsg("Por favor selecciona una categoría.");
      return;
    }
    if (isProveedor && !proveedorSeleccionado) {
      setMsg("Por favor selecciona un proveedor.");
      return;
    }

    let porcentajeFirmado = null;
    let valorObjetivo = null;

    if (modoActualizacionGlobal === "porcentaje") {
      if (!porcentajeAumento) {
        setMsg("Por favor ingresa un porcentaje válido.");
        return;
      }
      const porcentajePositivo = Number(porcentajeAumento);
      if (
        Number.isNaN(porcentajePositivo) ||
        porcentajePositivo < 0 ||
        porcentajePositivo > 100
      ) {
        setMsg("Por favor ingresa un porcentaje válido entre 0 y 100.");
        return;
      }
      porcentajeFirmado =
        tipoOperacion === "disminuir" ? -porcentajePositivo : porcentajePositivo;
    } else {
      if (!valorEspecificoGlobal) {
        setMsg("Por favor ingresa un valor específico.");
        return;
      }
      valorObjetivo = validarNumero(valorEspecificoGlobal);
      if (valorObjetivo === null || valorObjetivo <= 0) {
        setMsg("Por favor ingresa un valor válido mayor a 0.");
        return;
      }
    }

    setSaving(true);
    setMsg("");

    try {
      const productosAActualizar = productos.filter((p) => {
        if (isCategoria) return p.categoria === categoriaGlobalSeleccionada;
        return p.proveedor === proveedorSeleccionado;
      });

      if (productosAActualizar.length === 0) {
        setMsg("No se encontraron productos para actualizar.");
        setSaving(false);
        return;
      }

      const factorAumento =
        porcentajeFirmado !== null ? porcentajeFirmado / 100 : null;

      let actualizados = 0;
      let sinCambios = 0;
      let errores = 0;

      for (const producto of productosAActualizar) {
        try {
          const updates = {};

          if (producto.precioVenta != null || producto.valorVenta != null) {
            const precioBase = getPrecioVentaUnificado(producto) || 0;
            const nuevo =
              modoActualizacionGlobal === "porcentaje"
                ? redondearDecimal(precioBase * (1 + factorAumento))
                : redondearDecimal(valorObjetivo);
            if (nuevo > 0) updates.precioVenta = nuevo;
          }

          if (producto.precioPorPie) {
            const nuevoPrecio =
              modoActualizacionGlobal === "porcentaje"
                ? redondearDecimal(PricingUtils.toNumber(producto.precioPorPie) * (1 + factorAumento))
                : redondearDecimal(valorObjetivo);
            if (nuevoPrecio > 0) updates.precioPorPie = nuevoPrecio;
          }

          if (Object.keys(updates).length > 0) {
            await updateDoc(doc(db, "productos", producto.id), updates);
            actualizados++;
          } else {
            sinCambios++;
          }
        } catch (error) {
          console.error(`Error al actualizar producto ${producto.id}:`, error);
          errores++;
        }
      }

      let mensaje = `${actualizados} productos actualizados correctamente.`;
      if (sinCambios > 0) {
        mensaje += ` ${sinCambios} sin cambios (sin precio válido).`;
      }
      if (errores > 0) {
        mensaje += ` ${errores} errores.`;
      }
      setMsg(mensaje);

      const q = query(collection(db, "productos"), orderBy("nombre"));
      const snap = await getDocs(q);
      setProductos(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));

      setTimeout(() => {
        setModalOpen(false);
      }, 1200);
    } catch (error) {
      console.error("Error general:", error);
      setMsg("Error al guardar: " + error.message);
    } finally {
      setSaving(false);
    }
  };

  const productosFiltrados = productos.filter((p) => {
    // Función para normalizar texto (eliminar espacios y convertir a minúsculas)
    const normalizarTexto = (texto) => {
      if (!texto) return "";
      return texto.toLowerCase().replace(/\s+/g, '');
    };

    // Normalizar el término de búsqueda
    const filtroNormalizado = normalizarTexto(filtro);
    
    // Normalizar el nombre del producto
    const nombreNormalizado = normalizarTexto(p.nombre);
    
    // Normalizar la categoría
    const categoriaNormalizada = normalizarTexto(p.categoria);

    // Búsqueda por precios (adaptada para maderas y ferretería)
    // Maderas usan precioPorPie, el resto usa precioVenta (fallback: valorVenta viejo)
    const precioVenta = (p.precioVenta != null || p.valorVenta != null)
      ? PricingUtils.toNumber(getPrecioVentaUnificado(p))
      : null;
    const precioPorPie = p.precioPorPie != null && p.precioPorPie !== ""
      ? PricingUtils.toNumber(p.precioPorPie)
      : null;
    const costo = !hideCost && (p.costo != null && p.costo !== "")
      ? PricingUtils.toNumber(p.costo)
      : null;
    
    // Convertir precios a string para búsqueda (sin decimales para búsqueda más flexible)
    const precioVentaStr = precioVenta ? precioVenta.toString() : "";
    const precioPorPieStr = precioPorPie ? precioPorPie.toString() : "";
    const costoStr = costo ? costo.toString() : "";
    
    // Normalizar el filtro: remover caracteres no numéricos excepto números
    const filtroNumerico = filtroNormalizado.replace(/[^\d]/g, '');
    
    // Verificar si el filtro contiene números y buscar en precios
    const esBusquedaNumerica = filtroNumerico.length > 0;
    const cumpleBusquedaPrecios = esBusquedaNumerica && (
      precioVentaStr.includes(filtroNumerico) ||
      precioPorPieStr.includes(filtroNumerico) ||
      (!hideCost && costoStr.includes(filtroNumerico))
    );

    // Filtro por búsqueda de texto (ahora más flexible)
    const cumpleBusqueda =
      filtroNormalizado === "" ||
      nombreNormalizado.includes(filtroNormalizado) ||
      categoriaNormalizada.includes(filtroNormalizado) ||
      cumpleBusquedaPrecios;

    // Filtro por categoría principal
    const cumpleCategoria =
      !categoriaSeleccionada || p.categoria === categoriaSeleccionada;

    // Filtro específico por tipo de madera
    const cumpleTipoMadera =
      categoriaSeleccionada !== "Maderas" ||
      filtroTipoMadera === "" ||
      p.tipoMadera === filtroTipoMadera;

    // Filtro específico por subcategoría de ferretería
    const cumpleSubCategoria =
      categoriaSeleccionada !== "Ferretería" ||
      filtroSubCategoria === "" ||
      p.subCategoria === filtroSubCategoria;

    return cumpleBusqueda && cumpleCategoria && cumpleTipoMadera && cumpleSubCategoria;
  });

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

  // Resetear página cuando cambian los filtros
  useEffect(() => {
    setPaginaActual(1);
  }, [categoriaSeleccionada, filtro, filtroTipoMadera, filtroSubCategoria]);

  const getIconoCategoria = (categoria) => {
    switch (categoria) {
      case "Maderas":
        return "🌲";
      case "Ferretería":
        return "🔧";
      case "Herramientas":
        return "🛠️";
      case "Químicos":
        return "🧪";
      default:
        return "📦";
    }
  };

  const getColorCategoria = (categoria) => {
    switch (categoria) {
      case "Maderas":
        return "bg-orange-100 text-orange-800 border-orange-200";
      case "Ferretería":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "Herramientas":
        return "bg-green-100 text-green-800 border-green-200";
      case "Químicos":
        return "bg-purple-100 text-purple-800 border-purple-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  // Verificar si todos los productos paginados están seleccionados
  const todosSeleccionados = productosPaginados.length > 0 && 
    productosSeleccionados.size === productosPaginados.length;

  return (
    <div className="py-8 px-2 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Gestión de Precios</h1>
        <p className="text-lg text-gray-600">
          Sistema profesional de actualización de precios por categorías
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
        <Card className="border-2 border-emerald-200 hover:border-emerald-300 transition-colors">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-emerald-100 rounded-lg flex items-center justify-center">
                <Icon
                  icon="mdi:tag-multiple"
                  className="w-6 h-6 text-emerald-600"
                />
              </div>
              <div>
                <CardTitle className="text-lg">Productos</CardTitle>
                <p className="text-sm text-gray-600">
                  Actualización por categoría
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => handleActualizacionGlobal("categoria")}
              disabled={blockPriceEdits}
              className="w-full bg-emerald-600 hover:bg-emerald-700"
            >
              <TrendingUp className="w-4 h-4 mr-2" />
              Actualizar Productos
            </Button>
          </CardContent>
        </Card>

        <Card className="border-2 border-blue-200 hover:border-blue-300 transition-colors">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <Icon
                  icon="mdi:package-variant"
                  className="w-6 h-6 text-blue-600"
                />
              </div>
              <div>
                <CardTitle className="text-lg">Proveedores</CardTitle>
                <p className="text-sm text-gray-600">
                  Actualización por proveedor
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => handleActualizacionGlobal("proveedor")}
              disabled={blockPriceEdits}
              className="w-full bg-blue-600 hover:bg-blue-700"
            >
              <Package className="w-4 h-4 mr-2" />
              Actualizar Proveedores
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
              <CardTitle>Listado de Productos</CardTitle>
              <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto">
                <select
                  value={categoriaSeleccionada}
                  onChange={(e) => {
                    setCategoriaSeleccionada(e.target.value);
                    // Limpiar filtros específicos al cambiar categoría
                    setFiltroTipoMadera("");
                    setFiltroSubCategoria("");
                  }}
                  className="w-full md:w-48 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">Todas las categorías</option>
                  {categorias.map((cat) => (
                    <option key={cat} value={cat}>
                      {getIconoCategoria(cat)} {cat}
                    </option>
                  ))}
                </select>
                <Input
                  placeholder="Buscar por nombre, categoría o precio..."
                  value={filtro}
                  onChange={(e) => setFiltro(e.target.value)}
                  className="w-full md:w-64"
                />
              </div>
            </div>

            {/* Filtros específicos por categoría */}
            <div className="flex flex-col sm:flex-row gap-3">
              {/* Filtro de tipo de madera */}
              {categoriaSeleccionada === "Maderas" && tiposMadera.length > 0 && (
                <div className="flex-1">
                  <div className="flex bg-white rounded-lg p-1 shadow-sm border border-gray-200">
                    <button
                      type="button"
                      className={`rounded-full px-4 py-1 text-sm flex items-center gap-2 transition-all ${
                        filtroTipoMadera === ""
                          ? "bg-orange-600 text-white"
                          : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                      }`}
                      onClick={() => setFiltroTipoMadera("")}
                    >
                      Todos los tipos
                    </button>
                    {tiposMadera.map((tipo) => (
                      <button
                        key={tipo}
                        type="button"
                        className={`rounded-md px-4 py-1 text-sm flex items-center gap-2 transition-all ${
                          filtroTipoMadera === tipo
                            ? "bg-orange-600 text-white"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                        onClick={() => setFiltroTipoMadera(tipo)}
                      >
                        {tipo}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Filtro de subcategoría de ferretería */}
              {categoriaSeleccionada === "Ferretería" &&
                subCategoriasFerreteria.length > 0 && (
                  <div className="flex-1">
                    <div className="flex bg-white rounded-lg p-1 shadow-sm border border-gray-200">
                      <button
                        type="button"
                        className={`rounded-md px-4 py-1 text-sm flex items-center gap-2 transition-all ${
                          filtroSubCategoria === ""
                            ? "bg-blue-600 text-white"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                        onClick={() => setFiltroSubCategoria("")}
                      >
                        Todas las subcategorías
                      </button>
                      {subCategoriasFerreteria.map((subCategoria) => (
                        <button
                          key={subCategoria}
                          type="button"
                          className={`rounded-full px-4 py-1 text-sm flex items-center gap-2 transition-all ${
                            filtroSubCategoria === subCategoria
                              ? "bg-blue-600 text-white"
                              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                          }`}
                          onClick={() => setFiltroSubCategoria(subCategoria)}
                        >
                          {subCategoria}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* Indicador de productos filtrados y botón de selección múltiple */}
            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                {productosSeleccionados.size > 0 && (
                  <Button
                    onClick={abrirModalSeleccionMultiple}
                    disabled={blockPriceEdits}
                    className="bg-purple-600 hover:bg-purple-700 text-white"
                    size="sm"
                  >
                    <TrendingUp className="w-4 h-4 mr-2" />
                    Actualizar {productosSeleccionados.size} productos
                  </Button>
                )}
                {(filtro || categoriaSeleccionada || filtroTipoMadera || filtroSubCategoria) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setFiltro("");
                      setCategoriaSeleccionada("");
                      setFiltroTipoMadera("");
                      setFiltroSubCategoria("");
                    }}
                    className="text-xs"
                  >
                    Limpiar filtros
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {loading ? (
            <div className="flex justify-center items-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <div className="flex items-center justify-center">
                      <button
                        onClick={handleSeleccionarTodos}
                        className="p-1 hover:bg-gray-100 rounded"
                        disabled={blockPriceEdits || productosPaginados.length === 0}
                      >
                        {todosSeleccionados ? (
                          <CheckSquare className="w-4 h-4 text-blue-600" />
                        ) : (
                          <Square className="w-4 h-4 text-gray-400" />
                        )}
                      </button>
                    </div>
                  </TableHead>
                  <TableHead>Producto</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Unidad</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead>Precio Actual</TableHead>
                  <TableHead>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="relative">
                {/* Overlay de carga durante la paginación */}
                {isLoadingPagination && (
                  <div className="absolute inset-0 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm z-10 flex items-center justify-center rounded-lg">
                    <div className="flex items-center gap-3 bg-white dark:bg-gray-700 px-4 py-3 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600">
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                        Cargando productos...
                      </span>
                    </div>
                  </div>
                )}
                
                {productosPaginados.map((p) => (
                  <TableRow key={p.id} className="hover:bg-gray-50">
                    <TableCell>
                      <div className="flex items-center justify-center">
                        <Checkbox
                          checked={productosSeleccionados.has(p.id)}
                          onCheckedChange={() => handleSeleccionarProducto(p.id)}
                          disabled={blockPriceEdits}
                          className="data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <div className="font-medium">{p.nombre}</div>
                        {p.tipoMadera && (
                          <Badge variant="outline" className="text-xs mt-1">
                            {p.tipoMadera}
                          </Badge>
                        )}
                        {p.proveedor && (
                          <Badge
                            variant="outline"
                            className="text-xs mt-1 ml-1"
                          >
                            {p.proveedor}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge className={getColorCategoria(p.categoria)}>
                        {getIconoCategoria(p.categoria)} {p.categoria}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {p.unidadMedida ||
                        p.unidadVenta ||
                        p.unidadVentaHerraje ||
                        p.unidadVentaQuimico ||
                        p.unidadVentaHerramienta}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`font-medium ${
                          p.stock > 10
                            ? "text-green-600"
                            : p.stock > 0
                            ? "text-yellow-600"
                            : "text-red-600"
                        }`}
                      >
                        {p.stock || 0}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        {(p.precioVenta != null || p.valorVenta != null) && (
                          <div>
                            Venta: $
                            {formatMoney(PricingUtils.toNumber(getPrecioVentaUnificado(p)))}
                          </div>
                        )}
                        {p.precioPorPie != null && p.precioPorPie !== "" && (
                          <div>
                            $/pie: ${formatMoney(PricingUtils.toNumber(p.precioPorPie))}
                          </div>
                        )}
                        {!hideCost && (p.costo != null && p.costo !== "") && (
                          <div className="text-gray-500">
                            Costo: ${formatMoney(PricingUtils.toNumber(p.costo))}
                          </div>
                        )}
                        {p.precioVenta == null &&
                          p.valorVenta == null &&
                          !p.precioPorPie &&
                          (hideCost || !p.costo) && (
                          <div className="text-gray-400 italic">Sin precio</div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleEditarIndividual(p)}
                        disabled={blockPriceEdits}
                        className="bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
                      >
                        <Pencil className="w-4 h-4 mr-1" />
                        Editar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          
          {/* Paginación profesional */}
          {productosFiltrados.length > 0 && (
            <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 bg-gray-50">
              <div className="flex items-center gap-4">
                <div className="text-sm text-gray-600">
                  Mostrando <span className="font-semibold">
                    {((paginaActual - 1) * productosPorPagina) + 1}
                  </span> a <span className="font-semibold">
                    {Math.min(paginaActual * productosPorPagina, totalProductos)}
                  </span> de <span className="font-semibold">{totalProductos}</span> productos
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">Productos por página:</span>
                  <select
                    value={productosPorPagina}
                    onChange={(e) => {
                      setProductosPorPagina(Number(e.target.value));
                      setPaginaActual(1);
                    }}
                    className="px-2 py-1 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(1)}
                  disabled={paginaActual === 1}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                  </svg>
                </Button>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(paginaActual - 1)}
                  disabled={paginaActual === 1}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
                  </svg>
                </Button>
                
                <div className="flex items-center gap-1">
                  {(() => {
                    const paginas = [];
                    const paginasAMostrar = 5;
                    const inicio = Math.max(1, paginaActual - Math.floor(paginasAMostrar / 2));
                    const fin = Math.min(totalPaginas, inicio + paginasAMostrar - 1);
                    
                    // Agregar primera página si no está incluida
                    if (inicio > 1) {
                      paginas.push(
                        <Button
                          key={1}
                          variant={paginaActual === 1 ? "default" : "outline"}
                          size="sm"
                          onClick={() => cambiarPagina(1)}
                          className="px-3 py-1"
                        >
                          1
                        </Button>
                      );
                      if (inicio > 2) {
                        paginas.push(
                          <span key="dots1" className="px-2 text-gray-500">...</span>
                        );
                      }
                    }
                    
                    // Agregar páginas del rango
                    for (let i = inicio; i <= fin; i++) {
                      paginas.push(
                        <Button
                          key={i}
                          variant={paginaActual === i ? "default" : "outline"}
                          size="sm"
                          onClick={() => cambiarPagina(i)}
                          className="px-3 py-1"
                        >
                          {i}
                        </Button>
                      );
                    }
                    
                    // Agregar última página si no está incluida
                    if (fin < totalPaginas) {
                      if (fin < totalPaginas - 1) {
                        paginas.push(
                          <span key="dots2" className="px-2 text-gray-500">...</span>
                        );
                      }
                      paginas.push(
                        <Button
                          key={totalPaginas}
                          variant={paginaActual === totalPaginas ? "default" : "outline"}
                          size="sm"
                          onClick={() => cambiarPagina(totalPaginas)}
                          className="px-3 py-1"
                        >
                          {totalPaginas}
                        </Button>
                      );
                    }
                    
                    return paginas;
                  })()}
                </div>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(paginaActual + 1)}
                  disabled={paginaActual === totalPaginas}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                  </svg>
                </Button>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cambiarPagina(totalPaginas)}
                  disabled={paginaActual === totalPaginas}
                  className="px-3 py-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 5l7 7-7 7m-8 0l7-7-7-7" />
                  </svg>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal para actualización de selección múltiple */}
      <Dialog open={modalSeleccionMultiple} onOpenChange={setModalSeleccionMultiple}>
        <DialogContent className="w-[95vw] max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5" />
              Actualizar Productos Seleccionados
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-2">
            <div className="bg-purple-50 p-4 rounded-lg">
              <div className="font-bold text-lg mb-2">
                📊 Actualización Personalizada
              </div>
              <div className="text-sm text-gray-600">
                Se actualizarán {productosSeleccionados.size} productos seleccionados.
                {productos.filter(p => productosSeleccionados.has(p.id) && p.categoria === "Maderas").length > 0 && (
                  <div className="mt-2 text-purple-700">
                    • Maderas: se actualizará precioPorPie
                  </div>
                )}
                {productos.filter(p => productosSeleccionados.has(p.id) && p.categoria !== "Maderas").length > 0 && (
                  <div className="mt-1 text-purple-700">
                    • Otros: se actualizará valorVenta
                  </div>
                )}
              </div>
            </div>

            {/* Selector de modo de actualización */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">
                Modo de Actualización
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModoActualizacion("porcentaje")}
                  className={`flex-1 px-4 py-2 rounded-lg border transition-all ${
                    modoActualizacion === "porcentaje"
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                  }`}
                >
                  📊 Por Porcentaje
                </button>
                <button
                  type="button"
                  onClick={() => setModoActualizacion("valor")}
                  className={`flex-1 px-4 py-2 rounded-lg border transition-all ${
                    modoActualizacion === "valor"
                      ? "bg-green-600 text-white border-green-600"
                      : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                  }`}
                >
                  💰 Valor Específico
                </button>
              </div>
            </div>

            {/* Campo de entrada según el modo */}
            {modoActualizacion === "porcentaje" ? (
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  Porcentaje de Aumento
                </label>
                <Input
                  type="number"
                  min={-100}
                  max={100}
                  step={0.1}
                  placeholder="Porcentaje de aumento (ej: 15 para 15%)"
                  value={porcentajeSeleccionMultiple}
                  disabled={blockPriceEdits || saving}
                  onChange={(e) => {
                    const valor = e.target.value;
                    // Solo permitir números, punto decimal, signo negativo y backspace
                    if (valor === "" || /^-?\d*\.?\d{0,1}$/.test(valor)) {
                      setPorcentajeSeleccionMultiple(valor);
                    }
                  }}
                />
                <div className="text-xs text-gray-500">
                  💡 Para calcular el porcentaje correcto: 
                  <br />
                  • De 825 a 1000 = 21.21% (no 45.45%)
                  <br />
                  • Fórmula: ((valor objetivo - valor actual) / valor actual) × 100
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  Valor Específico
                </label>
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  placeholder="Valor específico (ej: 1000)"
                  value={valorEspecifico}
                  disabled={blockPriceEdits || saving}
                  onChange={(e) => {
                    const valor = e.target.value;
                    // Solo permitir números, punto decimal y backspace
                    if (valor === "" || /^\d*\.?\d{0,2}$/.test(valor)) {
                      setValorEspecifico(valor);
                    }
                  }}
                />
                <div className="text-xs text-gray-500">
                  💡 Todos los productos seleccionados tendrán este valor específico.
                  <br />
                  • Maderas: se actualizará precioPorPie
                  <br />
                  • Otros: se actualizará valorVenta
                </div>
              </div>
            )}

            {/* Resumen de la operación */}
            {(porcentajeSeleccionMultiple || valorEspecifico) && (
              <div className="bg-blue-50 p-4 rounded-lg">
                <div className="font-medium text-blue-800 mb-2">
                  Resumen de la operación:
                </div>
                <div className="text-sm text-blue-700">
                  <div>• Productos seleccionados: {productosSeleccionados.size}</div>
                  {modoActualizacion === "porcentaje" ? (
                    <div>• Aumento: {porcentajeSeleccionMultiple}%</div>
                  ) : (
                    <div>• Valor específico: ${valorEspecifico}</div>
                  )}
                  <div>• Maderas: {productos.filter(p => productosSeleccionados.has(p.id) && p.categoria === "Maderas").length} productos</div>
                  <div>• Otros: {productos.filter(p => productosSeleccionados.has(p.id) && p.categoria !== "Maderas").length} productos</div>
                </div>
              </div>
            )}

            {msg && (
              <div
                className={`p-3 rounded-lg text-sm ${
                  msg.startsWith("Error")
                    ? "bg-red-50 text-red-800 border border-red-200"
                    : "bg-green-50 text-green-800 border border-green-200"
                }`}
              >
                {msg}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalSeleccionMultiple(false)}>
              Cancelar
            </Button>
            <Button
              variant="default"
              onClick={handleActualizarSeleccionMultiple}
              disabled={blockPriceEdits || saving || (modoActualizacion === "porcentaje" ? !porcentajeSeleccionMultiple : !valorEspecifico)}
              className="bg-purple-600 hover:bg-purple-700"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Actualizando...
                </>
              ) : (
                `Aplicar ${modoActualizacion === "porcentaje" ? "Porcentaje" : "Valor Específico"}`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {modalTipo === "individual" && (
        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="w-[95vw] max-w-[500px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Pencil className="w-5 h-5" />
                Editar Precios Individuales
              </DialogTitle>
            </DialogHeader>
            {editProd && (
              <div className="flex flex-col gap-4 py-2">
                <div className="bg-blue-50 p-4 rounded-lg">
                  <div className="font-bold text-lg mb-2">
                    {editProd.nombre}
                  </div>
                  <div className="text-sm text-gray-600">
                    Categoría: {editProd.categoria}
                    {editProd.tipoMadera && ` | Tipo: ${editProd.tipoMadera}`}
                    {editProd.proveedor &&
                      ` | Proveedor: ${editProd.proveedor}`}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {!hideCost && (
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">
                        Costo
                      </label>
                      <Input
                        type="number"
                        min={0}
                        step={0.01}
                        placeholder="Ingrese el costo"
                        value={editForm.costo}
                        disabled={blockPriceEdits || saving}
                        onChange={(e) => {
                          const valor = e.target.value;
                          // Solo permitir números, punto decimal y backspace
                          if (valor === "" || /^\d*\.?\d{0,2}$/.test(valor)) {
                            setEditForm((f) => ({ ...f, costo: valor }));
                          }
                        }}
                      />
                    </div>
                  )}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">
                      Precio de Venta
                    </label>
                    <Input
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="Ingrese el precio de venta"
                      value={editForm.valorVenta}
                      disabled={blockPriceEdits || saving}
                      onChange={(e) => {
                        const valor = e.target.value;
                        // Solo permitir números, punto decimal y backspace
                        if (valor === "" || /^\d*\.?\d{0,2}$/.test(valor)) {
                          setEditForm((f) => ({
                            ...f,
                            valorVenta: valor,
                          }));
                        }
                      }}
                    />
                  </div>
                </div>
                {msg && (
                  <div
                    className={`p-3 rounded-lg text-sm ${
                      msg.startsWith("Error")
                        ? "bg-red-50 text-red-800 border border-red-200"
                        : "bg-green-50 text-green-800 border border-green-200"
                    }`}
                  >
                    {msg}
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="default"
                onClick={handleGuardarIndividual}
                disabled={blockPriceEdits || saving}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Guardando...
                  </>
                ) : (
                  "Guardar Cambios"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {(modalTipo === "categoria" || modalTipo === "proveedor") && (
        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="w-[95vw] max-w-[500px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5" />
                Actualización Universal de Precios
              </DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-4 py-2">
              <div className="bg-orange-50 p-4 rounded-lg">
                <div className="font-bold text-lg mb-2">
                  {modalTipo === "categoria"
                    ? "🏷️ Actualización por Categoría"
                    : "📦 Actualización por Proveedor"}
                </div>
                <div className="text-sm text-gray-600">
                  Elegí si querés aumentar o disminuir, el objetivo y aplicá por porcentaje o por valor específico.
                </div>
              </div>

              {/* Paso 1: Selector de tipo de operación */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                  <Icon icon="mdi:numeric-1-circle" className="w-5 h-5 text-blue-600" />
                  ¿Qué operación deseas realizar?
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTipoOperacion("aumentar")}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 transition-all font-medium ${
                      tipoOperacion === "aumentar"
                        ? "bg-green-600 text-white border-green-600 shadow-md"
                        : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <TrendingUp className="w-5 h-5" />
                      <span>Aumentar Precios</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTipoOperacion("disminuir")}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 transition-all font-medium ${
                      tipoOperacion === "disminuir"
                        ? "bg-red-600 text-white border-red-600 shadow-md"
                        : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <Icon icon="mdi:trending-down" className="w-5 h-5" />
                      <span>Disminuir Precios</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Paso 2: Selector de categoría o proveedor */}
              {modalTipo === "categoria" && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <Icon
                      icon="mdi:numeric-2-circle"
                      className="w-5 h-5 text-blue-600"
                    />
                    Selecciona la Categoría
                  </label>
                  <select
                    value={categoriaGlobalSeleccionada}
                    onChange={(e) => setCategoriaGlobalSeleccionada(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  >
                    <option value="">Seleccionar categoría</option>
                    {categorias
                      .filter((cat) => cat && cat !== "Maderas")
                      .map((cat) => (
                        <option key={cat} value={cat}>
                          {getIconoCategoria(cat)} {cat}
                        </option>
                      ))}
                  </select>
                  {categoriaGlobalSeleccionada && (
                    <div className="text-sm text-emerald-700 bg-emerald-50 p-2 rounded">
                      📊 Se actualizarán{" "}
                      {
                        productos.filter(
                          (p) => p.categoria === categoriaGlobalSeleccionada
                        ).length
                      }{" "}
                      productos de la categoría "{categoriaGlobalSeleccionada}"
                    </div>
                  )}
                </div>
              )}

              {modalTipo === "proveedor" && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <Icon icon="mdi:numeric-2-circle" className="w-5 h-5 text-blue-600" />
                    Selecciona el Proveedor
                  </label>
                  <select
                    value={proveedorSeleccionado}
                    onChange={(e) => setProveedorSeleccionado(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">Seleccionar proveedor</option>
                    {proveedores.map((prov) => (
                      <option key={prov} value={prov}>
                        📦 {prov}
                      </option>
                    ))}
                  </select>
                  {proveedorSeleccionado && (
                    <div className="text-sm text-blue-600 bg-blue-50 p-2 rounded">
                      📊 Se actualizarán {productos.filter(p => p.proveedor === proveedorSeleccionado).length} productos del proveedor "{proveedorSeleccionado}"
                    </div>
                  )}
                </div>
              )}

              {/* Paso 3: Modo (porcentaje / valor) */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                  <Icon
                    icon="mdi:numeric-3-circle"
                    className="w-5 h-5 text-blue-600"
                  />
                  ¿Cómo querés aplicar el cambio?
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModoActualizacionGlobal("porcentaje")}
                    className={`flex-1 px-4 py-2 rounded-lg border-2 transition-all font-medium ${
                      modoActualizacionGlobal === "porcentaje"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    Porcentaje
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoActualizacionGlobal("valor")}
                    className={`flex-1 px-4 py-2 rounded-lg border-2 transition-all font-medium ${
                      modoActualizacionGlobal === "valor"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    Valor específico
                  </button>
                </div>
              </div>

              {/* Paso 4: Ingreso del valor */}
              {modoActualizacionGlobal === "porcentaje" ? (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <Icon
                      icon="mdi:numeric-4-circle"
                      className="w-5 h-5 text-blue-600"
                    />
                    Ingresa el Porcentaje{" "}
                    {tipoOperacion === "aumentar" ? "de Aumento" : "de Disminución"}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="inline-flex items-center justify-center rounded-full w-4 h-4 text-gray-500 hover:text-gray-700 focus:outline-none"
                          >
                            <Info className="w-4 h-4" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="right" className="max-w-xs">
                          <div className="text-sm space-y-1">
                            <p className="font-medium mb-2">
                              💡 Información sobre porcentajes
                            </p>
                            <p>Ingresa un porcentaje entre 0 y 100.</p>
                            {tipoOperacion === "aumentar" ? (
                              <>
                                <p>• Ejemplo: 15% aumentará el precio en un 15%</p>
                                <p>• De 1000 a 1150 = 15% de aumento</p>
                              </>
                            ) : (
                              <>
                                <p>• Ejemplo: 15% disminuirá el precio en un 15%</p>
                                <p>• De 1000 a 850 = 15% de disminución</p>
                              </>
                            )}
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    placeholder={`Porcentaje ${
                      tipoOperacion === "aumentar" ? "de aumento" : "de disminución"
                    } (ej: 15 para 15%)`}
                    value={porcentajeAumento}
                    onChange={(e) => {
                      const valor = e.target.value;
                      if (valor === "" || /^\d*\.?\d{0,1}$/.test(valor)) {
                        const num = parseFloat(valor);
                        if (valor === "" || (num >= 0 && num <= 100)) {
                          setPorcentajeAumento(valor);
                        }
                      }
                    }}
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <Icon
                      icon="mdi:numeric-4-circle"
                      className="w-5 h-5 text-blue-600"
                    />
                    Ingresa el nuevo precio (valor fijo)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step={0.01}
                    placeholder="Ej: 15000"
                    value={valorEspecificoGlobal}
                    onChange={(e) => setValorEspecificoGlobal(e.target.value)}
                  />
                  <p className="text-xs text-gray-500">
                    Se aplicará este valor como precio de venta (y $/pie si el producto lo usa).
                  </p>
                </div>
              )}

              {/* Resumen */}
              {(() => {
                const objetivo =
                  modalTipo === "categoria"
                    ? categoriaGlobalSeleccionada
                    : proveedorSeleccionado;
                const tieneObjetivo = Boolean(objetivo);
                const tieneInput =
                  modoActualizacionGlobal === "porcentaje"
                    ? Boolean(porcentajeAumento)
                    : Boolean(valorEspecificoGlobal);

                if (!tieneObjetivo || !tieneInput) return null;

                const afectados = productos.filter((p) =>
                  modalTipo === "categoria"
                    ? p.categoria === categoriaGlobalSeleccionada
                    : p.proveedor === proveedorSeleccionado
                ).length;

                return (
                  <div
                    className={`p-4 rounded-lg ${
                      modoActualizacionGlobal === "porcentaje"
                        ? tipoOperacion === "aumentar"
                          ? "bg-green-50 border border-green-200"
                          : "bg-red-50 border border-red-200"
                        : "bg-slate-50 border border-slate-200"
                    }`}
                  >
                    <div className="font-medium mb-2 text-gray-800">
                      Resumen de la operación:
                    </div>
                    <div className="text-sm text-gray-700 space-y-1">
                      <div>
                        • Objetivo:{" "}
                        <span className="font-semibold">
                          {modalTipo === "categoria" ? "Categoría" : "Proveedor"}:{" "}
                          {objetivo}
                        </span>
                      </div>
                      <div>
                        • Cambio:{" "}
                        <span className="font-semibold">
                          {modoActualizacionGlobal === "porcentaje"
                            ? `${tipoOperacion === "aumentar" ? "+" : "-"}${porcentajeAumento}%`
                            : `$${valorEspecificoGlobal} (fijo)`}
                        </span>
                      </div>
                      <div>
                        • Productos afectados:{" "}
                        <span className="font-semibold">{afectados}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {msg && (
                <div
                  className={`p-3 rounded-lg text-sm ${
                    msg.startsWith("Error")
                      ? "bg-red-50 text-red-800 border border-red-200"
                      : "bg-green-50 text-green-800 border border-green-200"
                  }`}
                >
                  {msg}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="default"
                onClick={handleGuardarGlobal}
                disabled={
                  blockPriceEdits ||
                  saving ||
                  (modalTipo === "categoria"
                    ? !categoriaGlobalSeleccionada
                    : !proveedorSeleccionado) ||
                  (modoActualizacionGlobal === "porcentaje"
                    ? !porcentajeAumento
                    : !valorEspecificoGlobal)
                }
                className={
                  modoActualizacionGlobal === "porcentaje"
                    ? tipoOperacion === "aumentar"
                      ? "bg-green-600 hover:bg-green-700"
                      : "bg-red-600 hover:bg-red-700"
                    : "bg-slate-900 hover:bg-slate-800"
                }
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Actualizando...
                  </>
                ) : (
                  <>
                    {modoActualizacionGlobal === "porcentaje" ? (
                      tipoOperacion === "aumentar" ? (
                        <>
                          <TrendingUp className="w-4 h-4 mr-2" />
                          Aplicar +{porcentajeAumento}%
                        </>
                      ) : (
                        <>
                          <Icon
                            icon="mdi:trending-down"
                            className="w-4 h-4 mr-2"
                          />
                          Aplicar -{porcentajeAumento}%
                        </>
                      )
                    ) : (
                      <>
                        <Icon icon="mdi:tag" className="w-4 h-4 mr-2" />
                        Aplicar valor fijo
                      </>
                    )}
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

export default PreciosPage;
