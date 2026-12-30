import { useEffect, useState, type FormEvent } from 'react';
import { formatINR } from '../../lib/datetime';
import type { RequestWithDetails } from '../../types/database';
import { Button } from '../ui/Button';
import { ErrorSummary } from '../ui/ErrorSummary';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';

interface FineActionModalProps {
  mode: 'paid' | 'waive' | null;
  request: RequestWithDetails | null;
  loading: boolean;
  onClose: () => void;
  onConfirmPaid: (requestId: string, reference: string) => Promise<void>;
  onConfirmWaive: (requestId: string, reason: string) => Promise<void>;
}

export function FineActionModal({
  mode,
  request,
  loading,
  onClose,
  onConfirmPaid,
  onConfirmWaive,
}: FineActionModalProps) {
  const [reference, setReference] = useState('');
  const [amountReceived, setAmountReceived] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (request && mode) {
      setReference('');
      setAmountReceived(String(request.fine_total ?? 0));
      setReason('');
      setError('');
    }
  }, [request, mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!request || !mode) return;

    if (mode === 'paid') {
      if (reference.trim().length < 3) {
        setError('Please enter a receipt or reference number (at least 3 characters).');
        return;
      }
      const amt = Number(amountReceived);
      if (Number.isNaN(amt) || amt <= 0) {
        setError('Please confirm the amount received.');
        return;
      }
      setError('');
      await onConfirmPaid(request.id, reference.trim());
    } else {
      if (reason.trim().length < 5) {
        setError('Please enter a waive reason of at least 5 characters.');
        return;
      }
      setError('');
      await onConfirmWaive(request.id, reason.trim());
    }
  };

  return (
    <Modal
      open={Boolean(request && mode)}
      onClose={loading ? () => undefined : onClose}
      title={mode === 'paid' ? 'Mark fine as paid' : 'Waive fine'}
      description={
        mode === 'paid'
          ? 'Record the receipt or reference number for payment collected at the department office.'
          : 'Provide a reason for waiving this fine.'
      }
    >
      {request && mode && (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              {request.requester?.full_name ?? 'User'} • {request.equipment?.name} ({request.equipment?.code})
            </p>
            <p>
              Fine total: <strong className="text-red-700">{formatINR(request.fine_total)}</strong>
            </p>
          </div>

          {error && <ErrorSummary errors={[error]} />}

          {mode === 'paid' ? (
            <>
              <Input
                label="Receipt / Reference number"
                placeholder="e.g. RCPT-2026-0142"
                value={reference}
                onChange={(e) => {
                  setReference(e.target.value);
                  if (error) setError('');
                }}
                required
                hint="At least 3 characters."
              />
              <Input
                label="Amount received (INR)"
                type="number"
                min={1}
                step="0.01"
                value={amountReceived}
                onChange={(e) => {
                  setAmountReceived(e.target.value);
                  if (error) setError('');
                }}
                required
              />
            </>
          ) : (
            <Textarea
              label="Waive reason"
              placeholder="e.g. Approved by HOD due to first-time accidental cable wear."
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              maxLength={300}
              currentLength={reason.length}
              required
              hint="At least 5 characters required."
            />
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={mode === 'paid' ? 'success' : 'primary'}
              loading={loading}
            >
              {mode === 'paid' ? 'Confirm Paid' : 'Confirm Waive'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
