import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Monitor, ClipboardList, BarChart3, Users, LogOut } from 'lucide-react';

export default function Layout() {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
      isActive ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
    }`;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <h1 className="text-xl font-bold text-gray-800">Inventario TI — FCS</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-500">{user?.name} ({user?.role === 'admin' ? 'Admin' : 'Consulta'})</span>
            <button onClick={handleLogout} className="text-gray-500 hover:text-red-600 transition-colors">
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>
      <div className="flex">
        <nav className="w-56 min-h-[calc(100vh-57px)] bg-white border-r p-4 space-y-1">
          <NavLink to="/dashboard" className={linkClass}><BarChart3 size={18} /> Dashboard</NavLink>
          <NavLink to="/equipment" className={linkClass}><Monitor size={18} /> Equipos</NavLink>
          <NavLink to="/assignments" className={linkClass}><ClipboardList size={18} /> Asignaciones</NavLink>
          {isAdmin && <NavLink to="/users" className={linkClass}><Users size={18} /> Usuarios</NavLink>}
        </nav>
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
