import test from "node:test";
import assert from "node:assert/strict";
import { catalogo, producto } from "../../lib/api/catalogo";
import { controladores } from "../../lib/api/controladores";
import { OPTIONS } from "../../lib/api/http";
import { GET as especificacion } from "../../app/api/docs/openapi/route";

const placa = {
  estado: "Inactivo", estadoTienda: "Inactivo", nombre: "Fenólico", codigo: "FEN-18", categoria: "Maderas",
  subCategoria: "Placas", unidadMedida: "M²", largo: 2440, ancho: 1220, espesor: 18,
  unidadDimensiones: "mm", permitePersonalizacion: true, precioPorM2: 20000,
  costo: 999, proveedor: "privado", precioVenta: 123,
};
const fen = producto("p1", placa);
const fijo = producto("p2", { codigo: "A", nombre: "Clavo", precioVenta: 1.25, valorVenta: 22 });
const api = controladores(async () => catalogo([fen, fijo]));
const request = (query = "") => new Request("https://example.org/" + query);
const post = (items: unknown[]) => api.cotizaciones(new Request("https://example.org/", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items }),
}));

test("incluye productos activos, inactivos y sin estado en el catálogo general", async () => {
  const activo = producto("p3", { estado: "Activo", estadoTienda: "Activo", nombre: "Tabla" });
  const general = catalogo([fen, fijo, activo]);
  assert.deepEqual(general.listar({}).items.map(p => p.id), ["p2", "p1", "p3"]);
  assert.deepEqual(general.categorias()[0].subcategorias, ["Placas"]);
  assert.deepEqual(general.unidades(), ["M2"]);
  const precio = await api.precio(request(), { params: { id: fen.datos.id } });
  assert.equal((await precio.json()).data.importe, 59536);
});

test("permite buscar por código sin exponer campos internos", async () => {
  const respuesta = await api.codigo(request(), { params: { codigo: "FEN-18" } });
  assert.equal(respuesta.headers.get("access-control-allow-origin"), "*");
  assert.equal(OPTIONS().status, 204);
  const { data } = await respuesta.json();
  assert.equal(data.precio, 59536);
  assert.equal(data.iva.incluido, null);
  assert.equal(data.comercializacion.modalidadPrecio, "UNICO");
  assert.doesNotMatch(JSON.stringify(data), /costo|proveedor|privado/);
});

test("paginación, orden y filtros combinables", async () => {
  const r = await api.productos(request("?buscar=fenolico&espesor=18&precioMin=500&limite=1"));
  assert.equal((await r.json()).data.total, 1);
  const pagina = await api.productos(request("?pagina=2&limite=1&orden=-precio"));
  assert.equal((await pagina.json()).data.items[0].precio, 1.25);
  assert.equal((await api.productos(request("?limite=101"))).status, 400);
  assert.equal((await api.productos(request("?precioMin=3&precioMax=2"))).status, 400);
});

test("cotización mixta, equivalencias de unidades y redondeo por pieza", async () => {
  const r = await post([
    { codigo: "FEN-18", cantidad: 3, medidas: { largo: 2, ancho: 1, unidad: "m" } },
    { id: "p2", cantidad: 2 },
  ]);
  const { data } = await r.json();
  assert.equal(data.resumen.importeCotizado, 120002.5);
  assert.equal(data.items[0].formula.factor, 2);
  assert.equal(data.items[0].medidasMm.espesor, 18);
  assert.equal(fen.calcular(1, { largo: 200, ancho: 100, unidad: "cm" })?.importe, 40000);
  assert.equal(fen.calcular(1)?.importe, 59536);
});

test("pie con unidades mixtas y metro lineal decimal", () => {
  const pie = producto("pie", { ...placa, largo: 3, ancho: 5, espesor: 1, precioPorPie: 1000,
    unidadesDimensiones: { largo: "m", ancho: "in", espesor: "in" }, unidadMedida: "pie" })!;
  assert.equal(pie.calcular(2)?.importe, 8202);
  const antiguo = producto("antiguo", { estadoTienda: "Activo", categoria: "Maderas", unidadMedida: "pie",
    largo: 3, ancho: 5, espesor: 1, precioVenta: 1000 })!;
  assert.equal(antiguo.calcular(2)?.importe, 8202);
  assert.equal(antiguo.datos.medidas.permitePersonalizacion, false);
  const lineal = producto("ml", { ...placa, unidadMedida: "ML", precioPorMetroLineal: 10 })!;
  assert.equal(lineal.calcular(1, { largo: 1.25, unidad: "m" })?.importe, 12.5);
});

test("faltantes, duplicados y dimensiones ambiguas no producen importes falsos", async () => {
  assert.equal((await post([{ id: "oculto" }])).status, 404);
  const ambiguo = controladores(async () => catalogo([fen, fen]));
  assert.equal((await ambiguo.codigo(request(), { params: { codigo: placa.codigo } })).status, 409);
  assert.equal(producto("x", { ...placa, unidadDimensiones: undefined })!.datos.precio, null);
});

test("rechaza cambios de tarifa, medidas inválidas, cantidad fraccionaria y cortes no autorizados", async () => {
  for (const item of [{ id: "p1", precio: 0 }, { codigo: "A", id: "p2" }, { id: "p1", cantidad: 1.25 }]) {
    assert.equal((await post([item])).status, 400);
  }
  for (const medidas of [{ largo: 2500 }, { largo: 1000, espesor: 1 }]) {
    assert.equal((await post([{ id: "p1", medidas: { ...medidas, unidad: "mm" } }])).status, 422);
  }
  assert.equal((await post([{ id: "p2", medidas: { largo: 1, unidad: "m" } }])).status, 422);
});

test("OpenAPI cubre las 12 rutas", async () => {
  const spec = await especificacion().json();
  assert.equal(Object.keys(spec.paths).length, 12);
  assert.equal(spec.servers[0].url, "/api/v1");
  for (const path of Object.values(spec.paths)) {
    const [op] = Object.values(path as Record<string, { responses: typeof spec.responses }>);
    assert.ok(op.responses["200"].content["application/json"].example.data);
  }
  const cotizar = spec.paths["/cotizaciones"].post;
  const response = await post(cotizar.requestBody.content["application/json"].example.items);
  const ejemplo = cotizar.responses["200"].content["application/json"].example;
  assert.deepEqual((await response.json()).data.resumen, ejemplo.data.resumen);
});
