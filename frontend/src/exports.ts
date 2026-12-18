export const formats = ['CSV', 'PNG', 'PDF'] as const
export type ExportFormat = typeof formats[number]

export type ExportFile = {
  filename: string
  media_type: string
  content_base64: string
}

const mediaTypes = {
  CSV: 'text/csv',
  PNG: 'image/png',
  ZIP: 'application/zip',
  PDF: 'application/pdf',
}

export function requestedFormats(form: FormData) {
  const selected = form.getAll('formats')
  return formats.filter(format => selected.includes(format))
}

export function downloadType(format: ExportFormat, quantity: number) {
  return format === 'PNG' && quantity > 1 ? 'ZIP' : format
}

export function matchesFile(file: Pick<ExportFile, 'filename' | 'media_type'>, type: keyof typeof mediaTypes) {
  return file.media_type === mediaTypes[type] && !/[\\/\x00-\x1f]/.test(file.filename)
    && file.filename.toLowerCase().endsWith('.' + type.toLowerCase())
}

function fileBlob(file: ExportFile) {
  const blocks: Uint8Array<ArrayBuffer>[] = []
  const chunk = 65536
  for (let start = 0; start < file.content_base64.length; start += chunk) {
    const binary = atob(file.content_base64.slice(start, start + chunk))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    blocks.push(bytes)
  }
  return new Blob(blocks, { type: file.media_type })
}

export function clearDownloads(container: HTMLElement) {
  for (const link of container.querySelectorAll<HTMLAnchorElement>('a[download]')) {
    URL.revokeObjectURL(link.href)
  }
  container.replaceChildren()
}

export function showDownloads(container: HTMLElement, files: ExportFile[], selected: ExportFormat[], count: number) {
  let missing = false
  for (const format of selected) {
    try {
      const type = downloadType(format, count)
      const file = files.find(item => matchesFile(item, type))
      if (!file?.content_base64) {
        missing = true
        continue
      }
      const blob = fileBlob(file)
      if (!blob.size) {
        missing = true
        continue
      }
      const link = document.createElement('a')
      link.className = 'secondary'
      link.download = file.filename
      link.textContent = 'Скачать ' + type
      link.href = URL.createObjectURL(blob)
      container.append(link)
    } catch {
      missing = true
    }
  }
  return !missing
}
