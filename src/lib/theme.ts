export const DEFAULT_ACCENT = '#4B5563';
export const accentStyle = (hex?: string | null) => ({ '--accent': hex ?? DEFAULT_ACCENT }) as Record<string, string>;
