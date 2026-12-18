# Engine Lab — module contract (READ FIRST, all helpers)
Original browser engine/car simulator in the spirit of Crash Garage (do NOT copy their code/assets).
Static site, no build step: plain ES modules, importmap in index.html:
  "three": "./vendor/three.module.js", "three/addons/": "./vendor/addons/"
Serve locally: `cd /workspace/car-sim && python3 -m http.server 8080`.
UI language: Russian by default with RU/EN toggle (strings in js/ui/i18n.js). Dark technical telemetry look. Mobile portrait first, responsive desktop.

## File ownership (only edit your own files; propose contract changes in your report)
- Sim/physics + engine data: js/sim/*            (helper A)
- 3D cutaway renderer:       js/render/*         (helper B)
- Audio:                     js/audio/*          (helper C)
- UI, index.html, css, main loop wiring: index.html, css/*, js/ui/*, js/main.js (helper D)

## js/sim/engines.js  — `export const ENGINES = [EngineDef...]`
EngineDef = {
  id, name, nameEn, car, layout: 'I4'|'V6'|'V8', cylinders, bankAngleDeg (0 for inline),
  boreMm, strokeMm, displacementCc, compression, firingOrder:[...1-based cyl], valvesPerCyl,
  fuelSystem: 'DI'|'MPI'|'diesel', aspiration: 'turbo'|'supercharger'|'na', isDiesel:boolean,
  idleRpm, redlineRpm, limiterRpm, revLimitHard (mechanical death rpm),
  torqueCurve: [[rpm, Nm],...] (stock, at stock boost), stockBoostBar, maxSafeBoostBar,
  turbo: {spoolRpm, inertia, maxBoostBar} | null, supercharger: {...} | null,
  fuels: ['98','105','E85','LPG','METH'] or ['DIESEL'],
  ignitionMap: [[rpm, deg BTDC],...]  (diesel: injectionTiming map instead),
  gearbox: {name, ratios:[...], finalDrive, shiftTimeMs, maxTorqueNm},
  body: {name, massKg, cd, frontalAreaM2, drive:'FWD'|'RWD'|'AWD'},
  tyre: {size:'245/40R18', radiusM, mu},
  limits: {maxEgtC, maxCoolantC, minOilBarAtHigh, knockDamageRate, ...},
  colors: {block, head, manifold} (for renderer)
}

## js/sim/physics.js — `export class Sim`
new Sim(engineDef); sim.setEngine(def); sim.reset(); sim.repair();
sim.step(dt, inputs) — fixed small dt ok (call several substeps per frame).
inputs = { throttle 0..1, brake 0..1, clutch 0..1, gearUp:bool(edge), gearDown:bool(edge),
           mode:'dyno'|'road', autoShift:bool, fuel:string, boostTarget:bar,
           oilCooler:bool, launchControl:bool, noLiftShift:bool, ignitionOffsetDeg:number }
sim.state (read-only for others), updated every step:
{ t, rpm, crankAngleDeg (0..720 continuous mod 720), throttle, gear (0=N,1..n), speedKmh,
  torqueNm, powerKw, powerHp, boostBar, afr, lambda, injectorDuty(0..1), fuelLph,
  ignitionDeg, knockRetardDeg, knock:bool, knockLevel(0..1), slip:bool, slipRatio,
  coolantC, oilC, oilBar, egtC (exhaust gas temp), egtGlow(0..1),
  firingCyl (index of cylinder currently firing, 0-based), cylPhaseDeg:[per cyl],
  damage: { cyl:[0..1 per cylinder], bearings, turbo, gearbox, headGasket },  // 0 ok → 1 dead
  dead:boolean, failure: null | { code, titleRu, titleEn, detailRu, detailEn, cyl? },
  limiter:bool, shifting:bool, blowoff:bool(edge this step), dynoCurve:[{rpm,hp,nm}] (recorded on dyno pulls),
  massKg, events:[ 'shift','blowoff','backfire','failure','limiter' ] (cleared each frame by main) }
Physics: crank inertia, torque from curve × boost × fuel/ignition/AFR modifiers, knock model (fuel octane vs boost vs timing), temps with lag, turbo spool lag, gearbox, tyre slip, aero drag + rolling resistance, road vs dyno (dyno: roller inertia, no aero). Breakage is the core fun: overrev → valve float/rod; knock sustained → ring land/piston; EGT → turbo/piston melt; oil starvation → bearings; overtorque → gearbox. Specific named failures with cylinder number.

## js/render/engine3d.js — `export function createEngineView(container)`
returns { setEngine(def), update(state, dt), resize(), setView('cutaway'|'full'|'xray'), dispose() }
Procedural three.js geometry (no external models): block, crank, rods, pistons, valves+cams, timing belt/chain, turbo/supercharger, manifold glowing with state.egtGlow, gearbox. Orbit controls (touch). Animate from state.crankAngleDeg; firing flash per cylinder; broken parts shown when damage/dead.

## js/audio/audio.js — `export function createAudio()`
returns { start() (after user gesture), update(state, dt), setVolume(0..1), setEngine(def), event(name, state), dispose() }
WebAudio procedural synthesis (no samples required): firing-frequency based engine note per layout (I4/V6/V8 character, diesel clatter), turbo spool whistle, blow-off, supercharger whine, limiter, failure crunch.

## js/main.js (UI owner) wires it: loop → sim.step substeps → view.update → audio.update → ui.update; drains state.events to audio.event.
