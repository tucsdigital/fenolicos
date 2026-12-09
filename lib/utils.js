import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { useRouter, usePathname } from "next/navigation";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export const isLocationMatch = (targetLocation, locationName) => {
  return (
    locationName === targetLocation ||
    locationName.startsWith(`${targetLocation}/`)
  );
};

export const RGBToHex = (r, g, b) => {
  const componentToHex = (c) => {
    const hex = c.toString(16);
    return hex.length === 1 ? "0" + hex : hex;
  };

  const redHex = componentToHex(r);
  const greenHex = componentToHex(g);
  const blueHex = componentToHex(b);

  return "#" + redHex + greenHex + blueHex;
};

export function hslToHex(hsl) {
  // Remove "hsla(" and ")" from the HSL string
  hsl = hsl.replace("hsla(", "").replace(")", "");

  // Split the HSL string into an array of H, S, and L values
  const [h, s, l] = hsl.split(" ").map((value) => {
    if (value.endsWith("%")) {
      // Remove the "%" sign and parse as a float
      return parseFloat(value.slice(0, -1));
    } else {
      // Parse as an integer
      return parseInt(value);
    }
  });

  // Function to convert HSL to RGB
  function hslToRgb(h, s, l) {
    h /= 360;
    s /= 100;
    l /= 100;

    let r, g, b;

    if (s === 0) {
      r = g = b = l;
    } else {
      const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };

      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }

    // Convert RGB values to integers
    const rInt = Math.round(r * 255);
    const gInt = Math.round(g * 255);
    const bInt = Math.round(b * 255);

    // Convert RGB values to a hex color code
    const rgbToHex = (value) => {
      const hex = value.toString(16);
      return hex.length === 1 ? "0" + hex : hex;
    };

    return `#${rgbToHex(rInt)}${rgbToHex(gInt)}${rgbToHex(bInt)}`;
  }

  // Call the hslToRgb function and return the hex color code
  return hslToRgb(h, s, l);
}

export const hexToRGB = (hex, alpha) => {
  var r = parseInt(hex.slice(1, 3), 16),
    g = parseInt(hex.slice(3, 5), 16),
    b = parseInt(hex.slice(5, 7), 16);

  if (alpha) {
    return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
  } else {
    return "rgb(" + r + ", " + g + ", " + b + ")";
  }
};

export const formatTime = (time) => {
  if (!time) return "";

  const date = new Date(time);
  const formattedTime = date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true, // Add this option to display AM/PM
  });

  return formattedTime;
};

// object check
export function isObjectNotEmpty(obj) {
  if (typeof obj !== "object" || obj === null) {
    return false;
  }
  return Object.keys(obj).length > 0;
}

export const formatDate = (date) => {
  const options = { year: "numeric", month: "long", day: "numeric" };
  return new Date(date).toLocaleDateString("en-US", options);
};

// random word
export function getWords(inputString) {
  // Remove spaces from the input string
  const stringWithoutSpaces = inputString.replace(/\s/g, "");

  // Extract the first three characters
  return stringWithoutSpaces.substring(0, 3);
}

// for path name
export function getDynamicPath(pathname) {
  const prefixes = ["en", "bn", "ar"];

  for (const prefix of prefixes) {
    if (pathname.startsWith(`/${prefix}/`)) {
      return `/${pathname.slice(prefix.length + 2)}`;
    }
  }

  return pathname;
}

export function getLocaleFromPath(pathname) {
  const prefixes = ["en", "bn", "ar"];

  for (const prefix of prefixes) {
    if (pathname === `/${prefix}` || pathname.startsWith(`/${prefix}/`)) {
      return prefix;
    }
  }

  return null;
}

export function withLocale(pathname, href) {
  if (!href || typeof href !== "string") return href;

  if (
    href.startsWith("http://") ||
    href.startsWith("https://") ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:")
  ) {
    return href;
  }

  const locale = getLocaleFromPath(pathname);
  if (!locale) return href;

  if (href.startsWith(`/${locale}/`) || href === `/${locale}`) {
    return href;
  }

  if (href.startsWith("/")) {
    return `/${locale}${href}`;
  }

  if (href.startsWith(`${locale}/`)) {
    return `/${href}`;
  }

  return `/${locale}/${href}`;
}

// translate

export const translate = (title, trans) => {
  const lowercaseTitle = title.toLowerCase();

  if (trans?.hasOwnProperty(lowercaseTitle)) {
    return trans[lowercaseTitle];
  }

  return title;
};

const normalizeExportValue = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if (typeof value?.toDate === "function") {
      try {
        return value.toDate().toISOString();
      } catch (_error) {
        return "";
      }
    }
    try {
      return JSON.stringify(value);
    } catch (_error) {
      return String(value);
    }
  }
  return String(value);
};

const EXPORT_CSV_DELIMITER = ";";
const XLSX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const formatExportDateTag = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const sanitizeExportFilenamePart = (value) => {
  const normalized = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return normalized || "exportacion";
};

const resolveExportFilename = (filename) => {
  const sanitizedBase = sanitizeExportFilenamePart(filename);
  const dateTag = formatExportDateTag();
  return sanitizedBase.endsWith(`_${dateTag}`)
    ? sanitizedBase
    : `${sanitizedBase}_${dateTag}`;
};

const getExportHeaders = (rows = []) =>
  Array.from(
    rows.reduce((set, row) => {
      Object.keys(row || {}).forEach((key) => set.add(key));
      return set;
    }, new Set())
  );

const buildExportMatrix = (headers = [], rows = []) => [
  headers,
  ...rows.map((row) => headers.map((header) => normalizeExportValue(row?.[header]))),
];

const escapeCsvValue = (value) => {
  const normalized = normalizeExportValue(value);
  if (
    normalized.includes(EXPORT_CSV_DELIMITER) ||
    normalized.includes('"') ||
    normalized.includes("\n") ||
    normalized.includes("\r")
  ) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
};

const downloadBlobFile = (filename, extension, contentParts, mimeType) => {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  const blob = new Blob(contentParts, { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}.${extension}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
};

const buildCsvContent = (matrix = []) =>
  matrix
    .map((row) => row.map((cell) => escapeCsvValue(cell)).join(EXPORT_CSV_DELIMITER))
    .join("\r\n");

const getWorksheetName = (sheetName, filename) => {
  const base = String(sheetName || filename || "Exportacion")
    .replace(/[\\/?*[\]:]/g, " ")
    .trim();

  return (base || "Exportacion").slice(0, 31);
};

const getWorksheetColumns = (matrix = [], headers = []) =>
  headers.map((header, columnIndex) => {
    const maxLength = matrix.reduce((currentMax, row) => {
      const valueLength = String(row?.[columnIndex] ?? "").length;
      return Math.max(currentMax, valueLength);
    }, String(header || "").length);

    return {
      wch: Math.min(Math.max(maxLength + 2, 12), 48),
    };
  });

export async function exportRowsToFile({
  filename,
  rows = [],
  format = "csv",
  sheetName,
} = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    if (typeof window !== "undefined") {
      window.alert("No hay datos para exportar.");
    }
    return false;
  }

  const resolvedFormat = String(format || "csv").trim().toLowerCase() === "xlsx"
    ? "xlsx"
    : "csv";
  const headers = getExportHeaders(rows);
  const matrix = buildExportMatrix(headers, rows);
  const resolvedFilename = resolveExportFilename(filename);

  if (resolvedFormat === "xlsx") {
    const XLSX = await import("xlsx");
    const worksheet = XLSX.utils.aoa_to_sheet(matrix);
    worksheet["!cols"] = getWorksheetColumns(matrix, headers);

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      getWorksheetName(sheetName, filename)
    );

    const xlsxBuffer = XLSX.write(workbook, {
      bookType: "xlsx",
      type: "array",
    });

    downloadBlobFile(
      resolvedFilename,
      "xlsx",
      [xlsxBuffer],
      XLSX_MIME_TYPE
    );
    return true;
  }

  const csvContent = "\uFEFF" + buildCsvContent(matrix);
  downloadBlobFile(
    resolvedFilename,
    "csv",
    [csvContent],
    "text/csv;charset=utf-8;"
  );
  return true;
}

export async function exportRowsWithFormatPrompt(filename, rows = []) {
  return exportRowsToFile({
    filename,
    rows,
    format: "csv",
  });
}
