// TEMPORARY STUB (UI helper). Real data lives in js/sim/engines.js.
export const ENGINES = [
  {
    id: 'cncd', name: 'VAG EA888 Gen2 2.0 TFSI (CNCD)', nameEn: 'VAG EA888 Gen2 2.0 TFSI (CNCD)', car: 'Audi A5 8T Sportback',
    layout: 'I4', cylinders: 4, bankAngleDeg: 0, boreMm: 82.5, strokeMm: 92.8, displacementCc: 1984, compression: 9.6,
    firingOrder: [1, 3, 4, 2], valvesPerCyl: 4, fuelSystem: 'DI', aspiration: 'turbo', isDiesel: false,
    idleRpm: 720, redlineRpm: 6500, limiterRpm: 6700, revLimitHard: 7600,
    torqueCurve: [[800, 160], [1500, 350], [4500, 350], [5000, 330], [5500, 300], [6000, 270], [6500, 235], [7000, 200]],
    stockBoostBar: 0.8, maxSafeBoostBar: 1.3, turbo: { spoolRpm: 1600, inertia: 1, maxBoostBar: 1.6 }, supercharger: null,
    fuels: ['98', '105', 'E85', 'LPG', 'METH'],
    ignitionMap: [[800, 8], [2000, 14], [3000, 18], [4000, 20], [5000, 22], [6000, 24], [7000, 25]],
    gearbox: { name: 'S tronic 0B5 (7)', ratios: [3.69, 2.24, 1.46, 1.05, 0.81, 0.66, 0.54], finalDrive: 4.24, shiftTimeMs: 150, maxTorqueNm: 550 },
    body: { name: 'Audi A5 Sportback', massKg: 1640, cd: 0.29, frontalAreaM2: 2.2, drive: 'AWD' },
    tyre: { size: '245/40R18', radiusM: 0.324, mu: 1.0 },
    limits: { maxEgtC: 980, maxCoolantC: 118, minOilBarAtHigh: 2.0, knockDamageRate: 1 },
    colors: { block: '#8a9099', head: '#5a6068', manifold: '#7a5040' }
  },
  {
    id: 'awt', name: 'VW 1.8T 20V (AWT)', nameEn: 'VW 1.8T 20V (AWT)', car: 'VW Passat B5',
    layout: 'I4', cylinders: 4, bankAngleDeg: 0, boreMm: 81, strokeMm: 86.4, displacementCc: 1781, compression: 9.5,
    firingOrder: [1, 3, 4, 2], valvesPerCyl: 5, fuelSystem: 'MPI', aspiration: 'turbo', isDiesel: false,
    idleRpm: 800, redlineRpm: 6500, limiterRpm: 6800, revLimitHard: 7500,
    torqueCurve: [[800, 120], [1750, 210], [4600, 210], [5700, 185], [6500, 150], [7000, 125]],
    stockBoostBar: 0.7, maxSafeBoostBar: 1.2, turbo: { spoolRpm: 2000, inertia: 1, maxBoostBar: 1.4 }, supercharger: null,
    fuels: ['98', '105', 'E85', 'LPG', 'METH'],
    ignitionMap: [[800, 6], [2000, 12], [3000, 16], [4000, 19], [5000, 21], [6000, 22], [7000, 23]],
    gearbox: { name: '01W (5)', ratios: [3.36, 2.09, 1.47, 1.10, 0.87], finalDrive: 3.70, shiftTimeMs: 350, maxTorqueNm: 320 },
    body: { name: 'VW Passat B5 sedan', massKg: 1390, cd: 0.28, frontalAreaM2: 2.1, drive: 'FWD' },
    tyre: { size: '205/55R16', radiusM: 0.316, mu: 0.95 },
    limits: { maxEgtC: 960, maxCoolantC: 118, minOilBarAtHigh: 2.0, knockDamageRate: 1 },
    colors: { block: '#7a7f86', head: '#4a4f57', manifold: '#6a4a3a' }
  },
  {
    id: 'ake', name: 'Audi 2.5 TDI V6 (AKE)', nameEn: 'Audi 2.5 TDI V6 (AKE)', car: 'Audi A6 C5',
    layout: 'V6', cylinders: 6, bankAngleDeg: 90, boreMm: 78.3, strokeMm: 86.4, displacementCc: 2496, compression: 18.5,
    firingOrder: [1, 4, 3, 6, 2, 5], valvesPerCyl: 4, fuelSystem: 'diesel', aspiration: 'turbo', isDiesel: true,
    idleRpm: 800, redlineRpm: 4500, limiterRpm: 4750, revLimitHard: 5300,
    torqueCurve: [[800, 180], [1500, 370], [3000, 370], [3500, 350], [4000, 315], [4500, 270], [5000, 210]],
    stockBoostBar: 1.1, maxSafeBoostBar: 1.6, turbo: { spoolRpm: 1500, inertia: 1, maxBoostBar: 2.0 }, supercharger: null,
    fuels: ['DIESEL'],
    injectionTiming: [[800, 2], [2000, 6], [3000, 9], [4000, 12], [5000, 14]],
    gearbox: { name: 'ZF 5HP19 (5)', ratios: [3.67, 2.00, 1.41, 1.00, 0.74], finalDrive: 3.09, shiftTimeMs: 400, maxTorqueNm: 450 },
    body: { name: 'Audi A6 C5 Avant quattro', massKg: 1680, cd: 0.29, frontalAreaM2: 2.25, drive: 'AWD' },
    tyre: { size: '225/55R16', radiusM: 0.326, mu: 0.95 },
    limits: { maxEgtC: 800, maxCoolantC: 115, minOilBarAtHigh: 2.0, knockDamageRate: 0.3 },
    colors: { block: '#5d636b', head: '#4a5058', manifold: '#6a4a3a' }
  },
  {
    id: 'ajv8sc', name: 'Jaguar AJ-V8 4.2 SC', nameEn: 'Jaguar AJ-V8 4.2 SC', car: 'Range Rover Sport 4.2 SC',
    layout: 'V8', cylinders: 8, bankAngleDeg: 90, boreMm: 86, strokeMm: 90.3, displacementCc: 4196, compression: 9.1,
    firingOrder: [1, 2, 7, 3, 4, 5, 6, 8], valvesPerCyl: 4, fuelSystem: 'MPI', aspiration: 'supercharger', isDiesel: false,
    idleRpm: 650, redlineRpm: 6000, limiterRpm: 6250, revLimitHard: 7000,
    torqueCurve: [[700, 330], [1500, 450], [3500, 550], [4500, 545], [5500, 500], [6100, 450], [6500, 400]],
    stockBoostBar: 0.55, maxSafeBoostBar: 0.9, turbo: null, supercharger: { type: 'Eaton M112', maxBoostBar: 1.0 },
    fuels: ['98', '105', 'E85', 'LPG', 'METH'],
    ignitionMap: [[700, 8], [2000, 15], [3000, 19], [4000, 22], [5000, 24], [6000, 25], [6500, 25]],
    gearbox: { name: 'ZF 6HP26 (6)', ratios: [4.17, 2.34, 1.52, 1.14, 0.87, 0.69], finalDrive: 3.73, shiftTimeMs: 300, maxTorqueNm: 650 },
    body: { name: 'Range Rover Sport L320', massKg: 2570, cd: 0.38, frontalAreaM2: 3.0, drive: 'AWD' },
    tyre: { size: '255/50R20', radiusM: 0.383, mu: 0.9 },
    limits: { maxEgtC: 950, maxCoolantC: 118, minOilBarAtHigh: 2.0, knockDamageRate: 1 },
    colors: { block: '#6a7078', head: '#3a3f47', manifold: '#7a5040' }
  }
];
