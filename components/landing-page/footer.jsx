"use client";
import Image from "next/image";
import Link from "next/link";
import { SiteLogo } from "@/components/svg";
import { Button } from "@/components/ui/button";
import footerImage from "@/public/images/landing-page/footer.png";
import whatsapp from "@/public/images/social/whatsapp.png";
import mail from "@/public/images/social/mail.png";

const Footer = () => {
  const socials = [
    {
      icon: whatsapp,
      href: "https://wa.me/5491121781148",
    },
    {
      icon: mail,
      href: "mailto:info@nativarevestimientos.com.ar",
    },
  ];
  return (
    <footer
      className="bg-cover bg-center bg-no-repeat relative before:absolute before:top-0 before:left-0 before:w-full before:h-full before:bg-default-900/90 dark:before:bg-default-100"
      style={{
        background: `url(${footerImage.src})`,
      }}
    >
      <div className="py-16 2xl:py-[120px]">
        <div className="max-w-[700px] mx-auto flex flex-col items-center relative">
          <Link
            href="/"
            className="inline-flex items-center gap-4 text-primary-foreground"
          >
            <SiteLogo className="w-[50px] h-[52px] text-primary-foreground" />
            <span className="text-3xl font-semibold">Fenolicos & Maderas</span>
          </Link>
          <p className="text-base leading-7 text-default-200 dark:text-default-600 text-center mt-3">
            Fenolicos & Maderas es una empresa líder en revestimientos y decks. Villa Lynch, Buenos Aires.
          </p>
          <div className="mt-9 flex justify-center flex-wrap gap-4">
            <Button
              asChild
              variant="outline"
              className="rounded text-primary-foreground border-primary"
            >
              <Link href="/es/productos">Ver Productos</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="rounded text-primary-foreground border-primary"
            >
              <Link href="#">Contacto</Link>
            </Button>
          </div>
          <div className="mt-8 flex items-center justify-center flex-wrap gap-5">
          </div>
        </div>
      </div>
      <div className="relative bg-default-900 dark:bg-default-50 py-6">
        <div className="container flex flex-col text-center md:text-start md:flex-row gap-2">
          <p className="text-primary-foreground flex-1 text-base xl:text-lg font-medium">
            COPYRIGHT &copy; 2026 Fenolicos & Maderas. Todos los derechos reservados.
          </p>
          <p className="text-primary-foreground flex-none text-base font-medium">
            Desarrollado por{" "}
            <Link
              href="https://github.com/lauticodes"
              target="_blank"
              className="text-primary hover:underline"
            >
              Tucs Digital
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
