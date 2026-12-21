import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import demo from "../../docs/whatsapp/catalogo.demo.json";
import aprobados from "../../docs/whatsapp/fichas.demo.json";
import { configuracion, Fuente } from "../../lib/whatsapp/modelo";
import { Actor, Repositorio, Transaccion } from "../../lib/whatsapp/operaciones";
import { responder } from "../../lib/whatsapp/http";
import { ApiError } from "../../lib/api/schemas";
import { auditar } from "../../lib/whatsapp/auditoria";
import { GET as openapi } from "../../app/api/docs/whatsapp/openapi/route";

function entorno() {
  const actor: Actor = { empresa: demo.empresa, uid: "cliente-a", ventas: false };
  const fuente: Fuente = {
    config: configuracion.parse(aprobados),
    registros: demo.productos.map((p) => ({ ...structuredClone(p), reservadas: 0 })),
  };
  const [a, b] = fuente.registros;
  a.datos.stockActualizadoEl = new Date().toISOString();
  const almacen = new Map<string, Record<string, unknown>>();
  let cola = Promise.resolve();
  const db: Repositorio = {
    fuente: async () => fuente,
    leer: async (k) => almacen.get(k),
    pendientes: async () => [],
    atomico<T>(accion: (tx: Transaccion) => Promise<T>) {
      const r = cola.then(async () => {
        const cambios = new Map<string, Record<string, unknown>>();
        const valor = await accion({
          ...db,
          escribir: (k, v) => {
            cambios.set(k, v);
          },
        });
        cambios.forEach((v, k) => almacen.set(k, v));
        return valor;
      });
      cola = r.then(
        () => {},
        () => {},
      );
      return r;
    },
  };
  process.env.WHATSAPP_API_ENABLED = "1";
  async function api(path: string, body?: unknown, key = "clave", status = 200, usuario = actor) {
    const req = new Request(`https://local.test/${path}`, {
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    });
    const r = await responder(req, path.split("?")[0].split("/"), {
      autenticar: async () => {
        if (!usuario.uid) throw new ApiError(401, "UNAUTHORIZED", "Sin permiso");
        return usuario;
      },
      repositorio: () => db,
    });
    const respuesta = await r.json();
    assert.equal(r.status, status, `${path}: ${JSON.stringify(respuesta.error)}`);
    return respuesta.data ?? respuesta.error;
  }
  return { api, actor, fuente, almacen, a, b, ficha: fuente.config.aprobados[a.id] };
}
const linea = { id: "placa-a", cantidad: 30 };
const pedido = { items: [linea] };
const calcular = "cotizaciones/calcular";

test("apagado por defecto, autenticación, permisos y entradas estrictas", async () => {
  const { api, actor } = entorno();
  delete process.env.WHATSAPP_API_ENABLED;
  await api("categorias", undefined, "", 404);
  process.env.WHATSAPP_API_ENABLED = "1";
  await api("categorias", undefined, "", 401, { ...actor, uid: "" });
  await api("leads", undefined, "", 403);
  await api("leads", undefined, "", 200, { ...actor, ventas: true });
  for (const items of [
    [linea, linea],
    [{ ...linea, precio: 1 }],
    [{ ...linea, cantidad: -1 }],
    [{ ...linea, cantidad: 10001 }],
  ])
    await api(calcular, { items }, "", 400);
  assert.equal((await api("politicas-comerciales")).pagos, "CONSULTAR");
  await api("productos/buscar?limite=21", undefined, "", 400);
});

test("búsqueda en las cuatro páginas, sin omisiones, referencias privadas excluidas", async () => {
  const { api, fuente } = entorno();
  fuente.registros = Array.from({ length: 70 }, (_, i) => ({
    id: `p${String(i).padStart(2, "0")}`,
    datos: { estado: "Activo", nombre: i === 69 ? "Solitario" : "Tabla", codigo: `00${i}` },
    reservadas: 0,
  }));
  fuente.registros.push({
    id: "interno",
    datos: { nombre: "Solitario", estado: "Activo", interno: true },
    reservadas: null,
  });
  const ids = new Set();
  for (let pagina = 1; pagina <= 4; pagina++) {
    const r = await api(`productos/buscar?limite=20&pagina=${pagina}`);
    assert.equal(r.total, 70);
    for (const item of r.items) ids.add(item.id);
  }
  assert.equal(ids.size, 70);
  const result = await api("productos/buscar?q=solitario");
  assert.equal(result.total, 1);
  assert.equal(result.items[0].codigo, "0069");
  await api("productos/interno", undefined, "", 404);
});

test("selección por ID, variantes, lados, continuidad y códigos repetidos", async () => {
  const { api, fuente, ficha } = entorno();
  for (const q of [
    "tenés feno negro de 18",
    "¿tenés fenólico negro de 18?",
    "film negro 18mm",
    "1005",
    "2,44 x 1,22",
    "2440 x 1220",
  ]) {
    const r = await api(`productos/buscar?q=${encodeURIComponent(q)}`);
    assert.equal(r.total, 2, q);
    assert.equal(r.siguienteAccion, "SELECCIONAR");
    assert.equal(r.cantidad, 1);
  }
  assert.equal((await api("productos/buscar?q=riv%201")).items[0].id, "placa-a");
  assert.equal((await api("productos/buscar?q=riv1%2012mm")).total, 0);
  assert.equal((await api("productos/buscar?q=pasame%20precio%20x%2050")).items.length, 0);
  const elegido = await api("productos/buscar?q=pasame%20por%2050&previo=placa-b");
  assert.equal(elegido.items[0].id, "placa-b");
  assert.equal(elegido.cantidad, 50);
  assert.equal((await api("productos/placa-a/alternativas")).alternativas.length, 1);
  fuente.config.aprobados["placa-b"].venta = ficha.venta;
  assert.equal((await api("productos/buscar?q=algo%20mas%20barato%20que%20RIV1")).items[0].id, "placa-b");
  const comp = await api("productos/comparar", { ids: ["placa-b", "placa-a"], cantidad: 30 });
  assert.equal(comp.diferencias[0].diferenciaBase, 30000);
  assert.equal(comp.opciones[0].calculo.importeBase, 1647000);
  assert.equal(comp.opciones[1].calculo.importeBase, 1677000);
});

test("presupuestos pendientes, expiración, cambios de stock y mínimo comercial", async () => {
  const { api, a, ficha } = entorno();
  const v = ficha.venta!;
  v.minimo = 10;
  v.multiplo = 5;
  const parcial = await api(calcular, { items: [{ ...linea, cantidad: 11 }] });
  assert.equal(parcial.items[0].precioUnitario, null);
  const { revision } = await api(calcular, pedido);
  a.datos.stock = 0;
  await api("cotizaciones", { ...pedido, revision }, "otra", 409);
  const pendiente = await api(calcular, pedido);
  await api("cotizaciones", { ...pedido, revision: pendiente.revision }, "otra", 422);
  const borrador = await api(
    "cotizaciones",
    { ...pedido, revision: pendiente.revision, borrador: true },
    "otra",
  );
  assert.equal(borrador.resumen.totalFinal, null);
  v.hasta = "2025-10-01T00:00:00Z";
  const vencido = await api(calcular, pedido);
  assert.equal(vencido.items[0].formula, null);
  assert.ok(vencido.items[0].motivos.includes("PRECIO_VENCIDO"));
});

test("OpenAPI v2 separado y sin obligación de configurar Firebase al cargarlo", async () => {
  const spec = await openapi().json();
  assert.equal(spec.servers[0].url, "/api/v2/whatsapp");
  assert.equal(Object.keys(spec.paths).length, 11);
  assert.equal(spec.paths["/leads"].post.parameters[0].name, "Idempotency-Key");
});

test("geometría y cobertura requieren unidades verificadas", async () => {
  const { api, ficha } = entorno();
  const medidas = (await api("productos/placa-a")).medidas;
  assert.equal(medidas.superficieM2, 2.9768);
  assert.ok(Math.abs(medidas.volumenM3 - 0.0535824) < 1e-12);
  const cobertura = { items: [{ id: "placa-a", cubrirM2: 100 }] };
  assert.equal((await api(calcular, cobertura)).items[0].cantidad, 34);
  ficha.unidades = undefined;
  assert.equal((await api(calcular, cobertura)).items[0].importeBase, null);
});

test("IVA, descuento, pedido mixto, redondeo y supresión de precios", async () => {
  const { api, a, ficha } = entorno();
  const v = ficha.venta!;
  a.datos.precioVenta = 121;
  const una = { items: [{ ...linea, cantidad: 1 }] };
  const item = async () => (await api(calcular, una)).items[0];
  assert.equal((await item()).impuesto, 21);
  assert.equal((await item()).totalFinal, 121);
  v.iva = { tipo: "ADICIONAL", tasaPb: 2100 };
  v.descuentoPb = 1000;
  assert.equal((await item()).totalFinal, 131.77);
  v.iva = { tipo: "NO_APLICA" };
  assert.equal((await item()).totalFinal, 108.9);
  const mixto = await api(calcular, { items: [linea, { id: "placa-b", cantidad: 1 }] });
  assert.equal(mixto.resumen.estado, "ESTIMACION");
  assert.equal(mixto.resumen.totalFinal, null);
  v.publicarPrecio = false;
  assert.equal((await item()).formula, null);
  v.publicarPrecio = true;
  a.datos.precioVenta = 1;
  const alerta = await api(calcular, { items: [{ ...linea, cantidad: 100 }] });
  assert.equal(alerta.resumen.importeBase, null);
  assert.equal(alerta.items[0].estado, "REQUIERE_REVISION");
  assert.equal(alerta.items[0].precioUnitario, null);
});

test("disponibilidad: faltante, reservas, vencimiento, corte de fuente y bajo pedido", async () => {
  const { api, a, ficha } = entorno();
  const stock = () => api("productos/placa-a/stock?cantidad=30");
  assert.equal((await stock()).estado, "DISPONIBLE");
  a.reservadas = 70;
  assert.equal((await stock()).motivo, "STOCK_INSUFICIENTE");
  a.datos.stock = 0;
  assert.equal((await stock()).estado, "AGOTADO");
  ficha.venta!.bajoPedido = true;
  assert.equal((await stock()).estado, "BAJO_PEDIDO");
  a.datos.stockActualizadoEl = "2020-01-01";
  assert.equal((await stock()).motivo, "STOCK_VENCIDO");
  a.reservadas = null;
  assert.equal((await stock()).estado, "CONSULTAR");
  assert.equal((await api("productos/placa-b/stock")).estado, "CONSULTAR");
});

test("reconfirmación, escrituras atómicas, aislamiento y seguimiento progresivo", async () => {
  const { api, actor, a, almacen } = entorno();
  const { revision } = await api(calcular, pedido);
  a.datos.precioVenta = 50000;
  const conflicto = await api("cotizaciones", { ...pedido, revision }, "c", 409);
  assert.equal(conflicto.code, "RECONFIRMAR");
  assert.equal(almacen.size, 0);
  const nuevo = { ...pedido, revision: conflicto.details.revision };
  const [x, y] = await Promise.all([api("cotizaciones", nuevo, "c"), api("cotizaciones", nuevo, "c")]);
  assert.deepEqual(x, y);
  assert.deepEqual(await api(`cotizaciones/${x.id}`), x);
  await api(`cotizaciones/${x.id}`, undefined, "", 404, { ...actor, uid: "otro" });
  await api("cotizaciones", { ...nuevo, borrador: true }, "c", 409);
  const datos = { motivo: "consulta", cotizacionId: x.id };
  const [l1, l2] = await Promise.all([api("leads", datos, "l"), api("leads", datos, "l")]);
  assert.deepEqual(l1, l2);
  assert.equal(l1.vendedorNotificado, false);
  await api("leads", { ...datos, oportunidadId: l1.id, localidad: "Localidad demo" }, "l2");
  assert.equal(Array.from(almacen.keys()).filter((k) => k.startsWith("leads/")).length, 1);
  assert.equal(Array.from(almacen.keys()).filter((k) => k.startsWith("waCotizaciones/")).length, 1);
});

test("auditoría y aplicación local idempotente con reversión", () => {
  const { fuente } = entorno();
  const informe = auditar(fuente.registros, fuente.config, 4, []);
  assert.equal(informe.parcial, true);
  assert.equal(informe.alertas.filter((a) => a.campo === "codigo").length, 2);
  const dir = mkdtempSync(join(tmpdir(), "wa-test-"));
  const run = (operacion: string, modo = "--aplicar") =>
    execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/wa-catalogo.ts",
        operacion,
        "docs/whatsapp/catalogo.demo.json",
        "docs/whatsapp/fichas.demo.json",
        modo,
      ],
      { env: { ...process.env, WHATSAPP_DIR: dir }, encoding: "utf8" },
    );
  run("auditar");
  assert.equal(JSON.parse(readFileSync(join(dir, "auditoria.json"), "utf8")).total, 3);
  assert.match(run("importar", ""), /Simulación/);
  run("importar");
  assert.match(run("importar"), /Sin cambios/);
  run("revertir");
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).aprobados, {});
});
