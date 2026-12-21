// Transcripción reproducible. No importa Firebase ni requiere credenciales.
import datos from "../docs/whatsapp/catalogo.demo.json";
import fichas from "../docs/whatsapp/fichas.demo.json";
import { configuracion, Fuente } from "../lib/whatsapp/modelo";
import { ejecutar, Repositorio } from "../lib/whatsapp/operaciones";

async function main() {
  const actor = { empresa: datos.empresa, uid: "cliente-demo", ventas: false };
  const fuente: Fuente = {
    config: configuracion.parse(fichas),
    registros: datos.productos.map((p) => ({ ...p, reservadas: 0 })),
  };
  fuente.registros[0].datos.stockActualizadoEl = new Date().toISOString();
  const db: Repositorio = {
    fuente: async () => fuente,
    leer: async () => undefined,
    pendientes: async () => [],
    atomico: async () => {
      throw new Error("Solo lectura");
    },
  };
  const q = "¿tenés fenólico negro de 18?";
  const busqueda = await ejecutar(db, actor, "GET", ["productos", "buscar"], { q });
  const caminos: Record<string, unknown>[] = [];
  for (const id of ["placa-a", "placa-b"]) {
    const query = { q: "pasame por 30", previo: id };
    const seleccion = await ejecutar(db, actor, "GET", ["productos", "buscar"], query);
    const body = { items: [{ id, cantidad: 30 }] };
    const calculo = await ejecutar(db, actor, "POST", ["cotizaciones", "calcular"], {}, body);
    caminos.push({
      idConfirmado: id,
      continuidad: { query, respuesta: seleccion },
      simulacion: { body, respuesta: calculo },
    });
  }
  console.log(JSON.stringify({ busqueda: { query: { q }, respuesta: busqueda }, caminos }, null, 2));
}
main();
