import test from "node:test";
import assert from "node:assert/strict";
import { catalogo, producto } from "../../lib/api/catalogo";
import { controladores } from "../../lib/api/controladores";

for (const flag of ["0", "1"])
  test(`contrato v1 sin extensiones, WHATSAPP_API_ENABLED=${flag}`, async () => {
    process.env.WHATSAPP_API_ENABLED = flag;
    const rows = Array.from({ length: 70 }, (_, i) =>
      producto(`p${i}`, {
        nombre: "Tabla " + String(i).padStart(2, "0"),
        codigo: i < 2 ? "1005" : String(i),
        precioVenta: i === 0 ? 1 : 12.345,
        estado: "Inactivo",
        estadoTienda: "Inactivo",
      }),
    );
    const api = controladores(async () => catalogo(rows));
    const req = (s = "") => new Request(`https://local.test/${s}`);
    const r = await api.productos(req("?pagina=4"));
    const { data, ...envelope } = await r.json();
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(envelope, { success: true, meta: { version: "1.0" } });
    const { items, ...page } = data;
    assert.deepEqual(page, { pagina: 4, limite: 20, paginas: 4, total: 70 });
    assert.deepEqual(
      items.map((p: { id: string }) => p.id),
      rows.slice(60).map((p) => p.datos.id),
    );
    assert.deepEqual(Object.keys(items[0]), [
      "id",
      "codigo",
      "nombre",
      "descripcion",
      "categoria",
      "subcategoria",
      "material",
      "medidas",
      "comercializacion",
      "iva",
      "precio",
      "formula",
      "imagenes",
    ]);
    assert.equal(items[0].precio, 12.35);
    assert.equal(items[0].medidas.mm.largo, null);
    assert.deepEqual(items[0].imagenes, []);
    assert.equal((await (await api.productos(req("?buscar=69"))).json()).data.total, 1);
    const duplicate = await api.codigo(req(), { params: { codigo: "1005" } });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, "AMBIGUOUS_CODE");
    assert.equal((await api.productos(req("?pagina=0"))).status, 400);
    assert.equal((await api.producto(req(), { params: { id: "desconocido" } })).status, 404);
    const price = await api.precio(req("?cantidad=100"), { params: { id: "p0" } });
    assert.equal((await price.json()).data.importe, 100);
  });
