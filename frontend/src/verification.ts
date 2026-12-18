import type { Product } from './products'

export type InputMethod = 'MANUAL' | 'SIMULATED'
export const riskLabels = { LOW: 'Низкий риск', MEDIUM: 'Средний риск', HIGH: 'Высокий риск' }

export type Verification = {
  result: 'VALID' | 'REPEATED' | 'SUSPICIOUS' | 'REVOKED' | 'NOT_FOUND' | 'INVALID_FORMAT'
  risk_level: keyof typeof riskLabels | null
  risk_reason: string | null
  code_status: 'ACTIVE' | 'REVOKED' | null
  verification_count: number
  product: Product | null
}

export const results = {
  VALID: {
    title: 'Код действителен',
    details: 'Это первая проверка PAS-ID. Действительный код не гарантирует физическую подлинность товара.',
  },
  REPEATED: {
    title: 'Повторная проверка',
    details: 'Этот код уже проверяли. Повторная проверка сама по себе не означает, что товар поддельный.',
  },
  SUSPICIOUS: {
    title: 'Подозрительная активность',
    details: 'Подозрительная активность не доказывает, что товар поддельный. Сверьте данные с упаковкой и при сомнениях обратитесь к производителю.',
  },
  REVOKED: {
    title: 'Код отозван',
    details: 'Этот PAS-ID больше не действует. Уточните причину у производителя.',
  },
  NOT_FOUND: {
    title: 'Код не найден',
    details: 'Подлинность подтвердить не удалось. Такого PAS-ID нет в системе. Сверьте символы с упаковкой и повторите ввод.',
  },
  INVALID_FORMAT: {
    title: 'Неверный формат кода',
    details: 'PAS-ID содержит 32 символа из цифр 0–9 и букв A–F. Дефисы между группами можно оставить.',
  },
} satisfies Record<Verification['result'], { title: string; details: string }>

function validProduct(item: Product | null): item is Product {
  return !!item && [item.id, item.image_url, item.name, item.brand, item.category, item.manufacturer_name, item.barcode]
    .every(field => typeof field === 'string' && field.trim().length > 0)
}

function consistent(data: Verification) {
  const { result, code_status, verification_count, risk_level, risk_reason, product } = data
  if (!Number.isSafeInteger(verification_count)) return false
  if (risk_reason !== null && typeof risk_reason !== 'string') return false
  if (result === 'NOT_FOUND' || result === 'INVALID_FORMAT') {
    return code_status === null && verification_count === 0 && product === null && risk_level === null
  }
  if (!validProduct(product) || verification_count < 1) return false
  if (result === 'REVOKED') return code_status === 'REVOKED' && risk_level === null
  if (code_status !== 'ACTIVE') return false
  if (result === 'SUSPICIOUS') {
    return (risk_level === 'MEDIUM' || risk_level === 'HIGH') && Boolean(risk_reason?.trim())
  }
  return risk_level === 'LOW' && ((result === 'VALID' && verification_count === 1) ||
    (result === 'REPEATED' && verification_count > 1))
}

export function readVerification(response: Verification): Verification {
  if (!consistent(response)) throw new Error('Unexpected verification response')
  const { result, code_status, verification_count, product, risk_level, risk_reason } = response
  return { result, code_status, verification_count, product, risk_level, risk_reason }
}

export function verificationError(status?: number, barcode = false) {
  if (status === 429) return 'Слишком много запросов. Подождите немного и повторите попытку.'
  if (barcode && status === 404) return 'Товар с таким EAN-13 не найден в каталоге. Штрихкод не подтверждает подлинность экземпляра.'
  return 'Техническая ошибка. Не удалось получить результат. Это не признак подделки. Попробуйте позже.'
}
