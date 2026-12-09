import fs from "node:fs";
import path from "node:path";

// CSV simple con soporte de comillas dobles y comas dentro de comillas.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (c === '"' && next === '"') {
        field += '"';
        i++;
        continue;
      }
      if (c === '"') {
        inQuotes = false;
        continue;
      }
      field += c;
      continue;
    }

    if (c === '"') {
      inQuotes = true;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (c === "\n") {
      row.push(field);
      field = "";
      // evitar filas vacías por CRLF
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      continue;
    }
    if (c === "\r") continue;
    field += c;
  }
  // último campo
  row.push(field);
  if (row.length > 1 || row[0] !== "") rows.push(row);
  return rows;
}

function escapeCsv(value) {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function parseNumberLoose(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim();
  if (!raw) return null;

  let s = raw.replace(/\s+/g, "").replace(/[^\d,.-]/g, "");
  if (!s) return null;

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
  return Number.isFinite(n) ? n : null;
}

function toMetersFromCsv(v) {
  const n = parseNumberLoose(v);
  if (!n || n <= 0) return null;
  // CSV mezcla cm (290) y mm (1650). Regla simple y efectiva para tu archivo:
  if (n >= 1000) return n / 1000; // mm
  return n / 100; // cm (incluye 13.8, 64.2, 290)
}

const repoRoot = process.cwd();
const inputPath = path.join(repoRoot, "docs", "productos.csv");
const outputPath = path.join(repoRoot, "docs", "productos_normalizado.csv");

if (!fs.existsSync(inputPath)) {
  console.error("No existe:", inputPath);
  process.exit(1);
}

const raw = fs.readFileSync(inputPath, "utf8");
const rows = parseCsv(raw);
if (!rows.length) {
  console.error("CSV vacío");
  process.exit(1);
}

const header = rows[0].map((h) => h.trim());
const idx = Object.fromEntries(header.map((h, i) => [h, i]));
const get = (r, key) => (idx[key] == null ? "" : r[idx[key]] ?? "");

const outHeader = [
  "codigo",
  "nombre",
  "descripcion",
  "largo",
  "ancho",
  "espesor",
  "proveedor",
  "uso",
  "tipoMaterial",
  "categoria",
  "subcategoria",
  "unidadMedida",
  "costo",
  "precioVenta",
  "stock",
  "rendimientoM2",
];

const out = [outHeader.join(",")];

for (let i = 1; i < rows.length; i++) {
  const r = rows[i];
  const codigo = get(r, "codigo");
  const nombre = get(r, "nombre");
  const descripcion = get(r, "descripcion");
  const largoRaw = get(r, "largo");
  const anchoRaw = get(r, "ancho");
  const espesorRaw = get(r, "espesor");
  const proveedor = get(r, "proveedor");
  const uso = get(r, "uso");
  const tipoMaterial = get(r, "tipoMaterial");
  const categoria = get(r, "categoria");
  const subcategoria = get(r, "subcategoria");
  const unidadMedida = get(r, "unidadMedida");
  const costoRaw = get(r, "Costo");
  const precioVentaRaw = get(r, "precioVenta");
  const stockRaw = get(r, "stock");

  const largo = parseNumberLoose(largoRaw);
  const ancho = parseNumberLoose(anchoRaw);
  const espesor = parseNumberLoose(espesorRaw);
  const costo = parseNumberLoose(costoRaw);
  const precioVenta = parseNumberLoose(precioVentaRaw);
  const stock = parseNumberLoose(stockRaw);

  let rendimientoM2 = null;
  if (String(unidadMedida).trim().toUpperCase() === "M2") {
    const lM = toMetersFromCsv(largoRaw);
    const aM = toMetersFromCsv(anchoRaw);
    if (lM && aM) rendimientoM2 = lM * aM;
  }

  const line = [
    codigo,
    nombre,
    descripcion,
    largo ?? "",
    ancho ?? "",
    espesor ?? "",
    proveedor,
    uso,
    tipoMaterial,
    categoria,
    subcategoria,
    unidadMedida,
    costo ?? "",
    precioVenta ?? "",
    stock ?? "",
    rendimientoM2 != null ? rendimientoM2.toFixed(4) : "",
  ].map(escapeCsv);

  out.push(line.join(","));
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, out.join("\n"), "utf8");
console.log("Generado:", outputPath);

