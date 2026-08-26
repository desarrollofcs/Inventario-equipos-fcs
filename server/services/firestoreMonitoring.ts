/**
 * =========================================================================
 * MEJORA DE SEGURIDAD #13: MONITORIZACIÓN ESTRUCTURADA DE FIRESTORE & CLOUD LOGGING
 * =========================================================================
 * 
 * Proporciona observabilidad, telemetría y logs estructurados para operaciones
 * de Firestore en Express / Cloud Run, compatibles con Google Cloud Logging
 * y Cloud Monitoring.
 * 
 * PRINCIPIOS ESTRICTOS DE PRIVACIDAD:
 * - NO registra tokens (Bearer, App Check, session cookies).
 * - NO registra contraseñas o hashes.
 * - NO registra contenidos de documentos completos ni cuerpos de petición no sanitizados.
 * - Registra únicamente metadata: colección, operación, duración, conteo y UID validado.
 */

export type LogSeverity = 'DEFAULT' | 'DEBUG' | 'INFO' | 'NOTICE' | 'WARNING' | 'ERROR' | 'CRITICAL' | 'ALERT' | 'EMERGENCY';

export interface StructuredFirestoreLog {
  severity: LogSeverity;
  event: 
    | 'FIRESTORE_QUERY_EXECUTION'
    | 'FIRESTORE_WRITE'
    | 'FIRESTORE_DELETE'
    | 'FIRESTORE_ERROR'
    | 'FIRESTORE_PERMISSION_DENIED'
    | 'FIRESTORE_EXPLAIN_DIAGNOSTIC'
    | 'SECURITY_RULES_EVALUATION'
    | 'RATE_LIMIT_TRIGGERED'
    | 'APP_CHECK_VERIFIED';
  collection?: string;
  operation?: 'READ' | 'WRITE' | 'UPDATE' | 'DELETE' | 'QUERY' | 'TRANSACTION' | 'EXPLAIN';
  durationMs?: number;
  resultCount?: number;
  uid?: string;
  status: 'SUCCESS' | 'FAILED' | 'DENIED' | 'WARNED';
  errorCode?: string;
  errorMessage?: string;
  timestamp: string;
  service: 'inventario-fcs-backend';
  environment: string;
}

/**
 * Emite un log estructurado en formato JSON nativo de Google Cloud Logging
 */
export function emitStructuredLog(logData: Omit<StructuredFirestoreLog, 'timestamp' | 'service' | 'environment'>) {
  const structuredEntry: StructuredFirestoreLog = {
    ...logData,
    timestamp: new Date().toISOString(),
    service: 'inventario-fcs-backend',
    environment: process.env.NODE_ENV || 'development'
  };

  const jsonString = JSON.stringify(structuredEntry);

  if (logData.severity === 'ERROR' || logData.severity === 'CRITICAL') {
    console.error(jsonString);
  } else if (logData.severity === 'WARNING') {
    console.warn(jsonString);
  } else {
    console.log(jsonString);
  }
}

/**
 * Mide el tiempo de ejecución y telemetría de una operación de Firestore en backend
 */
export async function monitorFirestoreOperation<T>(
  params: {
    collection: string;
    operation: 'READ' | 'WRITE' | 'UPDATE' | 'DELETE' | 'QUERY' | 'TRANSACTION';
    uid?: string;
  },
  operationFn: () => Promise<T>
): Promise<T> {
  const startTime = Date.now();
  try {
    const result = await operationFn();
    const durationMs = Date.now() - startTime;
    
    let resultCount = 1;
    if (Array.isArray(result)) {
      resultCount = result.length;
    } else if (result && typeof result === 'object' && 'docs' in result && Array.isArray((result as any).docs)) {
      resultCount = (result as any).docs.length;
    } else if (result && typeof result === 'object' && 'size' in result && typeof (result as any).size === 'number') {
      resultCount = (result as any).size;
    }

    emitStructuredLog({
      severity: 'INFO',
      event: params.operation === 'DELETE' ? 'FIRESTORE_DELETE' : (params.operation === 'READ' || params.operation === 'QUERY') ? 'FIRESTORE_QUERY_EXECUTION' : 'FIRESTORE_WRITE',
      collection: params.collection,
      operation: params.operation,
      durationMs,
      resultCount,
      uid: params.uid,
      status: 'SUCCESS'
    });

    return result;
  } catch (error: any) {
    const durationMs = Date.now() - startTime;
    const isPermissionDenied = error?.code === 7 || error?.message?.includes('PERMISSION_DENIED') || error?.code === 'permission-denied';

    emitStructuredLog({
      severity: isPermissionDenied ? 'WARNING' : 'ERROR',
      event: isPermissionDenied ? 'FIRESTORE_PERMISSION_DENIED' : 'FIRESTORE_ERROR',
      collection: params.collection,
      operation: params.operation,
      durationMs,
      resultCount: 0,
      uid: params.uid,
      status: isPermissionDenied ? 'DENIED' : 'FAILED',
      errorCode: error?.code?.toString() || 'UNKNOWN_ERROR',
      errorMessage: error?.message ? sanitizeLogErrorMessage(error.message) : 'Operación Firestore fallida'
    });

    throw error;
  }
}

/**
 * Sanitiza mensajes de error para prevenir fuga de datos sensibles en Cloud Logging
 */
export function sanitizeLogErrorMessage(message: string): string {
  if (!message) return '';
  return message
    .replace(/[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}/g, '[REDACTED_JWT_TOKEN]')
    .replace(/(bearer\s+)[^\s]+/gi, '$1[REDACTED_TOKEN]')
    .replace(/(password|token|secret|key|pwd)\s*[:=]\s*["']?[^"'&\s]+/gi, '$1=[REDACTED]');
}

/**
 * Función de diagnóstico Query Explain para analizar planes de ejecución en desarrollo / diagnóstico
 */
export async function explainFirestoreQuery(
  collectionName: string,
  queryBuilder: (col: any) => any,
  getAdminDb: () => any
): Promise<{
  collection: string;
  executionDurationMs: number;
  documentsExamined?: number;
  resultsCount?: number;
  supported: boolean;
  notes: string;
}> {
  const start = Date.now();
  const db = getAdminDb();
  const baseQuery = queryBuilder(db.collection(collectionName));

  try {
    // Si la versión actual del SDK de Firestore soporta .explain()
    if (typeof baseQuery.explain === 'function') {
      const explanation = await baseQuery.explain({ analyze: true });
      const durationMs = Date.now() - start;

      emitStructuredLog({
        severity: 'INFO',
        event: 'FIRESTORE_EXPLAIN_DIAGNOSTIC',
        collection: collectionName,
        operation: 'EXPLAIN',
        durationMs,
        status: 'SUCCESS'
      });

      return {
        collection: collectionName,
        executionDurationMs: durationMs,
        documentsExamined: explanation?.planSummary?.indexesUsed?.length || undefined,
        resultsCount: explanation?.executionStats?.resultsReturned || undefined,
        supported: true,
        notes: 'Query Explain completado exitosamente con estadísticas de ejecución.'
      };
    } else {
      // Fallback: Ejecución y medición directa controlada
      const snap = await baseQuery.get();
      const durationMs = Date.now() - start;

      emitStructuredLog({
        severity: 'INFO',
        event: 'FIRESTORE_EXPLAIN_DIAGNOSTIC',
        collection: collectionName,
        operation: 'QUERY',
        durationMs,
        resultCount: snap.size,
        status: 'SUCCESS'
      });

      return {
        collection: collectionName,
        executionDurationMs: durationMs,
        resultsCount: snap.size,
        supported: false,
        notes: 'Query Explain no disponible en la API actual; se ejecutó medición directa de latencia y volumen.'
      };
    }
  } catch (err: any) {
    const durationMs = Date.now() - start;
    emitStructuredLog({
      severity: 'WARNING',
      event: 'FIRESTORE_EXPLAIN_DIAGNOSTIC',
      collection: collectionName,
      operation: 'EXPLAIN',
      durationMs,
      status: 'FAILED',
      errorMessage: sanitizeLogErrorMessage(err.message)
    });

    throw err;
  }
}
