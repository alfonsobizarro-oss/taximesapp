/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const load = require('./load.cjs');
const {parseFleetRows} = load('lib/fleet-import.ts');

// Formato real de diciembre de 2026, con fila inventada: dos columnas
// «Descripcion» (marca y modelo), requerimientos en dos columnas y
// tokens de plazas contradictorios frente a «N. pasajeros».
const decemberHeaders = ['', 'Nombre empresa', 'Flota', 'Nombre Flota', 'Nº Vehiculo',
  'Licencia', 'Matrícula', 'Codigo de la marca', 'Descripcion', 'Codigo del modelo',
  'Descripcion', 'id Turno', 'Nombre Turno', 'id Libranza', 'Nombre Libranza',
  'Teléfono', 'Cuota', 'Nombre Cuota', 'Momento alta', 'Momento baja',
  'Momento matricula', 'Correo electrónico', 'N. pasajeros', 'N. Maletas',
  'Requisitos Especiales', 'Requerimientos destacados', 'Solo conectado a taximetro',
  'GPS interno permitido', 'Software terminal'];
const decemberRow = ['', 'Empresa Ejemplo', '9001', 'Titular Ejemplo', '1', '12345',
  '0000XXX', '74', 'Volkswagen', '915', 'Caddy', '1', 'Día', '1', 'Lunes',
  '600000000', '1', 'Cuota', '', '', '', 'titular@ejemplo.invalid', '6', '3',
  'PRIORITY,ADAPTADO,8 pax,4 PASAJEROS,Monovolumen 6pax 3 maletas',
  'ADAPTADO,Monovolumen 6pax 3 maletas', '', '', ''];
const [december] = parseFleetRows(decemberHeaders, [decemberRow]);
assert.equal(december.fleet, '9001');
assert.equal(december.model, 'Volkswagen Caddy');
assert.equal(december.email, 'titular@ejemplo.invalid');
assert.equal(december.phone, '600000000');
assert.deepEqual(december.requirements,
  ['6 plazas', 'PRIORITY', 'ADAPTADO', 'Monovolumen 6pax 3 maletas']);

// Formato histórico: Modelo y Requerimientos directos, con conductor.
const [legacy] = parseFleetRows(
  ['Flota', 'Titular', 'Licencia', 'Matrícula', 'Modelo', 'Requerimientos',
    'Conductor', 'Teléfono', 'Turno'],
  [['9002', 'Titular Antigua', '54321', '1111YYY', 'Toyota Prius Plus',
    'ADAPTADO, 6 plazas', 'Conductora Ejemplo', '611111111', 'Noche']]);
assert.equal(legacy.model, 'Toyota Prius Plus');
assert.deepEqual(legacy.requirements, ['ADAPTADO', '6 plazas']);
assert.equal(legacy.drivers.length, 1);
assert.equal(legacy.drivers[0].name, 'Conductora Ejemplo');
assert.equal(legacy.drivers[0].shift, 'Noche');

// La importación guarda modelo, requerimientos, correo y teléfono en la
// ficha existente, igual en cliente y en la copia Edge.
for (const directory of ['lib', 'supabase/functions/taximes-api']) {
  const {seed} = load(directory + '/model.ts');
  const {apply} = load(directory + '/actions.ts');
  const root = {id: 'root', name: 'Root', role: 'root', status: 'active'};
  const s = seed(root);
  s.members = [{id: 'm1', fleet: '9001', name: 'Titular Ejemplo', model: '',
    requirements: [], drivers: [], status: 'active', manual: false, history: []}];
  apply(s, root, {type: 'import', members: [december], choices: {}});
  const member = s.members.find(m => m.fleet === '9001');
  assert.equal(member.model, 'Volkswagen Caddy');
  assert.equal(member.email, 'titular@ejemplo.invalid');
  assert.equal(member.phone, '600000000');
  assert.ok(member.requirements.includes('ADAPTADO'));
  assert.equal(member.requirements[0], '6 plazas');
}
console.log('PASS fleet-import: December format brand/model/requirements/seats/email, legacy format, import action parity.');
