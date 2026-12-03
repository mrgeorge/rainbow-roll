// AudioWorklet: mixes the captured stream down to mono and posts it to the page in
// ~4096-frame chunks. It has no outputs, so nothing is played back (the tab or mic
// is still heard normally; this only listens).

class RainbowRecorder extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buf = new Float32Array(4096)
    this.len = 0
  }

  process(inputs) {
    const channels = inputs[0]
    if (channels && channels.length) {
      const n = channels[0].length
      for (let i = 0; i < n; i++) {
        let s = 0
        for (let c = 0; c < channels.length; c++) s += channels[c][i]
        this.buf[this.len++] = s / channels.length
        if (this.len === this.buf.length) {
          this.port.postMessage(this.buf, [this.buf.buffer])
          this.buf = new Float32Array(4096)
          this.len = 0
        }
      }
    }
    return true
  }
}

registerProcessor('rainbow-recorder', RainbowRecorder)
