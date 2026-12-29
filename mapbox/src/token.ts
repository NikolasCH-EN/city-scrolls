const KEY = 'mapbox-public-token'
const fromEnv: string = import.meta.env.VITE_MAPBOX_TOKEN ?? ''

export const tokenIsBuiltIn = fromEnv !== ''
export const readToken = () => fromEnv || localStorage.getItem(KEY) || ''
export const saveToken = (token: string) => localStorage.setItem(KEY, token)
export const clearToken = () => localStorage.removeItem(KEY)
