import { EngineSynth, configFromDef, paramsFromState } from '../engine-core.js';
import { scenarios, stats } from './render.mjs';
// 1) fuzz: garbage / missing state fields must never produce NaN or clipping
const SR=44100; let bad=0;
for (const def of [null, {}, {layout:'V8',cylinders:8,isDiesel:true,aspiration:'turbo'}, {layout:'I4',cylinders:4}]) {
  const cfg=configFromDef(def); const s=new EngineSynth(SR); s.setEngine(cfg);
  const L=new Float32Array(SR*3), R=new Float32Array(SR*3);
  for (let f=0; f<180; f++) {
    const st = f%7===0 ? {} : { rpm:(Math.random()*20000-2000), throttle:Math.random()*3-1, torqueNm:Math.random()*5000-1000, boostBar:Math.random()*10-2, speedKmh:Math.random()*600, limiter:f%3===0, shifting:f%5===0, knock:f%2===0, knockLevel:Math.random()*2, slip:f%4===0, coolantC:NaN*0+Math.random()*200, egtC:Math.random()*1500, dead:f>150&&f<170, damage:{cyl:[Math.random(),2],bearings:Math.random()*2,turbo:Math.random()} };
    s.setParams(paramsFromState(st,cfg));
    if(f%11===0) s.trigger(['blowoff','backfire','shift','limiter','failure','repair'][f%6],{boost:Math.random()*3});
    s.render(L,R,735,f*735);
  }
  const t=stats(L,R); if(t.nan||t.peak>1) bad++; console.log('fuzz', JSON.stringify(def)?.slice(0,40), 'peak',t.peak.toFixed(3),'nan',t.nan);
}
console.log(bad?'FUZZ FAIL':'fuzz ok');
// 2) click detector on scenario outputs: max |sample delta| and biggest delta relative to local rms
for (const [name,fn] of Object.entries(scenarios)) {
  const {L}=fn(); let mx=0,at=0; for(let i=1;i<L.length;i++){const d=Math.abs(L[i]-L[i-1]); if(d>mx){mx=d;at=i;}}
  console.log(name.padEnd(15),'max |dx|',mx.toFixed(3),'at',(at/SR).toFixed(2)+'s');
}
