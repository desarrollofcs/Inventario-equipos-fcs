# Dockerfile para despliegue en Google Cloud Run
# Utiliza Node.js 20 en Alpine para mantener la imagen ligera y segura

# --- Etapa 1: Construcción (Builder) ---
FROM node:20-alpine AS builder

WORKDIR /app

# Copiar manifiestos de dependencias
COPY package*.json ./

# Instalar todas las dependencias necesarias para la compilación
RUN npm ci

# Copiar el resto del código fuente
COPY . .

# Compilar la aplicación web React y bundling del servidor Express en dist/server.cjs
RUN npm run build

# --- Etapa 2: Ejecución en Producción (Runner) ---
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
# Cloud Run inyecta la variable PORT=8080 automáticamente
ENV PORT=8080

# Copiar manifiestos e instalar solo dependencias de producción
COPY package*.json ./
RUN npm ci --only=production

# Copiar los archivos compilados en la etapa de builder
COPY --from=builder /app/dist ./dist

# Exponer el puerto 8080 estándar de Cloud Run
EXPOSE 8080

# Iniciar el servidor Express compilado
CMD ["node", "dist/server.cjs"]
