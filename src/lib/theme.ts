export const DEFAULT_ACCENT = '#6B7280';
export const accentStyle = (hex?: string | null) => ({ '--accent': hex ?? DEFAULT_ACCENT }) as Record<string, string>;
