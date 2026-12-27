export function httpToWsUrl(value) {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new TypeError('Expected an HTTP or HTTPS URL')
    }
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    return url.toString()
}

export function generateDefaultDisplayName(deviceId) {
    const cleaned = typeof deviceId === 'string'
        ? deviceId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
        : ''
    const suffix = cleaned.slice(0, 4) || Math.floor(1000 + Math.random() * 9000).toString()
    return `Guest-${suffix}`
}

export function formatMessageTime(value) {
    const timestamp = new Date(value)
    if (Number.isNaN(timestamp.getTime())) return ''
    return timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default { httpToWsUrl, generateDefaultDisplayName, formatMessageTime }
