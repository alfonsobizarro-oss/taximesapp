"use client";
import { useEffect } from "react";

/**
 * Toque de Año Nuevo de Staff Taximés.
 * Solo se ve en temporada: del 26 de diciembre al 6 de enero (hora de
 * Barcelona). Sustituye a la antigua decoración navideña, retirada el
 * 26/12/2026 a petición de Alfonso: ya no hay gorro, nieve ni «Feliz
 * Navidad». El script de layout pone data-season="newyear" en <html>
 * antes del primer pintado y el CSS muestra/oculta la decoración según
 * ese atributo; fuera de temporada no se ve nada y no hay que tocar código.
 * El año del saludo es dinámico: en diciembre felicita el año que entra
 * (p. ej. «Feliz 2027» desde el 26/12/2026) y en enero, el año en curso.
 */
export function isNewYearSeason(month: number, day: number): boolean {
  return (month === 12 && day >= 26) || (month === 1 && day <= 6);
}

/** Año que se felicita: en diciembre, el siguiente; en enero, el actual. */
export function greetingYear(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    month: "numeric",
    year: "numeric",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("month") === 12 ? get("year") + 1 : get("year");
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

export function applyNewYearSeason() {
  const { month, day } = madridMonthDay();
  if (isNewYearSeason(month, day)) document.documentElement.dataset.season = "newyear";
  else delete document.documentElement.dataset.season;
}

/** Mantiene data-season al día si la app queda abierta al cambiar de fecha. */
export default function NewYearSeason() {
  useEffect(() => {
    applyNewYearSeason();
    const interval = setInterval(applyNewYearSeason, 60 * 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") applyNewYearSeason();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return (
    <div className="ny-sparkles" aria-hidden="true">
      {SPARKS.map((spark, i) => (
        <span
          key={i}
          style={{
            left: `${spark.left}%`,
            fontSize: spark.size,
            color: spark.color,
            opacity: spark.opacity,
            animationDuration: `${spark.duration}s, ${spark.sway}s`,
            animationDelay: `${spark.delay}s, ${spark.delay}s`,
          }}
        >
          ✦
        </span>
      ))}
    </div>
  );
}

// Destellos deterministas (sin Math.random: mismo resultado en servidor y
// cliente), en dorado y colores corporativos lila-azul.
const SPARK_COLORS = ["#f5b301", "#ffd60a", "#ed008c", "#00cae8", "#8b22b1"];
const SPARKS = Array.from({ length: 24 }, (_, i) => ({
  left: (i * 41 + 7) % 100,
  size: 8 + ((i * 7) % 9),
  color: SPARK_COLORS[i % SPARK_COLORS.length],
  opacity: 0.35 + ((i * 13) % 40) / 100,
  duration: 12 + ((i * 5) % 9),
  sway: 2.8 + ((i * 3) % 20) / 10,
  delay: -((i * 1.9) % 15),
}));

const DOTS = ["#f5b301", "#ed008c", "#00cae8", "#ffd60a", "#8b22b1"];

/** Hilera de destellos dorados y corporativos bajo el logo. */
export function NewYearGarland() {
  return (
    <div className="ny-garland" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span
          key={i}
          style={{
            background: DOTS[i % DOTS.length],
            color: DOTS[i % DOTS.length],
            transform: `translateY(${Math.round(Math.sin((i / 13) * Math.PI) * 7)}px)`,
            animationDelay: `${(i % 6) * 0.28}s`,
          }}
        />
      ))}
    </div>
  );
}

/** Insignia con el año entrante sobre la esquina del logo. */
export function NewYearBadge() {
  return (
    <span className="ny-badge" aria-hidden="true">
      {greetingYear()}
    </span>
  );
}

export function NewYearGreeting({
  lang = "es",
  name,
  compact = false,
}: {
  lang?: string;
  name?: string;
  compact?: boolean;
}) {
  const year = greetingYear();
  const first = name?.trim().split(" ")[0];
  const who = first || (lang === "ca" ? "equip Taximés" : "equipo Taximés");
  return (
    <div className={"ny-greeting" + (compact ? " compact" : "")} role="note">
      <span aria-hidden="true">🎆</span>
      <div>
        <strong>
          {lang === "ca" ? `Feliç ${year}, ${who}!` : `¡Feliz ${year}, ${who}!`}
        </strong>
        <small>
          {lang === "ca"
            ? `Gràcies per moure Barcelona. Que el ${year} ens porti molts serveis i bona feina. 🚕✨`
            : `Gracias por mover Barcelona. Que el ${year} nos traiga muchos servicios y buen trabajo. 🚕✨`}
        </small>
      </div>
      <span aria-hidden="true">🥂</span>
    </div>
  );
}

/**
 * Saludo compacto de Inicio: en temporada de Año Nuevo, el «Feliz 2027»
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
  const year = greetingYear();
  const first = name?.trim().split(" ")[0] || "";
  return (
    <>
      <div className="ny-greeting compact home-greeting" role="note">
        <span aria-hidden="true">🎆</span>
        <div>
          <strong>
            {lang === "ca" ? `Feliç ${year}, ${first}!` : `¡Feliz ${year}, ${first}!`}
          </strong>
          {dateLabel ? <small>{dateLabel}</small> : null}
        </div>
        <span aria-hidden="true">🥂</span>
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
