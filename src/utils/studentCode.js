const CODE_STORAGE_KEY = 'swadhyay_student_code'
const NAME_STORAGE_KEY = 'swadhyay_student_name'

export const STUDENT_CODE_REGEX = /^(?:\d{6}|\d{8})$/

export function isValidStudentCode(code) {
  return STUDENT_CODE_REGEX.test(String(code || '').trim())
}

export function generateUniqueStudentCode() {
  return String(10000000 + Math.floor(Math.random() * 90000000))
}

export function normalizeStudentCode(raw) {
  return String(raw || '').trim().replace(/\D/g, '').slice(0, 8)
}

export function getStoredStudentCode() {
  try {
    const existing = normalizeStudentCode(localStorage.getItem(CODE_STORAGE_KEY))
    return isValidStudentCode(existing) ? existing : ''
  } catch {
    return ''
  }
}

export function getOrCreateStudentCode() {
  const existing = getStoredStudentCode()
  if (existing) return existing
  const generated = generateUniqueStudentCode()
  try {
    localStorage.setItem(CODE_STORAGE_KEY, generated)
  } catch {}
  return generated
}

export function saveStudentCode(rawCode) {
  const normalized = normalizeStudentCode(rawCode)
  if (!isValidStudentCode(normalized)) return ''
  try {
    localStorage.setItem(CODE_STORAGE_KEY, normalized)
    window.dispatchEvent(new CustomEvent('swadhyay_student_code_changed'))
  } catch {}
  return normalized
}

export function getStoredStudentName() {
  try {
    return (localStorage.getItem(NAME_STORAGE_KEY) || '').trim()
  } catch {
    return ''
  }
}

export function saveStudentName(name) {
  const clean = String(name || '').trim()
  if (!clean) return
  try {
    localStorage.setItem(NAME_STORAGE_KEY, clean)
    window.dispatchEvent(new CustomEvent('swadhyay_student_name_changed'))
  } catch {}
}
