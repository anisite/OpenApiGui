import { describe, expect, it } from 'vitest';
import { MODES, normalizeMode, resolveMode } from './mode';

describe('mode de couleur', () => {
  it('l\'ordre de résolution : adresse, choix mémorisé, serveur, puis automatique', () => {
    expect(resolveMode({ query: 'dark', stored: 'light', configured: 'light' })).toBe('dark');
    expect(resolveMode({ stored: 'dark', configured: 'light' })).toBe('dark');
    expect(resolveMode({ configured: 'dark' })).toBe('dark');
    expect(resolveMode({})).toBe('auto');
  });

  it('une valeur inconnue est ignorée', () => {
    expect(normalizeMode('sepia')).toBeNull();
    expect(resolveMode({ query: 'sepia', stored: '', configured: 'light' })).toBe('light');
  });

  it('le bouton fait le tour des trois modes', () => {
    expect(MODES).toEqual(['auto', 'light', 'dark']);
  });
});
