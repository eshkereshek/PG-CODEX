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
      const model = await getModel()
      if (finished) return
      const media = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false })
      const closeTracks = () => media.getTracks().forEach(track => track.stop())
      if (finished) return closeTracks()
      stopAudio = closeTracks
      const context = new AudioContext({ sampleRate: 16000 })
      stopAudio = () => { closeTracks(); void context.close() }
      await context.audioWorklet.addModule('./microphone.js')
      if (finished) return
      const rec = new model.KaldiRecognizer(context.sampleRate)
      release = () => rec.remove()
      const processor = new AudioWorkletNode(context, 'microphone')
      let stopping = false
      rec.on('partialresult', event => {
        if (event.event === 'partialresult' && !finished && !stopping) {
          callbacks.change([text, event.result.partial].filter(Boolean).join(' '))
        }
      })
      rec.on('result', event => {
        if (event.event !== 'result' || finished) return
        text = [text, event.result.text].filter(Boolean).join(' ')
        if (text) callbacks.change(text)
        if (stopping) finish()
      })
      rec.on('error', () => finish('Не удалось распознать речь. Повторите запись.'))
      processor.port.onmessage = event => {
        if (!finished && !stopping) rec.acceptWaveformFloat(event.data, context.sampleRate)
      }
      context.createMediaStreamSource(media).connect(processor).connect(context.destination)
      finalize = () => {
        stopping = true
        closeTracks()
        rec.retrieveFinalResult()
        setTimeout(() => finish(), 1400)
      }
      await context.resume()
      if (!finished) callbacks.ready()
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
