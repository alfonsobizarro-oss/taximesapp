import {type Item} from './model';

export function profileLabel(user: Item, lang = 'es') {
  const labels: Record<string, [string, string]> = {
    root: ['Superadministrador', 'Superadministrador'],
    admin: ['Administrador', 'Administrador'],
    delegate: ['Asesor de Flota', 'Assessor de Flota'],
    reservation: ['Asociado', 'Associat'],
    central: ['Central', 'Central'],
    pending: ['Pendiente de asignar', 'Pendent d’assignar'],
  };
  const label=(labels[user.role] || labels.pending)[lang === 'ca' ? 1 : 0];
  return user.role==='central'&&user.centralName?label+' · '+user.centralName:label;
}
