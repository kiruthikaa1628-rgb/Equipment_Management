import {
  Box,
  Building2,
  Camera,
  Cpu,
  Laptop,
  Mic,
  Presentation,
  Printer,
  Projector,
  Volume2,
} from 'lucide-react';
import type { EquipmentCategory } from '../../types/database';

export function EquipmentIcon({
  category,
  className = 'h-5 w-5',
}: {
  category: EquipmentCategory;
  className?: string;
}) {
  switch (category) {
    case 'projector':
      return <Projector className={className} aria-hidden="true" />;
    case 'speaker':
      return <Volume2 className={className} aria-hidden="true" />;
    case 'microphone':
      return <Mic className={className} aria-hidden="true" />;
    case 'laptop':
      return <Laptop className={className} aria-hidden="true" />;
    case 'camera':
      return <Camera className={className} aria-hidden="true" />;
    case 'printer':
      return <Printer className={className} aria-hidden="true" />;
    case 'whiteboard':
      return <Presentation className={className} aria-hidden="true" />;
    case 'room':
      return <Building2 className={className} aria-hidden="true" />;
    case 'instrument':
      return <Cpu className={className} aria-hidden="true" />;
    default:
      return <Box className={className} aria-hidden="true" />;
  }
}
