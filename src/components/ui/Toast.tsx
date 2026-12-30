import { Toaster, toast } from 'sonner';

export function AppToaster() {
  return (
    <Toaster
      position="top-right"
      richColors
      closeButton
      duration={4500}
      toastOptions={{
        className: 'font-sans text-sm',
      }}
    />
  );
}

export { toast };
