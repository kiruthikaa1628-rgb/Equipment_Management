import { formatDateIST } from '../../lib/datetime';
import type { RequestWithEquipment } from '../../types/database';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface CancelRequestModalProps {
  request: RequestWithEquipment | null;
  loading: boolean;
  onClose: () => void;
  onConfirm: (requestId: string) => void;
}

export function CancelRequestModal({
  request,
  loading,
  onClose,
  onConfirm,
}: CancelRequestModalProps) {
  return (
    <Modal
      open={Boolean(request)}
      onClose={loading ? () => undefined : onClose}
      title="Cancel this booking?"
      description="This will immediately release the reserved units back to the owning department."
    >
      {request && (
        <div className="space-y-5">
          <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              {request.equipment?.name ?? 'Equipment'}{' '}
              {request.equipment?.code ? `(${request.equipment.code})` : ''}
            </p>
            {request.equipment?.department?.name && (
              <p className="text-xs text-slate-600">{request.equipment.department.name}</p>
            )}
            <p>
              <span className="font-medium text-slate-900">Quantity:</span> {request.quantity} unit(s)
            </p>
            <p>
              <span className="font-medium text-slate-900">Dates:</span>{' '}
              {formatDateIST(request.from_date)} to {formatDateIST(request.due_date)} ({request.days} day{request.days === 1 ? '' : 's'})
            </p>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={loading}>
              Keep Booking
            </Button>
            <Button variant="danger" loading={loading} onClick={() => onConfirm(request.id)}>
              Yes, cancel booking
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
