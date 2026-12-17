import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AccentSync } from './accent-sync';

beforeEach(() => { document.documentElement.removeAttribute('style'); });

describe('AccentSync', () => {
  it('sem <style> na página (navegação interna) aplica a cor da equipe pelo CSSOM', () => {
    render(<AccentSync hex="#E53935" />);
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#E53935');
    expect(document.documentElement.style.getPropertyValue('--accent-fg')).toBe('#000000');
  });
  it('valor fora do formato aplica o padrão neutro', () => {
    render(<AccentSync hex="red;}" />);
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#6B7280');
  });
});
