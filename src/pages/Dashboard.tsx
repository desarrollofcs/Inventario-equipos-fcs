import { useMemo } from 'react';
import { useEquipment, useAssignments } from '../hooks/useFirestore';
import { CATEGORY_LABELS, STATUS_LABELS } from '../types';
import type { EquipmentCategory, EquipmentStatus } from '../types';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { Monitor, CheckCircle, Wrench, XCircle, Loader2 } from 'lucide-react';

const PIE_COLORS = ['#22c55e', '#3b82f6', '#eab308', '#ef4444'];

export default function Dashboard() {
  const { items: equipment, loading: loadingEq } = useEquipment();
  const { items: assignments, loading: loadingAs } = useAssignments();

  const loading = loadingEq || loadingAs;

  const stats = useMemo(() => {
    const byStatus = equipment.reduce<Record<string, number>>((acc, e) => {
      acc[e.status] = (acc[e.status] || 0) + 1;
      return acc;
    }, {});

    const byCategory = equipment.reduce<Record<string, number>>((acc, e) => {
      acc[e.category] = (acc[e.category] || 0) + 1;
      return acc;
    }, {});

    return {
      total: equipment.length,
      available: byStatus['available'] || 0,
      assigned: byStatus['assigned'] || 0,
      maintenance: byStatus['maintenance'] || 0,
      retired: byStatus['retired'] || 0,
      activeAssignments: assignments.filter(a => !a.returnDate).length,
      byCategory: Object.entries(byCategory).map(([key, value]) => ({
        name: CATEGORY_LABELS[key as EquipmentCategory],
        cantidad: value,
      })),
      byStatus: (['available', 'assigned', 'maintenance', 'retired'] as EquipmentStatus[]).map((s, i) => ({
        name: STATUS_LABELS[s],
        value: byStatus[s] || 0,
        color: PIE_COLORS[i],
      })),
    };
  }, [equipment, assignments]);

  const cards = [
    { label: 'Total equipos', value: stats.total, icon: Monitor, color: 'bg-purple-100 text-purple-600' },
    { label: 'Disponibles', value: stats.available, icon: CheckCircle, color: 'bg-green-100 text-green-600' },
    { label: 'En mantenimiento', value: stats.maintenance, icon: Wrench, color: 'bg-yellow-100 text-yellow-600' },
    { label: 'Dados de baja', value: stats.retired, icon: XCircle, color: 'bg-red-100 text-red-600' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 size={32} className="animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-800">Dashboard</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(c => (
          <div key={c.label} className="bg-white rounded-xl shadow-sm border p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">{c.label}</p>
                <p className="text-3xl font-bold text-gray-800 mt-1">{c.value}</p>
              </div>
              <div className={`p-3 rounded-full ${c.color}`}>
                <c.icon size={24} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {equipment.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl shadow-sm border p-5">
            <h3 className="font-semibold text-gray-700 mb-4">Equipos por categoría</h3>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={stats.byCategory}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="cantidad" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="bg-white rounded-xl shadow-sm border p-5">
            <h3 className="font-semibold text-gray-700 mb-4">Estado de equipos</h3>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={stats.byStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label>
                  {stats.byStatus.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {equipment.length === 0 && (
        <div className="bg-white rounded-xl shadow-sm border p-12 text-center text-gray-400">
          <Monitor size={48} className="mx-auto mb-4 opacity-50" />
          <p className="text-lg">No hay equipos registrados aún</p>
          <p className="text-sm mt-1">Ve a Equipos para agregar el primero</p>
        </div>
      )}
    </div>
  );
}
