import { useState, useMemo } from 'react';
import { useEquipment } from '../hooks/useFirestore';
import { useAuth } from '../contexts/AuthContext';
import type { Equipment } from '../types';
import { CATEGORY_LABELS, STATUS_LABELS, STATUS_COLORS } from '../types';
import { Plus, Pencil, Trash2, Search, Download, Loader2 } from 'lucide-react';
import EquipmentForm from '../components/EquipmentForm';

export default function EquipmentList() {
  const { isAdmin } = useAuth();
  const { items, loading, add, update, remove } = useEquipment();
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [editing, setEditing] = useState<Equipment | null>(null);
  const [showForm, setShowForm] = useState(false);

  const filtered = useMemo(() => {
    return items.filter(e => {
      const matchSearch = !search || [e.name, e.brand, e.model, e.serialNumber]
        .some(f => f?.toLowerCase().includes(search.toLowerCase()));
      const matchCategory = !filterCategory || e.category === filterCategory;
      const matchStatus = !filterStatus || e.status === filterStatus;
      return matchSearch && matchCategory && matchStatus;
    });
  }, [items, search, filterCategory, filterStatus]);

  const save = async (eq: Equipment) => {
    if (editing) {
      const { id, ...data } = eq;
      await update(id, data);
    } else {
      const { id, ...data } = eq;
      await add(data);
    }
    setShowForm(false);
    setEditing(null);
  };

  const handleRemove = async (id: string) => {
    if (!confirm('¿Eliminar este equipo?')) return;
    await remove(id);
  };

  const exportCsv = () => {
    const headers = ['Nombre', 'Marca', 'Modelo', 'No. Serie', 'Categoría', 'Estado', 'Fecha compra'];
    const rows = filtered.map(e => [
      e.name, e.brand, e.model, e.serialNumber,
      CATEGORY_LABELS[e.category], STATUS_LABELS[e.status], e.purchaseDate,
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'equipos.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={32} className="animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800">Equipos</h2>
        <div className="flex gap-2">
          <button onClick={exportCsv} className="flex items-center gap-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
            <Download size={16} /> CSV
          </button>
          {isAdmin && (
            <button onClick={() => { setEditing(null); setShowForm(true); }} className="flex items-center gap-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
              <Plus size={16} /> Nuevo equipo
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)} className="px-3 py-2 border rounded-lg outline-none">
          <option value="">Todas las categorías</option>
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="px-3 py-2 border rounded-lg outline-none">
          <option value="">Todos los estados</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Nombre</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Marca / Modelo</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">No. Serie</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Categoría</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Estado</th>
              {isAdmin && <th className="text-left px-4 py-3 font-medium text-gray-600">Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map(e => (
              <tr key={e.id} className="border-b last:border-0 hover:bg-gray-50">
                <td className="px-4 py-3 font-medium">{e.name}</td>
                <td className="px-4 py-3 text-gray-600">{e.brand} {e.model}</td>
                <td className="px-4 py-3 text-gray-600 font-mono text-xs">{e.serialNumber}</td>
                <td className="px-4 py-3">{CATEGORY_LABELS[e.category]}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_COLORS[e.status]}`}>
                    {STATUS_LABELS[e.status]}
                  </span>
                </td>
                {isAdmin && (
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <button onClick={() => { setEditing(e); setShowForm(true); }} className="p-1.5 text-gray-400 hover:text-blue-600 rounded">
                        <Pencil size={16} />
                      </button>
                      <button onClick={() => handleRemove(e.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Sin resultados</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <EquipmentForm
          equipment={editing}
          onSave={save}
          onCancel={() => { setShowForm(false); setEditing(null); }}
        />
      )}
    </div>
  );
}
