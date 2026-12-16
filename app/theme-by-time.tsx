"use client";
import { useEffect } from "react";

/** Claro de 06:00 a 17:59 y oscuro de 18:00 a 05:59, hora de Barcelona. */
export function themeForMadridHour(hour: number): "light" | "dark" {
  return hour >= 6 && hour < 18 ? "light" : "dark";
}

function madridParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { hour: get("hour") % 24, minute: get("minute"), second: get("second") };
}

export function applyThemeByTime() {
  const theme = themeForMadridHour(madridParts().hour);
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  return theme;
}

function msUntilNextBoundary() {
  const { hour, minute, second } = madridParts();
  const secondsToday = hour * 3600 + minute * 60 + second;
  const boundaries = [6 * 3600, 18 * 3600, 30 * 3600]; // 06:00, 18:00 y 06:00 del día siguiente
  const next = boundaries.find((b) => b > secondsToday) ?? 30 * 3600;
  return Math.max(1000, (next - secondsToday) * 1000 + 250);
}

export default function ThemeByTime() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      applyThemeByTime();
      timer = setTimeout(schedule, msUntilNextBoundary());
    };
    schedule();
    // Red de seguridad: si el temporizador se retrasa (pestaña en segundo
    // plano, suspensión del dispositivo), se corrige al volver o cada minuto.
    const interval = setInterval(applyThemeByTime, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
