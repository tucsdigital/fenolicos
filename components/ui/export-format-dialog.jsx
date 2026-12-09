"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";

const EXPORT_OPTIONS = [
  {
    format: "csv",
    title: "CSV",
    description: "Compatible con Excel usando punto y coma y UTF-8.",
    icon: FileText,
  },
  {
    format: "xlsx",
    title: "XLSX",
    description: "Archivo nativo de Excel con columnas separadas.",
    icon: FileSpreadsheet,
  },
];

export default function ExportFormatDialog({
  open,
  onOpenChange,
  onSelectFormat,
  title = "Exportar datos",
  description = "Elegí el formato de descarga.",
  loadingFormat = null,
}) {
  const isLoading = Boolean(loadingFormat);

  return (
    <Dialog open={open} onOpenChange={isLoading ? undefined : onOpenChange}>
      <DialogContent className="w-[95vw] max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-2">
          {EXPORT_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isCurrent = loadingFormat === option.format;

            return (
              <Button
                key={option.format}
                type="button"
                variant="outline"
                className="h-auto items-start justify-start gap-3 rounded-xl px-4 py-4 text-left"
                disabled={isLoading}
                onClick={() => onSelectFormat?.(option.format)}
              >
                <span className="mt-0.5 rounded-lg bg-slate-100 p-2">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-slate-900">
                    {option.title}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {option.description}
                  </span>
                </span>
                {isCurrent ? (
                  <Loader2 className="mt-1 h-4 w-4 animate-spin" />
                ) : null}
              </Button>
            );
          })}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange?.(false)}
            disabled={isLoading}
          >
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
