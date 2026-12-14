import { describe, expect, it } from 'vitest';
import { transliterateTenglishText, transliterateTenglishWord } from '../tenglishToTelugu';

describe('Tenglish to Telugu transliteration', () => {
  it('converts common everyday Tenglish words accurately', () => {
    expect(transliterateTenglishWord('namaskaram')).toBe('నమస్కారం');
    expect(transliterateTenglishWord('telugu')).toBe('తెలుగు');
    expect(transliterateTenglishWord('prema')).toBe('ప్రేమ');
    expect(transliterateTenglishWord('subhodayam')).toBe('శుభోదయం');
    expect(transliterateTenglishWord('dhanyavadalu')).toBe('ధన్యవాదాలు');
  });

  it('converts arbitrary phonetic Tenglish words and preserves punctuation', () => {
    expect(transliterateTenglishWord('chandra')).toBe('చంద్ర');
    expect(transliterateTenglishWord('amma!')).toBe('అమ్మ!');
    expect(transliterateTenglishWord('raaju,')).toBe('రాజు,');
    expect(transliterateTenglishWord('pustakam.')).toBe('పుస్తకం.');
  });

  it('converts full Tenglish sentences cleanly', () => {
    expect(transliterateTenglishText('namaskaram, ela unnaru?')).toBe(
      'నమస్కారం, ఎలా ఉన్నారు?'
    );
    expect(transliterateTenglishText('eroju chala santosham ga undi.')).toBe(
      'ఈరోజు చాలా సంతోషం గ ఉంది.'
    );
  });
});
