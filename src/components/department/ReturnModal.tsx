import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { diffDaysDateKey, formatDateIST, formatINR, getTodayDateIST } from '../../lib/datetime';
import type { RequestWithDetails, ReturnCondition } from '../../types/database';
import { Button } from '../ui/Button';
import { ErrorSummary } from '../ui/ErrorSummary';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';

interface ReturnModalProps {
  request: RequestWithDetails | null;
  loading: boolean;
  onClose: () => void;
  onConfirm: (
    requestId: string,
    condition: ReturnCondition,
    damageFine: number,
    note: string
  ) => Promise<void>;
}

const conditionOptions = [
  { value: 'good', label: 'Good' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'lost', label: 'Lost' },
];

export function ReturnModal({ request, loading, onClose, onConfirm }: ReturnModalProps) {
  const todayIST = useMemo(() => getTodayDateIST(), []);
  const [condition, setCondition] = useState<ReturnCondition>('good');
  const [damageFine, setDamageFine] = useState('0');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (request) {
      setCondition('good');
      setDamageFine('0');
      setNote('');
      setError('');
    }
  }, [request]);

  const handleConditionChange = (next: ReturnCondition) => {
    setCondition(next);
    if (next === 'good') {
      setDamageFine('0');
    } else if (request?.equipment) {
      setDamageFine(String(request.equipment.default_damage_fine ?? 0));
    }
  };

  const daysLate = useMemo(() => {
    if (!request) return 0;
    return Math.max(0, diffDaysDateKey(todayIST, request.due_date));
  }, [request, todayIST]);

  const lateFeePerDay = Number(request?.equipment?.late_fee_per_day ?? 0);
  const lateFeeTotal = daysLate * lateFeePerDay;
  const numericDamageFine = condition === 'good' ? 0 : Math.max(0, Number(damageFine) || 0);
  const totalFine = lateFeeTotal + numericDamageFine;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!request) return;

    const parsedFine = condition === 'good' ? 0 : Number(damageFine);
    if (condition !== 'good' && (Number.isNaN(parsedFine) || parsedFine < 0)) {
      setError('Damage or loss fine must be 0 or greater.');
      return;
    }

    setError('');
    await onConfirm(request.id, condition, parsedFine, note);
  };

  return (
    <Modal
      open={Boolean(request)}
      onClose={loading ? () => undefined : onClose}
      title="Mark returned"
      description="Inspect the returned equipment and record its condition and any applicable fine."
    >
      {request && (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              {request.equipment?.name} ({request.equipment?.code}) — {request.quantity} unit(s)
            </p>
            <p>
              Requester: <strong>{request.requester?.full_name ?? 'User'}</strong>
            </p>
            <p className="text-xs text-slate-600">
              Due date: {formatDateIST(request.due_date)}
              {daysLate > 0 ? ` • ${daysLate} day(s) late` : ' • On time'}
            </p>
          </div>

          {error && <ErrorSummary errors={[error]} />}

          <Select
            label="Return condition"
            value={condition}
            options={conditionOptions}
            onChange={(e) => handleConditionChange(e.target.value as ReturnCondition)}
            required
          />

          <Input
            label="Damage or loss fine (INR)"
            type="number"
            min={0}
            step={1}
            value={condition === 'good' ? '0' : damageFine}
            onChange={(e) => setDamageFine(e.target.value)}
            disabled={condition === 'good'}
            hint={
              condition === 'good'
                ? 'Set to ₹0 because condition is Good.'
                : `Pre-filled from item default (${formatINR(request.equipment?.default_damage_fine ?? 0)}). Editable.`
            }
          />

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm space-y-1">
            <div className="flex justify-between text-slate-600">
              <span>Late fee ({daysLate} day(s) × {formatINR(lateFeePerDay)}/day)</span>
              <span className="font-medium text-slate-900">{formatINR(lateFeeTotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Damage / loss fine</span>
              <span className="font-medium text-slate-900">{formatINR(numericDamageFine)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
              <span>Total fine</span>
              <span className={totalFine > 0 ? 'text-red-700' : 'text-emerald-700'}>
                {formatINR(totalFine)}
              </span>
            </div>
          </div>

          <Textarea
            label="Notes (optional)"
            placeholder="Record any inspection notes, missing accessories, or damage details."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            currentLength={note.length}
          />

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={loading}>
              Confirm Return
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
