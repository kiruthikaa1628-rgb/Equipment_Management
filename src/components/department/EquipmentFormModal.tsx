import { useEffect, useState, type FormEvent } from 'react';
import { getFriendlyErrorMessage } from '../../lib/errors';
import type { Equipment, EquipmentCategory, EquipmentPayload } from '../../types/database';
import { EQUIPMENT_CATEGORIES } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ErrorSummary } from '../ui/ErrorSummary';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';

interface EquipmentFormModalProps {
  open: boolean;
  editingItem: Equipment | null;
  onClose: () => void;
  onSubmit: (payload: EquipmentPayload, existingId?: string) => Promise<void>;
}

interface FieldErrors {
  name?: string;
  code?: string;
  category?: string;
  totalQuantity?: string;
  defaultFine?: string;
  lateFee?: string;
}

export function EquipmentFormModal({
  open,
  editingItem,
  onClose,
  onSubmit,
}: EquipmentFormModalProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState<EquipmentCategory>('projector');
  const [location, setLocation] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [totalQuantity, setTotalQuantity] = useState('1');
  const [defaultFine, setDefaultFine] = useState('0');
  const [lateFee, setLateFee] = useState('0');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError('');
    if (editingItem) {
      setName(editingItem.name);
      setCode(editingItem.code);
      setCategory(editingItem.category);
      setLocation(editingItem.location ?? '');
      setDimensions(editingItem.dimensions ?? '');
      setImageUrl(editingItem.image_url ?? '');
      setTotalQuantity(String(editingItem.total_quantity));
      setDefaultFine(String(editingItem.default_damage_fine ?? 0));
      setLateFee(String(editingItem.late_fee_per_day ?? 0));
      setDescription(editingItem.description ?? '');
      setIsActive(editingItem.is_active);
    } else {
      setName('');
      setCode('');
      setCategory('projector');
      setLocation('');
      setDimensions('');
      setImageUrl('');
      setTotalQuantity('1');
      setDefaultFine('0');
      setLateFee('0');
      setDescription('');
      setIsActive(true);
    }
  }, [open, editingItem]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError('');

    const errs: FieldErrors = {};
    if (name.trim().length < 2) {
      errs.name = 'Please enter an item name (at least 2 characters).';
    }
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      errs.code = 'Please enter a unique equipment code.';
    } else if (/\s/.test(cleanCode)) {
      errs.code = 'Equipment code cannot contain spaces.';
    }
    if (!category) {
      errs.category = 'Please select a category.';
    }
    const qtyNum = Number(totalQuantity);
    if (!totalQuantity || !Number.isInteger(qtyNum) || qtyNum < 1) {
      errs.totalQuantity = 'Total quantity must be a whole number of at least 1.';
    }
    const fineNum = Number(defaultFine);
    if (Number.isNaN(fineNum) || fineNum < 0) {
      errs.defaultFine = 'Default damage fine cannot be negative.';
    }
    const lateNum = Number(lateFee);
    if (Number.isNaN(lateNum) || lateNum < 0) {
      errs.lateFee = 'Late fee per day cannot be negative.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        {
          name: name.trim(),
          code: cleanCode,
          category,
          location: location.trim() || null,
          description: description.trim() || null,
          image_url: imageUrl.trim() || null,
          dimensions: dimensions.trim() || null,
          total_quantity: qtyNum,
          default_damage_fine: fineNum,
          late_fee_per_day: lateNum,
          is_active: isActive,
        },
        editingItem?.id
      );
      onClose();
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error, 'Could not save equipment item.'));
    } finally {
      setSubmitting(false);
    }
  };

  const summaryErrors = [
    ...(formError ? [formError] : []),
    ...Object.values(fieldErrors).filter((v): v is string => Boolean(v)),
  ];

  return (
    <Modal
      open={open}
      onClose={submitting ? () => undefined : onClose}
      title={editingItem ? 'Edit equipment' : 'Add equipment'}
      description="Equipment codes are stored in uppercase (for example CSE-PRJ-02)."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {summaryErrors.length > 0 && <ErrorSummary errors={summaryErrors} />}

        <Input
          label="Item name"
          name="name"
          placeholder="e.g. Projector (Epson EB-X41)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={fieldErrors.name}
          required
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Code"
            name="code"
            placeholder="e.g. CSE-PRJ-02"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            error={fieldErrors.code}
            hint="Unique uppercase code."
            required
          />
          <Input
            label="Total quantity"
            type="number"
            name="totalQuantity"
            min={1}
            step={1}
            value={totalQuantity}
            onChange={(e) => setTotalQuantity(e.target.value)}
            error={fieldErrors.totalQuantity}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Category"
            name="category"
            options={EQUIPMENT_CATEGORIES}
            value={category}
            onChange={(e) => setCategory(e.target.value as EquipmentCategory)}
            error={fieldErrors.category}
            required
          />
          <Input
            label="Location"
            name="location"
            placeholder="e.g. Block A, Room 101"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Dimensions (optional)"
            name="dimensions"
            placeholder="e.g. 302 × 234 × 82 mm · 2.5 kg"
            value={dimensions}
            onChange={(e) => setDimensions(e.target.value)}
          />
          <Input
            label="Image URL (optional)"
            name="imageUrl"
            placeholder="e.g. /equipment/projector.jpg"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Default damage fine (INR)"
            type="number"
            name="defaultFine"
            min={0}
            step={1}
            value={defaultFine}
            onChange={(e) => setDefaultFine(e.target.value)}
            error={fieldErrors.defaultFine}
          />
          <Input
            label="Late fee per day (INR)"
            type="number"
            name="lateFee"
            min={0}
            step={1}
            value={lateFee}
            onChange={(e) => setLateFee(e.target.value)}
            error={fieldErrors.lateFee}
          />
        </div>

        <Textarea
          label="Description (optional)"
          name="description"
          placeholder="Add notes such as included cables or room capacity."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={300}
          currentLength={description.length}
        />

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <div>
            <span className="block text-sm font-medium text-slate-900">Active</span>
            <span className="block text-xs text-slate-600">
              Deactivating hides the item from the catalog without cancelling existing bookings.
            </span>
          </div>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-5 w-5 rounded border-slate-300 text-brand-700 focus:ring-brand-700"
          />
        </label>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {editingItem ? 'Save Changes' : 'Add Equipment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
