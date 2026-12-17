import { useId, type ComponentProps } from 'react'

type Props = ComponentProps<'input'> & {
  label: string
  hint?: string
  error?: string
}

export function BrutalInput({
  label,
  hint,
  error,
  id,
  className = '',
  'aria-describedby': describedBy,
  ...props
}: Props) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const description =
    [describedBy, hint && `${inputId}-hint`, error && `${inputId}-error`]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      {hint && <p id={`${inputId}-hint`}>{hint}</p>}
      <input
        {...props}
        id={inputId}
        className={`brutal-input ${className}`}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={description}
      />
      {error && (
        <p id={`${inputId}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
