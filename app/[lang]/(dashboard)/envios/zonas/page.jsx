"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import GoogleMapReact from "google-map-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { db } from "@/lib/firebase";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

const ZonasEnvioPage = () => {
  const [locations, setLocations] = useState([]);
  const [center, setCenter] = useState([-34.6037, -58.3816]);
  const [zoom, setZoom] = useState(12);
  const [point, setPoint] = useState(null);
  const [latInput, setLatInput] = useState("");
  const [lngInput, setLngInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [formMode, setFormMode] = useState("add");
  const [editId, setEditId] = useState(null);
  const [nombre, setNombre] = useState("");
  const [direccion, setDireccion] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radio, setRadio] = useState("");
  const [gmapsReady, setGmapsReady] = useState(false);
  const autocompleteRef = useRef(null);
  const autocompleteListenersRef = useRef([]);
  const [direccionInputEl, setDireccionInputEl] = useState(null);
  const [gmMap, setGmMap] = useState(null);
  const [gmaps, setGmaps] = useState(null);
  const circlesRef = useRef([]);
  const [visibility, setVisibility] = useState({});
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("add");
  const [editingIndex, setEditingIndex] = useState(null);
  const [confirmIdx, setConfirmIdx] = useState(null);
  const [shippingTiers, setShippingTiers] = useState([]);

  useEffect(() => {
    let active = true;
    fetch("/api/settings/general")
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        const locs = Array.isArray(d?.locations) ? d.locations : [];
        setLocations(locs);
        const tiers = Array.isArray(d?.shippingTiers) ? d.shippingTiers : [];
        setShippingTiers(
          tiers.length
            ? tiers.sort((a, b) => a.km - b.km)
            : [
                { km: 20, price: 25000 },
                { km: 30, price: 30000 },
                { km: 40, price: 35000 },
                { km: 50, price: 45000 },
              ]
        );
        if (locs.length > 0) {
          setCenter([locs[0].lat, locs[0].lng]);
          setZoom(12);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Estilos globales para Google Places dentro de modales (z-index + fondo)
  useEffect(() => {
    const exists = document.querySelector('style[data-gmaps-pac="true"]');
    if (exists) return;
    const style = document.createElement("style");
    style.dataset.gmapsPac = "true";
    style.innerHTML = `
      .pac-container {
        position: absolute !important;
        z-index: 2147483647 !important;
        background: rgba(255,255,255,1) !important;
        color: rgba(17,24,39,1) !important;
        border: 1px solid rgba(229,231,235,1) !important;
        box-shadow: 0 10px 30px rgba(0,0,0,.12) !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        mix-blend-mode: normal !important;
        pointer-events: auto !important;
      }
      .pac-item {
        padding: 8px 12px !important;
        background: rgba(255,255,255,1) !important;
        border-color: rgba(243,244,246,1) !important;
      }
      .pac-item:hover {
        background: rgba(243,244,246,1) !important;
      }
    `;
    document.head.appendChild(style);
    return () => {
      // no retiramos el estilo para mantener consistencia al navegar
    };
  }, []);

  // Inicializar/rehacer Autocomplete en cada apertura de modal
  useEffect(() => {
    // limpiar anterior
    const destroy = () => {
      try {
        (autocompleteListenersRef.current || []).forEach((l) => l && l.remove && l.remove());
      } catch {}
      autocompleteListenersRef.current = [];
      autocompleteRef.current = null;
    };
    if (!isModalOpen) {
      destroy();
      return;
    }
    if (!gmapsReady || !direccionInputEl) return;
    const AutocompleteCtor = window.google?.maps?.places?.Autocomplete || gmaps?.places?.Autocomplete;
    if (!AutocompleteCtor) return;
    const ac = new AutocompleteCtor(direccionInputEl, {
      types: ["geocode"],
      fields: ["formatted_address", "geometry"],
    });
    const listener = ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      if (place?.formatted_address) setDireccion(place.formatted_address);
      const loc = place?.geometry?.location;
      if (loc) {
        const la = loc.lat();
        const lo = loc.lng();
        setLat(String(la));
        setLng(String(lo));
        if (gmMap) {
          gmMap.panTo({ lat: la, lng: lo });
        }
      }
    });
    autocompleteRef.current = ac;
    autocompleteListenersRef.current = [listener];
    return () => destroy();
  }, [isModalOpen, gmapsReady, direccionInputEl, gmaps, gmMap]);

  // Helper para guardar con debounce
  const saveTimerRef = useRef(null);
  const debouncedPersist = (next) => {
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      try {
        setSaving(true);
        await saveSettings({ locations: next, shippingTiers });
      } finally {
        setSaving(false);
      }
    }, 600);
  };

  // Dibujar círculos de cobertura en Google Maps
  useEffect(() => {
    if (!gmMap || !gmaps) return;
    circlesRef.current.forEach((o) => {
      o.circle && o.circle.setMap(null);
      o.marker && o.marker.setMap(null);
    });
    circlesRef.current = [];
    (locations || []).forEach((s, idx) => {
      if (!Number.isFinite(s.lat) || !Number.isFinite(s.lng) || !Number.isFinite(s.radio)) return;
      const center = { lat: s.lat, lng: s.lng };
      const isEditing = editingIndex === idx;
      const circle = new gmaps.Circle({
        map: gmMap,
        center,
        radius: s.radio,
        strokeColor: "#22c55e",
        strokeOpacity: 0.85,
        strokeWeight: 2,
        fillColor: "#22c55e",
        fillOpacity: 0.15,
        clickable: true,
        draggable: !!isEditing,
        editable: !!isEditing,
      });
      const marker = new gmaps.Marker({
        position: center,
        map: gmMap,
        draggable: !!isEditing,
        title: s.nombre || "Sucursal",
      });

      const updateFromCircle = () => {
        const c = circle.getCenter();
        const r = circle.getRadius();
        const la = c?.lat();
        const lo = c?.lng();
        if (!Number.isFinite(la) || !Number.isFinite(lo) || !Number.isFinite(r)) return;
        // Durante edición, actualizar UI local sin persistir hasta Guardar
        if (isEditing) {
          setLat(String(la));
          setLng(String(lo));
          setRadio(String(Math.round(r)));
        }
        marker.setPosition({ lat: la, lng: lo });
      };

      const updateFromMarker = () => {
        const pos = marker.getPosition();
        const la = pos?.lat();
        const lo = pos?.lng();
        if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
        circle.setCenter({ lat: la, lng: lo });
        // Durante edición, actualizar UI local sin persistir hasta Guardar
        if (isEditing) {
          setLat(String(la));
          setLng(String(lo));
        }
      };

      if (isEditing) {
        circle.addListener("radius_changed", updateFromCircle);
        circle.addListener("center_changed", updateFromCircle);
        marker.addListener("dragend", updateFromMarker);
      }
      circle.addListener("click", () => {
        beginEdit(s);
        setEditingIndex(idx);
        setModalMode("edit");
        setIsModalOpen(true);
      });
      marker.addListener("click", () => {
        beginEdit(s);
        setEditingIndex(idx);
        setModalMode("edit");
        setIsModalOpen(true);
      });

      circlesRef.current.push({ circle, marker, idx });
    });
  }, [locations, gmMap, gmaps, formMode, editId, editingIndex]);

  const toggleVisibility = (idx) => {
    const v = { ...visibility, [idx]: !visibility[idx] };
    setVisibility(v);
    if (circlesRef.current[idx]) {
      const obj = circlesRef.current[idx];
      const show = !visibility[idx];
      obj.circle && obj.circle.setMap(show ? gmMap : null);
      obj.marker && obj.marker.setMap(show ? gmMap : null);
    }
  };

  const fitAll = () => {
    if (!gmMap || !gmaps) return;
    if (!locations || locations.length === 0) return;
    const bounds = new gmaps.LatLngBounds();
    locations.forEach((s, idx) => {
      if (!Number.isFinite(s.lat) || !Number.isFinite(s.lng)) return;
      const lat = s.lat;
      const lng = s.lng;
      const r = Number.isFinite(s.radio) ? s.radio : 0;
      const dLat = r / 111000;
      const dLng = r / (111000 * Math.cos((lat * Math.PI) / 180) || 1);
      bounds.extend(new gmaps.LatLng(lat + dLat, lng + dLng));
      bounds.extend(new gmaps.LatLng(lat - dLat, lng - dLng));
    });
    if (!bounds.isEmpty()) {
      gmMap.fitBounds(bounds, 50);
    }
  };

  const handleRadiusSlider = (idx, value) => {
    const r = parseFloat(value);
    if (!Number.isFinite(r)) return;
    if (editingIndex !== idx) {
      const loc = locations[idx];
      if (loc) {
        beginEdit(loc);
        setEditingIndex(idx);
        setModalMode("edit");
        setIsModalOpen(true);
      }
      return;
    }
    setRadio(String(r));
    const obj = circlesRef.current[idx];
    if (obj?.circle) obj.circle.setRadius(r);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = [pos.coords.latitude, pos.coords.longitude];
        setPoint(p);
        setCenter(p);
        setZoom(13);
        if (gmMap) {
          gmMap.setCenter({ lat: p[0], lng: p[1] });
          gmMap.setZoom(13);
        }
      },
      () => {}
    );
  };

  const handleValidate = async (lat, lng) => {
    setChecking(true);
    setError("");
    setResult(null);
    try {
      const url = `/api/check-delivery-radius?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Error");
      } else {
        setResult(data);
      }
    } catch (e) {
      setError("Error de red");
    } finally {
      setChecking(false);
    }
  };

  const canValidate = useMemo(() => {
    if (point && Number.isFinite(point[0]) && Number.isFinite(point[1])) return true;
    const la = parseFloat(latInput);
    const lo = parseFloat(lngInput);
    return Number.isFinite(la) && Number.isFinite(lo);
  }, [point, latInput, lngInput]);

  const handleValidateClick = () => {
    let la, lo;
    if (point) {
      [la, lo] = point;
    } else {
      la = parseFloat(latInput);
      lo = parseFloat(lngInput);
    }
    if (Number.isFinite(la) && Number.isFinite(lo)) {
      handleValidate(la, lo);
    }
  };

  const resetForm = () => {
    setFormMode("add");
    setEditId(null);
    setNombre("");
    setDireccion("");
    setLat("");
    setLng("");
    setRadio("");
  };

  const beginEdit = (loc) => {
    setFormMode("edit");
    setEditId(loc.id || null);
    setNombre(loc.nombre || "");
    setDireccion(loc.direccion || "");
    setLat(String(loc.lat ?? ""));
    setLng(String(loc.lng ?? ""));
    setRadio(String(loc.radio ?? ""));
  };

  const generateId = () => {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "store_" + Date.now();
  };

  const saveSettings = async ({ locations: list, shippingTiers: tiers }) => {
    const ref = doc(db, "settings", "general");
    const snap = await getDoc(ref);
    const payload = { locations: list, shippingTiers: tiers };
    if (!snap.exists()) await setDoc(ref, payload);
    else await updateDoc(ref, payload);
  };

  const handleDelete = async (loc) => {
      try {
      setSaving(true);
        const next = locations.filter((l) => l !== loc);
        await saveSettings({ locations: next, shippingTiers });
      setLocations(next);
      if (editId && (loc.id ? loc.id === editId : false)) resetForm();
    } finally {
      setSaving(false);
    }
  };


  const handleSubmit = async () => {
    const la = parseFloat(lat);
    const lo = parseFloat(lng);
    const r = parseFloat(radio);
    if (!Number.isFinite(la) || !Number.isFinite(lo) || !Number.isFinite(r)) return;
    const item = {
      nombre: nombre || "",
      direccion: direccion || "",
      lat: la,
      lng: lo,
      radio: r,
    };
    if (formMode === "edit") {
      const next = locations.map((l) => {
        if (editId && l.id && l.id === editId) return { ...item, id: l.id };
        if (!editId && !l.id && l.nombre === nombre && l.direccion === direccion) return { ...item };
        return l;
      });
      try {
        setSaving(true);
        await saveSettings({ locations: next, shippingTiers });
        setLocations(next);
        resetForm();
      } finally {
        setSaving(false);
      }
    } else {
      const id = generateId();
      const next = [...locations, { ...item, id }];
      try {
        setSaving(true);
        await saveSettings({ locations: next, shippingTiers });
        setLocations(next);
        resetForm();
      } finally {
        setSaving(false);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="text-2xl font-medium text-default-800">Zonas de Entrega</div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              resetForm();
              setModalMode("add");
              setEditingIndex(null);
              setIsModalOpen(true);
            }}
          >
            Nueva sucursal
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Mapa de Cobertura</CardTitle>
              <div className="flex gap-2">
                <Button variant="outline" onClick={fitAll}>Ver todas</Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-[520px] rounded-md overflow-hidden border border-border">
              <div style={{ height: "100%", width: "100%" }}>
                <GoogleMapReact
                  bootstrapURLKeys={{
                    key: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
                    libraries: ["places"],
                  }}
                  yesIWantToUseGoogleMapApiInternals
                  onGoogleApiLoaded={({ map, maps }) => {
                    setGmMap(map);
                    setGmaps(maps);
                    setGmapsReady(true);
                  }}
                  center={{ lat: center[0], lng: center[1] }}
                  zoom={zoom}
                  onClick={({ lat, lng }) => setPoint([lat, lng])}
                  options={{
                    fullscreenControl: false,
                    mapTypeControl: false,
                    streetViewControl: false,
                  }}
                >
                  {point ? (
                    <div
                      lat={point[0]}
                      lng={point[1]}
                      className="w-3 h-3 bg-blue-600 rounded-full border-2 border-white shadow"
                      title="Tu punto seleccionado"
                    />
                  ) : null}
                  {locations.map((s, i) => (
                    <div
                      key={`label_${i}`}
                      lat={s.lat}
                      lng={s.lng}
                      className="px-2 py-1 bg-white/90 backdrop-blur rounded border text-xs shadow whitespace-nowrap"
                      style={{ transform: "translate(-50%, -120%)" }}
                    >
                      {(s.nombre || "Sucursal")}: {(Number(s.radio) / 1000).toFixed(2)} km
                    </div>
                  ))}
                </GoogleMapReact>
              </div>
            </div>
            <div className="flex flex-col md:flex-row gap-3">
              <Button variant="outline" onClick={handleUseMyLocation}>Usar mi ubicación</Button>
              <div className="flex gap-2 w-full md:w-auto">
                <Input placeholder="Latitud" value={latInput} onChange={(e) => setLatInput(e.target.value)} />
                <Input placeholder="Longitud" value={lngInput} onChange={(e) => setLngInput(e.target.value)} />
              </div>
              <Button onClick={handleValidateClick} disabled={!canValidate || checking || locations.length === 0}>
                {checking ? "Validando..." : "Validar cobertura"}
              </Button>
            </div>
            {locations.length === 0 && (
              <div className="text-sm text-default-600">
                Cargá al menos una sucursal con radio para habilitar la validación.
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Resultado</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!result && !error && (
              <div className="text-sm text-default-600">Selecciona un punto en el mapa o ingresa lat/lng y valida la cobertura.</div>
            )}
            {error && (
              <div className="text-sm font-medium text-destructive">{error}</div>
            )}
            {result && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  {result.isInRadius ? (
                    <Badge className="bg-emerald-600">Dentro de cobertura</Badge>
                  ) : (
                    <Badge variant="destructive">Fuera de cobertura</Badge>
                  )}
                  <span className="text-sm text-default-700">a {result.distance} km</span>
                </div>
                {result.isInRadius && result.canShip === false && (
                  <div className="text-sm text-destructive">
                    Excede el peso máximo permitido ({result.maxWeightKg} kg)
                  </div>
                )}
                {!!result.price && result.canShip !== false && (
                  <div className="text-sm text-default-800">
                    Tarifa estimada: <span className="font-semibold">${Number(result.price).toLocaleString("es-AR")}</span>{result.tierKm ? ` (hasta ${result.tierKm} km)` : ""}
                  </div>
                )}
                <div className="space-y-1 text-sm">
                  <div className="text-default-700">Cobertura máxima: {result.maxRadius} km</div>
                  {result.nearestStore && (
                    <>
                      <div className="font-medium text-default-800">{result.nearestStore.nombre}</div>
                      <div className="text-default-600">{result.nearestStore.direccion}</div>
                    </>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Tarifas por radio</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  const next = [...shippingTiers, { km: 10, price: 10000 }].sort((a, b) => a.km - b.km);
                  setShippingTiers(next);
                  saveSettings({ locations, shippingTiers: next });
                }}
              >
                Agregar tramo
              </Button>
            </div>
            <div className="space-y-2">
              {shippingTiers.map((t, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm w-16">Hasta</span>
                    <Input
                      value={t.km}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        const next = shippingTiers
                          .map((x, idx) => (idx === i ? { ...x, km: Number.isFinite(v) ? v : 0 } : x))
                          .sort((a, b) => a.km - b.km);
                        setShippingTiers(next);
                        saveSettings({ locations, shippingTiers: next });
                      }}
                      className="w-24"
                      placeholder="km"
                    />
                    <span className="text-sm">km</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm w-16">$</span>
                    <Input
                      value={t.price}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        const next = shippingTiers.map((x, idx) => (idx === i ? { ...x, price: Number.isFinite(v) ? v : 0 } : x));
                        setShippingTiers(next);
                        saveSettings({ locations, shippingTiers: next });
                      }}
                      className="w-32"
                      placeholder="precio"
                    />
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      const next = shippingTiers.filter((_, idx) => idx !== i);
                      setShippingTiers(next);
                      saveSettings({ locations, shippingTiers: next });
                    }}
                  >
                    Quitar
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Administrar sucursales</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm text-default-600">
                Gestioná sucursales con el botón “Nueva sucursal” o editá desde la lista.
              </div>
            </div>
            <ScrollArea className="h-[320px]">
              <div className="space-y-2">
                {locations.map((loc, idx) => (
                  <div key={idx} className="flex items-center gap-3 border border-border rounded-md p-3">
                    <div className="flex-1">
                      <div className="font-medium">{loc.nombre || "Sucursal"}</div>
                      <div className="text-sm text-default-600">{loc.direccion}</div>
                      <div className="text-xs text-default-600">Lat: {loc.lat} Lng: {loc.lng} • Radio: {loc.radio} m</div>
                      <div className="flex items-center gap-3 mt-2">
                        <input
                          type="range"
                          min={50}
                          max={50000}
                          step={50}
                          value={Number(loc.radio) || 0}
                          onChange={(e) => handleRadiusSlider(idx, e.target.value)}
                          className="w-56"
                        />
                        <span className="text-xs text-default-700">{(Number(loc.radio) / 1000).toFixed(2)} km</span>
                        <Button variant={visibility[idx] ? "default" : "outline"} size="sm" onClick={() => toggleVisibility(idx)}>
                          {visibility[idx] ? "Mostrar" : "Ocultar"}
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => { setCenter([loc.lat, loc.lng]); gmMap && gmMap.panTo({ lat: loc.lat, lng: loc.lng }); }}>
                          Enfocar
                        </Button>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        onClick={() => {
                          beginEdit(loc);
                          setEditingIndex(idx);
                          setModalMode("edit");
                          setIsModalOpen(true);
                        }}
                        disabled={saving}
                      >
                        Editar
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => setConfirmIdx(idx)}
                        disabled={saving}
                      >
                        Eliminar
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          setIsModalOpen(open);
          if (!open) {
            if (modalMode === "edit") {
              // Restablecer círculos al estado guardado si se cancela
              setLocations((prev) => [...prev]);
            }
            setEditingIndex(null);
            resetForm();
          }
        }}
      >
        <DialogContent
          size="md"
          className="!w-[min(92vw,900px)] md:!w-[800px] max-w-none"
        >
          <DialogHeader>
            <DialogTitle>
              {modalMode === "edit" ? "Editar sucursal" : "Nueva sucursal"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Completa los datos de la sucursal y guarda los cambios.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <div className="text-xs text-default-600">Nombre</div>
              <Input
                placeholder="Ej: Central"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
            </div>
            <div className="space-y-1 md:col-span-1">
              <div className="text-xs text-default-600">Dirección</div>
              <Input
                placeholder="Buscar en Google Maps"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                ref={setDireccionInputEl}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 md:col-span-2">
              <div className="space-y-1">
                <div className="text-xs text-default-600">Latitud</div>
                <Input
                  placeholder="-34.6037"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <div className="text-xs text-default-600">Longitud</div>
                <Input
                  placeholder="-58.3816"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2 md:col-span-2">
              <div className="flex items-center justify-between">
                <div className="text-xs text-default-600">Radio</div>
                <div className="text-xs text-default-700">
                  {(Number(radio) / 1000).toFixed(2)} km
                </div>
              </div>
              <input
                type="range"
                min={50}
                max={50000}
                step={50}
                value={Number(radio) || 0}
                onChange={(e) => setRadio(e.target.value)}
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setIsModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                await handleSubmit();
                setIsModalOpen(false);
                setEditingIndex(null);
              }}
              disabled={saving}
            >
              {modalMode === "edit" ? "Guardar cambios" : "Crear sucursal"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmIdx != null} onOpenChange={(open) => !open && setConfirmIdx(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar sucursal</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. ¿Confirmás eliminar esta sucursal?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const idx = confirmIdx;
                setConfirmIdx(null);
                if (idx != null && locations[idx]) {
                  await handleDelete(locations[idx]);
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ZonasEnvioPage;
