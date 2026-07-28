#!/usr/bin/env bash

# Script helper para despliegue automatizado en Google Cloud Run
set -e

PROJECT_ID=${1:-$(gcloud config get-value project 2>/dev/null || echo "")}
REGION=${2:-"us-central1"}
SERVICE_NAME="inventario-app"

if [ -z "$PROJECT_ID" ]; then
  echo "Error: No se detectó ningún proyecto activo en gcloud."
  echo "Uso: ./deploy.sh [ID_PROYECTO_GCP] [REGION]"
  echo "Ejemplo: ./deploy.sh mi-proyecto-inventario us-central1"
  exit 1
fi

echo "=========================================================="
echo " Iniciando Despliegue en Google Cloud Run (Puerto 8080)"
echo " Proyecto GCP : $PROJECT_ID"
echo " Región       : $REGION"
echo " Servicio     : $SERVICE_NAME"
echo "=========================================================="

# 1. Habilitar servicios API necesarios
echo "1/3. Habilitando APIs en GCP (Cloud Run, Cloud Build, Artifact Registry)..."
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project="$PROJECT_ID"

# 2. Desplegar desde el código fuente directamente
echo "2/3. Construyendo contenedor y desplegando servicio..."
gcloud run deploy "$SERVICE_NAME" \
  --source . \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --project "$PROJECT_ID"

echo "3/3. ¡Despliegue completado con éxito!"
echo "Accede a la consola de GCP para configurar las Variables de Entorno (SMTP, GEMINI_API_KEY) en tu servicio de Cloud Run."
