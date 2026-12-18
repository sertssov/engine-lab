// Engine Lab — swappable bolt-on parts (навесное). Helper A. Plain ES module, no deps (does NOT import physics.js).
// Contract: PARTS_CONTRACT.md. Prices are indicative RUB (2026), rough conversions used: 1 € ≈ 100 ₽, 1 $ ≈ 90 ₽, 1 £ ≈ 118 ₽.
// Price anchors found online (Dec 2026): Bosch 440cc injector set 0 280 155 968 ≈ 18.7–22.4k ₽ (autotc.ru), K04 hybrid for 1.8T AWT ≈ 39–45k ₽ (Avito),
// GT/GTX2871R ≈ 27–49k ₽ (drom.ru/tunex), IMALE forged piston set EA888 Gen2/3 ≈ 29–33k ₽ (Ozon), IS38 turbine housing ≈ 21k ₽ (tehnichka-express.ru),
// Wagner EA888 Gen3 intercooler £899 (JCR Leeds), Armytrix B8 A5 downpipe $825, APR Stage 2 software $600–900 (Nashville Performance),
// 2.5 TDI Stage 1 ≈ 38–40k ₽ (startuning.de), FAS Predator no-tune pulley $899, 3" downpipe Passat B5 ≈ 134 € (inter-rally.pl). Everything else is an estimate.
//
// EFFECTS the sim understands (all are deltas relative to the STOCK part of the same slot unless marked "abs"):
//  turbo/supercharger : maxBoostBar, spoolRpm | fullBoostRpm (SC), turboInertia   -> scaled vs stock part (so UI edits of def.turbo still work)
//  scPulley           : pulleyRatio (stock 1.0; >1 = smaller pulley = more boost)
//  airflow            : ve (flat power fraction), veHigh (extra fraction at redline, grows ~rpm²), iatDropC (°C colder charge air), backpressure (bar, negative = freer)
//  fuel               : injectorCcMin, fuelFlowLph (relative to stock; capacity = min(injectors, 1.25×pump))
//  ignition           : sparkBoostLimitBar (abs, gauge bar above which the spark blows out → misfire)
//  strength           : pistonStrength, rodStrength (multipliers), gasketBoostAddBar (+bar before head gasket lifts), maxSafeEgtAddC (+°C), revAddRpm (+ mechanical rev limit)
//  driveline          : clutchTorqueNm (abs, clutch/converter capacity), flywheelInertiaMul
//  cooling/oil        : oilCoolFactor, coolingFactor (multipliers), oilBarAdd (bar)
//  ecu                : ecuBoostBar, ecuTimingAdd (deg), ecuLambdaAdd (richer < 0), ecuLimiterAdd (rpm)
//  misc               : parasiticKw (+loss / −gain), noAlternator, idleAddRpm, disables (critical part removed → engine will not run)
//  sound hints        : exhaustLoud, intakeRoar, turboWhistle, bovLoud (additive to 1.0)

export const SLOTS = [
  { id: 'turbo', nameRu: 'Турбина', nameEn: 'Turbocharger', group: 'air' },
  { id: 'supercharger', nameRu: 'Нагнетатель', nameEn: 'Supercharger', group: 'air' },
  { id: 'scPulley', nameRu: 'Шкив нагнетателя', nameEn: 'Supercharger pulley', group: 'air' },
  { id: 'intercooler', nameRu: 'Интеркулер', nameEn: 'Intercooler', group: 'air' },
  { id: 'intake', nameRu: 'Впуск / фильтр', nameEn: 'Intake / filter', group: 'air' },
  { id: 'throttle', nameRu: 'Дроссель', nameEn: 'Throttle body', group: 'air' },
  { id: 'intakeManifold', nameRu: 'Впускной коллектор', nameEn: 'Intake manifold', group: 'air' },
  { id: 'exhaustManifold', nameRu: 'Выпускной коллектор', nameEn: 'Exhaust manifold', group: 'exhaust' },
  { id: 'downpipe', nameRu: 'Даунпайп', nameEn: 'Downpipe', group: 'exhaust' },
  { id: 'exhaust', nameRu: 'Выхлоп (кат + глушитель)', nameEn: 'Exhaust (cat + muffler)', group: 'exhaust' },
  { id: 'injectors', nameRu: 'Форсунки', nameEn: 'Injectors', group: 'fuel' },
  { id: 'fuelPump', nameRu: 'Топливный насос', nameEn: 'Fuel pump', group: 'fuel' },
  { id: 'ignition', nameRu: 'Катушки / свечи', nameEn: 'Coils / spark plugs', group: 'fuel' },
  { id: 'camshafts', nameRu: 'Распредвалы', nameEn: 'Camshafts', group: 'internals' },
  { id: 'pistons', nameRu: 'Поршни', nameEn: 'Pistons', group: 'internals' },
  { id: 'rods', nameRu: 'Шатуны', nameEn: 'Connecting rods', group: 'internals' },
  { id: 'headGasket', nameRu: 'Прокладка ГБЦ / шпильки', nameEn: 'Head gasket / studs', group: 'internals' },
  { id: 'clutch', nameRu: 'Сцепление', nameEn: 'Clutch', group: 'drive' },
  { id: 'oilCooler', nameRu: 'Масляный радиатор', nameEn: 'Oil cooler', group: 'cooling' },
  { id: 'radiator', nameRu: 'Радиатор охлаждения', nameEn: 'Radiator', group: 'cooling' },
  { id: 'oilPump', nameRu: 'Масляный насос', nameEn: 'Oil pump', group: 'cooling' },
  { id: 'alternator', nameRu: 'Генератор', nameEn: 'Alternator', group: 'accessories' },
  { id: 'acCompressor', nameRu: 'Компрессор кондиционера', nameEn: 'A/C compressor', group: 'accessories' },
  { id: 'ecu', nameRu: 'Прошивка ЭБУ', nameEn: 'ECU tune', group: 'ecu' },
];
export const SLOT_BY_ID = Object.fromEntries(SLOTS.map(s => [s.id, s]));
// critical slots: removing the part ('none_<slot>') makes the engine refuse to run
export const CRITICAL = { injectors: ['Нет форсунок — двигатель не запустится', 'No injectors — the engine will not run'],
  fuelPump: ['Нет топливного насоса — двигатель не запустится', 'No fuel pump — the engine will not run'],
  ignition: ['Нет катушек и свечей — искры нет, двигатель не запустится', 'No coils/plugs — no spark, the engine will not run'],
  ecu: ['Нет ЭБУ — двигатель не запустится', 'No ECU — the engine will not run'] };

const ENGINE_SLOTS = {
  cncd: ['turbo', 'intercooler', 'intake', 'throttle', 'intakeManifold', 'downpipe', 'exhaust', 'injectors', 'fuelPump', 'ignition', 'camshafts', 'pistons', 'rods', 'headGasket', 'clutch', 'oilCooler', 'radiator', 'oilPump', 'alternator', 'acCompressor', 'ecu'],
  awt: ['turbo', 'intercooler', 'intake', 'throttle', 'intakeManifold', 'exhaustManifold', 'downpipe', 'exhaust', 'injectors', 'fuelPump', 'ignition', 'camshafts', 'pistons', 'rods', 'headGasket', 'clutch', 'oilCooler', 'radiator', 'oilPump', 'alternator', 'acCompressor', 'ecu'],
  ake: ['turbo', 'intercooler', 'intake', 'exhaustManifold', 'downpipe', 'exhaust', 'injectors', 'fuelPump', 'pistons', 'rods', 'headGasket', 'clutch', 'oilCooler', 'radiator', 'oilPump', 'alternator', 'acCompressor', 'ecu'],
  aj34s: ['supercharger', 'scPulley', 'intercooler', 'intake', 'throttle', 'intakeManifold', 'exhaustManifold', 'exhaust', 'injectors', 'fuelPump', 'ignition', 'camshafts', 'pistons', 'rods', 'headGasket', 'clutch', 'oilCooler', 'radiator', 'oilPump', 'alternator', 'acCompressor', 'ecu'],
};
export function slotsFor(engineId) { return ENGINE_SLOTS[engineId] || ENGINE_SLOTS.cncd; }

export const PARTS = [];
const ENG = ['cncd', 'awt', 'ake', 'aj34s'];
const V = (kind, size = 1, o = {}) => ({ kind, size, finish: 'cast', ...o });
function add(p) {
  PARTS.push({ stock: false, brand: '', fits: '*', effects: {}, visual: V(p.slot), noteRu: '', noteEn: '', priceRub: 0, ...p });
}

// ---------------------------------------------------------------- STOCK parts (neutral effects except where absolute references are needed)
const GEN = {
  intercooler: ['Штатный интеркулер', 'Stock intercooler', V('intercooler', 1, { finish: 'cast' })],
  intake: ['Штатный впуск (фильтр в коробе)', 'Stock airbox + paper filter', V('intake', 1, { finish: 'black' })],
  throttle: ['Штатный дроссель', 'Stock throttle body', V('throttle', 1)],
  intakeManifold: ['Штатный впускной коллектор', 'Stock intake manifold', V('intakeManifold', 1, { finish: 'black' })],
  exhaustManifold: ['Штатный выпускной коллектор (чугун)', 'Stock cast exhaust manifold', V('exhaustManifold', 1)],
  downpipe: ['Штатный даунпайп с катализатором', 'Stock downpipe with catalyst', V('downpipe', 1)],
  exhaust: ['Штатный выхлоп (кат + глушители)', 'Stock exhaust (cat + mufflers)', V('exhaust', 1)],
  injectors: ['Штатные форсунки', 'Stock injectors', V('injectors', 1)],
  fuelPump: ['Штатный топливный насос', 'Stock fuel pump', V('fuelPump', 1)],
  ignition: ['Штатные катушки и свечи', 'Stock coils and spark plugs', V('ignition', 1)],
  camshafts: ['Штатные распредвалы', 'Stock camshafts', V('camshafts', 1)],
  pistons: ['Штатные литые поршни', 'Stock cast pistons', V('pistons', 1)],
  rods: ['Штатные шатуны', 'Stock connecting rods', V('rods', 1)],
  headGasket: ['Штатная прокладка ГБЦ', 'Stock head gasket', V('headGasket', 1)],
  clutch: ['Штатное сцепление', 'Stock clutch', V('clutch', 1)],
  oilCooler: ['Штатный масляный радиатор', 'Stock oil cooler', V('oilCooler', 1)],
  radiator: ['Штатный радиатор', 'Stock radiator', V('radiator', 1)],
  oilPump: ['Штатный масляный насос', 'Stock oil pump', V('oilPump', 1)],
  alternator: ['Штатный генератор', 'Stock alternator', V('alternator', 1)],
  acCompressor: ['Штатный компрессор кондиционера', 'Stock A/C compressor', V('acCompressor', 1)],
  ecu: ['Штатная прошивка', 'Stock ECU map', V('ecu', 1)],
};
const STOCK_OVERRIDE = {
  cncd: {
    turbo: ['IHI IS20 (штатная)', 'IHI IS20 (stock)', { maxBoostBar: 1.6, spoolRpm: 1500, turboInertia: 0.32, flowCfm: 300 }, V('turbo', 1, { finish: 'cast' })],
    throttle: ['Штатный электронный дроссель', 'Stock drive-by-wire throttle', {}],
    intakeManifold: ['Штатный пластиковый впускной коллектор (FSI+MPI)', 'Stock plastic manifold (FSI+MPI)', {}],
    downpipe: ['Штатный даунпайп с катализатором (коллектор в ГБЦ)', 'Stock downpipe with cat (manifold integrated in head)', {}],
    injectors: ['Штатные форсунки FSI + MPI', 'Stock FSI + MPI injectors', { injectorCcMin: 400 }], // est. combined-flow index
    fuelPump: ['Штатный ТНВД (HDP) + НД насос', 'Stock HPFP + LPFP', { fuelFlowLph: 100 }],  // est. index
    ignition: ['Штатные катушки и свечи', 'Stock coils and plugs', { sparkBoostLimitBar: 1.7 }],
    camshafts: ['Штатные распредвалы (AVS на выпуске)', 'Stock camshafts (AVS on exhaust)', {}],
    clutch: ['Штатное двойное сцепление S tronic (0B5)', 'Stock S tronic 0B5 dual clutch', {}],
    oilCooler: ['Штатный масляный радиатор (вода-масло)', 'Stock water/oil heat exchanger', {}],
    oilPump: ['Штатный масляный насос (регулируемый)', 'Stock variable oil pump', {}],
  },
  awt: {
    turbo: ['KKK K03 (штатная)', 'KKK K03 (stock)', { maxBoostBar: 1.1, spoolRpm: 1750, turboInertia: 0.42, flowCfm: 190 }, V('turbo', 0.9, { finish: 'cast' })],
    intercooler: ['Штатный боковой интеркулер (SMIC)', 'Stock side-mount intercooler', {}],
    throttle: ['Штатный электронный дроссель', 'Stock drive-by-wire throttle', {}],
    intakeManifold: ['Штатный впускной коллектор 1.8T', 'Stock 1.8T intake manifold', {}],
    exhaustManifold: ['Штатный чугунный коллектор', 'Stock cast iron manifold', {}],
    downpipe: ['Штатный даунпайп 2.25" с катализатором', 'Stock 2.25" downpipe with cat', {}],
    injectors: ['Штатные форсунки 270 cc', 'Stock 270 cc injectors', { injectorCcMin: 270 }],
    fuelPump: ['Штатный бензонасос (~110 л/ч)', 'Stock fuel pump (~110 L/h)', { fuelFlowLph: 110 }],
    ignition: ['Штатные катушки и свечи', 'Stock coils and plugs', { sparkBoostLimitBar: 1.4 }],
    clutch: ['Штатное сцепление (двухмассовый маховик)', 'Stock clutch (dual-mass flywheel)', {}],
  },
  ake: {
    turbo: ['Garrett GT2052V VNT (штатная)', 'Garrett GT2052V VNT (stock)', { maxBoostBar: 1.6, spoolRpm: 1500, turboInertia: 0.5, flowCfm: 210 }, V('turbo', 1, { finish: 'cast', variant: 'vnt' })],
    exhaustManifold: ['Штатные чугунные коллекторы', 'Stock cast manifolds', {}],
    downpipe: ['Штатный даунпайп с катализатором', 'Stock downpipe with cat', {}],
    injectors: ['Штатные форсунки (распылители 5 отв.)', 'Stock injector nozzles', { injectorCcMin: 100 }], // est. index
    fuelPump: ['ТНВД Bosch VP44 (штатный)', 'Bosch VP44 pump (stock)', { fuelFlowLph: 100 }],
    clutch: ['Штатное сцепление (двухмассовый маховик)', 'Stock clutch (dual-mass flywheel)', {}],
  },
  aj34s: {
    supercharger: ['Eaton M112 Roots (штатный)', 'Eaton M112 Roots (stock)', { maxBoostBar: 1.15, fullBoostRpm: 3200, flowCfm: 1830 }, V('supercharger', 1, { finish: 'cast' })],
    scPulley: ['Штатный шкив нагнетателя', 'Stock supercharger pulley', { pulleyRatio: 1.0 }, V('scPulley', 1)],
    intercooler: ['Штатный водяной интеркулер (в развале)', 'Stock water-to-air charge cooler (in the vee)', {}],
    throttle: ['Штатный дроссель', 'Stock throttle body', {}],
    intakeManifold: ['Штатный впускной коллектор / корпус нагнетателя', 'Stock intake / blower housing', {}],
    exhaustManifold: ['Штатные выпускные коллекторы', 'Stock exhaust manifolds', {}],
    injectors: ['Штатные форсунки', 'Stock injectors', { injectorCcMin: 380 }], // est
    fuelPump: ['Штатный бензонасос', 'Stock fuel pump', { fuelFlowLph: 130 }],
    ignition: ['Штатные катушки и свечи', 'Stock coils and plugs', { sparkBoostLimitBar: 1.3 }],
    clutch: ['Штатный гидротрансформатор ZF 6HP26', 'Stock ZF 6HP26 torque converter', {}],
  },
};
for (const eng of ENG) for (const slot of slotsFor(eng)) {
  const o = (STOCK_OVERRIDE[eng] || {})[slot];
  const g = GEN[slot];
  const nameRu = o ? o[0] : g ? g[0] : 'Штатный';
  const nameEn = o ? o[1] : g ? g[1] : 'Stock';
  add({ id: eng + '_' + slot + '_stock', slot, nameRu, nameEn, brand: 'OEM', fits: [eng], stock: true, priceRub: 0,
    effects: o ? { ...o[2] } : {}, visual: (o && o[3]) || (g && g[2]) || V(slot) });
}
// turbo-less/SC-less note: stock turbo/SC parts carry the absolute values the sim scales against.
// (alternator / A/C stock have effects {} → no change vs. current behaviour)

// ---------------------------------------------------------------- "removed" parts
const none = (slot, nameRu, nameEn, effects, fits = '*') => add({ id: 'none_' + slot, slot, nameRu, nameEn, brand: '', fits, priceRub: 0, effects, visual: V(slot, 1, { hidden: true }), noteRu: 'Деталь снята', noteEn: 'Part removed' });
none('acCompressor', 'Кондиционер снят (A/C delete)', 'A/C compressor deleted', { parasiticKw: -0.8 });
none('alternator', 'Генератор снят (аккумулятор разряжается!)', 'Alternator removed (battery will drain!)', { parasiticKw: -1.2, noAlternator: true });
none('oilCooler', 'Без масляного радиатора', 'No oil cooler', { oilCoolFactor: 0 });
none('intercooler', 'Без интеркулера', 'No intercooler', { iatDropC: -30, ve: -0.01 }, ['cncd', 'awt', 'ake', 'aj34s']);
none('exhaust', 'Прямая труба (без катализатора и глушителей)', 'Straight pipe (no cat, no mufflers)', { backpressure: -0.2, exhaustLoud: 1.6, ve: 0.005 });
none('radiator', 'Без радиатора', 'No radiator', { coolingFactor: 0.12 });
none('injectors', 'Форсунки сняты', 'Injectors removed', { disables: true });
none('fuelPump', 'Бензонасос снят', 'Fuel pump removed', { disables: true });
none('ignition', 'Катушки и свечи сняты', 'Coils/plugs removed', { disables: true }, ['cncd', 'awt', 'aj34s']);
none('ecu', 'ЭБУ снят', 'ECU removed', { disables: true });

// ---------------------------------------------------------------- generic ('*') upgrades
add({ id: 'oilcooler_mocal', slot: 'oilCooler', nameRu: 'Масляный радиатор увеличенный (25 рядов)', nameEn: 'Large oil cooler (25-row)', brand: 'Mocal', priceRub: 14500, effects: { oilCoolFactor: 1.7 }, visual: V('oilCooler', 1.4, { finish: 'black' }), noteRu: 'Масло холоднее на длинных заездах', noteEn: 'Cooler oil on long runs' });
add({ id: 'radiator_alu', slot: 'radiator', nameRu: 'Алюминиевый радиатор 2-рядный', nameEn: 'Aluminium 2-row radiator', brand: 'Koyo', priceRub: 21000, effects: { coolingFactor: 1.4 }, visual: V('radiator', 1.3, { finish: 'polished' }), noteRu: 'Антифриз греется медленнее', noteEn: 'Coolant heats slower' });
add({ id: 'oilpump_hv', slot: 'oilPump', nameRu: 'Масляный насос повышенной производительности', nameEn: 'High-volume oil pump', brand: '', priceRub: 12000, effects: { oilBarAdd: 0.6 }, visual: V('oilPump', 1.1, { finish: 'polished' }), noteRu: '+0.6 бар давления масла (запас при жаре)', noteEn: '+0.6 bar oil pressure (margin when hot)' });
add({ id: 'throttle_ported', slot: 'throttle', nameRu: 'Расточенный и полированный дроссель', nameEn: 'Ported & polished throttle body', brand: '', priceRub: 16000, fits: ['cncd', 'awt', 'aj34s'], effects: { ve: 0.006, veHigh: 0.006 }, visual: V('throttle', 1.2, { finish: 'polished' }) });
add({ id: 'intake_cone', slot: 'intake', nameRu: 'Впуск нулевого сопротивления (конус)', nameEn: 'Open cone air filter intake', brand: 'K&N', priceRub: 9500, fits: ['awt', 'ake', 'aj34s'], effects: { ve: 0.01, veHigh: 0.008, intakeRoar: 0.8 }, visual: V('intake', 1.1, { finish: 'red' }), noteRu: 'Громче впуск, чуть больше воздуха', noteEn: 'Louder induction, slightly more air' });

// ---------------------------------------------------------------- CNCD — Audi A5 8T 2.0 TFSI (EA888 Gen3, IS20)
const C = ['cncd'];
add({ id: 'cncd_turbo_is38', slot: 'turbo', nameRu: 'IHI IS38 (из Golf R / S3)', nameEn: 'IHI IS38 (Golf R / S3 turbo)', brand: 'IHI', fits: C, priceRub: 98000, effects: { maxBoostBar: 2.2, spoolRpm: 1850, turboInertia: 0.46, flowCfm: 390, veHigh: 0.07, turboWhistle: 0.4 }, visual: V('turbo', 1.2, { finish: 'cast' }), noteRu: 'Больше потока на верхах, лаг чуть больше', noteEn: 'More top-end flow, a bit more lag' });
add({ id: 'cncd_turbo_g25', slot: 'turbo', nameRu: 'Garrett G25-660', nameEn: 'Garrett G25-660', brand: 'Garrett', fits: C, priceRub: 185000, effects: { maxBoostBar: 2.6, spoolRpm: 2300, turboInertia: 0.62, flowCfm: 520, veHigh: 0.15, turboWhistle: 0.9 }, visual: V('turbo', 1.35, { finish: 'blue_anodized' }), noteRu: 'Для 400+ л.с. — нужны кованые шатуны и поршни', noteEn: 'For 400+ hp — needs forged rods and pistons' });
add({ id: 'cncd_ic_wagner', slot: 'intercooler', nameRu: 'Интеркулер Wagner Tuning (увеличенный)', nameEn: 'Wagner Tuning performance intercooler', brand: 'Wagner Tuning', fits: C, priceRub: 106000, effects: { iatDropC: 14, ve: 0.012 }, visual: V('intercooler', 1.5, { finish: 'black' }), noteRu: 'Воздух холоднее на ~14 °C — меньше детонации', noteEn: 'Charge air ~14 °C cooler — less knock' });
add({ id: 'cncd_intake_carbon', slot: 'intake', nameRu: 'Карбоновый впуск закрытого типа', nameEn: 'Carbon sealed intake', brand: 'Eventuri (est.)', fits: C, priceRub: 78000, effects: { ve: 0.012, veHigh: 0.01, intakeRoar: 1.0, turboWhistle: 0.5 }, visual: V('intake', 1.3, { finish: 'carbon' }), noteRu: 'Слышно турбину, чуть больше воздуха', noteEn: 'Turbo is audible, slightly more air' });
add({ id: 'cncd_im_ie', slot: 'intakeManifold', nameRu: 'Впускной коллектор алюминиевый', nameEn: 'Aluminium intake manifold', brand: 'Integrated Engineering (est.)', fits: C, priceRub: 95000, effects: { ve: 0.01, veHigh: 0.015 }, visual: V('intakeManifold', 1.15, { finish: 'polished' }) });
add({ id: 'cncd_dp_hf', slot: 'downpipe', nameRu: 'Даунпайп 3" с спорт-катом (200 ячеек)', nameEn: '3" downpipe with 200-cell sport cat', brand: 'Armytrix (est.)', fits: C, priceRub: 75000, effects: { backpressure: -0.2, exhaustLoud: 0.4 }, visual: V('downpipe', 1.2, { finish: 'polished' }), noteRu: 'Турбина быстрее раскручивается, EGT ниже', noteEn: 'Turbo spools faster, lower EGT' });
add({ id: 'cncd_dp_catless', slot: 'downpipe', nameRu: 'Даунпайп 3" без катализатора', nameEn: '3" catless downpipe', brand: 'Armytrix (est.)', fits: C, priceRub: 62000, effects: { backpressure: -0.3, exhaustLoud: 1.0 }, visual: V('downpipe', 1.2, { finish: 'black' }), noteRu: 'Максимум потока, очень громко (и нелегально)', noteEn: 'Max flow, very loud (and illegal)' });
add({ id: 'cncd_exh_catback', slot: 'exhaust', nameRu: 'Кэтбэк 3" нерж. (клапанный)', nameEn: '3" stainless cat-back (valved)', brand: 'Milltek Sport (est.)', fits: C, priceRub: 88000, effects: { backpressure: -0.06, exhaustLoud: 0.6 }, visual: V('exhaust', 1.2, { finish: 'polished' }) });
add({ id: 'cncd_inj_up', slot: 'injectors', nameRu: 'Усиленные форсунки MPI+FSI (Stage 2)', nameEn: 'Uprated MPI+FSI injectors (Stage 2)', brand: 'IE (est.)', fits: C, priceRub: 54000, effects: { injectorCcMin: 560 }, visual: V('injectors', 1.1, { finish: 'black' }), noteRu: 'Нужны для >1.3 бар на 98-м', noteEn: 'Needed for >1.3 bar on 98' });
add({ id: 'cncd_hpfp_up', slot: 'fuelPump', nameRu: 'ТНВД усиленный + НД насос', nameEn: 'Uprated HPFP + LPFP', brand: 'IE (est.)', fits: C, priceRub: 68000, effects: { fuelFlowLph: 150 }, visual: V('fuelPump', 1.2, { finish: 'polished' }) });
add({ id: 'cncd_ign_r8', slot: 'ignition', nameRu: 'Катушки Audi R8 + свечи NGK холоднее', nameEn: 'Audi R8 coils + colder NGK plugs', brand: 'Audi / NGK', fits: C, priceRub: 14000, effects: { sparkBoostLimitBar: 2.4 }, visual: V('ignition', 1.1, { finish: 'red' }), noteRu: 'Не рвёт искру на высоком наддуве', noteEn: 'No spark blow-out at high boost' });
add({ id: 'cncd_pistons_forged', slot: 'pistons', nameRu: 'Кованые поршни 82.5 мм (комплект)', nameEn: 'Forged pistons 82.5 mm (set)', brand: 'IMALE', fits: C, priceRub: 33000, effects: { pistonStrength: 1.7, maxSafeEgtAddC: 45 }, visual: V('pistons', 1, { finish: 'polished' }), noteRu: 'Выдерживают детонацию и жар', noteEn: 'Survive knock and heat' });
add({ id: 'cncd_rods_forged', slot: 'rods', nameRu: 'Кованые шатуны H-beam', nameEn: 'Forged H-beam rods', brand: 'Pauter / Eagle (est.)', fits: C, priceRub: 62000, effects: { rodStrength: 1.8 }, visual: V('rods', 1, { finish: 'polished' }) });
add({ id: 'cncd_hg_studs', slot: 'headGasket', nameRu: 'Прокладка MLS + шпильки ГБЦ', nameEn: 'MLS gasket + head studs', brand: 'ARP (est.)', fits: C, priceRub: 38000, effects: { gasketBoostAddBar: 0.6 }, visual: V('headGasket', 1, { finish: 'polished' }) });
add({ id: 'cncd_clutch_dct', slot: 'clutch', nameRu: 'Усиленный пакет сцеплений S tronic (Stage 2)', nameEn: 'Uprated S tronic clutch pack (Stage 2)', brand: '', fits: C, priceRub: 145000, effects: { clutchTorqueNm: 640 }, visual: V('clutch', 1.1, { finish: 'black' }), noteRu: 'Коробка 0B5 всё равно держит ~550 Нм', noteEn: 'The 0B5 box still tops out around 550 Nm' });
add({ id: 'cncd_ecu_s1', slot: 'ecu', nameRu: 'Прошивка Stage 1', nameEn: 'ECU Stage 1', brand: 'APR / Unitronic (est.)', fits: C, priceRub: 38000, effects: { ecuBoostBar: 0.2, ecuTimingAdd: 1.0, ecuLambdaAdd: -0.01, ecuLimiterAdd: 0 }, visual: V('ecu', 1, { finish: 'black' }), noteRu: '+~30 л.с. на штатном железе', noteEn: '+~30 hp on stock hardware' });
add({ id: 'cncd_ecu_s2', slot: 'ecu', nameRu: 'Прошивка Stage 2 (под даунпайп и интеркулер)', nameEn: 'ECU Stage 2 (for downpipe + intercooler)', brand: 'APR / Unitronic (est.)', fits: C, priceRub: 69000, effects: { ecuBoostBar: 0.4, ecuTimingAdd: 1.2, ecuLambdaAdd: -0.025, ecuLimiterAdd: 200 }, visual: V('ecu', 1, { finish: 'blue_anodized' }), noteRu: 'Реально 300+ л.с. с IS38, интеркулером и даунпайпом', noteEn: 'Real-world 300+ hp with IS38, intercooler and downpipe' });
add({ id: 'cncd_ecu_s3', slot: 'ecu', nameRu: 'Прошивка Stage 3 / кастом (G25-660)', nameEn: 'ECU Stage 3 / custom (G25-660)', brand: 'Custom', fits: C, priceRub: 120000, effects: { ecuBoostBar: 0.65, ecuTimingAdd: 1.8, ecuLambdaAdd: -0.04, ecuLimiterAdd: 300 }, visual: V('ecu', 1, { finish: 'red' }), noteRu: 'Только с кованой «внутрянкой»', noteEn: 'Only with forged internals' });

// ---------------------------------------------------------------- AWT — VW Passat B5 1.8T 20V
const A = ['awt'];
add({ id: 'awt_turbo_k04', slot: 'turbo', nameRu: 'K04 (гибрид, 1.8T)', nameEn: 'K04 hybrid (1.8T)', brand: 'BorgWarner', fits: A, priceRub: 45000, effects: { maxBoostBar: 1.5, spoolRpm: 2100, turboInertia: 0.52, flowCfm: 270, ve: 0.05, veHigh: 0.2, turboWhistle: 0.4 }, visual: V('turbo', 1.1, { finish: 'cast' }), noteRu: 'Классический апгрейд: ~210–230 л.с.', noteEn: 'The classic upgrade: ~210–230 hp' });
add({ id: 'awt_turbo_gt28', slot: 'turbo', nameRu: 'Garrett GT2871R', nameEn: 'Garrett GT2871R', brand: 'Garrett', fits: A, priceRub: 48900, effects: { maxBoostBar: 2.2, spoolRpm: 2900, turboInertia: 0.66, flowCfm: 380, ve: 0.12, veHigh: 0.38, turboWhistle: 1.0 }, visual: V('turbo', 1.3, { finish: 'blue_anodized' }), noteRu: '~330 л.с. — но штатные шатуны и сцепление не жильцы', noteEn: '~330 hp — stock rods and clutch will not survive' });
add({ id: 'awt_turbo_gtx30', slot: 'turbo', nameRu: 'Garrett GTX3071R (шарикоподшипниковая)', nameEn: 'Garrett GTX3071R (ball bearing)', brand: 'Garrett', fits: A, priceRub: 96000, effects: { maxBoostBar: 2.6, spoolRpm: 3300, turboInertia: 0.8, flowCfm: 480, ve: 0.16, veHigh: 0.5, turboWhistle: 1.2 }, visual: V('turbo', 1.5, { finish: 'red' }), noteRu: '400+ л.с., лаг как у грузовика', noteEn: '400+ hp, truck-sized lag' });
add({ id: 'awt_ic_fmic', slot: 'intercooler', nameRu: 'Фронтальный интеркулер (FMIC)', nameEn: 'Front-mount intercooler', brand: 'Forge / Treadstone (est.)', fits: A, priceRub: 42000, effects: { iatDropC: 16, ve: 0.012 }, visual: V('intercooler', 1.6, { finish: 'black' }) });
add({ id: 'awt_im_alu', slot: 'intakeManifold', nameRu: 'Алюминиевый впускной коллектор (короткий)', nameEn: 'Aluminium short-runner intake manifold', brand: '', fits: A, priceRub: 34000, effects: { ve: 0.005, veHigh: 0.02 }, visual: V('intakeManifold', 1.1, { finish: 'polished' }) });
add({ id: 'awt_manifold_tube', slot: 'exhaustManifold', nameRu: 'Трубчатый нержавеющий коллектор', nameEn: 'Tubular stainless manifold', brand: '', fits: A, priceRub: 26000, effects: { backpressure: -0.1, maxSafeEgtAddC: 40, exhaustLoud: 0.2 }, visual: V('exhaustManifold', 1.1, { finish: 'polished' }) });
add({ id: 'awt_dp_3in', slot: 'downpipe', nameRu: 'Даунпайп 3" (63.5 мм) со спорт-катом', nameEn: '3" (63.5 mm) downpipe with sport cat', brand: 'RM Motors', fits: A, priceRub: 15000, effects: { backpressure: -0.2, exhaustLoud: 0.4 }, visual: V('downpipe', 1.2, { finish: 'polished' }), noteRu: 'Турбина раскручивается быстрее', noteEn: 'Turbo spools faster' });
add({ id: 'awt_exh_3in', slot: 'exhaust', nameRu: 'Кэтбэк 3" нерж.', nameEn: '3" stainless cat-back', brand: 'Remus (est.)', fits: A, priceRub: 32000, effects: { backpressure: -0.06, exhaustLoud: 0.7 }, visual: V('exhaust', 1.2, { finish: 'polished' }) });
add({ id: 'awt_inj_440', slot: 'injectors', nameRu: 'Форсунки Bosch 440 cc (0 280 155 968)', nameEn: 'Bosch 440 cc injectors (0 280 155 968)', brand: 'Bosch', fits: A, priceRub: 20000, effects: { injectorCcMin: 440 }, visual: V('injectors', 1.1, { finish: 'black' }), noteRu: 'Хватит на ~330 л.с.', noteEn: 'Good for ~330 hp' });
add({ id: 'awt_inj_630', slot: 'injectors', nameRu: 'Форсунки Deka 630 cc', nameEn: 'Deka 630 cc injectors', brand: 'Siemens Deka (est.)', fits: A, priceRub: 31000, effects: { injectorCcMin: 630 }, visual: V('injectors', 1.2, { finish: 'red' }) });
add({ id: 'awt_pump_walbro', slot: 'fuelPump', nameRu: 'Бензонасос Walbro 255 л/ч', nameEn: 'Walbro 255 L/h fuel pump', brand: 'Walbro', fits: A, priceRub: 9500, effects: { fuelFlowLph: 255 }, visual: V('fuelPump', 1.1, { finish: 'black' }) });
add({ id: 'awt_ign_r8', slot: 'ignition', nameRu: 'Катушки R8 + свечи холоднее', nameEn: 'R8 coils + colder plugs', brand: 'Audi / NGK', fits: A, priceRub: 13000, effects: { sparkBoostLimitBar: 2.2 }, visual: V('ignition', 1.1, { finish: 'red' }), noteRu: 'Штатные катушки сдаются выше ~1.4 бар', noteEn: 'Stock coils quit above ~1.4 bar' });
add({ id: 'awt_cam_264', slot: 'camshafts', nameRu: 'Распредвалы 264° (спорт)', nameEn: '264° performance camshafts', brand: 'Schrick (est.)', fits: A, priceRub: 38000, effects: { ve: -0.025, veHigh: 0.08, idleAddRpm: 120, revAddRpm: 300, exhaustLoud: 0.2 }, visual: V('camshafts', 1, { finish: 'polished' }), noteRu: 'Хуже низы, лучше верха, нервный холостой', noteEn: 'Weaker low end, stronger top, lumpy idle' });
add({ id: 'awt_pistons_forged', slot: 'pistons', nameRu: 'Кованые поршни 81 мм', nameEn: 'Forged pistons 81 mm', brand: 'CP / Wössner (est.)', fits: A, priceRub: 70000, effects: { pistonStrength: 1.8, maxSafeEgtAddC: 45 }, visual: V('pistons', 1, { finish: 'polished' }) });
add({ id: 'awt_rods_eagle', slot: 'rods', nameRu: 'Кованые шатуны H-beam 144 мм', nameEn: 'Forged H-beam rods 144 mm', brand: 'Eagle', fits: A, priceRub: 45000, effects: { rodStrength: 1.9 }, visual: V('rods', 1, { finish: 'polished' }), noteRu: 'Штатные шатуны гнутся от ~1.5 бар', noteEn: 'Stock rods bend from ~1.5 bar' });
add({ id: 'awt_hg_arp', slot: 'headGasket', nameRu: 'Прокладка MLS + шпильки ARP', nameEn: 'MLS gasket + ARP studs', brand: 'ARP', fits: A, priceRub: 24000, effects: { gasketBoostAddBar: 0.9 }, visual: V('headGasket', 1, { finish: 'polished' }) });
add({ id: 'awt_clutch_sachs', slot: 'clutch', nameRu: 'Сцепление Sachs Performance', nameEn: 'Sachs Performance clutch', brand: 'Sachs', fits: A, priceRub: 35000, effects: { clutchTorqueNm: 480 }, visual: V('clutch', 1, { finish: 'black' }), noteRu: 'Держит до ~480 Нм — коробка 01W станет слабым звеном', noteEn: 'Holds to ~480 Nm — the 01W box becomes the weak link' });
add({ id: 'awt_clutch_fw', slot: 'clutch', nameRu: 'Sachs Performance + облегчённый маховик', nameEn: 'Sachs Performance + lightweight flywheel', brand: 'Sachs', fits: A, priceRub: 62000, effects: { clutchTorqueNm: 480, flywheelInertiaMul: 0.75 }, visual: V('clutch', 1, { finish: 'red' }), noteRu: 'Мотор раскручивается быстрее', noteEn: 'Engine revs up quicker' });
add({ id: 'awt_ecu_s1', slot: 'ecu', nameRu: 'Прошивка Stage 1 (K03)', nameEn: 'ECU Stage 1 (K03)', brand: '', fits: A, priceRub: 16000, effects: { ecuBoostBar: 0.12, ecuTimingAdd: 0.6, ecuLambdaAdd: -0.01 }, visual: V('ecu', 1, { finish: 'black' }) });
add({ id: 'awt_ecu_s2', slot: 'ecu', nameRu: 'Прошивка Stage 2 (K04)', nameEn: 'ECU Stage 2 (K04)', brand: '', fits: A, priceRub: 24000, effects: { ecuBoostBar: 0.3, ecuTimingAdd: 1.0, ecuLambdaAdd: -0.02, ecuLimiterAdd: 150 }, visual: V('ecu', 1, { finish: 'blue_anodized' }) });
add({ id: 'awt_ecu_custom', slot: 'ecu', nameRu: 'Standalone / кастом-карты (большая турбина)', nameEn: 'Standalone / custom maps (big turbo)', brand: 'Custom', fits: A, priceRub: 110000, effects: { ecuBoostBar: 0.75, ecuTimingAdd: 1.5, ecuLambdaAdd: -0.04, ecuLimiterAdd: 250 }, visual: V('ecu', 1, { finish: 'red' }), noteRu: 'Для GT2871R: ~1.5 бар и больше', noteEn: 'For the GT2871R: ~1.5 bar and up' });

// ---------------------------------------------------------------- AKE — Audi A6 C5 2.5 TDI V6 (VP44)
const K = ['ake'];
add({ id: 'ake_turbo_gt2056', slot: 'turbo', nameRu: 'Garrett GT2056V (Touareg 2.5 TDI)', nameEn: 'Garrett GT2056V (Touareg 2.5 TDI)', brand: 'Garrett', fits: K, priceRub: 110000, effects: { maxBoostBar: 1.9, spoolRpm: 1650, turboInertia: 0.58, flowCfm: 270, ve: 0.05, veHigh: 0.2, turboWhistle: 0.5 }, visual: V('turbo', 1.15, { finish: 'cast', variant: 'vnt' }), noteRu: 'Больше потока без потери низов', noteEn: 'More flow without losing the low end' });
add({ id: 'ake_turbo_hybrid', slot: 'turbo', nameRu: 'Гибрид GT2256V (большая VNT)', nameEn: 'GT2256V hybrid (big VNT)', brand: 'Garrett (est.)', fits: K, priceRub: 135000, effects: { maxBoostBar: 2.15, spoolRpm: 1900, turboInertia: 0.72, flowCfm: 330, veHigh: 0.1, turboWhistle: 0.8 }, visual: V('turbo', 1.3, { finish: 'blue_anodized', variant: 'vnt' }) });
add({ id: 'ake_ic_big', slot: 'intercooler', nameRu: 'Интеркулер увеличенный', nameEn: 'Larger intercooler', brand: '', fits: K, priceRub: 36000, effects: { iatDropC: 12, ve: 0.01 }, visual: V('intercooler', 1.4, { finish: 'black' }) });
add({ id: 'ake_dp_free', slot: 'downpipe', nameRu: 'Даунпайп 2.5" (без катализатора)', nameEn: '2.5" catless downpipe', brand: '', fits: K, priceRub: 14000, effects: { backpressure: -0.2, exhaustLoud: 0.6 }, visual: V('downpipe', 1.1, { finish: 'polished' }), noteRu: 'EGT ниже, дым меньше', noteEn: 'Lower EGT, less smoke' });
add({ id: 'ake_exh_cb', slot: 'exhaust', nameRu: 'Кэтбэк 2.5" нерж.', nameEn: '2.5" stainless cat-back', brand: 'Remus (est.)', fits: K, priceRub: 42000, effects: { backpressure: -0.05, exhaustLoud: 0.5 }, visual: V('exhaust', 1.1, { finish: 'polished' }) });
add({ id: 'ake_inj_up', slot: 'injectors', nameRu: 'Форсунки / распылители усиленные', nameEn: 'Uprated injector nozzles', brand: 'Bosch (est.)', fits: K, priceRub: 28000, effects: { injectorCcMin: 135 }, visual: V('injectors', 1.1, { finish: 'black' }), noteRu: 'Больше подача — больше дыма на богатой смеси', noteEn: 'More delivery — more smoke when rich' });
add({ id: 'ake_pump_tuned', slot: 'fuelPump', nameRu: 'ТНВД VP44 усиленный (Stage 2)', nameEn: 'Uprated VP44 pump (Stage 2)', brand: '', fits: K, priceRub: 48000, effects: { fuelFlowLph: 140 }, visual: V('fuelPump', 1.1, { finish: 'polished' }), noteRu: 'Без него ECU упирается в подачу штатного ТНВД', noteEn: 'Without it the stock pump caps fuel delivery' });
add({ id: 'ake_pistons_forged', slot: 'pistons', nameRu: 'Кованые поршни 78.3 мм', nameEn: 'Forged pistons 78.3 mm', brand: 'custom (est.)', fits: K, priceRub: 185000, effects: { pistonStrength: 1.6, maxSafeEgtAddC: 50 }, visual: V('pistons', 1, { finish: 'polished' }) });
add({ id: 'ake_rods_forged', slot: 'rods', nameRu: 'Кованые шатуны H-beam', nameEn: 'Forged H-beam rods', brand: 'custom (est.)', fits: K, priceRub: 120000, effects: { rodStrength: 1.8 }, visual: V('rods', 1, { finish: 'polished' }) });
add({ id: 'ake_hg_studs', slot: 'headGasket', nameRu: 'Прокладки ГБЦ MLS + шпильки', nameEn: 'MLS head gaskets + studs', brand: 'ARP (est.)', fits: K, priceRub: 52000, effects: { gasketBoostAddBar: 0.5 }, visual: V('headGasket', 1, { finish: 'polished' }) });
add({ id: 'ake_clutch_up', slot: 'clutch', nameRu: 'Усиленное сцепление (керамика)', nameEn: 'Uprated clutch (sintered)', brand: 'Sachs Performance (est.)', fits: K, priceRub: 48000, effects: { clutchTorqueNm: 620 }, visual: V('clutch', 1, { finish: 'black' }) });
add({ id: 'ake_ecu_s1', slot: 'ecu', nameRu: 'Прошивка Stage 1 (180 → 210 л.с.)', nameEn: 'ECU Stage 1 (180 → 210 hp)', brand: '', fits: K, priceRub: 38000, effects: { ecuBoostBar: 0.12, ecuTimingAdd: 0.8, ecuLimiterAdd: 0 }, visual: V('ecu', 1, { finish: 'black' }), noteRu: 'Больше подача и наддув — заметнее дым', noteEn: 'More fuelling and boost — more smoke' });
add({ id: 'ake_ecu_s2', slot: 'ecu', nameRu: 'Прошивка Stage 2 (с GT2056V + ТНВД)', nameEn: 'ECU Stage 2 (GT2056V + pump)', brand: '', fits: K, priceRub: 55000, effects: { ecuBoostBar: 0.3, ecuTimingAdd: 1.5, ecuLimiterAdd: 100 }, visual: V('ecu', 1, { finish: 'blue_anodized' }) });

// ---------------------------------------------------------------- AJ34S — Range Rover Sport 4.2 SC (Eaton M112)
const J = ['aj34s'];
add({ id: 'aj_sc_m122', slot: 'supercharger', nameRu: 'Eaton M122 (2.2 л, Roots)', nameEn: 'Eaton M122 (2.2 L Roots)', brand: 'Eaton (est. swap)', fits: J, priceRub: 380000, effects: { maxBoostBar: 1.7, fullBoostRpm: 3500, flowCfm: 2400, veHigh: 0.04 }, visual: V('supercharger', 1.25, { finish: 'cast' }), noteRu: 'Больше потока на верхах, держит давление дольше', noteEn: 'More top-end flow, holds boost longer' });
add({ id: 'aj_pulley_s', slot: 'scPulley', nameRu: 'Шкив нагнетателя меньше (−12%)', nameEn: 'Smaller supercharger pulley (−12%)', brand: 'FAS Predator (est.)', fits: J, priceRub: 81000, effects: { pulleyRatio: 1.14 }, visual: V('scPulley', 0.9, { finish: 'blue_anodized' }), noteRu: '≈ +0.12 бар наддува', noteEn: '≈ +0.12 bar boost' });
add({ id: 'aj_pulley_xs', slot: 'scPulley', nameRu: 'Шкив нагнетателя совсем маленький (−20%)', nameEn: 'Tiny supercharger pulley (−20%)', brand: 'FAS Predator (est.)', fits: J, priceRub: 86000, effects: { pulleyRatio: 1.25 }, visual: V('scPulley', 0.8, { finish: 'red' }), noteRu: 'Свист и тонкий ремень — риск для нагнетателя', noteEn: 'Whine, thin belt — risky for the blower' });
add({ id: 'aj_ic_up', slot: 'intercooler', nameRu: 'Интеркулер увеличенный (водяной)', nameEn: 'Uprated water-to-air intercooler', brand: '', fits: J, priceRub: 120000, effects: { iatDropC: 16, ve: 0.012 }, visual: V('intercooler', 1.3, { finish: 'black' }), noteRu: 'Нагнетатель сильно греет воздух — это лечит', noteEn: 'The blower heats the air a lot — this fixes it' });
add({ id: 'aj_manifold_hdr', slot: 'exhaustManifold', nameRu: 'Выпускные коллекторы 4-в-1 (нерж.)', nameEn: '4-into-1 stainless headers', brand: '', fits: J, priceRub: 95000, effects: { backpressure: -0.12, maxSafeEgtAddC: 30, exhaustLoud: 0.5 }, visual: V('exhaustManifold', 1.2, { finish: 'polished' }) });
add({ id: 'aj_exh_cb', slot: 'exhaust', nameRu: 'Кэтбэк нерж. с клапаном', nameEn: 'Stainless valved cat-back', brand: 'Milltek Sport (est.)', fits: J, priceRub: 110000, effects: { backpressure: -0.07, exhaustLoud: 0.9 }, visual: V('exhaust', 1.3, { finish: 'polished' }) });
add({ id: 'aj_inj_up', slot: 'injectors', nameRu: 'Форсунки усиленные', nameEn: 'Uprated injectors', brand: '', fits: J, priceRub: 52000, effects: { injectorCcMin: 520 }, visual: V('injectors', 1.1, { finish: 'black' }) });
add({ id: 'aj_pump_up', slot: 'fuelPump', nameRu: 'Бензонасос усиленный (2 шт.)', nameEn: 'Uprated fuel pumps (x2)', brand: 'Bosch / Walbro (est.)', fits: J, priceRub: 24000, effects: { fuelFlowLph: 220 }, visual: V('fuelPump', 1.1, { finish: 'black' }) });
add({ id: 'aj_ign_up', slot: 'ignition', nameRu: 'Свечи иридий холодные + катушки', nameEn: 'Cold iridium plugs + coils', brand: 'NGK', fits: J, priceRub: 15000, effects: { sparkBoostLimitBar: 2.0 }, visual: V('ignition', 1.1, { finish: 'red' }) });
add({ id: 'aj_pistons_forged', slot: 'pistons', nameRu: 'Кованые поршни 86 мм', nameEn: 'Forged pistons 86 mm', brand: 'JE / CP (est.)', fits: J, priceRub: 210000, effects: { pistonStrength: 1.7, maxSafeEgtAddC: 50 }, visual: V('pistons', 1, { finish: 'polished' }) });
add({ id: 'aj_rods_forged', slot: 'rods', nameRu: 'Кованые шатуны (комплект 8 шт.)', nameEn: 'Forged rods (set of 8)', brand: 'custom (est.)', fits: J, priceRub: 190000, effects: { rodStrength: 1.8 }, visual: V('rods', 1, { finish: 'polished' }) });
add({ id: 'aj_hg_studs', slot: 'headGasket', nameRu: 'Прокладки ГБЦ MLS + шпильки ARP', nameEn: 'MLS head gaskets + ARP studs', brand: 'ARP (est.)', fits: J, priceRub: 64000, effects: { gasketBoostAddBar: 0.4 }, visual: V('headGasket', 1, { finish: 'polished' }) });
add({ id: 'aj_conv_stall', slot: 'clutch', nameRu: 'Гидротрансформатор усиленный (high-stall)', nameEn: 'Uprated high-stall torque converter', brand: '', fits: J, priceRub: 85000, effects: { clutchTorqueNm: 820 }, visual: V('clutch', 1.1, { finish: 'black' }), noteRu: 'Коробка 6HP26 всё равно ~600 Нм', noteEn: 'The 6HP26 itself still tops out around 600 Nm' });
add({ id: 'aj_ecu_s1', slot: 'ecu', nameRu: 'Прошивка Stage 1', nameEn: 'ECU Stage 1', brand: '', fits: J, priceRub: 70000, effects: { ecuBoostBar: 0.04, ecuTimingAdd: 1.0, ecuLambdaAdd: -0.015 }, visual: V('ecu', 1, { finish: 'black' }) });
add({ id: 'aj_ecu_s2', slot: 'ecu', nameRu: 'Прошивка Stage 2 (под шкив)', nameEn: 'ECU Stage 2 (for pulley)', brand: '', fits: J, priceRub: 95000, effects: { ecuBoostBar: 0.08, ecuTimingAdd: 1.5, ecuLambdaAdd: -0.03, ecuLimiterAdd: 150 }, visual: V('ecu', 1, { finish: 'blue_anodized' }) });

// ---------------------------------------------------------------- lookups
const BY_ID = new Map(PARTS.map(p => [p.id, p]));
export function getPart(id) { return BY_ID.get(id) || null; }
export function fitsEngine(p, engineId) { return p.fits === '*' || (Array.isArray(p.fits) && p.fits.includes(engineId)); }
export function stockPart(engineId, slot) { return PARTS.find(p => p.stock && p.slot === slot && fitsEngine(p, engineId)) || null; }
export function partsFor(engineId, slot) { return PARTS.filter(p => p.slot === slot && fitsEngine(p, engineId)).sort((a, b) => (b.stock - a.stock) || (/^none_/.test(a.id) - /^none_/.test(b.id)) || a.priceRub - b.priceRub); }
export function defaultParts(engineId) { const m = {}; for (const s of slotsFor(engineId)) { const p = stockPart(engineId, s); if (p) m[s] = p.id; } return m; }
export function slotInfo(engineId) { return slotsFor(engineId).map(id => SLOT_BY_ID[id]); }
export function investedRub(engineId, map) { let t = 0; for (const s of slotsFor(engineId)) { const p = getPart(map && map[s]); if (p && !p.stock) t += p.priceRub; } return t; }
// cost to repair damaged parts (replacement price × damage × 0.6 + labour); stock parts use a nominal base price
const NOMINAL = { turbo: 70000, supercharger: 180000, pistons: 90000, rods: 80000, headGasket: 30000, clutch: 60000, fuelPump: 25000, oilPump: 15000, injectors: 30000 };
export function repairCostRub(engineId, map, damageParts) {
  const out = { total: 0, bySlot: {} };
  for (const [slot, dmg] of Object.entries(damageParts || {})) {
    if (!(dmg > 0.02)) continue;
    const p = getPart(map && map[slot]); const base = p && !p.stock && p.priceRub ? p.priceRub : (NOMINAL[slot] || 20000);
    const c = Math.round((base * 0.6 * dmg + 8000 * Math.min(1, dmg * 2)) / 100) * 100;
    out.bySlot[slot] = c; out.total += c;
  }
  return out;
}

// ---------------------------------------------------------------- effect aggregation for the sim
const ADD = ['iatDropC', 've', 'veHigh', 'backpressure', 'parasiticKw', 'maxSafeEgtAddC', 'gasketBoostAddBar', 'revAddRpm', 'oilBarAdd', 'idleAddRpm', 'exhaustLoud', 'intakeRoar', 'turboWhistle', 'bovLoud'];
export function neutralFx() {
  return { turboMaxRel: 1, turboSpoolRel: 1, turboInertiaRel: 1, flowRel: 1, scMaxRel: 1, scFullRel: 1, scBoostMul: 1, iatDrop: 0, ve: 0, veHigh: 0, bp: 0, parasiticKw: 0,
    injScale: 1, pumpScale: 1, egtAdd: 0, pistonStr: 1, rodStr: 1, gasketAdd: 0, clutchCap: null, inertiaMul: 1, oilCoolRel: 1, coolRel: 1, oilBarAdd: 0,
    ecuBoost: 0, ecuTiming: 0, ecuLam: 0, ecuLimiter: 0, sparkLimit: null, revAdd: 0, idleAdd: 0, noAlt: false, fault: null,
    iatDropC: 0, backpressure: 0, maxSafeEgtAddC: 0, gasketBoostAddBar: 0, revAddRpm: 0, idleAddRpm: 0,
    exhaustLoud: 1, intakeRoar: 1, turboWhistle: 1, bovLoud: 1 };
}
const rel = (a, b) => (a != null && b != null && b !== 0) ? a / b : 1;
export function computeFx(def, map) {
  const id = def.id, fx = neutralFx(), parts = {}, fallback = [];
  fx.exhaustLoud = fx.intakeRoar = fx.turboWhistle = fx.bovLoud = 0; // accumulated as sums here, converted to 1-based multipliers below
  for (const slot of slotsFor(id)) {
    let p = getPart(map && map[slot]);
    if (!p || p.slot !== slot || !fitsEngine(p, id)) { if (map && map[slot] != null) fallback.push(slot); p = stockPart(id, slot); }
    if (!p) continue;
    parts[slot] = p.id;
    const e = p.effects || {}, s = (stockPart(id, slot) || {}).effects || {};
    for (const k of ADD) fx_add(fx, k, (e[k] || 0) - (s[k] || 0));
    if (slot === 'turbo') { fx.turboMaxRel = rel(e.maxBoostBar, s.maxBoostBar); fx.turboSpoolRel = rel(e.spoolRpm, s.spoolRpm); fx.turboInertiaRel = rel(e.turboInertia, s.turboInertia); fx.flowRel = rel(e.flowCfm, s.flowCfm); }
    if (slot === 'supercharger') { fx.scMaxRel = rel(e.maxBoostBar, s.maxBoostBar); fx.scFullRel = rel(e.fullBoostRpm, s.fullBoostRpm); }
    if (slot === 'scPulley') fx.scBoostMul = rel(e.pulleyRatio, s.pulleyRatio);
    if (slot === 'injectors') fx.injScale = rel(e.injectorCcMin, s.injectorCcMin);
    if (slot === 'fuelPump') fx.pumpScale = rel(e.fuelFlowLph, s.fuelFlowLph);
    if (slot === 'ignition' && e.sparkBoostLimitBar != null) fx.sparkLimit = e.sparkBoostLimitBar;
    if (slot === 'pistons') fx.pistonStr = rel(e.pistonStrength ?? 1, s.pistonStrength ?? 1);
    if (slot === 'rods') fx.rodStr = rel(e.rodStrength ?? 1, s.rodStrength ?? 1);
    if (slot === 'clutch') { if (e.clutchTorqueNm != null) fx.clutchCap = e.clutchTorqueNm; if (e.flywheelInertiaMul != null) fx.inertiaMul = e.flywheelInertiaMul; }
    if (e.oilCoolFactor != null) fx.oilCoolRel *= e.oilCoolFactor / (s.oilCoolFactor ?? 1);
    if (e.coolingFactor != null) fx.coolRel *= e.coolingFactor / (s.coolingFactor ?? 1);
    if (e.ecuBoostBar != null) fx.ecuBoost = e.ecuBoostBar;
    if (e.ecuTimingAdd != null) fx.ecuTiming = e.ecuTimingAdd;
    if (e.ecuLambdaAdd != null) fx.ecuLam = e.ecuLambdaAdd;
    if (e.ecuLimiterAdd != null) fx.ecuLimiter = e.ecuLimiterAdd;
    if (e.noAlternator) fx.noAlt = true;
    if (e.disables && !fx.fault) fx.fault = { slot, textRu: (CRITICAL[slot] || ['Критичная деталь снята', ''])[0], textEn: (CRITICAL[slot] || ['', 'Critical part removed'])[1] };
  }
  fx.bp = fx.backpressure; fx.egtAdd = fx.maxSafeEgtAddC; fx.gasketAdd = fx.gasketBoostAddBar; fx.revAdd = fx.revAddRpm; fx.idleAdd = fx.idleAddRpm; fx.iatDrop = fx.iatDropC;
  fx.turboSpoolRel *= Math.min(1.3, Math.max(0.7, 1 + 0.6 * fx.bp)); // freer exhaust → quicker spool
  fx.exhaustLoud = Math.max(0.3, 1 + fx.exhaustLoud); fx.intakeRoar = Math.max(0.3, 1 + fx.intakeRoar); fx.turboWhistle = Math.max(0.2, 1 + fx.turboWhistle); fx.bovLoud = Math.max(0.2, 1 + fx.bovLoud);
  return { parts, fx, fallback };
}
function fx_add(fx, k, v) { if (!v) return; if (k in fx) fx[k] += v; else fx[k] = v; }

// ---------------------------------------------------------------- UI helper: human-readable chips comparing a part with the stock part of its slot
export const EFFECT_INFO = {
  maxBoostBar: ['Лимит турбины', 'Turbo limit', ' бар', 1, 2], spoolRpm: ['Порог раскрутки', 'Spool-up', ' об/мин', -1, 0], fullBoostRpm: ['Полный наддув', 'Full boost', ' об/мин', -1, 0],
  turboInertia: ['Лаг', 'Lag', '', -1, 2], pulleyRatio: ['Наддув (шкив)', 'Boost (pulley)', '×', 1, 2], iatDropC: ['Темп. воздуха', 'Charge temp', ' °C', 1, 0], ve: ['Мощность', 'Power', '%', 1, 'pct'], veHigh: ['Мощность на верхах', 'Top-end power', '%', 1, 'pct'],
  backpressure: ['Противодавление', 'Back-pressure', ' бар', -1, 2], parasiticKw: ['Потери привода', 'Parasitic loss', ' кВт', -1, 1], injectorCcMin: ['Форсунки', 'Injector flow', ' cc', 1, 0], fuelFlowLph: ['Подача насоса', 'Pump flow', ' л/ч', 1, 0],
  sparkBoostLimitBar: ['Искра до', 'Spark holds to', ' бар', 1, 2], pistonStrength: ['Прочность поршней', 'Piston strength', '×', 1, 2], rodStrength: ['Прочность шатунов', 'Rod strength', '×', 1, 2], gasketBoostAddBar: ['Запас прокладки', 'Gasket margin', ' бар', 1, 2],
  maxSafeEgtAddC: ['Предел EGT', 'EGT limit', ' °C', 1, 0], revAddRpm: ['Предел оборотов', 'Rev limit', ' об/мин', 1, 0], clutchTorqueNm: ['Момент сцепления', 'Clutch torque', ' Нм', 1, 0], flywheelInertiaMul: ['Инерция маховика', 'Flywheel inertia', '×', -1, 2],
  oilCoolFactor: ['Охлаждение масла', 'Oil cooling', '×', 1, 2], coolingFactor: ['Охлаждение мотора', 'Engine cooling', '×', 1, 2], oilBarAdd: ['Давление масла', 'Oil pressure', ' бар', 1, 2],
  ecuBoostBar: ['Наддув (ЭБУ)', 'Boost (ECU)', ' бар', 1, 2], ecuTimingAdd: ['УОЗ (ЭБУ)', 'Timing (ECU)', '°', 1, 1], ecuLimiterAdd: ['Отсечка', 'Rev cut', ' об/мин', 1, 0], ecuLambdaAdd: ['Состав смеси (лямбда)', 'Mixture (lambda)', '', -1, 2], idleAddRpm: ['Холостой', 'Idle', ' об/мин', -1, 0],
};
export function partChips(part, engineId) {
  const st = stockPart(engineId || (Array.isArray(part.fits) ? part.fits[0] : 'cncd'), part.slot);
  const s = (st && st.effects) || {}, out = [];
  for (const [k, v] of Object.entries(part.effects || {})) {
    const info = EFFECT_INFO[k]; if (!info) continue;
    const base = s[k] ?? (k === 'pistonStrength' || k === 'rodStrength' || k === 'oilCoolFactor' || k === 'coolingFactor' || k === 'pulleyRatio' || k === 'flywheelInertiaMul' ? 1 : 0);
    const d = v - base; if (Math.abs(d) < 1e-9) continue;
    const pct = info[4] === 'pct';
    const num = pct ? (d * 100).toFixed(1).replace(/\.0$/, '') : (typeof info[4] === 'number' ? d.toFixed(info[4]) : String(d));
    const text = (d > 0 ? '+' : '') + num + (pct ? '%' : info[2]);
    const textEn = text.replace(' бар', ' bar').replace(' об/мин', ' rpm').replace(' кВт', ' kW').replace(' Нм', ' Nm').replace(' л/ч', ' L/h');
    out.push({ key: k, textRu: info[0] + ' ' + text, textEn: info[1] + ' ' + textEn, delta: d, good: Math.sign(d) * info[3] > 0 });
  }
  if (part.effects && part.effects.noAlternator) out.push({ key: 'noAlternator', textRu: 'Нет зарядки АКБ', textEn: 'No battery charging', delta: -1, good: false });
  if (part.effects && part.effects.disables) out.push({ key: 'disables', textRu: 'Двигатель не заведётся', textEn: 'Engine will not run', delta: -1, good: false });
  return out;
}
