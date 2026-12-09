import React from "react";
import { Input } from "@/components/ui/input";

export default function PanelTotalesEdicion({
  subtotal,
  descuentoLabel,
  descuentoExtraTipo,
  descuentoExtraValor,
  descuentoExtraAplicado,
  ivaTipo,
  ivaPorcentaje,
  ivaAplicado,
  descuentoEfectivo,
  envio,
  onTipoChange,
  onValorChange,
  onIvaTipoChange,
  onIvaPorcentajeChange,
  formatearNumero,
  disabled,
}) {
  const total = Math.max(
    0,
    (Number(subtotal) || 0) -
      (Number(descuentoLabel) || 0) -
      (Number(descuentoEfectivo) || 0) +
      (Number(envio) || 0) +
      (Number(ivaAplicado) || 0)
  );
  return (
    <div className="bg-primary/5 border border-primary/20 rounded-lg px-6 py-3 flex flex-col md:flex-row gap-4 md:gap-8 text-lg shadow-sm w-full md:w-auto font-semibold">
      <div>
        Subtotal: <span className="font-bold">$ {formatearNumero(subtotal)}</span>
      </div>
      <div>
        Descuento:{" "}
        <span className="font-bold">$ {formatearNumero(descuentoLabel)}</span>
      </div>
      <div className="flex flex-col gap-1 min-w-[220px] font-normal">
        <div className="text-sm font-semibold text-default-700">Descuento adicional</div>
        <div className="flex items-center gap-2">
          <select
            value={descuentoExtraTipo || "none"}
            onChange={(e) => onTipoChange(e.target.value)}
            className="h-9 rounded-md border border-default-300 bg-white dark:bg-gray-800 px-2 text-sm"
            disabled={disabled}
          >
            <option value="none">Sin</option>
            <option value="porcentaje">%</option>
            <option value="monto">$</option>
          </select>
          <Input
            value={descuentoExtraValor || ""}
            onChange={(e) => onValorChange(e.target.value)}
            type="number"
            min={0}
            step="0.01"
            placeholder={(descuentoExtraTipo || "none") === "porcentaje" ? "0-100" : "0"}
            className="h-9 w-[140px]"
            disabled={disabled || (descuentoExtraTipo || "none") === "none"}
          />
        </div>
        {(descuentoExtraTipo || "none") !== "none" && (
          <div className="text-xs text-default-600">
            Aplica:{" "}
            <span className="font-bold">
              $ {formatearNumero(descuentoExtraAplicado || 0)}
            </span>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 min-w-[220px] font-normal">
        <div className="text-sm font-semibold text-default-700">IVA</div>
        <div className="flex items-center gap-2">
          <select
            value={ivaTipo || "none"}
            onChange={(e) => onIvaTipoChange(e.target.value)}
            className="h-9 rounded-md border border-default-300 bg-white dark:bg-gray-800 px-2 text-sm"
            disabled={disabled}
          >
            <option value="none">Sin</option>
            <option value="porcentaje">%</option>
          </select>
          <Input
            value={ivaPorcentaje || ""}
            onChange={(e) => onIvaPorcentajeChange(e.target.value)}
            type="number"
            min={0}
            max={100}
            step="0.01"
            placeholder="0-100"
            className="h-9 w-[140px]"
            disabled={disabled || (ivaTipo || "none") === "none"}
          />
        </div>
        {(ivaTipo || "none") !== "none" && (
          <div className="text-xs text-default-600">
            Aplica:{" "}
            <span className="font-bold">
              $ {formatearNumero(ivaAplicado || 0)}
            </span>
          </div>
        )}
      </div>
      {descuentoEfectivo > 0 && (
        <div>
          Descuento (Efectivo 10%):{" "}
          <span className="font-bold text-green-600">
            $ {formatearNumero(descuentoEfectivo)}
          </span>
        </div>
      )}
      {envio > 0 && (
        <div>
          Costo de envío:{" "}
          <span className="font-bold">$ {formatearNumero(envio)}</span>
        </div>
      )}
      <div>
        Total:{" "}
        <span className="font-bold text-primary">
          $ {formatearNumero(total)}
        </span>
      </div>
    </div>
  );
}
