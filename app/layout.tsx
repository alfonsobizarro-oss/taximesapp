import type { Metadata } from "next";
import ThemeByTime from "./theme-by-time";
import ChristmasSeason from "./christmas";
import "./globals.css";
export const metadata: Metadata = { title: "Staff Taximés", description: "Coordinación, comunicación e incidencias del equipo de Taximés.", manifest: "/manifest.webmanifest", applicationName: "Staff Taximés", appleWebApp: {title: "Staff Taximés"}, icons: {icon: "/favicon.svg", apple: "/icon-192.png"} };
// Tema según horario antes del primer pintado, para que no parpadee:
// claro de 06:00 a 17:59 y oscuro de 18:00 a 05:59, hora de Barcelona.
const themeScript = `(function(){try{var f=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Madrid",hour:"numeric",hourCycle:"h23",month:"numeric",day:"numeric"});var parts={};f.formatToParts(new Date()).forEach(function(p){parts[p.type]=Number(p.value)});var h=parts.hour%24;var t=h>=6&&h<18?"light":"dark";document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;if(parts.month===12||(parts.month===1&&parts.day<=6))document.documentElement.dataset.season="christmas";}catch(e){document.documentElement.dataset.theme="dark";}})();`;
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="es" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeScript}}/></head><body><ThemeByTime/><ChristmasSeason/>{children}</body></html>}
