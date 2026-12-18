// Engine Lab — engine/car definitions (helper A). Real specs; values marked "est" are estimates.
// Sources: see each def.sources. Mass = EU kerb weight WITHOUT driver; sim adds 75 kg driver.
// cylinder numbering follows the manufacturer (VAG V6: 1-3 right bank, 4-6 left; Jaguar AJ-V8: 1A-4A => 1-4, 1B-4B => 5-8).

const tyreRadius = (w, ar, rim) => +(((w * ar / 100) + rim * 25.4 / 2) / 1000 * 0.97).toFixed(3); // rolling radius ~97% of static

export const ENGINES = [
  {
    id: 'cncd',
    name: 'Audi 2.0 TFSI CNCD (EA888 Gen3)',
    nameEn: 'Audi 2.0 TFSI CNCD (EA888 Gen3)',
    code: 'CNCD', family: 'EA888', generation: 'Gen3',
    car: 'Audi A5 Sportback 8T (рестайлинг) 2.0 TFSI quattro S tronic',
    carEn: 'Audi A5 Sportback 8T facelift 2.0 TFSI quattro S tronic',
    layout: 'I4', cylinders: 4, bankAngleDeg: 0, cylBank: [0, 0, 0, 0],
    boreMm: 82.5, strokeMm: 92.8, displacementCc: 1984, compression: 9.6,
    firingOrder: [1, 3, 4, 2], valvesPerCyl: 4,
    fuelSystem: 'DI', dualInjection: true, // Gen3: FSI direct + MPI port injection
    aspiration: 'turbo', isDiesel: false,
    idleRpm: 720, dynoInertiaKg: 430, redlineRpm: 6500, limiterRpm: 6700, revLimitHard: 7600, // limiter/hard: est
    launchRpm: 3800,
    crankInertia: 0.17, // kg·m² incl. dual-mass flywheel (est)
    // 225 PS @ 4500-6250, 350 Nm @ 1500-4500 (Audi / auto-data.net)
    torqueCurve: [[600, 120], [800, 165], [1000, 215], [1250, 285], [1500, 350], [4500, 350], [5000, 316], [5500, 287], [6000, 263], [6250, 253], [6500, 232], [6800, 200]],
    stockBoostBar: 1.0, maxSafeBoostBar: 1.35, // gauge bar, est
    turbo: { name: 'IHI IS20 (EA888 Gen3)', spoolRpm: 1500, inertia: 0.32, maxBoostBar: 1.6 },
    supercharger: null,
    fuels: ['98', '105', 'E85', 'LPG', 'METH'],
    knockBaseOctane: 95.5, stockInjectorDuty: 0.55,
    ignitionMap: [[800, 8], [1500, 4], [2500, 7], [3500, 11], [4500, 14], [5500, 17], [6500, 20], [7000, 21]], // WOT deg BTDC, est
    gearbox: { name: 'S tronic 0B5 (7-ст. DSG)', nameEn: 'S tronic 0B5 7-speed DCT', type: 'DCT',
      ratios: [3.692, 2.150, 1.406, 1.025, 0.787, 0.625, 0.519], finalDrive: 4.093, shiftTimeMs: 120, maxTorqueNm: 550 }, // ratios: Audi UK press data; maxTorque est
    body: { name: 'A5 Sportback quattro', massKg: 1615, cd: 0.29, frontalAreaM2: 2.18, drive: 'AWD' },
    tyre: { size: '225/50R17', radiusM: tyreRadius(225, 50, 17), mu: 1.0 },
    limits: { maxEgtC: 1000, maxCoolantC: 120, minOilBarAtHigh: 2.0, knockDamageRate: 0.05, maxRodTorqueNm: 480, oilReliefBar: 5.0 },
    colors: { block: 0x5a5f66, head: 0xb8bcc2, manifold: 0x6b4a3a },
    realSpec: { hp: 225, nm: 350, zeroTo100: 6.5 },
    sources: ['jaksprawdzacauta.pl EA888 Gen2 vs Gen3 (SSP 606)', 'motorist.expert/audi/cncd.html', 'akotex.com/ea888-generations', 'auto-data.net A5 SB 225 quattro S tronic (1615 kg, 6.5 s)', 'press.audi.co.uk A5 SB 2.0 TFSI quattro S tronic (ratios, Cd 0.29 / 2.18 m²)'],
  },
  {
    id: 'awt',
    name: 'VW 1.8T 20V AWT',
    nameEn: 'VW 1.8T 20V AWT',
    code: 'AWT', family: 'EA113 (EA827)', generation: '1.8T 20V',
    car: 'VW Passat B5 1.8T, 5-ст. механика',
    carEn: 'VW Passat B5 1.8T 5-speed manual',
    layout: 'I4', cylinders: 4, bankAngleDeg: 0, cylBank: [0, 0, 0, 0],
    boreMm: 81.0, strokeMm: 86.4, displacementCc: 1781, compression: 9.5,
    firingOrder: [1, 3, 4, 2], valvesPerCyl: 5,
    fuelSystem: 'MPI', aspiration: 'turbo', isDiesel: false,
    idleRpm: 800, dynoInertiaKg: 330, redlineRpm: 6500, limiterRpm: 6800, revLimitHard: 7500, // est
    launchRpm: 4000,
    crankInertia: 0.15,
    // 150 PS @ 5700, 210 Nm @ 1750-4600 (a6-wiki.de, mymotorlist)
    torqueCurve: [[600, 85], [800, 110], [1250, 150], [1750, 210], [4600, 210], [5000, 203], [5700, 185], [6200, 164], [6600, 145], [7000, 122]],
    stockBoostBar: 0.75, maxSafeBoostBar: 0.95, // est
    turbo: { name: 'KKK/BorgWarner K03', spoolRpm: 1750, inertia: 0.42, maxBoostBar: 1.1 },
    supercharger: null,
    fuels: ['98', '105', 'E85', 'LPG', 'METH'],
    knockBaseOctane: 92.5, stockInjectorDuty: 0.68,
    ignitionMap: [[800, 10], [1750, 6], [2500, 9], [3500, 13], [4500, 16], [5500, 19], [6500, 22], [7000, 22]], // est
    gearbox: { name: '01W 5-ст. механика', nameEn: '01W 5-speed manual', type: 'manual',
      ratios: [3.300, 1.944, 1.308, 1.034, 0.838], finalDrive: 3.700, shiftTimeMs: 350, maxTorqueNm: 380 }, // ratios/FD/maxTorque est
    body: { name: 'Passat B5 седан', massKg: 1355, cd: 0.27, frontalAreaM2: 2.13, drive: 'FWD' }, // A est
    tyre: { size: '205/55R16', radiusM: tyreRadius(205, 55, 16), mu: 1.0 },
    limits: { maxEgtC: 950, maxCoolantC: 118, minOilBarAtHigh: 2.0, knockDamageRate: 0.06, maxRodTorqueNm: 330, oilReliefBar: 5.0 },
    colors: { block: 0x4b4f55, head: 0xa9adb3, manifold: 0x6e4b3b },
    realSpec: { hp: 150, nm: 210, zeroTo100: 9.0 },
    sources: ['a6-wiki.de Motordaten 1.8T AWT (81x86.4, 9.5:1, 1-3-4-2)', 'mymotorlist.com AWT (K03)', 'autogidas.lt Passat B5 1.8T (1355 kg)'],
  },
  {
    id: 'ake',
    name: 'Audi 2.5 TDI V6 AKE',
    nameEn: 'Audi 2.5 TDI V6 AKE',
    code: 'AKE', family: 'V6 TDI (VP44)', generation: '2.5 TDI 24V',
    car: 'Audi A6 C5 2.5 TDI quattro, 6-ст. механика',
    carEn: 'Audi A6 C5 2.5 TDI quattro 6-speed manual',
    layout: 'V6', cylinders: 6, bankAngleDeg: 90, cylBank: [0, 0, 0, 1, 1, 1], // 1-3 right, 4-6 left
    boreMm: 78.3, strokeMm: 86.4, displacementCc: 2496, compression: 18.5,
    firingOrder: [1, 4, 3, 6, 2, 5], valvesPerCyl: 4,
    fuelSystem: 'diesel', aspiration: 'turbo', isDiesel: true,
    idleRpm: 750, dynoInertiaKg: 480, redlineRpm: 4500, limiterRpm: 4800, revLimitHard: 5300, // VP44 governor, est
    launchRpm: 2300,
    crankInertia: 0.26,
    // 180 PS @ 4000, 370 Nm @ 1500-3000 (encyCARpedia, Audi UK)
    torqueCurve: [[600, 120], [750, 160], [1000, 220], [1250, 300], [1500, 370], [3000, 370], [3500, 345], [4000, 316], [4500, 265], [4800, 225]],
    stockBoostBar: 1.15, maxSafeBoostBar: 1.4, // est
    turbo: { name: 'Garrett VNT (GT2052V)', spoolRpm: 1500, inertia: 0.5, maxBoostBar: 1.6, vnt: true },
    supercharger: null,
    fuels: ['DIESEL'],
    knockBaseOctane: 0, stockInjectorDuty: 0.8,
    // Diesel: no spark. ignitionMap holds START OF INJECTION (deg BTDC); same data in injectionTimingMap.
    timingKind: 'injection',
    ignitionMap: [[750, 2], [1500, 4], [2500, 7], [3500, 11], [4500, 14]], // est
    injectionTimingMap: [[750, 2], [1500, 4], [2500, 7], [3500, 11], [4500, 14]],
    injectionPump: 'Bosch VP44',
    gearbox: { name: '01E 6-ст. механика quattro', nameEn: '01E 6-speed manual quattro', type: 'manual',
      ratios: [3.750, 2.059, 1.320, 0.933, 0.730, 0.600], finalDrive: 3.889, shiftTimeMs: 350, maxTorqueNm: 420 }, // workshop manual 01E 132 kW TDI; 3rd-6th from allroad 132 kW table; maxTorque est
    body: { name: 'A6 C5 седан quattro', massKg: 1640, cd: 0.32, frontalAreaM2: 2.19, drive: 'AWD' }, // mass est (quattro)
    tyre: { size: '205/55R16', radiusM: tyreRadius(205, 55, 16), mu: 1.0 },
    limits: { maxEgtC: 820, maxCoolantC: 118, minOilBarAtHigh: 1.8, knockDamageRate: 0.05, maxRodTorqueNm: 520, oilReliefBar: 5.0 },
    colors: { block: 0x55585c, head: 0x9ea3a8, manifold: 0x5e4436 },
    realSpec: { hp: 180, nm: 370, zeroTo100: 8.9 },
    sources: ['encycarpedia A6 2.5 TDI 180 (180 PS@4000, 370 Nm@1500)', 'press.audi.co.uk A6 2.5 TDI quattro (VP44, Cd 0.32/2.19, 0-62 8.9 s)', 'workshop-manuals.com 01E ratios'],
  },
  {
    id: 'aj34s',
    name: 'Jaguar/LR 4.2 V8 Supercharged (AJ34S)',
    nameEn: 'Jaguar/LR 4.2 V8 Supercharged (AJ34S)',
    code: 'AJ34S', family: 'Jaguar AJ-V8', generation: 'AJ34S 4.2 SC',
    car: 'Range Rover Sport 4.2 V8 Supercharged (L320), ZF 6HP26',
    carEn: 'Range Rover Sport 4.2 V8 Supercharged (L320), ZF 6HP26',
    layout: 'V8', cylinders: 8, bankAngleDeg: 90, cylBank: [0, 0, 0, 0, 1, 1, 1, 1], // 1A-4A, 1B-4B
    boreMm: 86.0, strokeMm: 90.3, displacementCc: 4196, compression: 9.1,
    firingOrder: [1, 5, 4, 2, 6, 3, 7, 8], valvesPerCyl: 4, // 1A 1B 4A 2A 2B 3A 3B 4B
    fuelSystem: 'MPI', aspiration: 'supercharger', isDiesel: false,
    idleRpm: 650, dynoInertiaKg: 360, redlineRpm: 6250, limiterRpm: 6400, revLimitHard: 7300, // est
    launchRpm: 3000,
    crankInertia: 0.30,
    // 390 PS @ 5750, 550 Nm @ 3500 (autozine.de, Land Rover)
    torqueCurve: [[500, 220], [700, 300], [1000, 360], [1500, 430], [2000, 480], [2500, 515], [3000, 540], [3500, 550], [4000, 548], [4500, 535], [5000, 515], [5500, 490], [5750, 476], [6000, 452], [6250, 422], [6500, 390]],
    stockBoostBar: 0.8, maxSafeBoostBar: 1.0, // M112 ~11-12 psi, est
    turbo: null,
    supercharger: { name: 'Eaton M112 (Roots)', type: 'roots', fullBoostRpm: 3200, maxBoostBar: 1.15 },
    fuels: ['98', '105', 'E85', 'LPG', 'METH'],
    knockBaseOctane: 94.0, stockInjectorDuty: 0.6,
    ignitionMap: [[700, 12], [1500, 10], [2500, 14], [3500, 18], [4500, 22], [5500, 25], [6500, 27]], // est
    gearbox: { name: 'ZF 6HP26 автомат', nameEn: 'ZF 6HP26 automatic', type: 'TC',
      ratios: [4.171, 2.340, 1.521, 1.143, 0.867, 0.691], finalDrive: 3.54, shiftTimeMs: 300, maxTorqueNm: 600 }, // ratios: ZF (gearboxlist); FD est
    body: { name: 'Range Rover Sport (L320)', massKg: 2572, cd: 0.42, frontalAreaM2: 3.25, drive: 'AWD' }, // Cd/A est
    tyre: { size: '275/40R20', radiusM: tyreRadius(275, 40, 20), mu: 0.95 },
    limits: { maxEgtC: 950, maxCoolantC: 120, minOilBarAtHigh: 2.0, knockDamageRate: 0.05, maxRodTorqueNm: 700, oilReliefBar: 5.0 },
    colors: { block: 0x9aa0a6, head: 0x8a9096, manifold: 0x6a4838 },
    realSpec: { hp: 390, nm: 550, zeroTo100: 7.6 },
    sources: ['mymotorlist / jaguar-club.net AJ34 (86x90.3, 9.1:1, Eaton M112)', 'autozine.de RRS 4.2 SC (390 PS@5750, 550 Nm@3500)', 'gearboxlist.com ZF 6HP26 ratios'],
  },
];

export function getEngine(id) { return ENGINES.find(e => e.id === id) || ENGINES[0]; }
