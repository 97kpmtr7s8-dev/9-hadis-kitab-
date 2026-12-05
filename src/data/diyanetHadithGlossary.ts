import type { DiyanetGlossaryEntry } from '../types/glossary.ts';
import { DIYANET_GLOSSARY_CLASSICAL } from './diyanetHadithGlossaryClassical.ts';
import { DIYANET_GLOSSARY_CORE } from './diyanetHadithGlossaryCore.ts';
import { DIYANET_GLOSSARY_ETHICS } from './diyanetHadithGlossaryEthics.ts';

export type { DiyanetGlossaryEntry, GlossaryDomain } from '../types/glossary.ts';

export const DIYANET_HADITH_GLOSSARY: DiyanetGlossaryEntry[] = [
  ...DIYANET_GLOSSARY_CORE,
  ...DIYANET_GLOSSARY_ETHICS,
  ...DIYANET_GLOSSARY_CLASSICAL,
];

export const DIYANET_GLOSSARY_BY_ID: Record<string, DiyanetGlossaryEntry> = Object.fromEntries(
  DIYANET_HADITH_GLOSSARY.map((entry) => [entry.id, entry]),
);
