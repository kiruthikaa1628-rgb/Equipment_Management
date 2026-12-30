import { forwardRef, useId, type TextareaHTMLAttributes } from 'react';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
  currentLength?: number;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, error, hint, id, className = '', required, maxLength, currentLength, ...rest },
  ref
) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const errorId = `${textareaId}-error`;
  const hintId = `${textareaId}-hint`;

  return (
    <div className="w-full space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={textareaId} className="block text-sm font-medium text-slate-800">
          {label}
          {required && (
            <span className="ml-0.5 text-red-600" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {typeof maxLength === 'number' && typeof currentLength === 'number' && (
          <span
            className={`text-xs font-medium ${
              currentLength > maxLength ? 'text-red-600' : 'text-slate-500'
            }`}
          >
            {currentLength} / {maxLength}
          </span>
        )}
      </div>
      <textarea
        ref={ref}
        id={textareaId}
        required={required}
        maxLength={maxLength}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        className={`block min-h-[104px] w-full resize-y rounded-lg border bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder-slate-400 shadow-sm transition-colors sm:text-sm ${
          error
            ? 'border-red-500 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-200'
            : 'border-slate-300 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-200'
        } disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 ${className}`}
        {...rest}
      />
      {hint && !error && (
        <p id={hintId} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
});
