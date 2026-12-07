import { create } from 'zustand'
import { supabase, setRemember } from '@/lib/supabase'
import { authErrorMessage } from '@/lib/errors'
import { useCartStore } from '@/store/cartStore'
import { useFavoritesStore } from '@/store/favoritesStore'

const origin = () => window.location.origin
let started = false

// Las acciones devuelven un mensaje de error en español (o undefined si todo salió bien)
export const useAuthStore = create((set, get) => ({
  ready: false,
  user: null,
  role: null, // 'cliente' | 'admin' | 'empaquetado' (null mientras se consulta)
  recovery: false, // true cuando la persona llega desde el enlace de "olvidé mi contraseña"

  // Se puede llamar varias veces (React StrictMode): solo arranca una vez
  init: () => {
    if (started) return
    started = true
    if (!supabase) return set({ ready: true })
    // El rol vive en profiles.role; solo se lee, la base de datos impide cambiarlo desde la app
    const loadRole = async (user) => {
      if (!user) return set({ role: null })
      const { data } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      if (get().user?.id === user.id) set({ role: data?.role ?? 'cliente' })
    }
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user ?? null
      set({ user, ready: true })
      loadRole(user)
    })
    supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user ?? null
      const changed = user?.id !== get().user?.id
      set({
        user,
        ready: true,
        role: changed ? null : get().role,
        recovery: event === 'PASSWORD_RECOVERY' ? true : get().recovery,
      })
      // No se consulta Supabase dentro del callback (puede bloquear la sesión)
      if (changed) setTimeout(() => loadRole(user), 0)
    })
  },

  signIn: async (email, password, remember = true) => {
    if (!supabase) return authErrorMessage({ message: 'failed to fetch' })
    setRemember(remember)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return authErrorMessage(error)
  },

  // Si el proyecto exige confirmar el correo, no hay sesión todavía: needsConfirmation = true
  signUp: async ({ name, email, password }) => {
    if (!supabase) return { error: authErrorMessage({ message: 'failed to fetch' }) }
    setRemember(true)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name }, emailRedirectTo: origin() },
    })
    if (error) return { error: authErrorMessage(error) }
    // Con confirmación de correo activa, un correo ya registrado vuelve sin identidades
    if (data.user && data.user.identities?.length === 0) {
      return { error: authErrorMessage({ message: 'User already registered' }) }
    }
    return { needsConfirmation: !data.session }
  },

  oauth: async (provider, next = '/') => {
    if (!supabase) return authErrorMessage({ message: 'failed to fetch' })
    setRemember(true)
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${origin()}${next}` } })
    if (error) return authErrorMessage(error)
  },

  resetPassword: async (email) => {
    if (!supabase) return authErrorMessage({ message: 'failed to fetch' })
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin()}/restablecer` })
    if (error) return authErrorMessage(error)
  },

  updatePassword: async (password) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return authErrorMessage(error)
    set({ recovery: false })
  },

  signOut: async () => {
    await supabase?.auth.signOut()
    // En un equipo compartido no debe quedar el carrito ni los favoritos de la sesión anterior
    useCartStore.getState().clear()
    useFavoritesStore.getState().reset()
    set({ user: null, role: null, recovery: false })
  },
}))
