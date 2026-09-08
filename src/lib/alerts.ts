import { collection, getDocs, addDoc, deleteDoc, doc, query, where, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { apiFetch } from '../services/apiClient';
import { Alerta } from '../types';

let lastSyncTimestamp = 0;
let lastSyncResult: { success: boolean; count: number; message: string; alerts: Alerta[] } | null = null;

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
        nuevasAlertasAInsertar.push({
          equipoId: t.equipoId,
          tipoAlerta: 'Ticket Pendiente',
          nivelAlerta: 'Alta',
          mensaje: `Ticket pendiente de concluir (#${t.folio || 'S/Folio'}): "${t.descripcion ? (t.descripcion.length > 50 ? t.descripcion.substring(0, 47) + '...' : t.descripcion) : 'Sin detalles'}" en equipo ${eqLabel}.`,
          fechaVencimiento: t.fechaTicket || new Date().toISOString().split('T')[0],
          diasRestantes: 0,
          estado: 'Activa',
          creadaEn: ahora.toISOString()
        });
      }
    }

    const alertasActualesSnap = await getDocs(collection(db, 'alertas'));
    const alertasActuales = alertasActualesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Alerta));
    
    // Delete ones that no longer apply
    for (const antigua of alertasActuales) {
      const todaviaAplica = nuevasAlertasAInsertar.some(n => 
        n.equipoId === antigua.equipoId && 
        n.tipoAlerta === antigua.tipoAlerta &&
        n.mensaje === antigua.mensaje
      );
      if (!todaviaAplica) {
        await deleteDoc(doc(db, 'alertas', antigua.id));
      }
    }
    
    // Insert new ones if they don't exist
    for (const nueva of nuevasAlertasAInsertar) {
      const yaExiste = alertasActuales.some(a => 
        a.equipoId === nueva.equipoId && 
        a.tipoAlerta === nueva.tipoAlerta &&
        a.mensaje === nueva.mensaje
      );
      if (!yaExiste) {
        await addDoc(collection(db, 'alertas'), nueva);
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
