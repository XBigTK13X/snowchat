export function parseDeepLink(rawUrl) {
    if (typeof rawUrl !== 'string') return null

    const url = rawUrl.trim().replace(/^deep-link:\/\//i, '')
    const match = /^(?:snowchat|com\.simplepathstudios\.snowchat):\/\/join(?:\/([^/?#]+))?(?:\?([^#]*))?$/i.exec(url)
    if (!match) return null

    const [, roomSegment, query = ''] = match
    try {
        if (roomSegment !== undefined) {
            const decodedRoom = decodeURIComponent(roomSegment).trim()
            if (!/^[a-zA-Z0-9_-]{1,64}$/.test(decodedRoom)) return null
        }

        const flags = new Map()
        for (const entry of query.split('&')) {
            if (!entry) continue
            const separator = entry.indexOf('=')
            const key = decodeURIComponent(separator < 0 ? entry : entry.slice(0, separator))
            const value = decodeURIComponent(separator < 0 ? '' : entry.slice(separator + 1))
            if (key !== 'audio' && key !== 'video') continue
            if (flags.has(key) || (value !== '0' && value !== '1')) return null
            flags.set(key, value === '1')
        }

        return { initialAudio: flags.get('audio'), initialVideo: flags.get('video') }
    } catch {
        return null
    }
}
