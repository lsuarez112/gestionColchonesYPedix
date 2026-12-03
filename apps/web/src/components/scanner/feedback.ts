// Pitido y vibración: en el depósito no siempre se mira la pantalla.
let audio: AudioContext | undefined

// El iPhone solo deja sonar después de un toque, y lo vuelve a frenar al minimizar o atender una llamada.
const unlock = () => {
  audio ??= new AudioContext()
  if (audio.state !== "running") void audio.resume().catch(() => {})
}
window.addEventListener("click", unlock)
window.addEventListener("keydown", unlock)

/** Agudo y corto si salió bien; grave y doble si no. */
export function feedback(ok: boolean) {
  navigator.vibrate?.(ok ? 60 : [90, 60, 90])
  // Frenado, los sonidos se juntarían y saldrían todos al primer toque.
  if (audio?.state !== "running") return
  for (const start of ok ? [0] : [0, 0.16]) {
    const osc = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + start
    osc.frequency.value = ok ? 1320 : 260
    gain.gain.setValueAtTime(ok ? 0.12 : 0.3, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.12)
    osc.connect(gain).connect(audio.destination)
    osc.start(at)
    osc.stop(at + 0.12)
  }
}
