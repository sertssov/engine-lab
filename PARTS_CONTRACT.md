# Swappable parts (навесное) — contract addendum
Nikita wants every ancillary/bolt-on part modelled as a separate swappable part he can change in a Garage.

## js/sim/parts.js (sim helper owns)
export const SLOTS = [ {id, nameRu, nameEn} ... ] in this order:
  turbo (or supercharger/sc_pulley for SC engines), intercooler, intake (airbox/filter), throttle, intakeManifold,
  exhaustManifold (or downpipe for CNCD integrated manifold), exhaust (catback/cat), injectors, fuelPump (HPFP/LPFP or VP44 for diesel),
  ignition (coils/plugs; diesel: glow plugs n/a → skip), camshafts, pistons (internals: cast/forged), rods, headGasket,
  clutch, oilCooler, radiator, oilPump, alternator, acCompressor (remove = less parasitic loss), ecu (stock / stage1 / stage2 / custom maps)
export const PARTS = [ {id, slot, nameRu, nameEn, brand?, fits:['cncd','awt','ake','aj34s'] or '*', priceRub, stock:boolean,
   effects:{ ...numeric modifiers the sim understands, e.g. maxBoostBar, spoolRpm, turboInertia, flowCfm, iatDropC, injectorCcMin, maxSafeEgtC,
             pistonStrength, rodStrength, clutchTorqueNm, parasiticKw, backpressure, coolingFactor, oilBarAdd, ecuBoostBar, ecuTimingAdd, ... },
   visual:{ kind:'turbo'|'intercooler'|..., size:0.8..1.6, color?, finish?:'cast'|'polished'|'black'|'carbon'|'blue_anodized'|'red' , variant? } } ...]
  Use REAL parts where possible (e.g. CNCD: stock IS20 → IS38 upgrade, Wagner/Forge intercooler, APR/Unitronic stage1/2 ECU, forged pistons/rods; AWT: K03 → K04 → GT2871R big turbo, 380cc injectors, 3" downpipe; AKE: stock Garrett GT2052V/VNT → bigger VNT, uprated VP44 / injectors; AJ34S: M112 stock pulley → smaller pulley, M122 swap, uprated intercooler, forged internals).
  Each engine has a stock part in every applicable slot (stock:true). Removing a part (e.g. A/C compressor, cat) is a part with id 'none_<slot>'.
export function defaultParts(engineId) → { slotId: partId }
sim.setParts(map) — applies effects live; sim.state.parts = current map. Wrong/missing critical parts → sensible failure (no injectors → won't run, etc. — keep it simple).
Damage per part where it makes sense: state.damage.parts = { slotId: 0..1 } (turbo, clutch, headGasket, pistons, rods already exist — map them).

## Renderer (render helper owns): view.setParts(map, PARTS)
Each slot is its own Object3D group named 'part:<slot>' built from the part's visual spec, so swapping rebuilds only that group. 
Picking: view.onPartPick(cb) — tap/click on a part in 3D → cb(slotId). Highlight hovered/selected part (outline or emissive rim). view.highlightPart(slotId|null).
Removed part ('none_*') → group hidden. Damaged part → visual damage (cracked/smoking/red).

## UI (UI helper owns): Garage
"Гараж" button + bottom-mode "Ремонт" screen becomes Garage: list of slots with installed part, price, health bar; tap slot (or tap the part in 3D) → sheet with alternatives (name, brand, price, key effects as +hp/-lag chips), Install / Remove / Stock. Running total "Вложено в тюнинг: N ₽". Repair costs shown per damaged part. After install, short dyno suggestion.

## REAL API (landed, from sim helper)
state.parts {slot:partId}; state.damage.parts {slot:0..1}; state.partsFault {slot,textRu,textEn}|null; state.batteryV; state.boostTargetEff; state.audio {exhaustLoud,intakeRoar,turboWhistle,bovLoud}; warning ids battery_low, parts_fault, dmg_clutch; failure clutch_burnt.
parts.js: SLOTS {id,group: air|exhaust|fuel|internals|drive|cooling|accessories|ecu}; PARTS {id,slot,nameRu/En,brand,fits,priceRub,effects,visual{kind,size,finish},noteRu/En,stock};
helpers slotsFor(engineId), partsFor(engineId,slot), defaultParts(engineId), getPart(id), stockPart(engineId,slot), partChips(part,engineId)->[{textRu,textEn,good}], investedRub(engineId,map), repairCostRub(engineId,map,damageParts)->{total,bySlot}.
setParts returns slots where an unfitting id was replaced with stock. Swapping a part resets its wear. none_* parts have no visual → hide.
