# RC RACING HUB

Offline web application for managing RC Racing Gaming Zone customer playing time, countdown timers, RC cars, racing types, session history, and local backups.

## Technology Stack
- **React + TypeScript + Tailwind CSS + Vite**
- **Local Browser Persistence (`localStorage`)** with timestamp-based timer recovery across refreshes
- **Lucide React** icons & Web Audio API offline alert synthesizer

## Environment Setup
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your Firebase web configuration values (`VITE_FIREBASE_*`) in `.env`.

## Development & Build Scripts
- `npm run dev` — Start Vite dev server at `http://127.0.0.1:5173`
- `npm run build` — Type-check and compile production bundle into `dist/`
- `npm run preview` — Preview the production build locally
