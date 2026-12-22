import { type ComponentProps, type ReactNode, useId, useState } from "react"
import { AnimatePresence, m } from "motion/react"
import { Eye, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { iconSwap } from "@/lib/motion"

interface TextFieldProps extends ComponentProps<typeof Input> {
  label: string
  hint?: string
  /** A la derecha del rótulo ("¿La olvidaste?"). */
  labelAction?: ReactNode
}

/** Campo de texto con rótulo, de tamaño para el dedo. Con `type="password"` suma el botón de mostrarla. */
export function TextField({ label, hint, labelAction, id, type, ...input }: TextFieldProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  const [visible, setVisible] = useState(false)
  const isPassword = type === "password"

  return (
    <Field>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
        {labelAction}
      </div>
      <div className="relative">
        <Input
          id={fieldId}
          type={isPassword && visible ? "text" : type}
          aria-describedby={hint ? `${fieldId}-hint` : undefined}
          className={isPassword ? "h-9 pr-10 max-md:h-11 max-md:pr-12" : "h-9 max-md:h-11"}
          {...input}
        />
        {isPassword && (
          <Button
            type="button"
            variant="ghost"
            className="absolute top-0 right-0 size-9 max-md:size-11"
            aria-label={visible ? "Ocultar la contraseña" : "Mostrar la contraseña"}
            onClick={() => setVisible(v => !v)}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <m.span key={visible ? "hide" : "show"} className="grid place-items-center" {...iconSwap}>
                {visible ? <EyeOff /> : <Eye />}
              </m.span>
            </AnimatePresence>
          </Button>
        )}
      </div>
      {hint && <FieldDescription id={`${fieldId}-hint`} className="text-[0.8125rem]">{hint}</FieldDescription>}
    </Field>
  )
}
