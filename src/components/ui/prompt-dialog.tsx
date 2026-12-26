/** In-app replacement for window.prompt(), which desktop windows do not support. */
import { useState } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface PromptDialogProps {
  open: boolean;
  title: string;
  defaultValue: string;
  confirmLabel?: string;
  onClose: () => void;
  onSubmit: (value: string) => void;
}

export function PromptDialog({ open, onClose, ...form }: PromptDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md"><PromptForm onClose={onClose} {...form} /></DialogContent>
    </Dialog>
  );
}

/** Mounted afresh each time the dialog opens, with the suggestion selected so typing replaces it. */
function PromptForm({ title, defaultValue, confirmLabel = 'Save', onClose, onSubmit }: Omit<PromptDialogProps, 'open'>) {
  const [value, setValue] = useState(defaultValue);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
      className="space-y-4"
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <Input value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} aria-label={title} autoFocus />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!value.trim()}>{confirmLabel}</Button>
      </DialogFooter>
    </form>
  );
}
