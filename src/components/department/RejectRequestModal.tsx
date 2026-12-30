import { useEffect, useState, type FormEvent } from 'react';
import { formatDateIST, formatDateTimeIST } from '../../lib/datetime';
import type { RequestWithDetails } from '../../types/database';
import { Button } from '../ui/Button';
import { ErrorSummary } from '../ui/ErrorSummary';
import { Modal } from '../ui/Modal';
import { Textarea } from '../ui/Textarea';

interface RejectRequestModalProps {
  request: RequestWithDetails | null;
  loading: boolean;
  onClose: () => void;
  onConfirm: (requestId: string, reason: string) => Promise<void>;
}

export function RejectRequestModal({
  request,
  loading,
  onClose,
  onConfirm,
}: RejectRequestModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (request) {
      setReason('');
      setError('');
    }
  }, [request]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!request) return;

    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setError('Please enter a rejection reason of at least 5 characters.');
      return;
    }

    setError('');
    await onConfirm(request.id, trimmed);
  };

  return (
    <Modal
      open={Boolean(request)}
      onClose={loading ? () => undefined : onClose}
      title="Reject request"
      description="Provide a short reason so the requester understands why this booking could not be approved."
    >
      {request && (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-0.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              {request.requester?.full_name ?? 'Requester'}
              {request.requester_department?.name ? ` • ${request.requester_department.name}` : ''}
            </p>
            <p>
              {request.equipment?.name ?? 'Item'}{' '}
              {request.equipment?.code ? `(${request.equipment.code})` : ''} —{' '}
              <strong>{request.quantity} unit(s)</strong>
            </p>
            <p className="text-xs text-slate-600">
              {formatDateIST(request.from_date)} to {formatDateIST(request.due_date)} ({request.days}d) • Submitted {formatDateTimeIST(request.created_at)}
            </p>
          </div>

          {error && <ErrorSummary errors={[error]} />}

          <Textarea
            label="Rejection reason"
            name="reason"
            placeholder="e.g. Units are reserved for an official department workshop during these dates."
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError('');
            }}
            maxLength={300}
            currentLength={reason.length}
            error={error}
            required
            hint="At least 5 characters required."
          />

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={loading}>
              Confirm Rejection
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
