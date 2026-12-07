import { NavLink } from 'react-router-dom'
import { PackageCheck, Store } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { cn } from '@/lib/utils'

// Navegación entre los paneles internos; cada persona ve solo los que le corresponden
export function StaffNav() {
  const role = useAuthStore((s) => s.role)
  const items = [
    role === 'admin' && { to: '/admin', label: 'Productos', icon: Store, end: false },
    { to: '/empaque', label: 'Empaquetado', icon: PackageCheck, end: false },
  ].filter(Boolean)

  return (
    <nav aria-label="Paneles internos" className="no-print mb-6 flex gap-2">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-line transition-colors',
              isActive ? 'bg-ink text-white ring-ink' : 'bg-card text-ink hover:bg-stone',
            )
          }
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
