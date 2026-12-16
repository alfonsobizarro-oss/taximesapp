"use client";
import { useEffect } from "react";

/**
 * Toque navideño temporal de Staff Taximés.
 * Solo se ve en temporada: del 1 de diciembre al 6 de enero (hora de
 * Barcelona). El script de layout pone data-season="christmas" en <html>
 * antes del primer pintado y el CSS muestra/oculta la decoración según
 * ese atributo; fuera de temporada no se ve nada y no hay que tocar código.
 */
export function isChristmasSeason(month: number, day: number): boolean {
  return month === 12 || (month === 1 && day <= 6);
}

function madridMonthDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { month: get("month"), day: get("day") };
}

export function applyChristmasSeason() {
  const { month, day } = madridMonthDay();
  if (isChristmasSeason(month, day)) document.documentElement.dataset.season = "christmas";
  else delete document.documentElement.dataset.season;
}

/** Mantiene data-season al día si la app queda abierta al cambiar de fecha. */
export default function ChristmasSeason() {
  useEffect(() => {
    applyChristmasSeason();
    const interval = setInterval(applyChristmasSeason, 60 * 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") applyChristmasSeason();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return (
    <div className="xmas-snow" aria-hidden="true">
      {FLAKES.map((flake, i) => (
        <span
          key={i}
          style={{
            left: `${flake.left}%`,
            fontSize: flake.size,
            opacity: flake.opacity,
            animationDuration: `${flake.duration}s, ${flake.sway}s`,
            animationDelay: `${flake.delay}s, ${flake.delay}s`,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

// Copos deterministas (sin Math.random: mismo resultado en servidor y cliente).
const FLAKES = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 9 + ((i * 7) % 10),
  opacity: 0.35 + ((i * 13) % 40) / 100,
  duration: 11 + ((i * 5) % 9),
  sway: 2.6 + ((i * 3) % 20) / 10,
  delay: -((i * 1.7) % 14),
}));

const BULBS = ["#ed008c", "#00cae8", "#f5b301", "#2e9e5b", "#8b22b1", "#e63b3b"];

/** Guirnalda de luces con los colores corporativos, dorado y verde. */
export function ChristmasGarland() {
  return (
    <div className="xmas-garland" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span
          key={i}
          style={{
            background: BULBS[i % BULBS.length],
            color: BULBS[i % BULBS.length],
            transform: `translateY(${Math.round(Math.sin((i / 13) * Math.PI) * 7)}px)`,
            animationDelay: `${(i % 6) * 0.28}s`,
          }}
        />
      ))}
    </div>
  );
}

/** Gorrito de Papá Noel sobre la esquina del logo. */
export function ChristmasHat() {
  return (
    <span className="xmas-hat" aria-hidden="true">
      <i />
    </span>
  );
}

export function ChristmasGreeting({
  lang = "es",
  name,
  compact = false,
}: {
  lang?: string;
  name?: string;
  compact?: boolean;
}) {
  const first = name?.trim().split(" ")[0];
  const who = first || (lang === "ca" ? "equip Taximés" : "equipo Taximés");
  return (
    <div className={"xmas-greeting" + (compact ? " compact" : "")} role="note">
      <span aria-hidden="true">🎄</span>
      <div>
        <strong>{lang === "ca" ? `Bon Nadal, ${who}!` : `¡Feliz Navidad, ${who}!`}</strong>
        <small>
          {lang === "ca"
            ? "Gràcies per moure Barcelona també aquestes festes. 🚕✨"
            : "Gracias por mover Barcelona también estas fiestas. 🚕✨"}
        </small>
      </div>
      <span aria-hidden="true">⭐</span>
    </div>
  );
}

/**
 * Saludo compacto de Inicio: en temporada navideña, el mensaje de Navidad
 * más pequeño con el nombre del usuario; fuera de temporada, un saludo
 * breve equivalente con la fecha. El CSS muestra uno u otro según
 * data-season, así los botones de menú quedan arriba todo el año.
 */
export function HomeGreeting({
  lang = "es",
  name,
  dateLabel,
}: {
  lang?: string;
  name?: string;
  dateLabel?: string;
}) {
  const first = name?.trim().split(" ")[0] || "";
  return (
    <>
      <div className="xmas-greeting compact home-greeting" role="note">
        <span aria-hidden="true">🎄</span>
        <div>
          <strong>
            {lang === "ca" ? `Bon Nadal, ${first}!` : `¡Feliz Navidad, ${first}!`}
          </strong>
          {dateLabel ? <small>{dateLabel}</small> : null}
        </div>
        <span aria-hidden="true">⭐</span>
      </div>
      <div className="home-greeting home-greeting-normal" role="note">
        <div>
          <strong>{lang === "ca" ? `Hola, ${first}` : `Hola, ${first}`}</strong>
          {dateLabel ? <small>{dateLabel}</small> : null}
        </div>
      </div>
    </>
  );
}
