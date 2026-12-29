// Lector de códigos: cámara en vivo, foto (sin HTTPS no hay cámara en vivo) y campo de texto, que también
// recibe a los lectores USB o Bluetooth (escriben el código y mandan Enter).
import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent, type FormEvent } from "react"
import { m } from "motion/react"
import { Camera, CameraOff, Flashlight, FlashlightOff, ImageUp, Keyboard } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { parseCode } from "@/lib/codes"
import { listItem } from "@/lib/motion"
import { cn } from "@/lib/utils"
import { detectCodes } from "./detector"
import { enableFeedback, feedback } from "./feedback"

/** Un mismo código vuelve a contar recién cuando salió de cuadro este tiempo. */
const REPEAT_MS = 1200
const SCAN_EVERY_MS = 120
const RETRY_MS = 3000

type CameraState = "starting" | "on" | "denied" | "unavailable" | "stopped"
const MESSAGE: Record<Exclude<CameraState, "on">, string> = {
  starting: "Abriendo la cámara…",
  denied: "Falta el permiso de la cámara. Activalo en los ajustes, o usá una foto o el teclado.",
  unavailable: "No se pudo abrir la cámara. Usá una foto o el teclado.",
  stopped: "La cámara se cortó.",
}

/** El QR y el código de barras de una misma etiqueta son una sola lectura. */
function defaultIdentify(text: string) {
  const target = parseCode(text)
  return target.kind === "product" ? target.code.toUpperCase() : `${target.kind} ${target.id}`
}

/** Copia solo lo que se ve: el video se recorta para llenar el cuadro, y un código de al lado no se tiene que leer. */
function drawVisible(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  const { videoWidth, videoHeight, clientWidth, clientHeight } = video
  const scale = Math.max(clientWidth / videoWidth, clientHeight / videoHeight)
  const width = Math.round(clientWidth / scale), height = Math.round(clientHeight / scale)
  if (!width || !height) return false
  canvas.width = width
  canvas.height = height
  canvas
    .getContext("2d", { willReadFrequently: true })!
    .drawImage(video, (videoWidth - width) / 2, (videoHeight - height) / 2, width, height, 0, 0, width, height)
  return true
}

export function ScannerView({ onCode, identify = defaultIdentify, result, paused = false, autoStart = true, className }: {
  /** Texto leído, tal cual. Interpretarlo con `parseCode`. Devolver `false` suena y vibra como error. */
  onCode: (text: string) => unknown
  /** Qué es lo leído: dos códigos con el mismo valor (QR y barras de un artículo) cuentan como uno. */
  identify?: (text: string) => string
  /** Qué pasó con la última lectura: se muestra sobre la cámara. */
  result?: { ok: boolean; text: string } | null
  /** Deja de leer sin apagar la cámara (por ejemplo, con un diálogo abierto encima). */
  paused?: boolean
  /** Con `false`, la cámara espera a que la pidan con un botón. */
  autoStart?: boolean
  className?: string
}) {
  const video = useRef<HTMLVideoElement>(null)
  const codeInput = useRef<HTMLInputElement>(null)
  const typingSince = useRef(0)
  const track = useRef<MediaStreamTrack | null>(null)
  const seen = useRef(new Map<string, number>())
  const [camera, setCamera] = useState<CameraState>("starting")
  const [wanted, setWanted] = useState(autoStart)
  const [attempt, setAttempt] = useState(0)
  const [readerFailed, setReaderFailed] = useState(false)
  const [photoError, setPhotoError] = useState("")
  const [visible, setVisible] = useState(() => !document.hidden)
  const [torch, setTorch] = useState<boolean | null>(null)

  const read = (text: string) => {
    setPhotoError("")
    feedback(onCode(text) !== false)
  }

  const found = useEffectEvent((text: string) => {
    const id = identify(text), now = Date.now(), last = seen.current.get(id) ?? 0
    seen.current.set(id, now)
    if (!paused && now - last >= REPEAT_MS) read(text)
  })

  useEffect(enableFeedback, [])

  useEffect(() => {
    const update = () => setVisible(!document.hidden)
    document.addEventListener("visibilitychange", update)
    return () => document.removeEventListener("visibilitychange", update)
  }, [])

  // Un lector USB o Bluetooth escribe donde esté el foco: si quedó en un botón, su Enter lo apretaría.
  const catchReader = useEffectEvent((event: KeyboardEvent) => {
    if (paused || event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as Element
    if (target.closest("input, textarea, [role=listbox], [role=menu]")) return
    const dialog = target.closest("[role=dialog], [role=alertdialog]")
    if (!dialog || dialog.contains(codeInput.current)) codeInput.current?.focus({ preventScroll: true })
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => catchReader(event)
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  // La cámara se apaga al salir de la pantalla o minimizar la app.
  useEffect(() => {
    if (!visible || !wanted) return
    let stopped = false
    let timer = 0
    let stream: MediaStream | undefined
    const canvas = document.createElement("canvas")

    const loop = async () => {
      const el = video.current
      let wait = SCAN_EVERY_MS
      if (el && el.readyState >= 2 && drawVisible(el, canvas)) {
        try {
          const codes = await detectCodes(canvas)
          if (stopped) return
          setReaderFailed(false)
          codes.forEach(code => found(code))
        } catch {
          if (stopped) return
          setReaderFailed(true)
          wait = RETRY_MS
        }
      }
      timer = window.setTimeout(loop, wait)
    }

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setCamera("unavailable")
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
      } catch (error) {
        if (!stopped) setCamera(error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "unavailable")
        return
      }
      const el = video.current
      if (stopped || !el) return stream.getTracks().forEach(t => t.stop())
      track.current = stream.getVideoTracks()[0]
      // Una llamada u otra app se puede quedar con la cámara.
      track.current.addEventListener("ended", () => !stopped && setCamera("stopped"))
      el.srcObject = stream
      try {
        await el.play()
      } catch {
        // iPhone en modo de bajo consumo: pide un toque para reproducir.
        if (!stopped) setCamera("stopped")
        return
      }
      if (stopped) return
      const capabilities = (track.current.getCapabilities?.() ?? {}) as { torch?: boolean }
      setTorch(capabilities.torch ? false : null)
      setCamera("on")
      void loop()
    }
    void start()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach(t => t.stop())
      setCamera("starting")
      setTorch(null)
    }
  }, [visible, wanted, attempt])

  const toggleTorch = () => {
    const next = !torch
    track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).then(() => setTorch(next), () => setTorch(null))
  }

  const readPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target, file = input.files?.[0]
    if (!file) return
    try {
      const codes = new Map((await detectCodes(file)).map(code => [identify(code), code]))
      if (!codes.size) setPhotoError("No se leyó ningún código. Acercá la cámara y que quede derecho.")
      codes.forEach(code => read(code))
    } catch {
      setPhotoError("No se pudo leer la foto. Revisá la señal o escribí el código.")
    }
    input.value = ""
  }

  const typed = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const input = codeInput.current!, text = input.value.trim()
    // A mano, se cierra el teclado para ver el resultado; una pistola escribe de golpe y sigue leyendo.
    if (event.timeStamp - typingSince.current > text.length * 50) input.blur()
    input.value = ""
    if (text) read(text)
  }

  const message = readerFailed && camera === "on" ? { ok: false, text: "No se pudo cargar el lector. Revisá la señal." } : photoError ? { ok: false, text: photoError } : result

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="relative">
        {wanted && <div className={cn("relative w-full overflow-hidden rounded-xl bg-black ring-1 ring-foreground/10", camera === "unavailable" ? "h-24" : "h-[clamp(8.5rem,24svh,17rem)]")}>
          <video ref={video} muted playsInline aria-hidden="true" className={cn("size-full object-cover", camera !== "on" && "opacity-0")} />
          {camera === "on" ? (
            <div className="pointer-events-none absolute inset-3 rounded-lg ring-2 ring-white/70" aria-hidden="true" />
          ) : (
            <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 px-6 text-center text-sm text-white/85">
              {camera === "starting" ? <Camera className="size-5" /> : <CameraOff className="size-5" />}
              <p role="status" className="max-w-72 text-pretty">{MESSAGE[camera]}</p>
              {(camera === "denied" || camera === "stopped") && (
                <Button variant="neutral" className="h-11 px-4" onClick={() => setAttempt(n => n + 1)}>Abrir la cámara</Button>
              )}
            </div>
          )}
          {torch !== null && (
            <Button variant="neutral" size="icon" className="absolute right-5 bottom-5 size-11 rounded-full" aria-label="Linterna" aria-pressed={torch} onClick={toggleTorch}>
              {torch ? <FlashlightOff /> : <Flashlight />}
            </Button>
          )}
        </div>}
        <div role="status" className={cn("pointer-events-none flex justify-center", camera === "on" ? "absolute inset-x-5 bottom-5" : message && "mt-2")}>
          {message && (
            <m.p
              key={message.text}
              variants={listItem}
              initial="hidden"
              animate="visible"
              className={cn(
                "line-clamp-2 rounded-lg px-3 py-1.5 text-center text-sm font-medium text-pretty",
                message.ok ? "bg-accept text-accept-foreground" : "bg-delete text-delete-foreground",
                torch !== null && "mr-12",
              )}
            >
              {message.text}
            </m.p>
          )}
        </div>
      </div>

      <form onSubmit={typed} className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Keyboard className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={codeInput} onInput={e => { if (e.currentTarget.value.length === 1) typingSince.current = e.timeStamp }} aria-label="Código" placeholder="Escribir o leer con pistola" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="done" className="h-11 bg-card pl-9 text-base md:text-base" />
        </div>
        {!wanted && (
          <Button type="button" variant="outline" size="icon" className="size-11 bg-card" aria-label="Usar la cámara" onClick={() => setWanted(true)}><Camera /></Button>
        )}
        <label className="relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border bg-card has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50">
          <ImageUp className="size-4" aria-hidden="true" />
          <input type="file" accept="image/*" capture="environment" aria-label="Leer desde una foto" className="absolute inset-0 cursor-pointer opacity-0" onChange={readPhoto} />
        </label>
      </form>
    </div>
  )
}
