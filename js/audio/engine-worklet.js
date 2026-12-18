// AudioWorklet wrapper around EngineSynth (see engine-core.js)
import { EngineSynth } from './engine-core.js';

class EngineProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.synth = new EngineSynth(sampleRate);
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'params') this.synth.setParams(m.p);
      else if (m.type === 'engine') this.synth.setEngine(m.cfg);
      else if (m.type === 'event') this.synth.trigger(m.name, m.arg);
    };
  }
  process(inputs, outputs) {
    const out = outputs[0];
    if (!out || !out[0]) return true;
    this.synth.render(out[0], out[1] || null, out[0].length, 0);
    return true;
  }
}
registerProcessor('engine-lab-synth', EngineProcessor);
