export interface FileRule {
  /** Endings without the dot, in small letters. */
  endings: string[];
  maxMB: number;
}

/** What is wrong with a file before it is sent, in words, or null when it is fine. */
export function refuseFile(file: { name: string; size: number }, { endings, maxMB }: FileRule): string | null {
  const ending = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
  if (!endings.includes(ending)) return `Choose a ${endings.map((e) => e.toUpperCase()).join(', ').replace(/, ([^,]*)$/, ' or $1')} file.`;
  if (file.size === 0) return 'This file is empty.';
  if (file.size > maxMB * 1024 * 1024) return `This file is larger than ${maxMB} MB.`;
  return null;
}

export const showSize = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
