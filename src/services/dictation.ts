import type { Model } from 'vosk-browser'

let modelPromise: Promise<Model> | undefined

function getModel(): Promise<Model> {
  if (!modelPromise) modelPromise = new Promise<Model>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = './speech/vosk.js'
    script.onerror = reject
    script.onload = () => {
      if (!window.Vosk) return reject(new Error('Vosk not loaded'))
      const url = new URL('./speech/ru-0.22.tar.gz', document.baseURI).href
      const model = new window.Vosk.Model(url, -1)
      const timer = setTimeout(() => { model.terminate(); reject(new Error('Model timed out')) }, 45000)
      model.on('load', event => {
        clearTimeout(timer)
        if (event.event === 'load' && event.result) resolve(model)
        else reject(new Error('Model not ready'))
      })
      model.on('error', event => { clearTimeout(timer); reject(event) })
    }
    document.head.append(script)
  }).catch(err => { modelPromise = undefined; throw err })
  return modelPromise
}

interface Callbacks {
  level: (value: number) => void
  ready: () => void
  change: (text: string) => void
  end: (error?: string) => void
}

export function startDictation(callbacks: Callbacks) {
  let finished = false
  let stopAudio = () => {}
  let release = () => {}
  let text = ''
  let finalize: (() => void) | undefined
  function finish(error?: string) {
    if (finished) return
    finished = true
    stopAudio()
    release()
    callbacks.end(error)
  }
  const permissions = 'Нет доступа к микрофону. Проверьте разрешения в настройках системы.'
  async function local() {
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: { ideal: 1 }, autoGainControl: true, noiseSuppression: true },
      })
      const closeTracks = () => media.getTracks().forEach(track => track.stop())
      if (finished) return closeTracks()
      stopAudio = closeTracks
      // Use the device clock (often 44.1/48 kHz on macOS), resample in the worklet.
      const context = new AudioContext()
      let pending: Float32Array[] = []
      let accept: ((data: Float32Array) => void) | undefined
      let stopping = false, peak = 0, partial = ''
      const source = context.createMediaStreamSource(media)
      stopAudio = () => { source.disconnect(); closeTracks(); void context.close(); pending = [] }
      media.getAudioTracks()[0].onended = () => finish('Микрофон отключён.')
      await context.audioWorklet.addModule('./microphone.js')
      if (finished) return
      const processor = new AudioWorkletNode(context, 'microphone', { channelCount: 1, channelCountMode: 'explicit' })
      processor.onprocessorerror = () => finish('Ошибка обработки звука. Подключите микрофон заново.')
      processor.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (finished || stopping) return
        let strength = 0
        for (const sample of data) strength = Math.max(strength, Math.abs(sample))
        peak = Math.max(peak, strength)
        callbacks.level(Math.min(1, strength * 9))
        if (accept) accept(data)
        else if (pending.length < 750) pending.push(data)
      }
      source.connect(processor).connect(context.destination)
      await context.resume()
      if (finished) return
      callbacks.ready()
      let requested = false
      finalize = () => { requested = true; closeTracks() }
      const model = await getModel()
      if (finished) return
      const rec = new model.KaldiRecognizer(16000)
      release = () => rec.remove()
      function display() { callbacks.change([text, partial].filter(Boolean).join(' ')) }
      function done() {
        finish(text || partial ? undefined : peak < .001
          ? 'Нет сигнала. Проверьте выбранный в системе микрофон и его громкость.'
          : 'Речь не распознана. Попробуйте сказать фразу ближе к микрофону.')
      }
      rec.on('partialresult', event => {
        if (event.event !== 'partialresult' || finished || !event.result.partial) return
        partial = event.result.partial
        display()
      })
      rec.on('result', event => {
        if (event.event !== 'result' || finished) return
        if (event.result.text) {
          text = [text, event.result.text].filter(Boolean).join(' ')
          partial = ''
          display()
        }
        if (stopping) {
          // A queued utterance may finish just before the worker emits the final tail.
          clearTimeout(settle)
          settle = setTimeout(done, 180)
        }
      })
      rec.on('error', () => finish('Не удалось распознать речь. Повторите запись.'))
      let settle: ReturnType<typeof setTimeout> | undefined
      accept = data => rec.acceptWaveformFloat(data, 16000)
      pending.forEach(accept)
      pending = []
      finalize = () => {
        if (stopping) return
        stopping = true
        closeTracks()
        rec.retrieveFinalResult()
        setTimeout(done, 5000)
      }
      if (requested) finalize()
    } catch (error) {
      finish(error instanceof DOMException && error.name === 'NotAllowedError' ? permissions :
        error instanceof DOMException && error.name === 'NotFoundError' ? 'Микрофон не найден.' :
          'Не удалось запустить локальную диктовку. Проверьте микрофон и файлы модели.')
    }
  }

  // Electron has no Google speech service. Keep speech on-device in the desktop app.
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
  if (window.desktop || !Speech) void local()
  else {
    const speech = new Speech()
    speech.lang = 'ru-RU'
    speech.continuous = true
    speech.interimResults = true
    speech.onstart = callbacks.ready
    speech.onresult = e => {
      if (!finished) callbacks.change(Array.from(e.results, result => result[0].transcript).join(' '))
    }
    speech.onerror = event => {
      if (finished) return
      if (event.error === 'network' || event.error === 'service-not-allowed') {
        speech.onend = null
        void local()
      } else finish(event.error === 'not-allowed' ? permissions : 'Речь не распознана. Попробуйте ещё раз.')
    }
    speech.onend = () => finish()
    release = () => speech.abort()
    finalize = () => speech.stop()
    try { speech.start() } catch { void local() }
  }
  return { stop: () => finalize ? finalize() : finish(), cancel: () => finish() }
}
