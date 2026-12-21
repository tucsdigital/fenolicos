"use strict";

const el = id => document.getElementById(id);
const text = (id, value) => { el(id).textContent = value; };
const json = value => JSON.stringify(value, null, 2);
const shellQuote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const normalize = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const operations = [];
let base, current, pending;

function navigation() {
  const links = el("links");
  links.replaceChildren();
  let group;
  for (const op of operations) {
    if (!normalize(`${op.tag} ${op.summary} ${op.path} ${op.method}`).includes(normalize(el("filter").value.trim()))) continue;
    if (group !== op.tag) {
      group = op.tag;
      const title = document.createElement("h3");
      title.textContent = group;
      links.append(title);
    }
    const link = document.createElement("a");
    const method = document.createElement("small");
    method.textContent = op.method;
    method.className = op.method.toLowerCase();
    link.href = op.hash;
    link.append(method, op.summary);
    if (op === current) link.setAttribute("aria-current", "page");
    link.onclick = () => {
      if (op === current) el("resource").scrollIntoView();
    };
    links.append(link);
  }
  if (!links.children.length) links.textContent = "Sin coincidencias";
}

function field(param) {
  const { name, schema, description, required } = param;
  const label = document.createElement("label");
  const title = document.createElement("code");
  title.textContent = name + (required ? " *" : "");
  const hint = document.createElement("small");
  hint.textContent = description;
  const input = document.createElement(schema.enum ? "select" : "input");
  input.name = name;
  input.required = required;
  if (schema.enum) {
    for (const value of schema.enum) input.add(new Option(value, value));
  } else if (schema.type === "string") {
    input.maxLength = 256;
    input.pattern = "[^/]+";
    input.placeholder = required ? "Obligatorio" : "Opcional";
  } else {
    input.type = "number";
    input.min = schema.minimum;
    if (schema.maximum) input.max = schema.maximum;
    input.step = schema.type === "integer" ? "1" : "any";
    input.placeholder = schema.default ?? "Opcional";
  }
  label.append(title, hint, input);
  return label;
}

function buildRequest() {
  const values = new FormData(el("request"));
  let path = current.path;
  const query = new URLSearchParams();
  for (const param of current.parameters ?? []) {
    const value = values.get(param.name).trim();
    if (!value) continue;
    if (param.in === "path") {
      if (value === "." || value === "..") throw new Error("Identificador inválido.");
      path = path.replace(`{${param.name}}`, encodeURIComponent(value));
    } else query.set(param.name, value);
  }
  const url = base + path + (query.size ? "?" + query : "");
  const body = values.get("body");
  text("curl", `curl ${shellQuote(url)}` + (body === null ? "" :
    ` \\\n  -H 'Content-Type: application/json' \\\n  --data ${shellQuote(body)}`));
  return { url, body };
}

function example() {
  text("status", "Ejemplo de respuesta · 200");
  text("output", json(current.responses["200"].content["application/json"].example));
  el("reset").hidden = true;
}

function select(scroll) {
  pending?.abort();
  pending = null;
  el("run").disabled = false;
  current = operations.find(op => op.hash === location.hash) ?? operations[0];
  navigation();
  text("title", current.summary);
  text("group", current.tag);
  text("method", current.method);
  el("method").className = current.method.toLowerCase();
  text("path", current.path);
  text("description", current.description);
  text("errors", current.responses.default.description);
  el("rules").hidden = current.tag !== "Precios";
  el("rules").open = false;
  const fields = el("fields");
  fields.replaceChildren();
  el("sample-note").hidden = !current.requestBody;
  text("fields-title", current.requestBody ? "Cuerpo de la solicitud" : "Parámetros");
  if (current.requestBody) {
    const body = document.createElement("textarea");
    body.name = "body";
    body.required = true;
    body.spellcheck = false;
    body.setAttribute("aria-label", "Solicitud JSON");
    body.value = json(current.requestBody.content["application/json"].example);
    fields.append(body);
  } else if (current.path === "/productos") {
    const extra = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Más filtros y paginación";
    extra.append(summary);
    for (const param of current.parameters) {
      const group = ["buscar", "codigo", "categoria"].includes(param.name) ? fields : extra;
      group.append(field(param));
    }
    extra.addEventListener("invalid", () => { extra.open = true; }, true);
    fields.append(extra);
  } else if (current.parameters.length) {
    fields.append(...current.parameters.map(field));
  } else {
    fields.textContent = "Esta consulta no requiere parámetros.";
  }
  buildRequest();
  example();
  if (scroll) {
    el("resource").focus({ preventScroll: true });
    el("resource").scrollIntoView();
  }
}

el("request").oninput = () => {
  try { buildRequest(); } catch (error) { text("curl", error.message); }
};
el("request").onsubmit = async event => {
  event.preventDefault();
  const controller = new AbortController();
  pending = controller;
  el("run").disabled = true;
  el("reset").hidden = true;
  text("status", "Consultando…");
  text("output", "");
  try {
    const { url, body } = buildRequest();
    if (url.includes("{")) throw new Error("Falta un parámetro de la ruta.");
    if (body !== null) JSON.parse(body);
    const response = await fetch(url, {
      method: current.method, body, signal: controller.signal, credentials: "omit",
      headers: body === null ? {} : { "Content-Type": "application/json" },
    });
    const result = await response.json();
    if (pending !== controller) return;
    text("status", `Respuesta · HTTP ${response.status}`);
    text("output", json(result));
  } catch (error) {
    if (pending !== controller) return;
    text("status", "Solicitud fallida");
    text("output", error instanceof SyntaxError ? "El contenido no es JSON válido." : error.message);
  } finally {
    if (pending === controller) {
      el("run").disabled = false;
      el("reset").hidden = false;
      if (matchMedia("(max-width: 1050px)").matches) el("status").scrollIntoView({ block: "center" });
    }
  }
};
el("reset").onclick = example;
el("filter").oninput = navigation;
for (const button of document.querySelectorAll("[data-copy]")) {
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(el(button.dataset.copy).textContent);
      button.textContent = "Copiado";
    } catch {
      button.textContent = "Copia no disponible";
    }
    setTimeout(() => { button.textContent = "Copiar"; }, 1600);
  };
}

async function init() {
  const spec = await (await fetch("/api/docs/openapi")).json();
  base = new URL(spec.servers[0].url, location.origin).href;
  text("base", base);
  text("version", "v" + spec.info.version);
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      operations.push({ ...operation, tag: operation.tags[0], method: method.toUpperCase(), path,
        hash: `#/${method}${path.replace(/[{}]/g, "")}` });
    }
  }
  el("content").hidden = false;
  select(!!location.hash);
  el("loading").hidden = true;
  window.addEventListener("hashchange", () => select(true));
}
init().catch(() => text("loading", "No se pudo cargar la referencia. La especificación está disponible en el enlace OpenAPI."));
