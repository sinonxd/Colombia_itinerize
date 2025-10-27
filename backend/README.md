# Backend (Express)

## Scripts
- `npm start`: ejecuta `node server.js`
- `npm run dev`: ejecuta `nodemon server.js`
- `npm test`: ejecuta Jest (pruebas con Supertest)

## Configuración
- Crear `.env` basado en `.env.example`.
- `CORS_ORIGIN` admite lista separada por comas.

## Endpoints
- `GET /health`: estado del servidor.
- `GET /api/weather?lat=<num>&lon=<num>&timezone=<string>`: clima con validación de parámetros.

## Pruebas
- Las pruebas mockean `node-fetch` para evitar llamadas reales.
- Ejecuta `npm test` desde `backend/`.
