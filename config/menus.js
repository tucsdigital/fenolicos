import {
  DashBoard,
  Users,
  Building,
  Settings,
} from "@/components/svg";
import { Users2, Boxes, DollarSign, Receipt, Truck, PiggyBank, Wallet, ClipboardList, Building2, MapPin } from "lucide-react";

export const menusConfig = {
  mainNav: [
    {
      title: "Dashboard",
      icon: DashBoard,
      href: "/dashboard",
    },
    {
      title: "Ventas / Presupuestos",
      icon: Receipt,
      href: "/ventas",
    },
    {
      title: "Envíos",
      icon: Truck,
      href: "/envios",
      child: [
        {
          title: "Listado de Envíos",
          href: "/envios",
          icon: Truck,
        },
        {
          title: "Zonas de Entrega",
          href: "/envios/zonas",
          icon: MapPin,
          roles: ["operaciones", "logistica", "admin"],
          featureFlag: "deliveryZonesEnabled"
        }
      ]
    },
    {
      title: "Productos",
      icon: Building,
      href: "/productos",
    },
    {
      title: "Stock",
      icon: Boxes,
      href: "/stock-compras",
    },
    {
      title: "Gastos",
      icon: PiggyBank,
      href: "/gastos",
    },
    {
      title: "Proveedores",
      icon: Building2,
      href: "/proveedores",
    },
    {
      title: "Clientes",
      icon: Users2,
      href: "/clientes",
    },
    {
      title: "Precios",
      icon: DollarSign,
      href: "/precios",
    },
    {
      title: "Auditoría",
      icon: ClipboardList,
      href: "/auditoria",
    },
  ],
  sidebarNav: {
    modern: [
      {
        title: "Dashboard",
        icon: DashBoard,
        href: "/dashboard",
      },
      {
        title: "Ventas / Presupuestos",
        icon: Receipt,
        href: "/ventas",
      },
      {
        title: "Envíos",
        icon: Truck,
        href: "/envios",
        child: [
          {
            title: "Listado de Envíos",
            href: "/envios",
            icon: Truck,
          },
          {
            title: "Zonas de Entrega",
            href: "/envios/zonas",
            icon: MapPin,
            roles: ["operaciones", "logistica", "admin"],
            featureFlag: "deliveryZonesEnabled",
          },
        ],
      },
      {
        title: "Productos",
        icon: Building,
        href: "/productos",
      },
      {
        title: "Stock",
        icon: Boxes,
        href: "/stock-compras",
      },
      {
        title: "Gastos",
        icon: PiggyBank,
        href: "/gastos",
      },
      {
        title: "Proveedores",
        icon: Building2,
        href: "/proveedores",
      },
      {
        title: "Clientes",
        icon: Users2,
        href: "/clientes",
      },
      {
        title: "Precios",
        icon: DollarSign,
        href: "/precios",
      },
      {
        title: "Auditoría",
        icon: ClipboardList,
        href: "/auditoria",
      },
    ],
    classic: [
      {
        isHeader: true,
        title: "Menú Principal",
      },
      {
        title: "Dashboard",
        icon: DashBoard,
        href: "/dashboard",
      },
      {
        title: "Ventas / Presupuestos",
        icon: Receipt,
        href: "/ventas",
      },
      {
        title: "Envíos",
        icon: Truck,
        href: "/envios",
        child: [
          {
            title: "Listado de Envíos",
            href: "/envios",
            icon: Truck,
          },
          {
            title: "Zonas de Entrega",
            href: "/envios/zonas",
            icon: MapPin,
            roles: ["operaciones", "logistica", "admin"],
            featureFlag: "deliveryZonesEnabled",
          },
        ],
      },
      {
        title: "Productos",
        icon: Building,
        href: "/productos",
      },
      {
        title: "Stock",
        icon: Boxes,
        href: "/stock-compras",
      },
      {
        title: "Gastos",
        icon: PiggyBank,
        href: "/gastos",
      },
      {
        title: "Proveedores",
        icon: Building2,
        href: "/proveedores",
      },
      {
        title: "Clientes",
        icon: Users2,
        href: "/clientes",
      },
      {
        title: "Precios",
        icon: DollarSign,
        href: "/precios",
      },
      {
        title: "Auditoría",
        icon: ClipboardList,
        href: "/auditoria",
      },
    ],
  },
};
