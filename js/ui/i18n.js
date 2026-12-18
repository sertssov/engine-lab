// Engine Lab — UI strings. Russian is the default language.
const DICT = {
  ru: {
    brand_sub: 'симулятор двигателей',
    engine: 'Двигатель', play: 'Пуск', pause: 'Пауза', slowmo: 'Замедление', reset: 'Сброс',
    view: 'Вид', view_cutaway: 'Разрез', view_full: 'Целиком', view_xray: 'Рентген',
    volume: 'Громкость', mute: 'Звук', lang: 'Язык', units: 'Единицы', metric: 'МЕТР', imperial: 'ИМП',
    mode_dyno: 'Стенд', mode_road: 'Дорога', mode_repair: 'Гараж', garage: 'Гараж',
    shift_auto: 'Автомат', shift_manual: 'Ручная', gear: 'Передача',
    gas: 'ГАЗ', brake: 'ТОРМОЗ',
    tach: '×1000 об/мин', speed: 'СКОРОСТЬ', mass: 'масса',
    boost: 'НАДДУВ', oil_p: 'ДАВЛ. МАСЛА', oil_t: 'Т МАСЛА', egt: 'EGT', coolant: 'Т ОЖ',
    power: 'Мощность', torque: 'Момент', fuel_flow: 'Расход', afr: 'AFR / λ', inj_duty: 'Форсунки',
    ign: 'УОЗ', inj_timing: 'Угол впрыска', knock_retard: 'Откат УОЗ', throttle: 'Дроссель', btdc: 'до ВМТ',
    firing: 'Порядок работы', graph: 'Мощность и момент', live: 'сейчас', dyno: 'замер', stock: 'сток', peak: 'пик',
    fuel: 'Топливо', options: 'Опции', tuning: 'Тюнинг', setup: 'Настройка', health: 'Состояние',
    oil_cooler: 'Масляный радиатор', launch: 'Лаунч-контроль', nls: 'Без сброса газа',
    oil_cooler_d: 'холоднее масло под нагрузкой', launch_d: 'тормоз + газ на месте', nls_d: 'переключение в пол',
    boost_target: 'Цель наддува', ign_offset: 'Смещение УОЗ', inj_offset: 'Смещение впрыска',
    na_engine: 'атмосферный — наддува нет',
    setup_engine: 'Двигатель', setup_turbo: 'Турбо', setup_sc: 'Компрессор', setup_gearbox: 'КПП', setup_body: 'Кузов', setup_wheels: 'Колёса', setup_ecu: 'ЭБУ',
    cylinders: 'Цилиндры', cyl: 'Цил.', bearings: 'Вкладыши', turbo: 'Турбина', supercharger: 'Компрессор', gearbox: 'Коробка', head_gasket: 'Прокладка ГБЦ',
    repair_all: 'Отремонтировать всё', all_ok: 'Всё целое', worn: 'износ',
    fail_engine: 'ДВИГАТЕЛЬ УНИЧТОЖЕН', fail_gearbox: 'КОРОБКА УНИЧТОЖЕНА', fail_turbo: 'ТУРБИНА УНИЧТОЖЕНА',
    repair: 'Ремонт', inspect: 'Осмотреть обломки', destroyed_banner: 'Двигатель мёртв — нужен ремонт',
    run_time: 'Время', peak_rpm: 'Пик оборотов', peak_power: 'Пик мощности', cylinder: 'Цилиндр',
    start_tap: 'Нажми, чтобы завести', start_hint: 'Звук включится после касания',
    start_keys: 'W/↑ — газ · S/↓ — тормоз · E/Q — передачи · Пробел — тормоз · P — пауза',
    bore_stroke: 'Диаметр × ход', displacement: 'Рабочий объём', compression: 'Степень сжатия', firing_order: 'Порядок работы',
    layout: 'Компоновка', valves: 'Клапанов на цилиндр', fuel_system: 'Система питания', aspiration: 'Наддув',
    idle: 'Холостой ход', redline: 'Красная зона', limiter: 'Отсечка', hard_limit: 'Механический предел', car: 'Автомобиль',
    asp_turbo: 'турбина', asp_supercharger: 'приводной компрессор', asp_na: 'атмосферный',
    fs_DI: 'непосредственный впрыск', fs_MPI: 'распределённый впрыск', fs_diesel: 'дизель (ТНВД)',
    stock_boost: 'Штатный наддув', safe_boost: 'Безопасный наддув', max_boost: 'Максимум нагнетателя', spool: 'Раскрутка с',
    ratios: 'Передаточные числа', final_drive: 'Главная пара', shift_time: 'Время переключения', max_torque: 'Предел момента КПП', vmax_gear: 'макс. на передаче',
    body_mass: 'Масса', cd: 'Коэф. сопротивления Cx', frontal: 'Площадь миделя', drive: 'Привод',
    tyre_size: 'Размер шин', radius: 'Радиус качения', grip: 'Сцепление μ',
    ign_map: 'Карта УОЗ по оборотам', inj_map: 'Карта угла впрыска по оборотам', map_base: 'база', map_eff: 'с учётом смещения', now: 'сейчас',
    apply: 'Применить', close: 'Закрыть', stock_btn: 'Сток', applied: 'Применено',
    drag_hint: 'тяни — вращать · щипок — зум', paused: 'ПАУЗА', ms: 'мс',
    u_kmh: 'км/ч', u_mph: 'миль/ч', u_bar: 'бар', u_psi: 'psi', u_c: '°C', u_f: '°F', u_nm: 'Нм', u_lbft: 'фунт·фут',
    u_kg: 'кг', u_lb: 'фунт', u_lph: 'л/ч', u_gph: 'гал/ч', u_hp: 'л.с.', u_rpm: 'об/мин', u_deg: '°', u_mm: 'мм', u_cc: 'см³', u_m: 'м', u_m2: 'м²', u_in: 'дюйм', u_ft2: 'фт²',
    running: 'Работает', stopped: 'Заглушен', cranking: 'Запуск…', paused_s: 'Пауза', dead_s: 'Сломан', rebuild: 'Ремонт', how_break: 'Как сломать', fuel_use: 'Расход', coolant_r: 'Антифриз', timing: 'УОЗ', knock_adj: 'Коррекция', inj_r: 'Форсунки', iat_r: 'Впуск',
    coach_t: 'Как сломать двигатель (это и есть игра)', coach_1: '<b>Стенд</b> → держи <b>ГАЗ</b>: мотор сам встанет в прямую передачу и сделает замер.', coach_2: 'Подними <b>TARGET</b> наддува выше безопасного (кнопка +).', coach_3: 'Добавь <b>УОЗ +6°</b> в карточке ЭБУ и залей 98-й — пойдёт детонация.', coach_4: 'Следи за KNOCK, EGT и предупреждениями сверху. Дальше — хруст и ремонт.', coach_ok: 'Понял, ломаю', coach_hint: 'Подсказка есть в «Настройка → Как сломать»',
    dyno_result: 'Результат замера', last_pull: 'Последний замер', vs_prev: 'к прошлому', vs_base: 'к стоку', baseline: 'сток-замер', no_pull: 'Включи «Стенд» и держи ГАЗ до отсечки — здесь появятся пиковые цифры и сравнение «до/после тюнинга».', pull_done: 'Замер готов',
    accel: 'Разгон', best: 'лучший', live_run: 'идёт заезд…', no_run: 'Режим «Дорога», с места в пол — таймер запустится сам.', menu: 'Настройки',
    add_gear: '+ передача', del_gear: '− передача', limiter_adj: 'Отсечка',
    u_kw: 'кВт', iat: 'Т ВПУСКА', units_graphs: 'Единицы и графики', stop: 'СТОП', start_eng: 'ПУСК', engine_off: 'Двигатель заглушен', target: 'ЦЕЛЬ', lim: 'LIM',
    loading: 'Загрузка…'
  },
  en: {
    brand_sub: 'engine simulator',
    engine: 'Engine', play: 'Play', pause: 'Pause', slowmo: 'Slow motion', reset: 'Reset',
    view: 'View', view_cutaway: 'Cutaway', view_full: 'Full', view_xray: 'X-ray',
    volume: 'Volume', mute: 'Sound', lang: 'Language', units: 'Units', metric: 'METRIC', imperial: 'IMPERIAL',
    mode_dyno: 'Dyno', mode_road: 'Road', mode_repair: 'Garage', garage: 'Garage',
    shift_auto: 'Auto', shift_manual: 'Manual', gear: 'Gear',
    gas: 'GAS', brake: 'BRAKE',
    tach: '×1000 rpm', speed: 'SPEED', mass: 'mass',
    boost: 'BOOST', oil_p: 'OIL PRESS', oil_t: 'OIL TEMP', egt: 'EGT', coolant: 'COOLANT',
    power: 'Power', torque: 'Torque', fuel_flow: 'Fuel flow', afr: 'AFR / λ', inj_duty: 'Injector duty',
    ign: 'Ignition', inj_timing: 'Injection timing', knock_retard: 'Knock retard', throttle: 'Throttle', btdc: 'BTDC',
    firing: 'Firing order', graph: 'Power & torque', live: 'live', dyno: 'dyno', stock: 'stock', peak: 'peak',
    fuel: 'Fuel', options: 'Options', tuning: 'Tuning', setup: 'Setup', health: 'Health',
    oil_cooler: 'Oil cooler', launch: 'Launch control', nls: 'No-lift shift',
    oil_cooler_d: 'cooler oil under load', launch_d: 'brake + gas at standstill', nls_d: 'flat-foot shifting',
    boost_target: 'Boost target', ign_offset: 'Ignition offset', inj_offset: 'Injection offset',
    na_engine: 'naturally aspirated — no boost',
    setup_engine: 'Engine', setup_turbo: 'Turbo', setup_sc: 'Supercharger', setup_gearbox: 'Gearbox', setup_body: 'Body', setup_wheels: 'Wheels', setup_ecu: 'ECU',
    cylinders: 'Cylinders', cyl: 'Cyl', bearings: 'Bearings', turbo: 'Turbo', supercharger: 'Supercharger', gearbox: 'Gearbox', head_gasket: 'Head gasket',
    repair_all: 'Repair everything', all_ok: 'All good', worn: 'wear',
    fail_engine: 'ENGINE DESTROYED', fail_gearbox: 'GEARBOX DESTROYED', fail_turbo: 'TURBO DESTROYED',
    repair: 'Repair', inspect: 'Inspect the wreck', destroyed_banner: 'Engine is dead — repair needed',
    run_time: 'Time', peak_rpm: 'Peak rpm', peak_power: 'Peak power', cylinder: 'Cylinder',
    start_tap: 'Tap to start the engine', start_hint: 'Sound starts after your tap',
    start_keys: 'W/↑ gas · S/↓ brake · E/Q gears · Space brake · P pause',
    bore_stroke: 'Bore × stroke', displacement: 'Displacement', compression: 'Compression ratio', firing_order: 'Firing order',
    layout: 'Layout', valves: 'Valves per cylinder', fuel_system: 'Fuel system', aspiration: 'Aspiration',
    idle: 'Idle', redline: 'Redline', limiter: 'Rev limiter', hard_limit: 'Mechanical limit', car: 'Car',
    asp_turbo: 'turbocharged', asp_supercharger: 'supercharged', asp_na: 'naturally aspirated',
    fs_DI: 'direct injection', fs_MPI: 'port injection', fs_diesel: 'diesel (injection pump)',
    stock_boost: 'Stock boost', safe_boost: 'Safe boost', max_boost: 'Charger maximum', spool: 'Spools from',
    ratios: 'Gear ratios', final_drive: 'Final drive', shift_time: 'Shift time', max_torque: 'Gearbox torque limit', vmax_gear: 'max in gear',
    body_mass: 'Mass', cd: 'Drag coefficient Cd', frontal: 'Frontal area', drive: 'Drive',
    tyre_size: 'Tyre size', radius: 'Rolling radius', grip: 'Grip μ',
    ign_map: 'Ignition timing vs RPM', inj_map: 'Injection timing vs RPM', map_base: 'base', map_eff: 'with offset', now: 'now',
    apply: 'Apply', close: 'Close', stock_btn: 'Stock', applied: 'Applied',
    drag_hint: 'drag to rotate · pinch to zoom', paused: 'PAUSED', ms: 'ms',
    u_kmh: 'km/h', u_mph: 'mph', u_bar: 'bar', u_psi: 'psi', u_c: '°C', u_f: '°F', u_nm: 'Nm', u_lbft: 'lb·ft',
    u_kg: 'kg', u_lb: 'lb', u_lph: 'L/h', u_gph: 'gal/h', u_hp: 'hp', u_rpm: 'rpm', u_deg: '°', u_mm: 'mm', u_cc: 'cc', u_m: 'm', u_m2: 'm²', u_in: 'in', u_ft2: 'ft²',
    running: 'Running', stopped: 'Stopped', cranking: 'Cranking…', paused_s: 'Paused', dead_s: 'Broken', rebuild: 'Rebuild', how_break: 'How to break it', fuel_use: 'Fuel use', coolant_r: 'Coolant', timing: 'Timing', knock_adj: 'Knock adj.', inj_r: 'Injectors', iat_r: 'Intake',
    coach_t: 'How to break the engine (that is the game)', coach_1: '<b>Dyno</b> → hold <b>GAS</b>: it picks the direct gear and records a pull.', coach_2: 'Raise the boost <b>TARGET</b> above safe (the + button).', coach_3: 'Add <b>+6° timing</b> in the ECU card on 98 fuel — hello knock.', coach_4: 'Watch KNOCK, EGT and the warnings on top. Then: crunch, repair.', coach_ok: 'Got it, let me break it', coach_hint: 'Find it again in Setup → How to break it',
    dyno_result: 'Dyno result', last_pull: 'Last pull', vs_prev: 'vs previous', vs_base: 'vs stock', baseline: 'stock pull', no_pull: 'Switch to Dyno and hold GAS to the limiter — peak numbers and before/after-tune comparison show up here.', pull_done: 'Pull complete',
    accel: 'Acceleration', best: 'best', live_run: 'run in progress…', no_run: 'Road mode, floor it from a stop — the timer starts itself.', menu: 'Setup',
    add_gear: '+ gear', del_gear: '− gear', limiter_adj: 'Limiter',
    u_kw: 'kW', iat: 'INTAKE T', units_graphs: 'Units & graphs', stop: 'STOP', start_eng: 'START', engine_off: 'Engine off', target: 'TARGET', lim: 'LIM',
    loading: 'Loading…'
  }
};
let lang = 'ru';
try { const s = localStorage.getItem('enginelab.lang'); if (s === 'en' || s === 'ru') lang = s; } catch (e) {}
const subs = [];
export function t(key) { const d = DICT[lang] || DICT.ru; return (d[key] != null ? d[key] : (DICT.ru[key] != null ? DICT.ru[key] : key)); }
export function getLang() { return lang; }
export function setLang(l) {
  if (l !== 'ru' && l !== 'en') return; lang = l;
  try { localStorage.setItem('enginelab.lang', l); } catch (e) {}
  document.documentElement.lang = l; applyI18n(document);
  subs.forEach(function (f) { try { f(l); } catch (e) { console.warn(e); } });
}
export function onLangChange(f) { subs.push(f); }
export function applyI18n(root) {
  (root || document).querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
  (root || document).querySelectorAll('[data-i18n-title]').forEach(function (el) { const v = t(el.getAttribute('data-i18n-title')); el.title = v; el.setAttribute('aria-label', v); });
}
// Pick RU/EN field from an object, e.g. pick(failure, 'title') -> titleRu / titleEn
export function pick(obj, base) {
  if (!obj) return '';
  const ru = obj[base + 'Ru'], en = obj[base + 'En'];
  return (lang === 'en' ? (en || ru) : (ru || en)) || obj[base] || '';
}
export function engineName(def) { if (!def) return ''; return (lang === 'en' ? (def.nameEn || def.name) : (def.name || def.nameEn)) || def.id || '?'; }
