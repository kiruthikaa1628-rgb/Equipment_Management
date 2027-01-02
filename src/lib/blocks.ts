export interface CampusBlock {
  block: string;
  label: string;
  departments: string[];
  codes: string[];
}

export const CAMPUS_BLOCKS: CampusBlock[] = [
  {
    block: 'A',
    label: 'A Block',
    departments: ['IoT', 'CSD', 'English'],
    codes: ['IOT', 'CSD', 'ENG'],
  },
  {
    block: 'B',
    label: 'B Block',
    departments: ['Civil Engineering'],
    codes: ['CIVIL'],
  },
  {
    block: 'C',
    label: 'C Block',
    departments: ['MCA', 'MBA', 'Automobile'],
    codes: ['MCA', 'MBA', 'AUTO'],
  },
  {
    block: 'D',
    label: 'D Block',
    departments: ['IT'],
    codes: ['IT'],
  },
  {
    block: 'E',
    label: 'E Block',
    departments: ['Automobile Engg Lab'],
    codes: ['AUTO'],
  },
  {
    block: 'F',
    label: 'F Block',
    departments: ['CSE (CS Staff)', 'AIDS', 'Cyber Security'],
    codes: ['CSE', 'AIDS', 'CYS'],
  },
  {
    block: 'G',
    label: 'G Block',
    departments: ['EEE', 'Office Room', 'Tamil'],
    codes: ['EEE', 'ADMIN', 'GEN', 'TAM'],
  },
  {
    block: 'H',
    label: 'H Block',
    departments: ['ECE', 'Physics Staff', 'Electrical Staff'],
    codes: ['ECE', 'PHY', 'EEE'],
  },
  {
    block: 'I',
    label: 'I Block',
    departments: ['Mechanical Engineering'],
    codes: ['MECH'],
  },
];

export function getDepartmentBlockLabel(code?: string | null): string | null {
  if (!code) return null;
  const upper = code.toUpperCase();
  const matches = CAMPUS_BLOCKS.filter((b) => b.codes.includes(upper)).map((b) => b.label);
  return matches.length > 0 ? matches.join(' / ') : null;
}
