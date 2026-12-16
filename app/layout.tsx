import type { Metadata } from "next";
import ThemeByTime from "./theme-by-time";
import "./globals.css";
export const metadata: Metadata = { title: "Staff Taximés", description: "Coordinación, comunicación e incidencias del equipo de Taximés.", manifest: "/manifest.webmanifest", applicationName: "Staff Taximés", appleWebApp: {title: "Staff Taximés"}, icons: {icon: "/favicon.svg", apple: "/icon-192.png"} };
// Tema según horario antes del primer pintado, para que no parpadee:
// claro de 06:00 a 17:59 y oscuro de 18:00 a 05:59, hora de Barcelona.
const themeScript = `(function(){try{var h=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Madrid",hour:"numeric",hourCycle:"h23"}).format(new Date()))%24;var t=h>=6&&h<18?"light":"dark";document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="es" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeScript}}/></head><body><ThemeByTime/>{children}</body></html>}
