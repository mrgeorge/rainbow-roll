// Web-only build (`npm run build:web`, the hosted demo): there's no backend, so the UI
// shows only what runs in the browser — the examples and in-browser transcription.
export const WEB_ONLY = import.meta.env.VITE_WEB_ONLY === 'true'
