/**
 * The server never sends the admin PIN to clients. After the admin unlocks the
 * dashboard, the PIN they typed is kept for this browser tab and sent with every
 * admin write (settings, video, events, logos).
 */
const SESSION_KEY = 'admin_pin';
/** Read by verifyAdminPinApi when the backend is unreachable (offline mode). */
const OFFLINE_KEY = 'admin_pin';

export function getAdminPin(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setAdminPin(pin: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY, pin);
    localStorage.setItem(OFFLINE_KEY, pin);
  } catch {}
}
