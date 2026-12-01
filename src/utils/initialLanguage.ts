import { createIsomorphicFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';
import type { Language } from '../contexts/LanguageContext';
import { LANGUAGE_KEY, getLanguagePreference } from './storage';

export const getInitialLanguage = createIsomorphicFn()
  .server((): Language => getCookie(LANGUAGE_KEY) === 'ja' ? 'ja' : 'en')
  .client((): Language => getLanguagePreference() === 'ja' ? 'ja' : 'en');
