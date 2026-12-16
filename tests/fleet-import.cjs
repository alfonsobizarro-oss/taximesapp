/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const load = require('./load.cjs');
const {parseFleetRows, parseFleetDate} = load('lib/fleet-import.ts');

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
  '600000000', '1', 'Cuota', '2020-06-05', '', '31/03/2021', 'titular@ejemplo.invalid', '6', '3',
  'PRIORITY,ADAPTADO,8 pax,4 PASAJEROS,Monovolumen 6pax 3 maletas',
  'ADAPTADO,Monovolumen 6pax 3 maletas', '', '', ''];
const decemberImport = parseFleetRows(decemberHeaders, [decemberRow], '2026-12-16');
const [december] = decemberImport.members;
assert.equal(decemberImport.historical, true);
assert.equal(december.fleet, '9001');
assert.equal(december.model, 'Volkswagen Caddy');
assert.equal(december.email, 'titular@ejemplo.invalid');
assert.equal(december.phone, '600000000');
assert.deepEqual(december.requirements,
  ['6 plazas', 'PRIORITY', 'ADAPTADO', 'Monovolumen 6pax 3 maletas']);
// Sin fecha de baja = de alta, con sus fechas guardadas.
assert.equal(december.joinedAt, '2020-06-05');
assert.equal(december.leftAt, '');
assert.equal(december.plateAt, '2021-03-31');
assert.equal(december.status, 'active');

// Baja pasada = de baja; baja futura = sigue de alta. Formatos de
// fecha del Excel real: dd/mm/yyyy, cadena de Date y año mal escrito.
const rowWithBaja = (fleet, baja) => decemberRow.map((value, i) =>
  i === 2 ? fleet : i === 19 ? baja : value);
const dated = parseFleetRows(decemberHeaders, [
  rowWithBaja('9003', '30/05/2021'),
  rowWithBaja('9004', '2099-01-31'),
  rowWithBaja('9005', '30/06/0220'),
  rowWithBaja('9006', 'Sun May 30 2021 00:00:00 GMT+0000 (Coordinated Universal Time)'),
], '2026-12-16').members;
assert.deepEqual(dated.map(m => [m.fleet, m.leftAt, m.status]), [
  ['9003', '2021-05-30', 'inactive'],
  ['9004', '2099-01-31', 'active'],
  ['9005', '0220-06-30', 'inactive'],
  ['9006', '2021-05-30', 'inactive'],
]);
assert.equal(parseFleetDate(''), '');
assert.equal(parseFleetDate('sin fecha'), '');

// Formato histórico: Modelo y Requerimientos directos, con conductor.
const legacyImport = parseFleetRows(
  ['Flota', 'Titular', 'Licencia', 'Matrícula', 'Modelo', 'Requerimientos',
    'Conductor', 'Teléfono', 'Turno'],
  [['9002', 'Titular Antigua', '54321', '1111YYY', 'Toyota Prius Plus',
    'ADAPTADO, 6 plazas', 'Conductora Ejemplo', '611111111', 'Noche']], '2026-12-16');
const [legacy] = legacyImport.members;
assert.equal(legacyImport.historical, false);
assert.equal(legacy.status, 'active');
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
    requirements: [], drivers: [], status: 'inactive', manual: false, history: []},
    {id: 'm2', fleet: '9999', name: 'Ausente Ejemplo', model: '',
      requirements: [], drivers: [], status: 'inactive', manual: false, history: []}];
  apply(s, root, {type: 'import', members: [december, ...dated],
    historical: true, choices: {}});
  const member = s.members.find(m => m.fleet === '9001');
  assert.equal(member.model, 'Volkswagen Caddy');
  assert.equal(member.email, 'titular@ejemplo.invalid');
  assert.equal(member.phone, '600000000');
  assert.ok(member.requirements.includes('ADAPTADO'));
  assert.equal(member.requirements[0], '6 plazas');
  // Sin baja vuelve a estar de alta aunque la ficha estuviera de baja,
  // y las fechas quedan guardadas.
  assert.equal(member.status, 'active');
  assert.equal(member.joinedAt, '2020-06-05');
  assert.equal(member.plateAt, '2021-03-31');
  // Las nuevas entran con el estado de su fecha de baja.
  assert.equal(s.members.find(m => m.fleet === '9003').status, 'inactive');
  assert.equal(s.members.find(m => m.fleet === '9003').leftAt, '2021-05-30');
  assert.equal(s.members.find(m => m.fleet === '9004').status, 'active');
  // Base histórica: el ausente sale del directorio archivado, no de baja.
  assert.equal(s.members.find(m => m.fleet === '9999').status, 'archived');
  // Listado mensual sin fechas: el ausente se marca de baja como antes
  // y el archivado sigue archivado.
  apply(s, root, {type: 'import', members: [legacy], historical: false, choices: {}});
  assert.equal(s.members.find(m => m.fleet === '9002').status, 'active');
  assert.equal(s.members.find(m => m.fleet === '9001').status, 'inactive');
  assert.equal(s.members.find(m => m.fleet === '9999').status, 'archived');
}
// Importación masiva histórica (819 fichas) repetida: el estado no
// debe crecer con copias completas en el historial de cada ficha.
// Antes cada importación añadía ~0,4 MB y el guardado chocaba con el
// límite de la Edge Function sin aplicar nada.
{
  const {seed} = load('lib/model.ts');
  const {apply} = load('lib/actions.ts');
  const root = {id: 'root', name: 'Root', role: 'root', status: 'active'};
  const s = seed(root);
  const bulk = Array.from({length: 819}, (_, i) => ({
    fleet: String(1000 + i), name: 'Titular Ejemplo ' + i,
    license: String(10000 + i), plate: '0000XXX', model: 'Toyota Prius Plus',
    requirements: ['4 plazas', 'PRIORITY', 'Recogida aeropuerto'],
    drivers: [], email: 'titular' + i + '@ejemplo.invalid',
    phone: '600000000', joinedAt: '2020-06-05',
    leftAt: i % 4 ? '2021-05-30' : '', plateAt: '2021-03-31',
  }));
  // Historial antiguo voluminoso ya guardado en producción.
  s.members = bulk.map((m, i) => ({...m, id: 'm' + i, status: 'active',
    manual: false, history: [1, 2, 3].map(() => ({at: '2026-12-16T12:00:00.000Z',
      author: 'Root', previous: {...m, restrictions: []}}))}));
  const before = JSON.stringify(s).length;
  const started = Date.now();
  for (let round = 0; round < 3; round++) {
    apply(s, root, {type: 'import', members: bulk, historical: true, choices: {}});
  }
  const elapsed = Date.now() - started;
  const after = JSON.stringify(s).length;
  assert.equal(s.members.filter(m => m.status === 'active').length, 205);
  assert.equal(s.members.filter(m => m.status === 'inactive').length, 614);
  assert.ok(s.members.every(m => m.history.length <= 10), 'historial acotado');
  assert.ok(after < before, 'la poda compacta el historial antiguo');
  assert.ok(after < 900000, 'estado muy por debajo del límite de 1,8 MB: ' + after);
  assert.ok(elapsed < 5000, 'tres importaciones de 819 rápidas: ' + elapsed + ' ms');
  // Cambio sustantivo sí deja una foto mínima en el historial.
  const changed = bulk.map((m, i) => i === 0 ? {...m, model: 'Volkswagen Caddy'} : m);
  apply(s, root, {type: 'import', members: changed, historical: true, choices: {}});
  const first = s.members.find(m => m.fleet === '1000');
  assert.equal(first.model, 'Volkswagen Caddy');
  assert.equal(first.history[first.history.length - 1].previous.model, 'Toyota Prius Plus');
}
console.log('PASS fleet-import: December format, alta/baja dates and status, legacy format, import action parity, bulk import size/time.');
