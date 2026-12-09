"use client";

import Image from "next/image";

/**
 * Logo Nativa (impresión): usa la imagen de impresión en public/.
 * - Siempre → public/fenolicos_remito.png (Nuevo logo Fenolicos & Maderas)
 */
export function NativaLogo({
  className,
  width = 48,
  height = 48,
  showTagline = false, // mantenido por compatibilidad (no se usa)
  alt = "Fenolicos & Maderas",
  ...props
}) {
  const src = "/fenolicos_remito.png";
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      aria-hidden="true"
      unoptimized
      {...props}
    />
  );
}

/**
 * Isotipo Nativa: usa el logo nuevo de public/fenolicos_remito.png.
 */
export function NativaIsotipo({
  className,
  size = 48,
  alt = "Fenolicos & Maderas",
  ...props
}) {
  return (
    <Image
      src="/fenolicos_remito.png"
      alt={alt}
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      unoptimized
      {...props}
    />
  );
}
