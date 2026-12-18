import { runScenario, peakIn, fftMag, stats } from './render.mjs';
const SR=44100;
const defs = {
 I4:{layout:'I4',cylinders:4,firingOrder:[1,3,4,2],aspiration:'na',idleRpm:850,redlineRpm:6500,torqueCurve:[[1000,300]]},
 V6:{layout:'V6',cylinders:6,bankAngleDeg:60,firingOrder:[1,4,2,5,3,6],aspiration:'na',idleRpm:750,redlineRpm:7000,torqueCurve:[[1000,300]]},
 V8:{layout:'V8',cylinders:8,bankAngleDeg:90,firingOrder:[1,5,4,2,6,3,7,8],aspiration:'na',idleRpm:650,redlineRpm:6500,torqueCurve:[[1000,300]]},
 DSL:{layout:'V6',cylinders:6,bankAngleDeg:90,firingOrder:[1,4,3,6,2,5],isDiesel:true,aspiration:'na',idleRpm:750,redlineRpm:4500,torqueCurve:[[1000,300]]},
};
for (const [name,def] of Object.entries(defs)) {
  for (const load of [0.15,1]) {
    const row=[];
    for (const rpm of [900,1800,3000,4500,6000]) {
      if (rpm>def.redlineRpm) continue;
      const {L,cfg}=runScenario(def,2.2,()=>({rpm,throttle:load,torqueNm:load*300,egtC:300}));
      const f=rpm/60*def.cylinders/2;
      const m=fftMag(L,Math.floor(1.0*SR),32768), bin=SR/32768;
      const at=(hz,w=0.06)=>{let b=0;for(let i=Math.floor(hz*(1-w)/bin);i<=Math.ceil(hz*(1+w)/bin);i++)b=Math.max(b,m[i]);return b;};
      // global peak under 1500 Hz
      let best=0,bi=0;for(let i=Math.floor(25/bin);i<1500/bin;i++)if(m[i]>best){best=m[i];bi=i;}
      const f1=at(f), db=(v)=>(20*Math.log10(v/f1+1e-9)).toFixed(0);
      row.push(rpm+'rpm f='+f.toFixed(0)+' pk='+(bi*bin).toFixed(0)+' [0.5f:'+db(at(f/2))+' 1f:0 2f:'+db(at(2*f))+' 3f:'+db(at(3*f))+' 6f:'+db(at(6*f))+']');
    }
    console.log(name,'load',load); for(const r of row) console.log('  ',r);
  }
}
