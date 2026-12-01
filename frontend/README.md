# GOLU AI — React + TypeScript + Tailwind + Capacitor Frontend

Mobile-first hybrid online/offline frontend for the GOLU AI FastAPI backend, ready for web deployment and Android APK packaging via Capacitor.

## Scripts

```bash
npm install
npm run dev        # Start local Vite dev server
npm run typecheck  # Strict TypeScript check
npm run build      # Build production bundle into dist/
```

## Convert to Android APK with Capacitor

```bash
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Then build your debug or signed release APK inside Android Studio (`Build -> Build Bundle(s) / APK(s) -> Build APK(s)`).

## Environment Variable

Copy `.env.example` to `.env` and set your HTTPS FastAPI backend URL:

```env
VITE_API_BASE_URL=https://golu-api.yourdomain.com
```
