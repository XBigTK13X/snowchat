export function httpToWsUrl(value) {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new TypeError('Expected an HTTP or HTTPS URL')
    }
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    return url.toString()
}

export function sanitizeRoomId(value) {
    if (typeof value !== 'string') return ''
    const roomId = value.trim()
    return /^[a-zA-Z0-9_-]{1,64}$/.test(roomId) ? roomId : ''
}

export function formatMessageTime(value) {
    const timestamp = new Date(value)
    if (Number.isNaN(timestamp.getTime())) return ''
    return timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default { httpToWsUrl, sanitizeRoomId, formatMessageTime }
