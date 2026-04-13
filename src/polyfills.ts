// src/polyfills.ts
// Polyfills nécessaires pour React Native (Hermes) avec Supabase + React Navigation.
// Ce fichier DOIT être importé en premier dans App.tsx.

// 1. URL polyfill — Supabase utilise l'API URL native du navigateur pour parser des URLs
import 'react-native-url-polyfill/auto';

// 2. document polyfill — Supabase accède à document.visibilityState etc. dans onAuthStateChange.
//    Sur Hermes (Android), accéder à `document` sans vérification lance un ReferenceError.
if (typeof (global as any).document === 'undefined') {
  (global as any).document = {
    visibilityState: 'visible',
    addEventListener: () => {},
    removeEventListener: () => {},
    cookie: '',
    location: { pathname: '/', search: '', hash: '', href: '/' },
  };
}

// 3. window.location polyfill — React Navigation peut accéder à window.location.pathname
if (typeof (global as any).window !== 'undefined' && !(global as any).window.location) {
  (global as any).window.location = { pathname: '/', search: '', hash: '', href: '/' };
}
