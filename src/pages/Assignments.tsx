import { useState, useMemo } from 'react';
import { storage } from '../utils/storage';
import { useAuth } from '../contexts/AuthContext';
import type { Assignment, Equipment } from '../types';
import { Plus, CornerDownLeft, Search } from 'lucide-react';

export default function Assignments() {
  const { isAdmin } = useAuth();
  const [assignments, setAssignments] = useState(() => storage.getAssignments());
  const [equipment] = useState(() => storage.getEquipment());
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

  const equipmentMap = useMemo(() => new Map(equipment.map(e => [e.id, e])), [equipment]);
  const availableEquipment = useMemo(() => equipment.filter(e => e.status === 'available'), [equipment]);

  const filtered = useMemo(() => {
    if (!search) return assignments;
    const q = search.toLowerCase();
    return assignments.filter(a => {
      const eq = equipmentMap.get(a.equipmentId);
      return a.assigneeName.toLowerCase().includes(q)
        || a.assigneeArea.toLowerCase().includes(q)
        || eq?.name.toLowerCase().includes(q);
    });
  }, [assignments, search, equipmentMap]);

  const assign = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const equipmentId = fd.get('equipmentId') as string;
    const newAssignment: Assignment = {
      id: crypto.randomUUID(),
      equipmentId,
      assigneeName: fd.get('assigneeName') as string,
      assigneeArea: fd.get('assigneeArea') as string,
      assignedDate: fd.get('assignedDate') as string || new Date().toISOString().split('T')[0],
      notes: fd.get('notes') as string,
    };

    const updatedAssignments = [...assignments, newAssignment];
    storage.setAssignments(updatedAssignments);
    setAssignments(updatedAssignments);

    const updatedEquipment = equipment.map(eq =>
      eq.id === equipmentId ? { ...eq, status: 'assigned' as const, assignedTo: newAssignment.assigneeName, assignedDate: newAssignment.assignedDate, updatedAt: new Date().toISOString() } : eq
    );
    storage.setEquipment(updatedEquipment);
    setShowForm(false);
  };

  const returnEquipment = (assignment: Assignment) => {
    if (!confirm(`¿Devolver el equipo asignado a ${assignment.assigneeName}?`)) return;
    const now = new Date().toISOString();
    const updatedAssignments = assignments.map(a =>
      a.id === assignment.id ? { ...a, returnDate: now.split('T')[0] } : a
    );
    storage.setAssignments(updatedAssignments);
    setAssignments(updatedAssignments);

    const updatedEquipment = equipment.map(eq =>
      eq.id === assignment.equipmentId ? { ...eq, status: 'available' as const, assignedTo: undefined, assignedDate: undefined, updatedAt: now } : eq
    );
    storage.setEquipment(updatedEquipment);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800">Asignaciones</h2>
        {isAdmin && (
          <button onClick={() => setShowForm(true)} className="flex items-center gap-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <Plus size={16} /> Nueva asignación
          </button>
        )}
      </div>

      <div className="relative max-w-md">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input type="text" placeholder="Buscar por persona, área o equipo..." value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
      </div>

      <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Equipo</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Persona</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Área</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Fecha asignación</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Fecha devolución</th>
              {isAdmin && <th className="text-left px-4 py-3 font-medium text-gray-600">Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map(a => {
              const eq = equipmentMap.get(a.equipmentId);
              return (
                <tr key={a.id} className="border-b last:border-0 hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">{eq?.name ?? 'Equipo eliminado'}</td>
                  <td className="px-4 py-3">{a.assigneeName}</td>
                  <td className="px-4 py-3 text-gray-600">{a.assigneeArea}</td>
                  <td className="px-4 py-3 text-gray-600">{a.assignedDate}</td>
                  <td className="px-4 py-3">
                    {a.returnDate ? (
                      <span className="text-green-600">{a.returnDate}</span>
                    ) : (
                      <span className="text-blue-600 text-xs font-medium">Activa</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3">
                      {!a.returnDate && (
                        <button onClick={() => returnEquipment(a)} className="flex items-center gap-1 text-xs text-orange-600 hover:text-orange-800">
                          <CornerDownLeft size={14} /> Devolver
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Sin asignaciones</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b font-semibold">Nueva asignación</div>
            <form onSubmit={assign} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Equipo</label>
                <select name="equipmentId" required className="w-full px-3 py-2 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">Seleccionar equipo disponible...</option>
                  {availableEquipment.map(eq => (
                    <option key={eq.id} value={eq.id}>{eq.name} — {eq.serialNumber}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Persona</label>
                <input name="assigneeName" required className="w-full px-3 py-2 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Área</label>
                <input name="assigneeArea" required className="w-full px-3 py-2 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Fecha</label>
                <input type="date" name="assignedDate" className="w-full px-3 py-2 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notas</label>
                <textarea name="notes" rows={2} className="w-full px-3 py-2 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">Asignar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
