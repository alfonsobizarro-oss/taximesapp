// Normaliza marca/modelo de la ficha a una familia de vehículo.
// La imagen vive en /vehicles/<clave>.jpg (taxi de Barcelona: negro,
// puertas amarillas, logo Taximés). Si aún no existe, la UI muestra
// un sustituto elegante sin icono roto.
export const vehicleFamilies = [
  'prius-plus', 'prius', 'corolla', 'auris', 'verso', 'rav4', 'camry', 'avensis',
  'caddy', 'touran', 'sharan', 'alhambra', 'leon', 'altea', 'toledo', 'ateca', 'arona',
  'octavia', 'superb', 'rapid', 'fabia', 'karooq', 'kodiaq',
  'lodgy-jogger', 'logan', 'sandero', 'dokker',
  'c-elysee', 'berlingo', 'partner-rifter', 'combo-doblo', 'kangoo', 'trafic-vivaro',
  'scudo-talento', 'tourneo-transit-custom', 'vito-v-class',
  'peugeot-5008', 'zafira', 'astra', 'insignia',
  'ceed', 'niro', 'sportage', 'sorento', 'carens', 'ioniq', 'kona', 'tucson', 'i30',
  'tesla-model-3', 'tesla-model-y', 'leaf', 'qashqai',
  'megane', 'scenic', 'espace', 'focus', 'mondeo', 's-max-galaxy',
  'passat', 'lexus', 'byd', 'mg', 'generico',
] as const;
export type VehicleFamily = typeof vehicleFamilies[number];

const rules: [RegExp, VehicleFamily][] = [
  [/PR(I|Y|IU|UI)US\s*PLUS|PRIUX|PRYUS/, 'prius-plus'],
  [/PRIUS/, 'prius'],
  [/COROLLA/, 'corolla'], [/AURIS/, 'auris'], [/VERSO/, 'verso'],
  [/RAV\s*4/, 'rav4'], [/CAMRY/, 'camry'], [/AVENSIS/, 'avensis'],
  [/CADDY/, 'caddy'], [/TOURAN/, 'touran'], [/SHARAN/, 'sharan'],
  [/ALHAMBRA/, 'alhambra'], [/LEON/, 'leon'], [/ALTEA/, 'altea'],
  [/TOLEDO/, 'toledo'], [/ATECA/, 'ateca'], [/ARONA/, 'arona'],
  [/OCTAVIA/, 'octavia'], [/SUPERB/, 'superb'], [/RAPID/, 'rapid'],
  [/FABIA/, 'fabia'], [/KAROQ|KAROQ/, 'karooq'], [/KODIAQ/, 'kodiaq'],
  [/LODG|JOGGER/, 'lodgy-jogger'], [/LOGAN/, 'logan'],
  [/SANDERO/, 'sandero'], [/DOKKER/, 'dokker'],
  [/C[\s-]?ELYS|ELYS/, 'c-elysee'], [/BERLINGO/, 'berlingo'],
  [/PARTNER|RIFTER/, 'partner-rifter'], [/COMBO|DOBLO|DOBLÓ/, 'combo-doblo'],
  [/KANGOO/, 'kangoo'], [/TRAFIC|VIVARO/, 'trafic-vivaro'],
  [/SCUDO|TALENTO|EXPERT|JUMPY/, 'scudo-talento'],
  [/TOURNEO|TRANSIT/, 'tourneo-transit-custom'],
  [/VITO|V[\s-]?CLASS|CLASE V/, 'vito-v-class'],
  [/5008/, 'peugeot-5008'], [/ZAFIRA/, 'zafira'], [/ASTRA/, 'astra'],
  [/INSIGNIA/, 'insignia'], [/CEED|C[\s-]?EED/, 'ceed'], [/NIRO/, 'niro'],
  [/SPORTAGE/, 'sportage'], [/SORENTO/, 'sorento'], [/CARENS/, 'carens'],
  [/IONIQ/, 'ioniq'], [/KONA/, 'kona'], [/TUCSON/, 'tucson'], [/\bI30\b/, 'i30'],
  [/MODEL\s*3/, 'tesla-model-3'], [/MODEL\s*Y/, 'tesla-model-y'],
  [/LEAF/, 'leaf'], [/QASHQAI/, 'qashqai'],
  [/MEGANE|MÉGANE/, 'megane'], [/SCENIC|SCÉNIC/, 'scenic'], [/ESPACE/, 'espace'],
  [/FOCUS/, 'focus'], [/MONDEO/, 'mondeo'], [/S[\s-]?MAX|GALAXY/, 's-max-galaxy'],
  [/PASSAT/, 'passat'], [/LEXUS/, 'lexus'], [/BYD|ATTO|SEAL/, 'byd'],
  [/\bMG\b|MG\s?[45]/, 'mg'],
];

export function vehicleFamily(model?: string | null): VehicleFamily {
  const text = String(model || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  for (const [pattern, family] of rules) if (pattern.test(text)) return family;
  return 'generico';
}
export const vehicleImageSrc = (model?: string | null) => `/vehicles/${vehicleFamily(model)}.jpg`;
