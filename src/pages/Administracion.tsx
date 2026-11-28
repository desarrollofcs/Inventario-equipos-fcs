import React, { useState, useEffect, useRef } from 'react';
import { 
  Users, 
  UserPlus, 
  Settings, 
  Shield, 
  Mail, 
  Phone, 
  Briefcase, 
  Camera, 
  Check, 
  Copy, 
  Send, 
  RotateCcw, 
  Trash2, 
  CheckCircle, 
  AlertCircle,
  History
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { doc, setDoc, collection, getDocs, deleteDoc } from 'firebase/firestore';
import { apiFetch } from '../services/apiClient';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';
import { PageHeader, Panel, PanelTitle } from '../components/ui';
import Usuarios from './Usuarios';

export function Administracion() {
  const { userData, appConfig } = useAuth();
  const [activeTab, setActiveTab] = useState<'usuarios' | 'invitaciones' | 'configuracion' | 'vitacora'>('usuarios');

  // Config tab state
  const [logoUrlInput, setLogoUrlInput] = useState(appConfig?.logoApp || '');
  const [uploading, setUploading] = useState(false);
  const [configSuccess, setConfigSuccess] = useState('');
  const [configError, setConfigError] = useState('');
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Invitations tab state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'Administrador' | 'Consulta'>('Consulta');
  const [inviting, setInviting] = useState(false);
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [lastInviteLink, setLastInviteLink] = useState('');
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [usuariosList, setUsuariosList] = useState<any[]>([]);
  const [loadingUsuarios, setLoadingUsuarios] = useState(false);
  const [userToDelete, setUserToDelete] = useState<any | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [resendingEmail, setResendingEmail] = useState<string | null>(null);

  useEffect(() => {
    if (appConfig?.logoApp) {
      setLogoUrlInput(appConfig.logoApp);
    }
  }, [appConfig]);

  useEffect(() => {
    if (activeTab === 'invitaciones' && userData?.rol === 'Administrador') {
      fetchUsuariosList();
    }
  }, [activeTab, userData]);

  const fetchUsuariosList = async () => {
    setLoadingUsuarios(true);
    try {
      const snap = await getDocs(collection(db, 'usuarios'));
      const list: any[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() });
      });
      setUsuariosList(list);
    } catch (e) {
      console.error("Error fetching users list for invitations tab:", e);
    } finally {
      setLoadingUsuarios(false);
    }
  };

  const handleSaveLogoUrl = async () => {
    setConfigSuccess('');
    setConfigError('');
    try {
      await setDoc(doc(db, 'configuracion', 'general'), {
        logoApp: logoUrlInput.trim(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
      setConfigSuccess("Logotipo corporativo actualizado con éxito.");
    } catch (e: any) {
      setConfigError(e.message || "Error al guardar el logotipo.");
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setConfigSuccess('');
    setConfigError('');
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result as string;
        await setDoc(doc(db, 'configuracion', 'general'), {
          logoApp: base64,
          updatedAt: new Date().toISOString()
        }, { merge: true });
        setLogoUrlInput(base64);
        setConfigSuccess("Logotipo corporativo cargado y guardado con éxito.");
        setUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (e: any) {
      setConfigError(e.message || "Error al cargar la imagen.");
      setUploading(false);
    }
  };

  const handleSendInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    setInviteSuccess('');
    setInviteError('');
    setLastInviteLink('');
    try {
      const res = await apiFetch('/api/admin/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Error al enviar la invitación.');

      setInviteSuccess(`Invitación generada para ${inviteEmail}.`);
      if (data.inviteLink) {
        setLastInviteLink(data.inviteLink);
      }
      setInviteEmail('');
      fetchUsuariosList();
    } catch (err: any) {
      setInviteError(err.message || 'Error al procesar la invitación.');
    } finally {
      setInviting(false);
    }
  };

  const handleResendInvitation = async (usr: any) => {
    setResendingEmail(usr.correo);
    try {
      const res = await apiFetch('/api/admin/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: usr.correo, role: usr.rol })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Error al reenviar invitación.');
      if (data.inviteLink) {
        navigator.clipboard.writeText(data.inviteLink);
        alert(`Enlace de acceso generado y copiado al portapapeles para ${usr.correo}: \n\n${data.inviteLink}`);
      }
    } catch (e: any) {
      alert(`Error: ${e.message}`);
    } finally {
      setResendingEmail(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    setDeletingUser(true);
    try {
      await deleteDoc(doc(db, 'usuarios', userToDelete.id));
      setUserToDelete(null);
      fetchUsuariosList();
    } catch (e: any) {
      alert(`Error al eliminar colaborador: ${e.message}`);
    } finally {
      setDeletingUser(false);
    }
  };

  const TABS = [
    { id: 'usuarios' as const, label: 'Seguimiento a Usuarios', icon: Users },
    { id: 'invitaciones' as const, label: 'Invitaciones Pendientes', icon: UserPlus },
    { id: 'configuracion' as const, label: 'Configuración General', icon: Settings },
    { id: 'vitacora' as const, label: 'Bitácora de Cambios', icon: History },
  ];

  return (
    <div className="space-y-6 pb-16">
      <PageHeader
        title="Panel de Administración"
        subtitle="Gestión integral de usuarios, invitaciones y parámetros del sistema"
      />

      {/* Admin Tabs Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-2">
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setConfigSuccess('');
                  setConfigError('');
                  setInviteSuccess('');
                  setInviteError('');
                }}
                className={cn(
                  "relative flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer",
                  isActive 
                    ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm" 
                    : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-white"
                )}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Content per tab */}
      {activeTab === 'usuarios' && (
        <div className="animate-in fade-in duration-200">
          <Usuarios />
        </div>
      )}

      {activeTab === 'invitaciones' && (
        <Panel aria-labelledby="invitaciones-section" className="p-6 sm:p-7 space-y-6 animate-in fade-in duration-200">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 rounded-xl">
              <UserPlus size={20} />
            </div>
            <div>
              <PanelTitle id="invitaciones-section">Invitaciones Pendientes y Colaboradores</PanelTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400">Envía nuevos accesos y gestiona los permisos del personal de la fundación.</p>
            </div>
          </div>

          {inviteSuccess && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold space-y-2 border border-emerald-100 dark:border-emerald-900">
              <div>{inviteSuccess}</div>
              {lastInviteLink && (
                <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 overflow-hidden text-emerald-900 dark:text-emerald-200 font-mono text-[11px]">
                    <Send size={13} className="shrink-0 text-emerald-600" />
                    <span className="truncate">{lastInviteLink}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(lastInviteLink);
                      setCopiedLinkId('last');
                      setTimeout(() => setCopiedLinkId(null), 2500);
                    }}
                    className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                  >
                    {copiedLinkId === 'last' ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedLinkId === 'last' ? '¡Enlace Copiado!' : 'Copiar Enlace'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {inviteError && <div className="p-3 bg-rose-50 text-rose-600 rounded-xl text-xs font-semibold border border-rose-100">{inviteError}</div>}

          <form onSubmit={handleSendInvitation} className="flex flex-col sm:flex-row gap-3 items-end bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 rounded-2xl p-5">
            <div className="flex-1 w-full">
              <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Correo Electrónico Institucional</label>
              <input type="email" required placeholder="correo@fundacioncarlosslim.org" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs outline-none text-slate-800 dark:text-slate-200" />
            </div>
            <div className="w-full sm:w-48">
              <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Rol Asignado</label>
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'Administrador' | 'Consulta')} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs outline-none text-slate-900 dark:text-slate-200 font-semibold cursor-pointer">
                <option value="Consulta">Consulta (Lectura)</option>
                <option value="Administrador">Administrador</option>
              </select>
            </div>
            <button type="submit" disabled={inviting} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl px-5 py-2.5 text-xs h-10 flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50">
              {inviting ? 'Enviando...' : 'Enviar Invitación'}
            </button>
          </form>

          <div className="space-y-3 pt-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h4 className="font-bold text-slate-700 dark:text-slate-300 text-xs uppercase tracking-wider">Directorio y Estado de Invitaciones</h4>
              <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-full px-2.5 py-0.5">{usuariosList.length} total</span>
            </div>

            {loadingUsuarios ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-400">Cargando directorio de colaboradores...</div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                <table className="min-w-full divide-y divide-slate-100 dark:divide-slate-800 text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/65 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <tr>
                      <th className="px-5 py-3">Colaborador</th>
                      <th className="px-5 py-3">Rol</th>
                      <th className="px-5 py-3">Estado</th>
                      <th className="px-5 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {usuariosList.map((usr) => (
                      <tr key={usr.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex flex-col min-w-0">
                            <span className="font-bold text-slate-900 dark:text-white truncate">{usr.nombreCompleto || 'Sin nombre'}</span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{usr.correo}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className={cn(
                            "inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border",
                            usr.rol === 'Administrador' ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900" : "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                          )}>{usr.rol}</span>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-300">
                            <span className={cn("h-2 w-2 rounded-full", usr.estado === 'activo' ? "bg-emerald-500" : "bg-amber-500")} />
                            {usr.estado === 'activo' ? 'Activo' : 'Pendiente / Inactivo'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleResendInvitation(usr)}
                              disabled={resendingEmail === usr.correo}
                              title="Reenviar invitación / enlace"
                              className="p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-xl transition-colors cursor-pointer"
                            >
                              <RotateCcw size={15} className={resendingEmail === usr.correo ? "animate-spin" : ""} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setUserToDelete(usr)}
                              title="Eliminar usuario o invitación"
                              className="p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-xl transition-colors cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Modal de Confirmación para Borrar Usuario/Invitación */}
          {userToDelete && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
                <div className="flex items-center gap-3 text-rose-600">
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-2xl">
                    <Trash2 size={24} />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-slate-900 dark:text-white">Eliminar Colaborador</h3>
                    <p className="text-xs text-slate-500">Esta acción removerá el acceso permanentemente.</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  ¿Estás seguro de que deseas eliminar el acceso de <strong className="text-slate-900 dark:text-white">{userToDelete.correo || userToDelete.nombreCompleto}</strong>?
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setUserToDelete(null)}
                    className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteUser}
                    disabled={deletingUser}
                    className="px-5 py-2.5 text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {deletingUser ? 'Eliminando...' : 'Sí, Eliminar'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </Panel>
      )}

      {activeTab === 'configuracion' && (
        <Panel aria-labelledby="configuracion-section" className="p-6 sm:p-7 space-y-6 animate-in fade-in duration-200">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <Settings size={20} />
            </div>
            <div>
              <PanelTitle id="configuracion-section">Configuración General e Identidad Visual</PanelTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400">Personaliza el logotipo corporativo y los parámetros generales de la plataforma.</p>
            </div>
          </div>

          {configSuccess && (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900 p-3.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 shadow-sm">
              <CheckCircle size={16} className="shrink-0" />
              <span>{configSuccess}</span>
            </div>
          )}

          {configError && (
            <div className="flex items-center gap-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900 p-3.5 text-xs font-bold text-rose-600 dark:text-rose-400 shadow-sm">
              <AlertCircle size={16} className="shrink-0" />
              <span>{configError}</span>
            </div>
          )}

          <div className="grid gap-8 lg:grid-cols-2 items-start">
            <div className="space-y-5">
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Logotipo Corporativo (Carga Local)</label>
                <div className="flex items-center gap-3">
                  <button 
                    type="button" 
                    onClick={() => logoInputRef.current?.click()} 
                    disabled={uploading} 
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs cursor-pointer transition-all"
                  >
                    {uploading ? 'Procesando archivo...' : 'Seleccionar Imagen de Logo'}
                  </button>
                  <input type="file" ref={logoInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
                </div>
              </div>

              <div className="relative flex py-2 items-center">
                <div className="flex-grow border-t border-slate-100 dark:border-slate-800"></div>
                <span className="flex-shrink mx-3 text-[10px] font-bold text-slate-400 uppercase">O define un enlace URL</span>
                <div className="flex-grow border-t border-slate-100 dark:border-slate-800"></div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">URL del Logotipo (Google Drive o Web)</label>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    value={logoUrlInput} 
                    onChange={(e) => setLogoUrlInput(e.target.value)} 
                    placeholder="https://..." 
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs outline-none text-slate-900 dark:text-white" 
                  />
                  <button 
                    type="button" 
                    onClick={handleSaveLogoUrl} 
                    disabled={!logoUrlInput} 
                    className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-5 py-2.5 text-xs font-bold shadow-sm cursor-pointer transition-all disabled:opacity-50"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-6 flex flex-col items-center shadow-inner">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-4">Vista Previa en Barra Lateral</span>
              <div className="w-full bg-[#0B1528] rounded-2xl p-6 flex items-center justify-center min-h-[120px] border border-slate-800/60 shadow-lg">
                <img 
                  src={logoUrlInput || "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11"} 
                  alt="Logotipo de la aplicación" 
                  className="h-auto w-40 object-contain max-h-12"
                  onError={(e) => { (e.target as HTMLImageElement).src = "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11"; }}
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </Panel>
      )}

      {activeTab === 'vitacora' && (
        <Panel aria-labelledby="vitacora-section" className="p-6 sm:p-7 space-y-6 animate-in fade-in duration-200">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 rounded-xl">
              <History size={20} />
            </div>
            <div>
              <PanelTitle id="vitacora-section">Bitácora de Cambios y Evolución de la Plataforma</PanelTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400">Historial detallado de todas las funcionalidades, mejoras y ajustes implementados en el sistema.</p>
            </div>
          </div>

          <div className="space-y-4">
            {[
              {
                fecha: "Actual / Reciente",
                titulo: "Módulo de Seguridad y Monitoreo & API Trend Vision One",
                categoria: "Seguridad",
                descripcion: "Renombrado de sección a 'Seguridad y Monitoreo', organizada en dos pestañas (Seguridad y Monitoreo) con panel de configuración de API para Trend Vision One y sincronización de telemetría de equipos."
              },
              {
                fecha: "Reciente",
                titulo: "Gráfica de Gastos por Año en Facturación & Filtro Histórico",
                categoria: "Facturación",
                descripcion: "Implementación de visualización gráfica de inversión por año (con opción 'Todos los Años' e interactividad por año individual), cálculo de cargos totales y exportación avanzada."
              },
              {
                fecha: "Reciente",
                titulo: "Diseño Full-Width en Detalles de Equipos & Eliminación de Auditoría",
                categoria: "Inventario",
                descripcion: "Ajuste de todas las secciones internas de equipos a ancho completo (w-full) para evitar espacios centrados, y eliminación de las secciones redundantes de Auditoría / Auditoría Interna."
              },
              {
                fecha: "Reciente",
                titulo: "Exportación Multi-Formato Restringida a Administradores con Confirmación",
                categoria: "Reportes",
                descripcion: "Funcionalidad de exportación de inventario (CSV, JSON, XLSX) renombrada a 'Exportar' con menú de opciones, diálogo de confirmación de descarga y restricción de visibilidad exclusiva para el rol de Administrador."
              },
              {
                fecha: "Anterior",
                titulo: "Sección de Perfil Optimizada con Equipo Asignado",
                categoria: "Usuarios",
                descripcion: "Eliminación de la sección de seguridad local (gestionada por Salud Inteligente) y adición del equipo asignado al usuario con detalles de garantía, póliza y robo."
              },
              {
                fecha: "Anterior",
                titulo: "Autenticación Integrada con Salud Inteligente & 2FA por Correo",
                categoria: "Autenticación",
                descripcion: "Implementación de acceso centralizado mediante Salud Inteligente, validación de códigos de doble factor (2FA) vía Nodemailer SMTP y control de estados activos/inactivos para nuevos colaboradores."
              }
            ].map((item, idx) => (
              <div key={idx} className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 space-y-2 hover:border-blue-500/30 transition-all">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                      {item.categoria}
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white font-sans">{item.titulo}</h3>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">{item.fecha}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.descripcion}
                </p>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
