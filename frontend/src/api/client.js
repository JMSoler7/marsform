import axios from 'axios'

import { isInstant } from '../game/debug'

const ACCESS_KEY = 'marsform_access'
const REFRESH_KEY = 'marsform_refresh'

export const getAccessToken = () => localStorage.getItem(ACCESS_KEY)
export const getRefreshToken = () => localStorage.getItem(REFRESH_KEY)

export const setTokens = (access, refresh) => {
  localStorage.setItem(ACCESS_KEY, access)
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
}

export const clearTokens = () => {
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
}

const api = axios.create({ baseURL: '/api' })

api.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  // La obra instantánea, si está encendida. Va en cabecera y en **todas** las peticiones porque es
  // un modo de la sesión y no un argumento de una acción: así ninguna llamada tiene que acordarse
  // de declararlo. El servidor la ignora salvo que sus herramientas de depuración estén activas.
  if (isInstant()) config.headers['X-Marsform-Instant'] = '1'
  return config
})

let refreshingPromise = null

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const { config, response } = error
    const canRetry = response?.status === 401 && config && !config._retried && getRefreshToken()

    if (!canRetry) {
      return Promise.reject(error)
    }

    config._retried = true
    try {
      if (!refreshingPromise) {
        refreshingPromise = axios
          .post('/api/auth/token/refresh/', { refresh: getRefreshToken() })
          .finally(() => { refreshingPromise = null })
      }
      const { data } = await refreshingPromise
      setTokens(data.access)
      config.headers.Authorization = `Bearer ${data.access}`
      return api(config)
    } catch (refreshError) {
      clearTokens()
      window.dispatchEvent(new Event('marsform:logout'))
      return Promise.reject(refreshError)
    }
  }
)

export default api
