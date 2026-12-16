class Microphone extends AudioWorkletProcessor {
  data = new Float32Array(960)
  index = 0
  phase = 0
  sum = 0
  count = 0

  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.sum += sample
      this.count++
      this.phase += 16000
      if (this.phase < sampleRate) continue
      this.phase -= sampleRate
      this.data[this.index++] = this.sum / this.count
      this.sum = this.count = 0
      if (this.index === this.data.length) {
        this.port.postMessage(this.data)
        this.index = 0
      }
    }
    return true
  }
}
registerProcessor('microphone', Microphone)
