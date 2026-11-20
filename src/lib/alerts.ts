import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc, setDoc, query, where, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { apiFetch } from '../services/apiClient';
import { Alerta } from '../types';

let lastSyncTimestamp = 0;
let lastSyncResult: { success: boolean; count: number; message: string; alerts: Alerta[] } | null = null;

// Unique key representing the condition for an equipment (warranty, policy, antivirus, or ticket)
export function getAlertConditionKey(candidate: { equipoId: string; tipoAlerta?: string; ticketId?: string; folio?: string }): string {
  const tipo = (candidate.tipoAlerta || '').toLowerCase();
  let cat = 'general';
  if (tipo.includes('garant')) cat = 'garantia';
  else if (tipo.includes('póliz') || tipo.includes('poliz')) cat = 'poliza';
  else if (tipo.includes('antivirus')) cat = 'antivirus';
  else if (tipo.includes('ticket')) cat = `ticket_${candidate.ticketId || candidate.folio || 'ticket'}`;
  return `${candidate.equipoId}_${cat}`;
}

// Function to resolve an alert permanently in Firestore and record the resolution record
export async function markAlertAsResolved(alertId: string, equipoId: string, tipoAlerta: string, userEmail: string = 'Usuario'): Promise<void> {
  const conditionKey = getAlertConditionKey({ equipoId, tipoAlerta });
  const now = new Date().toISOString();
  
  // 1. Update the document in Firestore
  try {
    const docRef = doc(db, 'alertas', alertId);
    await updateDoc(docRef, {
      estado: 'Resuelta',
      resueltaEn: now,
      resueltaPor: userEmail
    });
  } catch (err) {
    console.error("Error updating alert in Firestore:", err);
  }

  // 2. Persist the permanent resolution record in 'resoluciones_alertas'
  try {
    await setDoc(doc(db, 'resoluciones_alertas', conditionKey), {
      equipoId,
      tipoAlerta,
      conditionKey,
      resueltaEn: now,
      resueltaPor: userEmail,
      estado: 'Resuelta'
    }, { merge: true });
  } catch (err) {
    console.error("Error persisting in resoluciones_alertas:", err);
  }

  // 3. Keep local fallback in localStorage
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('alerts_resolved_local_ids');
      const list: string[] = stored ? JSON.parse(stored) : [];
      if (!list.includes(alertId)) list.push(alertId);
      localStorage.setItem('alerts_resolved_local_ids', JSON.stringify(list));
      
      const storedKeys = localStorage.getItem('alerts_resolved_keys');
      const keysList: string[] = storedKeys ? JSON.parse(storedKeys) : [];
      if (!keysList.includes(conditionKey)) keysList.push(conditionKey);
      localStorage.setItem('alerts_resolved_keys', JSON.stringify(keysList));
    } catch (e) {
      console.warn("Error saving to localStorage:", e);
    }
  }
}

export async function syncAlerts(enviarCorreo: boolean = false, force: boolean = false): Promise<{ success: boolean; count: number; message: string; alerts: Alerta[] }> {
  const nowMs = Date.now();
  // Throttle background syncs to max once every 2 minutes unless forcing or sending email
  if (!force && !enviarCorreo && lastSyncResult && (nowMs - lastSyncTimestamp < 120000)) {
    return lastSyncResult;
  }

  try {
    lastSyncTimestamp = nowMs;
    const equiposSnap = await getDocs(collection(db, 'equipos'));
    const ticketsSnap = await getDocs(collection(db, 'tickets'));
    
    const equipos = equiposSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
    const tickets = ticketsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
    
    const nuevasAlertasAInsertar: any[] = [];
    const ahora = new Date();
    
    for (const e of equipos) {
      // 1. Check Warranty Expirations
      if (e.tieneGarantia !== false && e.fechaVencimientoGarantia) {
        const vDate = new Date(e.fechaVencimientoGarantia);
        const diffMs = vDate.getTime() - ahora.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        
        if (diffDays < 0) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Garantía Vencida',
            nivelAlerta: 'Alta',
            mensaje: `La garantía del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) venció hace ${Math.abs(diffDays)} días.`,
            fechaVencimiento: e.fechaVencimientoGarantia,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        } else if (diffDays <= 30) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Garantía Próxima a Vencer',
            nivelAlerta: 'Media',
            mensaje: `La garantía del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) vencerá pronto en ${diffDays} días.`,
            fechaVencimiento: e.fechaVencimientoGarantia,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        } else if (diffDays <= 60) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Garantía Próxima a Vencer',
            nivelAlerta: 'Baja',
            mensaje: `La garantía del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) vencerá en ${diffDays} días.`,
            fechaVencimiento: e.fechaVencimientoGarantia,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        }
      }
      
      // 2. Check Insurance Policy Expirations
      if (e.tienePolizaSeguro !== false && (e.vigenciaPolizaFin || e.fechaVencimientoPoliza)) {
        const pFin = e.vigenciaPolizaFin || e.fechaVencimientoPoliza;
        const pDate = new Date(pFin);
        const diffMs = pDate.getTime() - ahora.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        
        if (diffDays < 0) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Póliza de Seguro Vencida',
            nivelAlerta: 'Alta',
            mensaje: `La póliza de seguro del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) ha vencido hace ${Math.abs(diffDays)} días.`,
            fechaVencimiento: pFin,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        } else if (diffDays <= 30) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Póliza Próxima a Vencer',
            nivelAlerta: 'Media',
            mensaje: `La póliza de seguro del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) vencerá pronto en ${diffDays} días.`,
            fechaVencimiento: pFin,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        } else if (diffDays <= 60) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Póliza Próxima a Vencer',
            nivelAlerta: 'Baja',
            mensaje: `La póliza de seguro del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) vencerá en ${diffDays} días.`,
            fechaVencimiento: pFin,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        }
      }

      // 2.5. Check Antivirus Expirations
      if (e.tieneAntivirus && e.antivirusTieneVigencia !== false && e.antivirusVigencia) {
        const aDate = new Date(e.antivirusVigencia);
        const diffMs = aDate.getTime() - ahora.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        
        if (diffDays < 0) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Licencia Antivirus Vencida',
            nivelAlerta: 'Alta',
            mensaje: `El antivirus (${e.antivirusMarca || 'S/Marca'}) del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) ha vencido hace ${Math.abs(diffDays)} días y requiere renovar la licencia.`,
            fechaVencimiento: e.antivirusVigencia,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        } else if (diffDays <= 30) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Licencia Antivirus Próxima a Vencer',
            nivelAlerta: 'Media',
            mensaje: `El antivirus (${e.antivirusMarca || 'S/Marca'}) del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) vencerá pronto en ${diffDays} días (renovar licencia).`,
            fechaVencimiento: e.antivirusVigencia,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        } else if (diffDays <= 60) {
          nuevasAlertasAInsertar.push({
            equipoId: e.id,
            tipoAlerta: 'Licencia Antivirus Próxima a Vencer',
            nivelAlerta: 'Baja',
            mensaje: `El antivirus (${e.antivirusMarca || 'S/Marca'}) del equipo ${e.marca} ${e.modelo} (S/N: ${e.numeroSerie || e.serviceTag || 'S/N'}) vencerá en ${diffDays} días (renovar licencia).`,
            fechaVencimiento: e.antivirusVigencia,
            diasRestantes: diffDays,
            estado: 'Activa',
            creadaEn: ahora.toISOString()
          });
        }
      }
    }
    
    // 3. Check Tickets status
    for (const t of tickets) {
      if (t.estado && t.estado.toLowerCase() !== 'resuelto' && t.estado.toLowerCase() !== 'concluido' && t.estado.toLowerCase() !== 'cerrado') {
        const eq = equipos.find((x: any) => x.id === t.equipoId);
        const eqLabel = eq ? `${eq.marca} ${eq.modelo}` : `ID: ${t.equipoId}`;
        const stableTicketDate = t.fechaTicket || t.fechaApertura || (t.creadaEn ? t.creadaEn.split('T')[0] : 'S/F');
        nuevasAlertasAInsertar.push({
          equipoId: t.equipoId,
          tipoAlerta: 'Ticket Pendiente',
          nivelAlerta: 'Alta',
          mensaje: `Ticket pendiente de concluir (#${t.folio || 'S/Folio'}): "${t.descripcion ? (t.descripcion.length > 50 ? t.descripcion.substring(0, 47) + '...' : t.descripcion) : 'Sin detalles'}" en equipo ${eqLabel}.`,
          fechaVencimiento: stableTicketDate,
          ticketId: t.id || '',
          folio: t.folio || '',
          diasRestantes: 0,
          estado: 'Activa',
          creadaEn: ahora.toISOString()
        });
      }
    }

    const alertasActualesSnap = await getDocs(collection(db, 'alertas'));
    const alertasActuales = alertasActualesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Alerta));
    
    // Robust comparator to recognize alert equivalence across state transitions
    // (e.g. "Garantía Próxima a Vencer" -> "Garantía Vencida" still refers to the same underlying warranty condition)
    const isSameAlertCondition = (existing: Alerta, candidate: any): boolean => {
      if (existing.equipoId !== candidate.equipoId) return false;

      // 1. Warranty alerts equivalence
      const isExistingWarranty = (existing.tipoAlerta || '').toLowerCase().includes('garant');
      const isCandidateWarranty = (candidate.tipoAlerta || '').toLowerCase().includes('garant');
      if (isExistingWarranty && isCandidateWarranty) {
        return true;
      }

      // 2. Policy alerts equivalence
      const isExistingPolicy = (existing.tipoAlerta || '').toLowerCase().includes('póliz') || (existing.tipoAlerta || '').toLowerCase().includes('poliz');
      const isCandidatePolicy = (candidate.tipoAlerta || '').toLowerCase().includes('póliz') || (candidate.tipoAlerta || '').toLowerCase().includes('poliz');
      if (isExistingPolicy && isCandidatePolicy) {
        return true;
      }

      // 3. Antivirus alerts equivalence
      const isExistingAntivirus = (existing.tipoAlerta || '').toLowerCase().includes('antivirus');
      const isCandidateAntivirus = (candidate.tipoAlerta || '').toLowerCase().includes('antivirus');
      if (isExistingAntivirus && isCandidateAntivirus) {
        return true;
      }

      // 4. Ticket alerts equivalence
      const isExistingTicket = (existing.tipoAlerta || '').toLowerCase().includes('ticket');
      const isCandidateTicket = (candidate.tipoAlerta || '').toLowerCase().includes('ticket');
      if (isExistingTicket && isCandidateTicket) {
        if ((existing as any).ticketId && candidate.ticketId) {
          return (existing as any).ticketId === candidate.ticketId;
        }
        if ((existing as any).folio && candidate.folio) {
          return (existing as any).folio === candidate.folio;
        }
        return true;
      }

      // 5. Default exact type match
      return existing.tipoAlerta === candidate.tipoAlerta;
    };

    // Query permanent resolution records from Firestore
    let resolucionesSnap: any = null;
    try {
      resolucionesSnap = await getDocs(collection(db, 'resoluciones_alertas'));
    } catch (e) {
      console.debug("Could not query resoluciones_alertas:", e);
    }
    const resolvedConditionKeys = new Set<string>();
    if (resolucionesSnap && !resolucionesSnap.empty) {
      resolucionesSnap.docs.forEach((d: any) => resolvedConditionKeys.add(d.id));
    }

    // Check if the user already resolved this alert locally in localStorage
    const locallyResolvedIds = (() => {
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem('alerts_resolved_local_ids');
          return stored ? (JSON.parse(stored) as string[]) : [];
        } catch {
          return [];
        }
      }
      return [];
    })();

    if (typeof window !== 'undefined') {
      try {
        const storedKeys = localStorage.getItem('alerts_resolved_keys');
        if (storedKeys) {
          (JSON.parse(storedKeys) as string[]).forEach(k => resolvedConditionKeys.add(k));
        }
      } catch {}
    }

    // Populate resolvedConditionKeys from any existing 'Resuelta' alert documents in Firestore
    // and sync back to resoluciones_alertas for permanent cross-device remembrance
    for (const a of alertasActuales) {
      if (a.estado === 'Resuelta' || locallyResolvedIds.includes(a.id)) {
        const key = getAlertConditionKey(a);
        resolvedConditionKeys.add(key);
        setDoc(doc(db, 'resoluciones_alertas', key), {
          equipoId: a.equipoId,
          tipoAlerta: a.tipoAlerta,
          conditionKey: key,
          resueltaEn: a.creadaEn || new Date().toISOString(),
          estado: 'Resuelta'
        }, { merge: true }).catch(() => {});
      }
    }

    // If any active document in alertas belongs to an already resolved condition key or locally resolved id:
    // UPDATE IT IN FIRESTORE TO 'Resuelta' IMMEDIATELY!
    for (const a of alertasActuales) {
      if (a.estado !== 'Resuelta') {
        const condKey = getAlertConditionKey(a);
        if (resolvedConditionKeys.has(condKey) || locallyResolvedIds.includes(a.id)) {
          a.estado = 'Resuelta';
          updateDoc(doc(db, 'alertas', a.id), {
            estado: 'Resuelta',
            resueltaEn: new Date().toISOString()
          }).catch(() => {});
        }
      }
    }

    // 1. Delete ACTIVE alerts that no longer apply (e.g. warranty renewed, ticket resolved in tickets module)
    // NEVER delete alerts that the user marked as 'Resuelta', as they form the resolution audit trail.
    for (const antigua of alertasActuales) {
      if (antigua.estado === 'Resuelta') {
        continue;
      }
      
      const todaviaAplica = nuevasAlertasAInsertar.some(n => isSameAlertCondition(antigua, n));
      if (!todaviaAplica) {
        await deleteDoc(doc(db, 'alertas', antigua.id));
      }
    }
    
    // 2. Synchronize new alerts:
    // - If condition is already in resolvedConditionKeys, RESPECT RESOLUTION and NEVER CREATE!
    // - If already exists and marked as 'Resuelta' (or in locallyResolvedIds), DO NOT recreate it!
    // - If already exists and 'Activa', update days count/message in-place without duplicate insertion
    // - If it does not exist at all, add it as a new active alert
    const alertasRealmenteActivas: any[] = [];

    for (const nueva of nuevasAlertasAInsertar) {
      const condKey = getAlertConditionKey(nueva);
      if (resolvedConditionKeys.has(condKey)) {
        // Permanently resolved! Skip completely.
        continue;
      }

      const match = alertasActuales.find(a => isSameAlertCondition(a, nueva));

      if (match) {
        if (match.estado === 'Resuelta' || locallyResolvedIds.includes(match.id)) {
          // The user already marked this alert as resolved!
          // DO NOT recreate or reopen it.
          resolvedConditionKeys.add(condKey);
          continue;
        } else {
          // Update in-place if days, message or level changed slightly
          if (
            match.diasRestantes !== nueva.diasRestantes || 
            match.mensaje !== nueva.mensaje ||
            match.tipoAlerta !== nueva.tipoAlerta ||
            match.nivelAlerta !== nueva.nivelAlerta
          ) {
            await updateDoc(doc(db, 'alertas', match.id), {
              tipoAlerta: nueva.tipoAlerta,
              diasRestantes: nueva.diasRestantes,
              mensaje: nueva.mensaje,
              nivelAlerta: nueva.nivelAlerta
            });
          }
          alertasRealmenteActivas.push({ ...match, ...nueva });
        }
      } else {
        const addedRef = await addDoc(collection(db, 'alertas'), nueva);
        alertasRealmenteActivas.push({ id: addedRef.id, ...nueva });
      }
    }

    // Call dynamic notification email if specified and we indeed have alerts to report
    if (enviarCorreo && nuevasAlertasAInsertar.length > 0) {
      let adminEmails: string[] = [];
      try {
        const adminsSnap = await getDocs(
          query(
            collection(db, 'usuarios'), 
            where('rol', '==', 'Administrador'), 
            where('estado', '==', 'activo')
          )
        );
        adminEmails = adminsSnap.docs.map(doc => doc.data().correo).filter(Boolean);
      } catch (err) {
        console.warn("Could not query administrator emails dynamically:", err);
      }

      // Load specific warranty email configuration if exists
      try {
        const configSnap = await getDoc(doc(db, 'configuracion', 'alertas'));
        if (configSnap.exists()) {
          const configData = configSnap.data();
          if (configData.correoGarantia && configData.habilitarNotificaciones !== false) {
            const extraEmail = configData.correoGarantia.trim();
            if (extraEmail && !adminEmails.some(email => email.toLowerCase() === extraEmail.toLowerCase())) {
              adminEmails.push(extraEmail);
            }
          }
        }
      } catch (err) {
        console.warn("Could not query custom warranty notification email:", err);
      }

      await apiFetch('/api/alerts/notify', {
        method: 'POST',
        body: JSON.stringify({ 
          alerts: nuevasAlertasAInsertar,
          recipients: adminEmails 
        })
      });
    }

    const finalResult = { 
      success: true, 
      count: nuevasAlertasAInsertar.length, 
      message: `Sincronización de alertas realizada con éxito. Encontradas: ${nuevasAlertasAInsertar.length}.`,
      alerts: nuevasAlertasAInsertar
    };
    lastSyncResult = finalResult;
    return finalResult;
  } catch (error: any) {
    console.error("Error in syncAlerts shared service:", error);
    return {
      success: false,
      count: 0,
      message: error.message || 'Error desconocido',
      alerts: []
    };
  }
}
