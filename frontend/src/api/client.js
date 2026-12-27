// Centralized API helper for Twiggy Genie REST + SSE endpoints.

export async function readApiError(response, fallback = 'Something went wrong.') {
  try {
    const data = await response.json()
    const detail = data?.detail
    if (typeof detail === 'string') return detail
    if (detail?.message) {
      return detail.violations?.length
        ? `${detail.message}: ${detail.violations.join(', ')}`
        : detail.message
    }
    if (Array.isArray(detail)) {
      return detail.map((item) => item.msg || JSON.stringify(item)).join(', ')
    }
    return data?.message || fallback
  } catch {
    return fallback
  }
}

export async function apiRequest(path, { method = 'GET', token = '', body } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (!response.ok) {
    throw new Error(await readApiError(response, `Request failed (${response.status})`))
  }
  return response.json()
}

export async function streamGenieChat({ token, message, history, onEvent }) {
  const response = await fetch('/api/agent/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message, history }),
  })

  if (!response.ok) {
    throw new Error(await readApiError(response, 'Could not connect to Genie.'))
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const parts = buffer.split('\n\n')
    buffer = parts.pop() || ''

    for (const part of parts) {
      const lines = part.split('\n')
      let eventName = 'message'
      let dataStr = ''
      for (const line of lines) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim()
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
      }
      if (!dataStr) continue
      try {
        onEvent(eventName, JSON.parse(dataStr))
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }
}
