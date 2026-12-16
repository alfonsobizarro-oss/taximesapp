// Parser del Excel mensual de flota.
//
// Formatos soportados:
// - Histórico: Flota, Nombre Flota/Titular, Licencia, Matrícula, Modelo,
//   Requerimientos, Conductor, Teléfono, Turno.
// - Diciembre 2026 (exportación de Central): Nombre empresa, Flota,
//   Nombre Flota, Nº Vehiculo, Licencia, Matrícula, Codigo de la marca,
//   Descripcion (marca), Codigo del modelo, Descripcion (modelo), id Turno,
//   Nombre Turno, id Libranza, Nombre Libranza, Teléfono, Cuota,
//   Nombre Cuota, Momento alta/baja/matricula, Correo electrónico,
//   N. pasajeros, N. Maletas, Requisitos Especiales,
//   Requerimientos destacados, ...
//   Ojo: hay DOS columnas «Descripcion» (marca y modelo, en ese orden);
//   un mapa cabecera->columna se quedaría solo con la última.

type Row = Record<string, any>;

const normal = (x: any) => String(x ?? '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const splitRequirements = (value: string) => value
  .split(/[,;|\n]/).map(x => x.trim()).filter(Boolean);

export function parseFleetRows(headers: string[], rows: string[][]): Row[] {
  const heads = headers.map(normal);
  const first = (names: string[]) => {
    for (const name of names) {
      const col = heads.indexOf(name);
      if (col >= 0) return col;
    }
    return -1;
  };
  const all = (names: string[]) => heads
    .map((head, col) => names.includes(head) ? col : -1)
    .filter(col => col >= 0);
  // Primera «Descripcion» después de la columna de código indicada.
  const descriptionAfter = (codeNames: string[]) => {
    const code = first(codeNames);
    if (code < 0) return -1;
    const col = heads.indexOf('descripcion', code + 1);
    return col;
  };
  const descriptions = all(['descripcion']);
  const brandCol = first(['marca', 'marcavehiculo']) >= 0
    ? first(['marca', 'marcavehiculo'])
    : descriptionAfter(['codigodelamarca', 'codigomarca']) >= 0
      ? descriptionAfter(['codigodelamarca', 'codigomarca'])
      : descriptions[0] ?? -1;
  const modelDescriptionCol = descriptionAfter(['codigodelmodelo', 'codigomodelo']) >= 0
    ? descriptionAfter(['codigodelmodelo', 'codigomodelo'])
    : descriptions.find(col => col !== brandCol) ?? -1;

  const cols = {
    fleet: first(['flota', 'numeroflota']),
    license: first(['licencia', 'numerolicencia']),
    plate: first(['matricula']),
    name: first(['nombreflota', 'titular', 'asociado', 'nombre']),
    driver: first(['nombreconductor', 'conductor']),
    phone: first(['telefono', 'telefon']),
    phone2: first(['telefono2', 'telefon2']),
    email: first(['correoelectronico', 'correoelectronic', 'correo', 'email']),
    shift: first(['nombreturno', 'turno', 'torn']),
    driverNumber: first(['nconductor', 'numeroconductor']),
    passengers: first(['npasajeros', 'numeropasajeros', 'pasajeros', 'plazas', 'places']),
    model: first(['modelo', 'modelovehiculo']),
  };
  if (cols.fleet < 0 || cols.name < 0) {
    throw Error('Se necesitan las columnas Flota y Nombre Flota (o Titular).');
  }
  const requirementCols = all([
    'requerimientos', 'compatibilidades',
    'requisitosespeciales', 'requerimientosdestacados',
  ]);

  const map = new Map<string, Row>();
  rows.forEach((row, index) => {
    const get = (col: number) => col >= 0 ? String(row[col] ?? '').trim() : '';
    const fleet = get(cols.fleet);
    if (!fleet) return;
    const name = get(cols.name);
    if (!name) throw Error('Fila ' + (index + 2) + ': falta el titular');

    const brand = get(brandCol);
    const modelName = cols.model >= 0 ? get(cols.model) : get(modelDescriptionCol);
    const model = brand && modelName
      ? (normal(modelName).startsWith(normal(brand)) ? modelName : brand + ' ' + modelName)
      : brand || modelName;

    const passengers = Number.parseInt(get(cols.passengers), 10);
    const requirements: string[] = [];
    const seenRequirements = new Set<string>();
    const addRequirement = (value: string) => {
      const key = normal(value);
      if (key && !seenRequirements.has(key)) {
        seenRequirements.add(key);
        requirements.push(value);
      }
    };
    // Las plazas de «N. pasajeros» mandan y van primero: la exportación
    // trae tokens sueltos contradictorios («8 pax», «4 PASAJEROS») que
    // falsearían los filtros de monovolúmenes/plazas.
    if (Number.isFinite(passengers) && passengers > 0) {
      addRequirement(passengers + ' plazas');
    }
    for (const col of requirementCols) {
      for (const value of splitRequirements(get(col))) {
        if (Number.isFinite(passengers) && passengers > 0
          && /^\d+\s*(pax|pasajeros?|plazas|places)$/i.test(value)) continue;
        addRequirement(value);
      }
    }

    const values: Row = {
      fleet,
      license: get(cols.license),
      name,
      plate: get(cols.plate),
      model,
      email: get(cols.email),
      phone: get(cols.phone),
      requirements,
    };
    let member = map.get(fleet);
    if (member) {
      for (const key of ['name', 'license', 'plate', 'model']) {
        if (member[key] && values[key] && member[key] !== values[key]) {
          throw Error('Datos contradictorios en flota ' + fleet);
        }
        if (!member[key]) member[key] = values[key];
      }
      if (!member.email) member.email = values.email;
      if (!member.phone) member.phone = values.phone;
      for (const value of requirements) {
        if (!member.requirements.some((x: string) => normal(x) === normal(value))) {
          member.requirements.push(value);
        }
      }
    } else {
      member = {...values, drivers: []};
      map.set(fleet, member);
    }

    const driverName = get(cols.driver);
    if (driverName) {
      const driver = {
        id: fleet + '-' + (get(cols.driverNumber) || normal(driverName)),
        name: driverName,
        phone: get(cols.phone),
        phone2: get(cols.phone2),
        shift: get(cols.shift),
      };
      if (member.drivers.some((x: Row) => x.id === driver.id)) {
        throw Error('Conductor duplicado en flota ' + fleet);
      }
      member.drivers.push(driver);
    }
  });
  if (!map.size) throw Error('No se han encontrado vehículos de flota');
  return [...map.values()];
}
