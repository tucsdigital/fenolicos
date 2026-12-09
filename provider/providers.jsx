"use client";
import { useThemeStore } from "@/store";
import { ThemeProvider } from "next-themes";
import { cn } from "@/lib/utils";
import { ReactToaster } from "@/components/ui/toaster";
import { Toaster } from "react-hot-toast";
import { SonnToaster } from "@/components/ui/sonner";
import { usePathname } from "next/navigation";
import AuthProvider from "./auth.provider";

const Providers = ({ children }) => {
  const { theme, radius } = useThemeStore();
  const location = usePathname();

  if (location === "/") {
    return (
      <ThemeProvider
        attribute="class"
        enableSystem={false}
        defaultTheme="light"
      >
        <AuthProvider>
          <div className={cn("dash-tail-app min-h-screen text-foreground")}>
            {children}
            <ReactToaster />
          </div>
          <Toaster />
          <SonnToaster />
        </AuthProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider
      attribute="class"
      enableSystem={false}
      defaultTheme="light"
    >
      <div
        className={cn("dash-tail-app theme-" + theme, "min-h-screen text-foreground")}
        style={{
          "--radius": `${radius}rem`,
        }}
      >
        <AuthProvider>
          <div className={cn("h-full")}>
            {children}
            <ReactToaster />
          </div>
        </AuthProvider>
      </div>
      <Toaster />
      <SonnToaster />
    </ThemeProvider>
  );
};

export default Providers;
