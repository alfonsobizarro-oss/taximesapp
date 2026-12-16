import {dateAdd, type Item} from './model';

// Apunte diario rápido de delegados: dos turnos fijos de 12 horas.
// Día 06:00–18:00 y noche 18:00–06:00 (termina al día siguiente).
export type QuickShiftKind = 'day' | 'night';

export function quickShiftRange(kind: QuickShiftKind, today: string) {
  return kind === 'day'
    ? {start: today + 'T06:00', end: today + 'T18:00'}
    : {start: today + 'T18:00', end: dateAdd(today, 1) + 'T06:00'};
}

// ¿Tiene ya algún tramo (no cancelado) que toque el día de hoy?
export function hasShiftToday(shifts: Item[], userId: string, today: string) {
  return shifts.some(s => s.userId === userId && s.status !== 'cancelled'
    && s.start < dateAdd(today, 1) + 'T00:00' && s.end > today + 'T00:00');
}

// ¿Ya está apuntado exactamente a ese turno rápido de hoy? (evita duplicados)
export function hasQuickShift(shifts: Item[], userId: string, kind: QuickShiftKind, today: string) {
  const range = quickShiftRange(kind, today);
  return shifts.some(s => s.userId === userId && s.status !== 'cancelled'
    && s.start === range.start && s.end === range.end);
}
