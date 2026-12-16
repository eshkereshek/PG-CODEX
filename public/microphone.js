class Microphone extends AudioWorkletProcessor {
  data = new Float32Array(2048)
  index = 0

  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.data[this.index++] = sample
      if (this.index === this.data.length) {
        this.port.postMessage(this.data)
        this.index = 0
      }
    }
    return true
  }
}
registerProcessor('microphone', Microphone)
