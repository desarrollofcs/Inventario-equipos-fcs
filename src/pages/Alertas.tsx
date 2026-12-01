import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy, getDocs, doc, updateDoc, deleteDoc, where, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';
import { syncAlerts, markAlertAsResolved } from '../lib/alerts';
import { 
  Bell, 
  AlertCircle, 
  Clock, 
  Calendar,
  Filter,
  Search,
  ExternalLink,
  RefreshCw,
  Mail,
  Check,
  Loader2,
  Shield,
  AlertTriangle,
  Info,
  Sparkles,
  ArrowRight,
  Eye,
  MoreVertical,
  Trash2,
  X,
  FileText,
  UserCheck,
  Laptop,
  CheckCircle,
  HelpCircle,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2
} from 'lucide-react';
import { Alerta, Equipo } from '../types';
import { cn, formatDate } from '../lib/utils';
import { PageHeader, Panel, Segmented, Chip, EmptyState, btnPrimary, btnSecondary, inputBase, toneText, type Tone } from '../components/ui';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { filterAlertasByScope, filterEquiposByScope } from '../lib/permissions';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';

interface SampleDevice {
  nombre: string;
  serial: string;
  tipo: string;
  image: string;
}

interface SampleUser {
  nombre: string;
  correo: string;
  iniciales: string;
}

interface SampleBulk {
  label: string;
  subtitle: string;
  type: 'group' | 'invoice';
}

interface SampleReport {
  label: string;
  subtitle: string;
  type: 'pdf';
}

interface RichAlerta {
  id: string;
  equipoId: string;
  tipoAlerta: string;
  nivelAlerta: 'Alta' | 'Media' | 'Baja';
  mensaje: string;
  fechaVencimiento?: string;
  diasRestantes?: number;
  estado: string;
  creadaEn: string;
  // Extra decoration fields for high-fidelity rendering
  device?: SampleDevice;
  user?: SampleUser;
  bulk?: SampleBulk;
  report?: SampleReport;
  isReal?: boolean;
}

// 7 Premium, realistic sample alerts based on the requested mockup to guarantee the high-fidelity UI
const SAMPLE_ALERTAS: RichAlerta[] = [
  {
    id: "sample-1",
    equipoId: "PF89H3D",
    tipoAlerta: "Garantía Vencida",
    nivelAlerta: "Alta",
    mensaje: "La garantía del equipo venció hace 5 días.",
    fechaVencimiento: "2026-07-16",
    diasRestantes: -5,
    estado: "Activa",
    creadaEn: "2026-07-21T09:00:00.000Z",
    device: {
      nombre: "HP EliteBook 840 G9",
      serial: "PF89H3D",
      tipo: "Laptop",
      image: "https://images.unsplash.com/photo-1593642632823-8f785ba67e45?w=100&auto=format&fit=crop&q=60"
    }
  },
  {
    id: "sample-2",
    equipoId: "PF56RTY",
    tipoAlerta: "Equipo Retenido",
    nivelAlerta: "Alta",
    mensaje: "El equipo lleva 12 días en estado 'En reparación'.",
    fechaVencimiento: "2026-07-09",
    diasRestantes: -12,
    estado: "Activa",
    creadaEn: "2026-07-21T08:30:00.000Z",
    device: {
      nombre: "Lenovo ThinkPad L14",
      serial: "PF56RTY",
      tipo: "Laptop",
      image: "https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=100&auto=format&fit=crop&q=60"
    }
  },
  {
    id: "sample-3",
    equipoId: "PF23KLM",
    tipoAlerta: "Garantía por Vencer",
    nivelAlerta: "Media",
    mensaje: "La garantía vence pronto en 18 días.",
    fechaVencimiento: "2026-08-08",
    diasRestantes: 18,
    estado: "Activa",
    creadaEn: "2026-07-20T14:20:00.000Z",
    device: {
      nombre: "Dell Latitude 5420",
      serial: "PF23KLM",
      tipo: "Laptop",
      image: "https://images.unsplash.com/photo-1541807084-5c52b6b3adef?w=100&auto=format&fit=crop&q=60"
    }
  },
  {
    id: "sample-4",
    equipoId: "PF99WSX",
    tipoAlerta: "Mantenimiento Pendiente",
    nivelAlerta: "Media",
    mensaje: "8 equipos no tienen registro de mantenimiento en 12 meses.",
    fechaVencimiento: "2026-07-21",
    diasRestantes: 0,
    estado: "Activa",
    creadaEn: "2026-07-21T07:15:00.000Z",
    bulk: {
      label: "8 Equipos TI",
      subtitle: "Ver listado",
      type: "group"
    }
  },
  {
    id: "sample-5",
    equipoId: "user-carlos",
    tipoAlerta: "Invitación Pendiente",
    nivelAlerta: "Baja",
    mensaje: "Carlos Ruiz no ha aceptado la invitación desde hace 12 días.",
    fechaVencimiento: "2026-07-09",
    diasRestantes: -12,
    estado: "Activa",
    creadaEn: "2026-07-19T11:40:00.000Z",
    user: {
      nombre: "Carlos Ruiz",
      correo: "cruiz@fundacioncarlosslim.org",
      iniciales: "CR"
    }
  },
  {
    id: "sample-6",
    equipoId: "invoice-missing",
    tipoAlerta: "Información Incompleta",
    nivelAlerta: "Baja",
    mensaje: "5 equipos comprados recientemente no tienen factura cargada.",
    fechaVencimiento: "2026-07-21",
    diasRestantes: 0,
    estado: "Activa",
    creadaEn: "2026-07-21T06:30:00.000Z",
    bulk: {
      label: "5 Facturas Faltantes",
      subtitle: "Cargar PDF",
      type: "invoice"
    }
  },
  {
    id: "sample-7",
    equipoId: "report-may",
    tipoAlerta: "Reporte Mensual",
    nivelAlerta: "Baja",
    mensaje: "El reporte mensual de inventario de mayo ya está listo.",
    fechaVencimiento: "2026-07-21",
    diasRestantes: 0,
    estado: "Activa",
    creadaEn: "2026-07-21T06:00:00.000Z",
    report: {
      label: "Reporte Mayo 2026",
      subtitle: "Descargar PDF",
      type: "pdf"
    }
  }
];

export default function Alertas() {
  const { isAdmin, isSupport, user, userData } = useAuth();
  const [rawDbAlerts, setRawDbAlerts] = useState<Alerta[]>([]);
  const [rawEquipos, setRawEquipos] = useState<Equipo[]>([]);

  // Strict scope filtering
  const equipos = React.useMemo(() => {
    return filterEquiposByScope(userData, rawEquipos, user?.email);
  }, [userData, rawEquipos, user?.email]);

  const dbAlerts = React.useMemo(() => {
    return filterAlertasByScope(userData, rawDbAlerts, equipos, user?.email);
  }, [userData, rawDbAlerts, equipos, user?.email]);

  const [allMergedAlerts, setAllMergedAlerts] = useState<RichAlerta[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'Todas' | 'Críticas' | 'Pendientes' | 'Informativas' | 'Resueltas'>('Todas');
  const [searchQuery, setSearchQuery] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Custom Email notification settings for Warranty Expiration
  const [correoGarantia, setCorreoGarantia] = useState('');
  const [diasAnticipacionGarantia, setDiasAnticipacionGarantia] = useState(30);
  const [habilitarNotificaciones, setHabilitarNotificaciones] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configSavedMessage, setConfigSavedMessage] = useState<string | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  
  // Local interaction states to persist simulation changes securely without complex backend side-effects
  const [resolvedLocalIds, setResolvedLocalIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('alerts_resolved_local_ids');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [deletedLocalIds, setDeletedLocalIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('alerts_deleted_local_ids');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Actividad registrada durante esta sesión (sin eventos precargados de ejemplo)
  const [recentActivity, setRecentActivity] = useState<Array<{ id: string, text: string, time: string, type: 'info' | 'success' | 'warning' | 'error' }>>([]);

  // AI Summary panel states
  const [aiSummary, setAiSummary] = useState<string>(() => {
    return localStorage.getItem('alerts_ai_summary') || '';
  });
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Selected Alert for the slideover detail panel
  const [selectedAlert, setSelectedAlert] = useState<RichAlerta | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Save interactions to localStorage
  useEffect(() => {
    localStorage.setItem('alerts_resolved_local_ids', JSON.stringify(resolvedLocalIds));
  }, [resolvedLocalIds]);

  useEffect(() => {
    localStorage.setItem('alerts_deleted_local_ids', JSON.stringify(deletedLocalIds));
  }, [deletedLocalIds]);

  // Load email notification config
  useEffect(() => {
    const fetchAlertsConfig = async () => {
      try {
        const configSnap = await getDoc(doc(db, 'configuracion', 'alertas'));
        if (configSnap.exists()) {
          const data = configSnap.data();
          setCorreoGarantia(data.correoGarantia || user?.email || '');
          setDiasAnticipacionGarantia(data.diasAnticipacionGarantia || 30);
          setHabilitarNotificaciones(data.habilitarNotificaciones !== false);
        } else {
          setCorreoGarantia(user?.email || '');
        }
      } catch (err) {
        console.error("Error al cargar la configuración de alertas:", err);
      }
    };
    
    if (user) {
      fetchAlertsConfig();
    }
  }, [user]);

  const guardarConfiguracionAlertas = async () => {
    setIsSavingConfig(true);
    setConfigSavedMessage(null);
    try {
      await setDoc(doc(db, 'configuracion', 'alertas'), {
        correoGarantia: correoGarantia.trim(),
        diasAnticipacionGarantia: Number(diasAnticipacionGarantia),
        habilitarNotificaciones,
        actualizadoEn: new Date().toISOString()
      }, { merge: true });
      
      setConfigSavedMessage("Configuración guardada correctamente.");
      setTimeout(() => setConfigSavedMessage(null), 4000);
    } catch (err: any) {
      console.error("Error al guardar la configuración de alertas:", err);
      setConfigSavedMessage(`Error al guardar: ${err.message}`);
    } finally {
      setIsSavingConfig(false);
    }
  };

  const enviarCorreoDePrueba = async () => {
    setTestingEmail(true);
    setTestEmailResult(null);
    try {
      // Find all alerts related to warranty expirations
      const warrantyAlerts = allMergedAlerts.filter(a => 
        (a.tipoAlerta.toLowerCase().includes("garantía") || a.tipoAlerta.toLowerCase().includes("garantia")) && a.estado !== 'Resuelta'
      );

      if (warrantyAlerts.length === 0) {
        // If there are no active warranty alerts, generate a mockup alert
        warrantyAlerts.push({
          id: "test-warranty-alert",
          equipoId: "TEST-S/N-999",
          tipoAlerta: "Garantía Próxima a Vencer (PRUEBA)",
          nivelAlerta: "Media",
          mensaje: "ESTE ES UN CORREO DE PRUEBA de la Fundación Carlos Slim. La garantía del equipo HP ProBook vencerá pronto en 15 días.",
          fechaVencimiento: new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split('T')[0],
          diasRestantes: 15,
          estado: "Activa",
          creadaEn: new Date().toISOString()
        });
      }

      const response = await apiFetch('/api/alerts/notify', {
        method: 'POST',
        body: JSON.stringify({
          alerts: warrantyAlerts,
          recipients: [correoGarantia.trim() || user?.email || 'desarrollo@desarrollofcs.mx']
        })
      });

      const data = await response.json();
      if (response.ok && data.success) {
        setTestEmailResult({
          type: 'success',
          message: `¡Correo enviado! Recibido por: ${data.recipient}. Modo: ${data.mode === 'real' ? 'Real (SMTP)' : 'Simulado en consola'}.`
        });
      } else {
        throw new Error(data.message || "Error al enviar la notificación.");
      }
    } catch (err: any) {
      console.error("Error al enviar correo de prueba:", err);
      setTestEmailResult({
        type: 'error',
        message: `Fallo al enviar correo de prueba: ${err.message || 'Error desconocido'}`
      });
    } finally {
      setTestingEmail(false);
    }
  };

  // Sync real-time Firestore alerts and equipments
  useEffect(() => {
    const qAlerts = query(collection(db, 'alertas'), orderBy('creadaEn', 'desc'));
    const unsubscribeAlerts = onSnapshot(qAlerts, (snap) => {
      const liveAlerts = snap.docs.map(doc => ({ id: doc.id, ...doc.data(), isReal: true } as any));
      setRawDbAlerts(liveAlerts);
      setLoading(false);
    }, (err) => {
      console.error("Firestore alerts subscription error:", err);
      setLoading(false);
    });

    const unsubscribeEquipos = onSnapshot(collection(db, 'equipos'), (snap) => {
      setRawEquipos(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Equipo)));
    }, (err) => {
      console.error("Firestore equipos subscription error:", err);
    });

    return () => {
      unsubscribeAlerts();
      unsubscribeEquipos();
    };
  }, []);

  // Merge sample alerts with Firestore database alerts
  useEffect(() => {
    // Standardize database alerts and map them into the premium RichAlerta layout structures
    const processedDbAlerts: RichAlerta[] = dbAlerts.map(da => {
      // Map levels: Alta -> Críticas, Media -> Pendientes, Baja -> Informativas
      let resolvedNivel: 'Alta' | 'Media' | 'Baja' = 'Baja';
      if (da.nivelAlerta === 'Alta') resolvedNivel = 'Alta';
      if (da.nivelAlerta === 'Media') resolvedNivel = 'Media';

      // Detect if it is a ticket, warranty, or insurance alert to add a matching rich decoration
      const isTicket = da.tipoAlerta?.toLowerCase().includes('ticket');
      const isWarranty = da.tipoAlerta?.toLowerCase().includes('garantía');
      const isAntivirus = da.tipoAlerta?.toLowerCase().includes('antivirus');

      let deviceDecoration: SampleDevice | undefined = undefined;
      let bulkDecoration: SampleBulk | undefined = undefined;

      // Find real equipment from the state to provide true details
      const realEquipo = equipos.find(eq => eq.id === da.equipoId || eq.numeroSerie === da.equipoId || eq.serviceTag === da.equipoId);

      if (realEquipo) {
        deviceDecoration = {
          nombre: `${realEquipo.marca} ${realEquipo.modelo}`,
          serial: realEquipo.numeroSerie || realEquipo.serviceTag || realEquipo.id,
          tipo: "Laptop",
          image: "https://images.unsplash.com/photo-1541807084-5c52b6b3adef?w=100&auto=format&fit=crop&q=60"
        };
      } else if (isTicket) {
        bulkDecoration = {
          label: da.tipoAlerta || "Ticket Abierto",
          subtitle: "Ver Ticket",
          type: "group"
        };
      } else if (isWarranty || isAntivirus) {
        deviceDecoration = {
          nombre: isWarranty ? "Equipo TI de Inventario" : "Equipo Protegido",
          serial: da.equipoId || "S/N",
          tipo: "Laptop",
          image: "https://images.unsplash.com/photo-1541807084-5c52b6b3adef?w=100&auto=format&fit=crop&q=60"
        };
      }

      return {
        id: da.id,
        equipoId: da.equipoId,
        tipoAlerta: da.tipoAlerta || "Notificación de Sistema",
        nivelAlerta: resolvedNivel,
        mensaje: da.mensaje || "",
        fechaVencimiento: da.fechaVencimiento,
        diasRestantes: da.diasRestantes,
        estado: da.estado || "Activa",
        creadaEn: da.creadaEn || new Date().toISOString(),
        device: deviceDecoration,
        bulk: bulkDecoration,
        isReal: true
      };
    });

    // Merge databases with sample templates, filtering out deleted ones
    const activeSampleAlerts = SAMPLE_ALERTAS.filter(sa => !deletedLocalIds.includes(sa.id)).map(sa => {
      if (resolvedLocalIds.includes(sa.id)) {
        return { ...sa, estado: 'Resuelta' };
      }
      return sa;
    });

    const activeDbAlerts = processedDbAlerts.filter(da => !deletedLocalIds.includes(da.id)).map(da => {
      if (resolvedLocalIds.includes(da.id)) {
        return { ...da, estado: 'Resuelta' };
      }
      return da;
    });

    // If the user has any real equipment in their inventory, do not show mock alerts!
    // This ensures only 100% real alerts from their actual inventory are displayed.
    // If they have no equipment (clean demo state), show sample alerts.
    // Solo alertas reales: las plantillas de ejemplo ya no se muestran nunca.
    void activeSampleAlerts;
    setAllMergedAlerts(activeDbAlerts);
  }, [dbAlerts, equipos, resolvedLocalIds, deletedLocalIds]);

  // Automatically ensure all locally resolved alerts and resolved conditions are permanently marked 'Resuelta' in Firestore
  useEffect(() => {
    if (!dbAlerts || dbAlerts.length === 0) return;

    const storedResolvedIds = (() => {
      try {
        const s = localStorage.getItem('alerts_resolved_local_ids');
        return s ? (JSON.parse(s) as string[]) : [];
      } catch {
        return [];
      }
    })();

    if (storedResolvedIds.length === 0) return;

    // Find any alerts that are locally resolved but still not 'Resuelta' in Firestore
    const uncommittedResolved = dbAlerts.filter(a => storedResolvedIds.includes(a.id) && a.estado !== 'Resuelta');

    if (uncommittedResolved.length > 0) {
      uncommittedResolved.forEach(a => {
        markAlertAsResolved(a.id, a.equipoId, a.tipoAlerta || '', user?.email || 'Usuario');
      });
    }
  }, [dbAlerts, user?.email]);

  // Synchronize alerts with Firestore database and dispatch emails
  const sincronizarYEnviarAlertas = async (enviarCorreo = true) => {
    setSyncing(true);
    setSyncResult(null);
    try {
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
        console.warn("No se pudieron obtener correos de administradores:", err);
      }

      const res = await syncAlerts(enviarCorreo);
      if (res.success) {
        // Track action in timeline
        const nowStr = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
        setRecentActivity(prev => [
          {
            id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            text: `Sincronización manual realizada con éxito. Encontradas: ${res.count} alertas.`,
            time: `Hoy, ${nowStr}`,
            type: 'success'
          },
          ...prev
        ]);

        if (enviarCorreo && res.count > 0) {
          const emailsText = adminEmails.length > 0 ? adminEmails.join(', ') : 'ejmora@fundacioncarlosslim.org';
          setSyncResult({
            type: 'success',
            message: `¡Sincronización realizada! Se enviaron las ${res.count} alertas al correo de los administradores: ${emailsText}.`
          });
        } else {
          setSyncResult({
            type: 'success',
            message: 'Sincronización completada. El inventario de garantías, pólizas y tickets está completamente actualizado.'
          });
        }
      } else {
        setSyncResult({
          type: 'error',
          message: `No se pudo sincronizar: ${res.message || 'el servidor no dio más detalles. Intenta de nuevo en unos minutos.'}`
        });
      }
    } catch (err: any) {
      console.error("Error al sincronizar alertas:", err);
      setSyncResult({
        type: 'error',
        message: `No se pudo sincronizar: ${err.message || 'revisa tu conexión e intenta de nuevo.'}`
      });
    } finally {
      setSyncing(false);
    }
  };

  // Generate dynamic executive AI Summary using the Gemini API endpoint
  const generarResumenConIA = async () => {
    setGeneratingAi(true);
    setAiError(null);
    try {
      // 1. Fetch live equipos and tickets to provide true grounded data to the AI model
      const [equiposSnap, ticketsSnap] = await Promise.all([
        getDocs(collection(db, 'equipos')),
        getDocs(collection(db, 'tickets'))
      ]);

      const equipos = equiposSnap.docs.map(doc => doc.data());
      const tickets = ticketsSnap.docs.map(doc => doc.data());

      // 2. Call the server-side proxy endpoint
      const response = await apiFetch('/api/dashboard/ai-interpret', {
        method: 'POST',
        body: JSON.stringify({ equipos, tickets })
      });

      if (!response.ok) {
        throw new Error("El servidor de IA retornó un error de procesamiento.");
      }

      const data = await response.json();
      if (data.interpretation) {
        setAiSummary(data.interpretation);
        localStorage.setItem('alerts_ai_summary', data.interpretation);
        
        // Add activity record
        const nowStr = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
        setRecentActivity(prev => [
          {
            id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            text: 'Análisis de vulnerabilidad generado con Inteligencia Artificial.',
            time: `Hoy, ${nowStr}`,
            type: 'info'
          },
          ...prev
        ]);
      } else {
        throw new Error("No se pudo obtener el texto de la respuesta de la IA.");
      }
    } catch (err: any) {
      console.error("Error al generar resumen con IA:", err);
      setAiError(err.message || "No se pudo comunicar con el agente analítico de IA.");
      
      // Fallback to high-quality dynamic text based on actual active alerts
      const activeCriticas = allMergedAlerts.filter(a => a.nivelAlerta === 'Alta' && a.estado !== 'Resuelta');
      const activePendientes = allMergedAlerts.filter(a => a.nivelAlerta === 'Media' && a.estado !== 'Resuelta');
      const activeInformativas = allMergedAlerts.filter(a => a.nivelAlerta === 'Baja' && a.estado !== 'Resuelta');

      let fallbackAnalysis = `### Resumen de Vulnerabilidades TI\n\n`;
      if (activeCriticas.length > 0) {
        fallbackAnalysis += `* **Crítico (Alta prioridad):** Se detectaron **${activeCriticas.length} alertas críticas** de nivel de servicio que requieren atención inmediata:\n`;
        activeCriticas.slice(0, 3).forEach(c => {
          fallbackAnalysis += `  - ${c.mensaje}\n`;
        });
      } else {
        fallbackAnalysis += `* **Crítico (Alta prioridad):** No se detectaron vulnerabilidades críticas de garantía o de pólizas de seguros vencidas.\n`;
      }

      if (activePendientes.length > 0) {
        fallbackAnalysis += `* **Pendiente (Media prioridad):** Se encontraron **${activePendientes.length} alertas pendientes** que requieren seguimiento preventivo de mantenimiento o renovación de licencias:\n`;
        activePendientes.slice(0, 3).forEach(p => {
          fallbackAnalysis += `  - ${p.mensaje}\n`;
        });
      } else {
        fallbackAnalysis += `* **Pendiente (Media prioridad):** Todos los equipos están al día con sus cronogramas de mantenimiento preventivo y antivirus.\n`;
      }

      if (activeInformativas.length > 0) {
        fallbackAnalysis += `* **Informativo (Baja prioridad):** Existen **${activeInformativas.length} registros informativos** sobre invitaciones o documentación incompleta en el catálogo de adquisiciones.\n`;
      } else {
        fallbackAnalysis += `* **Informativo (Baja prioridad):** No hay pendientes administrativos o de carga de facturas en el catálogo.\n`;
      }

      fallbackAnalysis += `\n### Recomendación de Gestión de Inventario\n`;
      if (activeCriticas.length > 0 || activePendientes.length > 0) {
        fallbackAnalysis += `Implementar un plan de extensiones para los activos señalados y programar a la brevedad la conclusión de los tickets abiertos correspondientes.`;
      } else {
        fallbackAnalysis += `Mantener el monitoreo continuo. El parque tecnológico se encuentra actualmente en un estado óptimo y completamente asegurado.`;
      }
      
      setAiSummary(fallbackAnalysis);
      localStorage.setItem('alerts_ai_summary', fallbackAnalysis);
    } finally {
      setGeneratingAi(false);
    }
  };

  // Perform alert resolution (works seamlessly for both real Firestore docs and simulated sample templates)
  const handleResolveAlert = async (alert: RichAlerta) => {
    const nowStr = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    
    // Immediate optimistic update so it vanishes from active views without lag
    setResolvedLocalIds(prev => Array.from(new Set([...prev, alert.id])));
    setRawDbAlerts(prev => prev.map(a => a.id === alert.id ? { ...a, estado: 'Resuelta', resueltaEn: new Date().toISOString() } : a));

    if (alert.isReal) {
      await markAlertAsResolved(alert.id, alert.equipoId, alert.tipoAlerta, user?.email || 'Usuario');
      setRecentActivity(prev => [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          text: `Alerta resuelta: ${alert.tipoAlerta} (${alert.equipoId}). Removida del panel activo.`,
          time: `Hoy, ${nowStr}`,
          type: 'success'
        },
        ...prev
      ]);
    } else {
      // Simulate resolution for sample templates
      setRecentActivity(prev => [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          text: `Alerta resuelta: ${alert.tipoAlerta} en equipo ${alert.equipoId}. Removida del panel activo.`,
          time: `Hoy, ${nowStr}`,
          type: 'success'
        },
        ...prev
      ]);
    }
    
    window.dispatchEvent(new Event('alerts-updated'));
    setSelectedAlert(null);
    setActiveMenuId(null);
  };

  // Perform alert deletion/discard (local and remote)
  const handleDeleteAlert = async (alert: RichAlerta) => {
    const nowStr = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    
    if (alert.isReal) {
      try {
        const docRef = doc(db, 'alertas', alert.id);
        await deleteDoc(docRef);
        setRecentActivity(prev => [
          {
            id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            text: `Alerta real eliminada permanentemente.`,
            time: `Hoy, ${nowStr}`,
            type: 'warning'
          },
          ...prev
        ]);
      } catch (err) {
        console.error("Error al eliminar alerta:", err);
      }
    } else {
      // Simulate deletion for sample templates
      setDeletedLocalIds(prev => [...prev, alert.id]);
      setRecentActivity(prev => [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          text: `Alerta descartada del Centro de Control.`,
          time: `Hoy, ${nowStr}`,
          type: 'warning'
        },
        ...prev
      ]);
    }
    
    setSelectedAlert(null);
    setActiveMenuId(null);
  };

  // Run a background silent sync on first load for Support roles to keep information fresh
  useEffect(() => {
    if (isSupport) {
      sincronizarYEnviarAlertas(false);
    }
  }, [isSupport]);

  // Statistics calculations based on merged live states
  const totalCriticas = allMergedAlerts.filter(a => a.nivelAlerta === 'Alta' && a.estado !== 'Resuelta').length;
  const totalPendientes = allMergedAlerts.filter(a => a.nivelAlerta === 'Media' && a.estado !== 'Resuelta').length;
  const totalInformativas = allMergedAlerts.filter(a => a.nivelAlerta === 'Baja' && a.estado !== 'Resuelta').length;
  const totalResueltas = allMergedAlerts.filter(a => a.estado === 'Resuelta').length;
  const grandTotalActive = totalCriticas + totalPendientes + totalInformativas;

  // Filter combined alerts by active tab and search text
  const filteredAlerts = allMergedAlerts.filter(alerta => {
    // 1. Tab filtering
    if (activeTab === 'Críticas' && (alerta.nivelAlerta !== 'Alta' || alerta.estado === 'Resuelta')) return false;
    if (activeTab === 'Pendientes' && (alerta.nivelAlerta !== 'Media' || alerta.estado === 'Resuelta')) return false;
    if (activeTab === 'Informativas' && (alerta.nivelAlerta !== 'Baja' || alerta.estado === 'Resuelta')) return false;
    if (activeTab === 'Resueltas' && alerta.estado !== 'Resuelta') return false;
    if (activeTab === 'Todas' && alerta.estado === 'Resuelta') return false; // Default list shows active ones

    // 2. Search query filtering
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const matchMsg = alerta.mensaje.toLowerCase().includes(query);
      const matchTipo = alerta.tipoAlerta.toLowerCase().includes(query);
      const matchEq = alerta.equipoId.toLowerCase().includes(query);
      const matchDeviceName = alerta.device?.nombre?.toLowerCase().includes(query);
      const matchUserName = alerta.user?.nombre?.toLowerCase().includes(query);

      return matchMsg || matchTipo || matchEq || matchDeviceName || matchUserName;
    }

    return true;
  });

  // Pagination processing
  const totalPages = Math.ceil(filteredAlerts.length / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedAlerts = filteredAlerts.slice(startIndex, startIndex + itemsPerPage);

  // Bandeja: agrupación por urgencia y alerta enfocada
  const [focoId, setFocoId] = useState<string | null>(null);
  const grupos = (() => {
    const orden = activeTab === 'Resueltas'
      ? [{ titulo: 'Atendidas', test: () => true }]
      : [
          { titulo: 'Vencidas', test: (a: RichAlerta) => typeof a.diasRestantes === 'number' && a.diasRestantes < 0 },
          { titulo: 'Próximos 7 días', test: (a: RichAlerta) => typeof a.diasRestantes === 'number' && a.diasRestantes >= 0 && a.diasRestantes <= 7 },
          { titulo: 'Este mes', test: (a: RichAlerta) => typeof a.diasRestantes === 'number' && a.diasRestantes > 7 && a.diasRestantes <= 30 },
          { titulo: 'Más adelante', test: (a: RichAlerta) => typeof a.diasRestantes !== 'number' || a.diasRestantes > 30 },
        ];
    const nivelPeso = { Alta: 0, Media: 1, Baja: 2 } as const;
    const ordenadas = [...filteredAlerts].sort(
      (a, b) => nivelPeso[a.nivelAlerta] - nivelPeso[b.nivelAlerta] || (a.diasRestantes ?? 999) - (b.diasRestantes ?? 999)
    );
    const usados = new Set<string>();
    return orden
      .map((g) => {
        const items = ordenadas.filter((a) => !usados.has(a.id) && g.test(a));
        items.forEach((a) => usados.add(a.id));
        return { titulo: g.titulo, items };
      })
      .filter((g) => g.items.length > 0);
  })();
  const alertaFoco = filteredAlerts.find((a) => a.id === focoId) || grupos[0]?.items[0] || null;
  const nivelTone = (n: RichAlerta['nivelAlerta']): Tone => (n === 'Alta' ? 'red' : n === 'Media' ? 'amber' : 'gray');
  const iconTone: Record<Tone, string> = {
    red: 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400',
    gray: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
    green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400',
    blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
    navy: 'bg-fcs-navy text-white',
  };
  const iconoAlerta = (a: RichAlerta) => {
    const t = (a.tipoAlerta || '').toLowerCase();
    if (t.includes('garant')) return <ShieldCheck size={18} />;
    if (t.includes('póliza') || t.includes('poliza')) return <FileText size={18} />;
    if (t.includes('antivirus')) return <ShieldAlert size={18} />;
    if (t.includes('usuario') || t.includes('invitación')) return <UserCheck size={18} />;
    if (t.includes('mantenimiento') || t.includes('ticket')) return <Clock size={18} />;
    return <Bell size={18} />;
  };
  const cuandoAlerta = (a: RichAlerta) => {
    if (a.estado === 'Resuelta') return 'Atendida';
    const d = a.diasRestantes;
    if (typeof d !== 'number') return a.creadaEn ? formatDate(a.creadaEn) : '';
    if (d < 0) return Math.abs(d) === 1 ? 'Hace 1 día' : `Hace ${Math.abs(d)} días`;
    if (d === 0) return 'Hoy';
    return d === 1 ? 'Mañana' : `En ${d} días`;
  };
  const relacionadoAlerta = (a: RichAlerta) => {
    if (a.device) return `${a.device.nombre}${a.device.serial ? `, ${a.device.serial}` : ''}`;
    if (a.user) return a.user.nombre;
    if (a.bulk) return a.bulk.label;
    if (a.report) return a.report.label;
    return a.equipoId || 'Sin relación';
  };

  // Helper to highlight key days/dates in alert details dynamically
  const formatDetailText = (text: string) => {
    // Highlight pattern like "5 días", "12 días", "18 días", "venció", "vencerá" with elegant styled bold tags
    const words = text.split(/(\d+\s+días|venció|vencerá|garantía|mantenimiento)/gi);
    return (
      <span className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed font-sans block mt-0.5">
        {words.map((word, idx) => {
          const lower = word.toLowerCase();
          if (/\d+\s+días/.test(lower) || lower === 'venció' || lower === 'vencerá') {
            return (
              <span key={idx} className={cn(
                "font-extrabold px-1.5 py-0.5 rounded text-[11px]",
                lower.includes('venció') || lower.includes('5') || lower.includes('12')
                  ? "bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/60" 
                  : "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/60"
              )}>
                {word}
              </span>
            );
          }
          if (lower === 'garantía' || lower === 'mantenimiento') {
            return <strong key={idx} className="font-semibold text-slate-700 dark:text-slate-200">{word}</strong>;
          }
          return word;
        })}
      </span>
    );
  };

  return (
    <div className="space-y-6 pb-16">
      <PageHeader
        title="Alertas"
        subtitle={
          grandTotalActive === 0
            ? 'No hay alertas sin atender'
            : `${grandTotalActive} sin atender${totalCriticas > 0 ? `, ${totalCriticas} de prioridad alta` : ''}`
        }
        actions={
          <>
            {isAdmin && (
              <a href="#avisos-correo" className={btnSecondary}>
                <Mail size={16} />
                Avisos por correo
              </a>
            )}
            <button type="button" onClick={() => sincronizarYEnviarAlertas(true)} disabled={syncing} className={btnSecondary}>
              <RefreshCw size={16} className={cn(syncing && 'animate-spin')} />
              {syncing ? 'Sincronizando' : 'Sincronizar ahora'}
            </button>
          </>
        }
      />

      {/* Operation messages */}
      {syncResult && (
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            "p-5 rounded-2xl border flex items-start gap-3.5 text-sm transition-all shadow-sm",
            syncResult.type === 'success' 
              ? "bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200" 
              : "bg-red-50/70 dark:bg-red-950/40 border-red-100 dark:border-red-800 text-red-900 dark:text-red-200"
          )}
        >
          {syncResult.type === 'success' ? (
            <div className="rounded-xl bg-emerald-600 text-white p-2 shrink-0 shadow-sm shadow-emerald-500/20">
              <Check size={16} className="stroke-[2.5]" />
            </div>
          ) : (
            <div className="rounded-xl bg-red-600 text-white p-2 shrink-0 shadow-sm shadow-red-500/20">
              <AlertCircle size={16} className="stroke-[2.5]" />
            </div>
          )}
          <div className="flex-1">
            <span className="font-extrabold block text-sm mb-0.5">
              {syncResult.type === 'success' ? 'Operación de Control Exitosa' : 'Aviso de Sincronización'}
            </span>
            <p className="leading-relaxed text-xs opacity-90">{syncResult.message}</p>
          </div>
          <button 
            onClick={() => setSyncResult(null)}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-black px-2 py-1 text-xs cursor-pointer transition-all"
          >
            ✕
          </button>
        </motion.div>
      )}

      {/* Bandeja: lista agrupada por urgencia y detalle */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <Panel aria-label="Bandeja de alertas" className="overflow-hidden">
          <div className="flex flex-col gap-3 p-4">
            <Segmented
              label="Filtrar por prioridad"
              size="sm"
              className="w-full [&>button]:flex-1"
              value={activeTab}
              onChange={(v) => { setActiveTab(v); setCurrentPage(1); }}
              options={[
                { value: 'Todas', label: 'Todas', count: grandTotalActive },
                { value: 'Críticas', label: 'Alta', count: totalCriticas },
                { value: 'Pendientes', label: 'Media', count: totalPendientes },
                { value: 'Informativas', label: 'Baja', count: totalInformativas },
                { value: 'Resueltas', label: 'Atendidas', count: totalResueltas },
              ]}
            />
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Buscar alertas"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por equipo, tipo o mensaje"
                className={cn(inputBase, 'w-full pl-10 pr-4')}
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-3 border-t border-slate-100 dark:border-slate-800 py-14 text-sm text-slate-500">
              <Loader2 size={18} className="animate-spin text-blue-600" />
              Cargando alertas
            </div>
          ) : grupos.length === 0 ? (
            <div className="border-t border-slate-100 dark:border-slate-800">
              <EmptyState title={activeTab === 'Resueltas' ? 'Aún no hay alertas atendidas' : 'Todo en orden'} icon={<CheckCircle2 size={22} />}>
                {activeTab === 'Resueltas' ? 'Las alertas que marques como atendidas aparecerán aquí.' : 'No hay alertas sin atender con este filtro.'}
              </EmptyState>
            </div>
          ) : (
            grupos.map((g) => (
              <div key={g.titulo}>
                <h2 className="border-y border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-850/60 px-5 py-2.5 text-[13px] font-semibold text-slate-600 dark:text-slate-300">
                  {g.titulo} <span className="font-normal text-slate-500 dark:text-slate-400">{g.items.length}</span>
                </h2>
                <ul>
                  {g.items.map((a) => {
                    const on = alertaFoco?.id === a.id;
                    const tone = nivelTone(a.nivelAlerta);
                    return (
                      <li key={a.id} className="border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                        <button
                          type="button"
                          aria-current={on ? 'true' : undefined}
                          onClick={() => setFocoId(a.id)}
                          className={cn(
                            'flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors cursor-pointer',
                            on ? 'bg-blue-50 shadow-[inset_3px_0_0_var(--color-blue-600)] dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          )}
                        >
                          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', iconTone[tone])}>
                            {iconoAlerta(a)}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{a.tipoAlerta}</span>
                              <span className={cn('shrink-0 text-xs font-semibold', a.estado === 'Resuelta' ? 'text-slate-500 dark:text-slate-400' : toneText[tone])}>
                                {cuandoAlerta(a)}
                              </span>
                            </span>
                            <span className="truncate text-[13px] text-slate-500 dark:text-slate-400">{relacionadoAlerta(a)}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </Panel>

        {alertaFoco ? (
          <Panel as="article" aria-labelledby="alerta-foco-titulo" className="overflow-hidden lg:sticky lg:top-24">
            <div className="border-b border-slate-100 dark:border-slate-800 p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={nivelTone(alertaFoco.nivelAlerta)}>Prioridad {alertaFoco.nivelAlerta.toLowerCase()}</Chip>
                {alertaFoco.estado === 'Resuelta' && <Chip tone="green">Atendida</Chip>}
              </div>
              <h2 id="alerta-foco-titulo" className="mt-3.5 text-[32px] leading-[1.05] font-bold text-slate-900 dark:text-white text-display">
                {alertaFoco.tipoAlerta}
              </h2>
              <p className="mt-2.5 max-w-[62ch] text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">{alertaFoco.mensaje}</p>
            </div>
            <dl className="grid gap-x-6 gap-y-4 border-b border-slate-100 dark:border-slate-800 p-6 sm:grid-cols-3 sm:px-7">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Relacionado con</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{relacionadoAlerta(alertaFoco)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Fecha límite</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                  {alertaFoco.fechaVencimiento ? formatDate(alertaFoco.fechaVencimiento) : 'Sin fecha'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Creada</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                  {alertaFoco.creadaEn ? formatDate(alertaFoco.creadaEn) : 'Sin registro'}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2.5 p-6 sm:px-7">
              {alertaFoco.estado !== 'Resuelta' && isSupport && (
                <button type="button" onClick={() => handleResolveAlert(alertaFoco)} className={btnPrimary}>
                  <CheckCircle2 size={16} />
                  Marcar como atendida
                </button>
              )}
              {alertaFoco.device?.serial && (
                <Link to={`/equipos?search=${encodeURIComponent(alertaFoco.device.serial)}`} className={btnSecondary}>
                  <Laptop size={16} />
                  Ver equipo
                </Link>
              )}
              <button type="button" onClick={() => setSelectedAlert(alertaFoco)} className={btnSecondary}>
                Ver pasos sugeridos
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleDeleteAlert(alertaFoco)}
                  className={cn(btnSecondary, 'text-red-700 dark:text-red-400')}
                >
                  <Trash2 size={16} />
                  Eliminar
                </button>
              )}
            </div>
          </Panel>
        ) : (
          <Panel className="hidden lg:block">
            <EmptyState title="Elige una alerta" icon={<Bell size={22} />}>
              Su detalle y las acciones disponibles aparecerán aquí.
            </EmptyState>
          </Panel>
        )}
      </div>

      <div id="avisos-correo" className="grid items-start gap-6 scroll-mt-24 lg:grid-cols-12">
          {/* Left Column: Resumen con IA & Actividad Reciente */}
          <div className={cn("space-y-6", isAdmin ? "lg:col-span-7" : "lg:col-span-12")}>
            {/* Resumen con IA Card */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-6 shadow-2xs relative overflow-hidden">
              <div className="absolute top-0 right-0 h-20 w-24 bg-gradient-to-bl from-blue-50 dark:from-blue-950/40 to-transparent opacity-60 rounded-bl-full pointer-events-none" />
              
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                  <Sparkles size={16} className="text-blue-500 fill-blue-500/10 stroke-[2.25]" />
                  <span>Resumen con IA (Beta)</span>
                </h3>
                
                <button
                  onClick={generarResumenConIA}
                  disabled={generatingAi}
                  className="flex items-center gap-1 text-[10px] font-extrabold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100/80 dark:hover:bg-blue-900/60 px-2.5 py-1 rounded-full border border-blue-100/50 dark:border-blue-800/60 transition-all cursor-pointer disabled:opacity-50"
                >
                  {generatingAi ? (
                    <Loader2 size={10} className="animate-spin" />
                  ) : (
                    <RefreshCw size={10} />
                  )}
                  <span>Analizar</span>
                </button>
              </div>

              {aiError && (
                <div className="mt-4 p-3 bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-900/60 rounded-xl text-[10px] text-red-600 dark:text-red-300 font-semibold leading-relaxed">
                  {aiError}
                </div>
              )}

              <div className="mt-4">
                {generatingAi ? (
                  <div className="space-y-3 py-3">
                    <div className="h-3 w-3/4 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
                    <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
                    <div className="h-3 w-5/6 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
                    <div className="h-3 w-2/3 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
                    <div className="flex justify-center pt-2">
                      <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 tracking-widest uppercase">GENERANDO INFORME EJECUTIVO...</span>
                    </div>
                  </div>
                ) : aiSummary ? (
                  <div className="prose prose-slate dark:prose-invert max-w-none text-xs leading-relaxed text-slate-600 dark:text-slate-300 font-sans mt-2 max-h-[300px] overflow-y-auto pr-1">
                    <div className="markdown-body">
                      <Markdown>{aiSummary}</Markdown>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 bg-slate-50/50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 mt-2 px-4">
                    <div className="h-10 w-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-400 flex items-center justify-center mx-auto mb-2">
                      <Sparkles size={16} />
                    </div>
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 block">Diagnóstico de Inventario</span>
                    <p className="text-[10px] text-slate-450 dark:text-slate-400 mt-1 max-w-[200px] mx-auto leading-relaxed">
                      Genera un análisis ejecutivo automatizado sobre la salud y coberturas de todos tus equipos de TI.
                    </p>
                    <button
                      onClick={generarResumenConIA}
                      className="mt-3 inline-flex items-center gap-1.5 text-[10px] font-black text-white bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-xl transition-all cursor-pointer shadow-sm shadow-blue-500/10"
                    >
                      <Sparkles size={11} className="fill-white/10" />
                      <span>Iniciar Análisis con IA</span>
                    </button>
                  </div>
                )}
              </div>

              {aiSummary && !generatingAi && (
                <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                  <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500">AGENTE DE INTELIGENCIA DE INFRAESTRUCTURA</span>
                  <Link to="/reportes" className="text-[10px] font-black text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-0.5">
                    <span>Ver reportes completos</span>
                    <ArrowRight size={10} />
                  </Link>
                </div>
              )}
            </div>

            {/* Recent Activity Card */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-6 shadow-2xs">
              <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <Clock size={16} className="text-slate-500 dark:text-slate-400 stroke-[2.25]" />
                <span>Actividad Reciente</span>
              </h3>
              
              <div className="mt-5 relative border-l-2 border-slate-100 dark:border-slate-800 pl-4 ml-2.5 space-y-6">
                {recentActivity.length === 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Lo que hagas en esta sesión (sincronizar, atender o eliminar alertas) aparecerá aquí.</p>
                )}
                {recentActivity.map((act, idx) => (
                  <div key={`${act.id || 'act'}-${idx}`} className="relative">
                    {/* Glowing dot indicator */}
                    <span className={cn(
                      "absolute -left-[23px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-slate-900 shadow-2xs",
                      act.type === 'success' 
                        ? "bg-emerald-500" 
                        : act.type === 'warning' 
                          ? "bg-red-500 animate-pulse" 
                          : "bg-blue-500"
                    )} />
                    <div className="leading-tight">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-snug">{act.text}</p>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block mt-1">{act.time}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Configuración de Notificaciones por Correo */}
          {isAdmin && (
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-6 shadow-2xs relative overflow-hidden">
              <div className="absolute top-0 right-0 h-16 w-16 bg-gradient-to-bl from-indigo-50 dark:from-indigo-950/40 to-transparent opacity-60 rounded-bl-full pointer-events-none" />
              
              <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <Bell size={16} className="text-indigo-500 stroke-[2.25]" />
                <span>Avisos de Garantía por Correo</span>
              </h3>
              
              <p className="text-slate-450 dark:text-slate-400 mt-1.5 text-xs leading-relaxed">
                Recibe alertas automáticas a tu correo cuando las garantías estén próximas a vencer.
              </p>
              
              <div className="mt-5 space-y-4">
                {/* Correo Electrónico Input */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-450 dark:text-slate-400 uppercase tracking-wider block">Correo de Destino</label>
                  <div className="relative">
                    <Mail className="absolute left-3 inset-y-0 my-auto text-slate-400 dark:text-slate-500" size={13} />
                    <input
                      type="email"
                      value={correoGarantia}
                      onChange={(e) => setCorreoGarantia(e.target.value)}
                      placeholder="ejemplo@fundacioncarlosslim.org"
                      className="w-full bg-[#f6f8fa] dark:bg-slate-800 border border-slate-100 dark:border-slate-700 focus:border-slate-300 dark:focus:border-slate-600 focus:bg-white dark:focus:bg-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs outline-none transition-all font-medium text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>

                {/* Anticipación de Aviso Select */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-450 dark:text-slate-400 uppercase tracking-wider block">Anticipación del Aviso</label>
                  <select
                    value={diasAnticipacionGarantia}
                    onChange={(e) => setDiasAnticipacionGarantia(Number(e.target.value))}
                    className="w-full bg-[#f6f8fa] dark:bg-slate-800 border border-slate-100 dark:border-slate-700 focus:border-slate-300 dark:focus:border-slate-600 focus:bg-white dark:focus:bg-slate-800 rounded-xl px-3 py-2 text-xs outline-none transition-all font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <option value={15}>15 días antes</option>
                    <option value={30}>30 días antes (Recomendado)</option>
                    <option value={60}>60 días antes</option>
                  </select>
                </div>

                {/* Checkbox Activar */}
                <label className="flex items-center gap-2.5 cursor-pointer pt-1 group">
                  <input
                    type="checkbox"
                    checked={habilitarNotificaciones}
                    onChange={(e) => setHabilitarNotificaciones(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-200 dark:border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer accent-blue-600"
                  />
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 group-hover:text-slate-800 dark:group-hover:text-white transition-colors selection:bg-transparent">
                    Habilitar avisos automáticos
                  </span>
                </label>

                {/* Success/Error Feedback Alerts */}
                {configSavedMessage && (
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60 rounded-xl text-[10px] text-emerald-700 dark:text-emerald-300 font-bold leading-relaxed flex items-center gap-2">
                    <Check size={12} className="stroke-[2.5]" />
                    <span>{configSavedMessage}</span>
                  </div>
                )}

                {testEmailResult && (
                  <div className={cn(
                    "p-3 border rounded-xl text-[10px] font-bold leading-relaxed flex items-start gap-2",
                    testEmailResult.type === 'success' 
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300" 
                      : "bg-red-50 dark:bg-red-950/40 border-red-100 dark:border-red-900/60 text-red-700 dark:text-red-300"
                  )}>
                    {testEmailResult.type === 'success' ? (
                      <Check size={12} className="stroke-[2.5] mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle size={12} className="stroke-[2.5] mt-0.5 shrink-0" />
                    )}
                    <span>{testEmailResult.message}</span>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex gap-2.5 pt-1">
                  <button
                    onClick={guardarConfiguracionAlertas}
                    disabled={isSavingConfig || testingEmail}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 px-3 py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSavingConfig ? (
                      <>
                        <Loader2 size={12} className="animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <>
                        <Check size={12} className="stroke-[2.5]" />
                        <span>Guardar</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={enviarCorreoDePrueba}
                    disabled={isSavingConfig || testingEmail}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 px-3.5 py-2.5 rounded-xl border border-blue-100/50 dark:border-blue-800/60 transition-all cursor-pointer disabled:opacity-50"
                    title="Enviar una notificación de prueba ahora"
                  >
                    {testingEmail ? (
                      <>
                        <Loader2 size={12} className="animate-spin" />
                        <span>Enviando...</span>
                      </>
                    ) : (
                      <>
                        <Mail size={12} />
                        <span>Probar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
      </div>

      {/* 4. Animated Slideover Drawer for Alert Details */}
      <AnimatePresence>
        {selectedAlert && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedAlert(null)}
              className="fixed inset-0 bg-slate-900/80 z-50 pointer-events-auto"
            />

            {/* Slideover Sheet */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 24, stiffness: 180 }}
              className="fixed inset-y-0 right-0 w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-100 dark:border-slate-800 shadow-2xl z-50 flex flex-col pointer-events-auto text-slate-900 dark:text-white"
            >
              {/* Drawer Header */}
              <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-3xs">
                    <Shield size={16} className="stroke-[2.2]" />
                  </div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm tracking-tight">Expediente de Alerta</h3>
                </div>
                <button 
                  onClick={() => setSelectedAlert(null)}
                  className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-300 transition-all cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Drawer Content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                
                {/* Status card */}
                <div className="bg-slate-50/70 dark:bg-slate-800/60 border border-slate-100/80 dark:border-slate-700/80 rounded-2xl p-5 space-y-4 shadow-3xs">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-[9px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-widest block">TIPO DE INCIDENCIA</span>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white font-sans mt-0.5">{selectedAlert.tipoAlerta}</h4>
                    </div>
                    <span className={cn(
                      "rounded-full px-2.5 py-0.5 text-[8px] font-black uppercase tracking-wider border shadow-3xs",
                      selectedAlert.estado === 'Resuelta'
                        ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400"
                        : selectedAlert.nivelAlerta === 'Alta'
                          ? "bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400"
                          : selectedAlert.nivelAlerta === 'Media'
                            ? "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400"
                            : "bg-purple-50 dark:bg-purple-950/50 border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400"
                    )}>
                      {selectedAlert.estado === 'Resuelta' ? 'Solucionada' : selectedAlert.nivelAlerta === 'Alta' ? 'Crítica' : selectedAlert.nivelAlerta === 'Media' ? 'Pendiente' : 'Informativa'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed font-sans">{selectedAlert.mensaje}</p>

                  <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200/60 dark:border-slate-700 text-xs">
                    <div>
                      <span className="text-[9px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-wider block">FECHA DE ALERTA</span>
                      <span className="font-extrabold text-slate-700 dark:text-slate-200 block mt-0.5">{formatDate(selectedAlert.creadaEn)}</span>
                    </div>
                    <div>
                      <span className="text-[9px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-wider block">FECHA VENCIMIENTO</span>
                      <span className="font-extrabold text-slate-700 dark:text-slate-200 block mt-0.5">{formatDate(selectedAlert.fechaVencimiento || null)}</span>
                    </div>
                  </div>
                </div>

                {/* Related Asset Card */}
                <div className="space-y-2.5">
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-widest block">Activo Relacionado</span>
                  
                  {selectedAlert.device ? (
                    <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 p-4 rounded-2xl shadow-3xs flex items-center gap-4">
                      <img src={selectedAlert.device.image} alt={selectedAlert.device.nombre} className="h-10 w-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shadow-3xs" referrerPolicy="no-referrer" />
                      <div className="overflow-hidden leading-tight">
                        <span className="font-black text-xs text-slate-900 dark:text-white block truncate">{selectedAlert.device.nombre}</span>
                        <span className="text-[10px] font-bold text-slate-450 dark:text-slate-400 block font-mono mt-0.5">S/N: {selectedAlert.device.serial}</span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                          <span className="text-[9px] font-bold text-blue-600 dark:text-blue-400 tracking-wider uppercase">{selectedAlert.device.tipo} corporativo</span>
                        </div>
                      </div>
                    </div>
                  ) : selectedAlert.user ? (
                    <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 p-4 rounded-2xl shadow-3xs flex items-center gap-4">
                      <div className="h-10 w-10 rounded-xl bg-blue-600 flex items-center justify-center text-xs font-black text-white uppercase shrink-0">
                        {selectedAlert.user.iniciales}
                      </div>
                      <div className="overflow-hidden leading-tight">
                        <span className="font-black text-xs text-slate-900 dark:text-white block truncate">{selectedAlert.user.nombre}</span>
                        <span className="text-[10px] font-bold text-slate-450 dark:text-slate-400 block truncate mt-0.5">{selectedAlert.user.correo}</span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <UserCheck size={10} className="text-slate-550 dark:text-slate-400" />
                          <span className="text-[9px] font-bold text-slate-450 dark:text-slate-400 tracking-wider uppercase">Acceso pendiente</span>
                        </div>
                      </div>
                    </div>
                  ) : selectedAlert.bulk ? (
                    <div className="bg-indigo-50/40 dark:bg-indigo-950/40 border border-indigo-100/50 dark:border-indigo-900/50 p-4 rounded-2xl shadow-3xs flex items-center gap-3.5">
                      <div className="h-9 w-9 rounded-xl bg-indigo-500 text-white flex items-center justify-center shadow-3xs shrink-0">
                        <Laptop size={18} />
                      </div>
                      <div className="leading-tight">
                        <span className="font-black text-xs text-indigo-900 dark:text-indigo-200 block">{selectedAlert.bulk.label}</span>
                        <span className="text-[9px] font-bold text-indigo-400 dark:text-indigo-400 block tracking-wider uppercase mt-0.5">{selectedAlert.bulk.subtitle}</span>
                      </div>
                    </div>
                  ) : selectedAlert.report ? (
                    <div className="bg-rose-50/40 dark:bg-rose-950/40 border border-rose-100/50 dark:border-rose-900/50 p-4 rounded-2xl shadow-3xs flex items-center gap-3.5">
                      <div className="h-9 w-9 rounded-xl bg-rose-500 text-white flex items-center justify-center shadow-3xs shrink-0">
                        <FileText size={18} />
                      </div>
                      <div className="leading-tight">
                        <span className="font-black text-xs text-rose-900 dark:text-rose-200 block">{selectedAlert.report.label}</span>
                        <span className="text-[9px] font-bold text-rose-400 dark:text-rose-400 block tracking-wider uppercase mt-0.5">{selectedAlert.report.subtitle}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-4 bg-slate-50 dark:bg-slate-800 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 text-xs font-bold">
                      Sin datos específicos del activo
                    </div>
                  )}
                </div>

                {/* Checklist steps */}
                <div className="space-y-3">
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-widest block">Acciones Recomendadas</span>
                  
                  <div className="space-y-2 text-xs">
                    <div className="flex items-start gap-2.5 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl">
                      <span className="h-5 w-5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[10px] font-bold shrink-0">1</span>
                      <div className="leading-snug">
                        <span className="font-bold text-slate-800 dark:text-white block">Validación del expediente</span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Contactar al administrador a cargo o al proveedor autorizado para corroborar las fechas del seguro, garantía de fábrica o estado de hardware.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl">
                      <span className="h-5 w-5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[10px] font-bold shrink-0">2</span>
                      <div className="leading-snug">
                        <span className="font-bold text-slate-800 dark:text-white block">Plan de mitigación</span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Asignar presupuesto en caso de requerir renovación de póliza, u ordenar el mantenimiento anual preventivo del catálogo de equipos.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl">
                      <span className="h-5 w-5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[10px] font-bold shrink-0">3</span>
                      <div className="leading-snug">
                        <span className="font-bold text-slate-800 dark:text-white block">Resolución de estado</span>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Una vez realizadas las gestiones pertinentes, marcar esta alerta como solucionada para dar de baja la notificación del panel activo.</p>
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* Drawer Footer Actions */}
              <div className="p-6 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/80 flex flex-col gap-2">
                {selectedAlert.estado !== 'Resuelta' && (
                  <button 
                    onClick={() => handleResolveAlert(selectedAlert)}
                    className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white font-extrabold px-5 py-3 text-xs shadow-md shadow-emerald-500/10 hover:bg-emerald-700 cursor-pointer transition-all"
                  >
                    <Check size={14} className="stroke-[2.5]" />
                    <span>Marcar como Resuelto</span>
                  </button>
                )}
                
                {selectedAlert.device && (
                  <Link 
                    to="/equipos"
                    onClick={() => setSelectedAlert(null)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 px-5 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer transition-all"
                  >
                    <ExternalLink size={13} />
                    <span>Ir a la Ficha del Equipo</span>
                  </Link>
                )}

                <button 
                  onClick={() => handleDeleteAlert(selectedAlert)}
                  className="flex items-center justify-center gap-1.5 rounded-xl text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100/75 dark:hover:bg-red-900/50 border border-red-100 dark:border-red-900/60 font-bold px-5 py-3 text-xs cursor-pointer transition-all mt-1"
                >
                  <Trash2 size={13} />
                  <span>Descartar Notificación</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

    </div>
  );
}
