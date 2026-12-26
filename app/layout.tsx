import type { Metadata, Viewport } from "next";
import ThemeByTime from "./theme-by-time";
import NewYearSeason from "./season";
import "./globals.css";
export const metadata: Metadata = { title: "Staff Taximés", description: "Coordinación, comunicación e incidencias del equipo de Taximés.", manifest: "/manifest.webmanifest", applicationName: "Staff Taximés", appleWebApp: { capable: true, title: "Staff Taximés", statusBarStyle: "black" }, icons: { icon: "/favicon.svg", apple: "/icon-192.png" }, other: { "mobile-web-app-capable": "yes" } };
// PWA: barra del navegador según esquema claro/oscuro del sistema. El tema de
// la app sigue siendo por horario (abajo), no por el sistema.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f4f4f7" }, { media: "(prefers-color-scheme: dark)", color: "#050507" }] };
// Tema según horario antes del primer pintado, para que no parpadee:
// claro de 06:00 a 17:59 y oscuro de 18:00 a 05:59, hora de Barcelona.
const themeScript = `(function(){try{var f=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Madrid",hour:"numeric",hourCycle:"h23",month:"numeric",day:"numeric"});var parts={};f.formatToParts(new Date()).forEach(function(p){parts[p.type]=Number(p.value)});var h=parts.hour%24;var t=h>=6&&h<18?"light":"dark";document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;if((parts.month===12&&parts.day>=26)||(parts.month===1&&parts.day<=6))document.documentElement.dataset.season="newyear";}catch(e){document.documentElement.dataset.theme="dark";}})();`;
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="es" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeScript}}/></head><body><ThemeByTime/><NewYearSeason/>{children}</body></html>}
