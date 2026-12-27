const defaultPorts = [11063, 11064]
const defaultProbeTimeoutMs = 1200
const defaultScanTimeoutMs = 600
const defaultScanBatchSize = 24
const localMdnsHosts = ['snowchat.local', 'vondoom.local']

export function isLocalHost(hostname) {
    if (typeof hostname !== 'string') return false
    const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '')
    return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1'
}

export function isPrivateIp(hostname) {
    if (typeof hostname !== 'string') return false
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname.trim())
    if (!match) return false
    const octets = match.slice(1).map(Number)
    if (octets.some(octet => octet < 0 || octet > 255)) return false
    const [first, second] = octets
    if (first === 10) return true
    if (first === 192 && second === 168) return true
    if (first === 172 && second >= 16 && second <= 31) return true
    if (first === 169 && second === 254) return true
    return false
}

export function isLocalNetworkHost(hostname) {
    if (typeof hostname !== 'string') return false
    const normalized = hostname.trim().toLowerCase()
    return isLocalHost(normalized) || isPrivateIp(normalized) || normalized.endsWith('.local')
}

export function normalizeOrigin(value) {
    if (typeof value !== 'string') return null
    const input = value.trim().replace(/^https?:/i, protocol => protocol.toLowerCase())
    if (!/^https?:\/\/[^/\s@?#]+(?:\/[^\s?#]*)?$/.test(input) || input.includes('\\')) return null
    try {
        const parsed = new URL(input)
        return parsed.hostname ? parsed.origin : null
    } catch {
        return null
    }
}

export function extractHostFromUri(uri) {
    if (typeof uri !== 'string') return null
    const trimmed = uri.trim()
    if (!trimmed) return null
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
    try {
        const parsed = new URL(withScheme)
        return parsed.hostname || null
    } catch {
        return null
    }
}

function addCandidate(list, seen, candidate) {
    const origin = normalizeOrigin(candidate)
    if (!origin || seen.has(origin)) return
    seen.add(origin)
    list.push(origin)
}

function addHostPorts(list, seen, host, ports, protocol = 'http:') {
    if (!host) return
    const formattedHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
    for (const port of ports) {
        addCandidate(list, seen, `${protocol}//${formattedHost}:${port}`)
    }
}

function addUrlWithPortVariants(list, seen, rawUrl, ports) {
    const origin = normalizeOrigin(rawUrl)
    if (!origin) return
    addCandidate(list, seen, origin)
    try {
        const parsed = new URL(origin)
        addHostPorts(list, seen, parsed.hostname, ports, parsed.protocol)
    } catch {
        return
    }
}

export function buildCandidateServers({
    location = null,
    hostUri = null,
    platformOs = null,
    configuredUrls = [],
    savedUrl = null,
    ports = defaultPorts
} = {}) {
    const candidates = []
    const seen = new Set()
    const primaryPort = ports[0] ?? 11063
    const secondaryPorts = ports.slice(1)

    addHostPorts(candidates, seen, 'localhost', [primaryPort])
    addHostPorts(candidates, seen, '127.0.0.1', [primaryPort])

    const locationHost = typeof location?.hostname === 'string' ? location.hostname : null
    const locationProtocol = location?.protocol === 'https:' ? 'https:' : 'http:'
    const locationOrigin = normalizeOrigin(location?.origin)
    const locationIsLocal = Boolean(locationHost && (isLocalHost(locationHost) || isPrivateIp(locationHost)))

    if (locationIsLocal) {
        addHostPorts(candidates, seen, locationHost, ports, 'http:')
        if (locationProtocol === 'https:') {
            addHostPorts(candidates, seen, locationHost, ports, 'https:')
        }
        if (locationOrigin) addCandidate(candidates, seen, locationOrigin)
    }

    const devHost = extractHostFromUri(hostUri)
    if (devHost) {
        addHostPorts(candidates, seen, devHost, ports)
    }

    if (secondaryPorts.length) {
        addHostPorts(candidates, seen, 'localhost', secondaryPorts)
        addHostPorts(candidates, seen, '127.0.0.1', secondaryPorts)
    }

    if (platformOs === 'android') {
        addHostPorts(candidates, seen, '10.0.2.2', ports)
    }

    const normalizedSaved = normalizeOrigin(savedUrl)
    const savedHost = normalizedSaved ? extractHostFromUri(normalizedSaved) : null
    if (normalizedSaved && savedHost && isLocalNetworkHost(savedHost)) {
        addCandidate(candidates, seen, normalizedSaved)
    }

    const externalConfigured = []
    for (const rawUrl of configuredUrls) {
        const origin = normalizeOrigin(rawUrl)
        if (!origin) continue
        const host = extractHostFromUri(origin)
        if (host && isLocalNetworkHost(host)) {
            addUrlWithPortVariants(candidates, seen, origin, ports)
        } else {
            externalConfigured.push(origin)
        }
    }

    for (const mdnsHost of localMdnsHosts) {
        addHostPorts(candidates, seen, mdnsHost, ports)
    }

    if (locationOrigin && !locationIsLocal) {
        addCandidate(candidates, seen, locationOrigin)
        if (locationHost) {
            addHostPorts(candidates, seen, locationHost, ports, locationProtocol)
        }
    }

    for (const origin of externalConfigured) {
        addUrlWithPortVariants(candidates, seen, origin, ports)
    }

    if (normalizedSaved) {
        addCandidate(candidates, seen, normalizedSaved)
    }

    return candidates
}

export function isSnowchatHealth(payload) {
    return Boolean(
        payload
        && payload.status === 'ok'
        && typeof payload.version === 'string'
        && typeof payload.participant_count === 'number'
    )
}

export async function probeServer(baseUrl, {
    fetchImpl = globalThis.fetch,
    timeoutMs = defaultProbeTimeoutMs,
    signal = null
} = {}) {
    if (!fetchImpl || signal?.aborted) return null

    const controller = new AbortController()
    const onParentAbort = () => controller.abort()
    signal?.addEventListener('abort', onParentAbort, { once: true })
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
        const response = await fetchImpl(`${baseUrl}/api/health`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal
        })
        if (!response.ok) return null
        const payload = await response.json()
        return isSnowchatHealth(payload) ? baseUrl : null
    } catch {
        return null
    } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onParentAbort)
    }
}

export function probeOrderedCandidates(candidates, {
    fetchImpl = globalThis.fetch,
    timeoutMs = defaultProbeTimeoutMs,
    signal = null
} = {}) {
    if (!candidates.length || signal?.aborted) return Promise.resolve(null)

    return new Promise(resolve => {
        const groupController = new AbortController()
        const onParentAbort = () => {
            groupController.abort()
            finish(null)
        }
        const results = new Array(candidates.length).fill(undefined)
        let settled = false

        const finish = winner => {
            if (settled) return
            settled = true
            signal?.removeEventListener('abort', onParentAbort)
            groupController.abort()
            resolve(winner)
        }

        const checkResolved = () => {
            for (let ii = 0; ii < results.length; ii += 1) {
                const outcome = results[ii]
                if (outcome === undefined) return
                if (outcome !== null) {
                    finish(outcome)
                    return
                }
            }
            finish(null)
        }

        signal?.addEventListener('abort', onParentAbort, { once: true })

        for (let ii = 0; ii < candidates.length; ii += 1) {
            const candidate = candidates[ii]
            probeServer(candidate, { fetchImpl, timeoutMs, signal: groupController.signal })
                .then(found => {
                    results[ii] = found
                    checkResolved()
                })
                .catch(() => {
                    results[ii] = null
                    checkResolved()
                })
        }
    })
}

export function getSubnetPrefix({
    location = null,
    hostUri = null,
    configuredUrls = [],
    savedUrl = null
} = {}) {
    const hosts = [
        typeof location?.hostname === 'string' ? location.hostname : null,
        extractHostFromUri(hostUri),
        extractHostFromUri(savedUrl),
        ...configuredUrls.map(extractHostFromUri)
    ]

    for (const host of hosts) {
        if (host && isPrivateIp(host)) {
            const octets = host.trim().split('.')
            return octets.slice(0, 3).join('.')
        }
    }
    return null
}

export async function scanSubnet(prefix, {
    excludeUrls = [],
    ports = defaultPorts,
    fetchImpl = globalThis.fetch,
    timeoutMs = defaultScanTimeoutMs,
    batchSize = defaultScanBatchSize,
    signal = null
} = {}) {
    if (!prefix || !fetchImpl || signal?.aborted) return null

    const excluded = new Set(excludeUrls.map(normalizeOrigin).filter(Boolean))
    const urls = []
    for (const port of ports) {
        for (let hostOctet = 1; hostOctet <= 254; hostOctet += 1) {
            const candidate = `http://${prefix}.${hostOctet}:${port}`
            if (!excluded.has(candidate)) urls.push(candidate)
        }
    }

    for (let start = 0; start < urls.length; start += batchSize) {
        if (signal?.aborted) return null
        const batch = urls.slice(start, start + batchSize)
        const batchController = new AbortController()
        const onParentAbort = () => batchController.abort()
        signal?.addEventListener('abort', onParentAbort, { once: true })

        const winner = await new Promise(resolve => {
            let remaining = batch.length
            let done = false

            const finishBatch = found => {
                if (done) return
                done = true
                batchController.abort()
                resolve(found)
            }

            for (const candidate of batch) {
                probeServer(candidate, { fetchImpl, timeoutMs, signal: batchController.signal })
                    .then(found => {
                        if (found) {
                            finishBatch(found)
                            return
                        }
                        remaining -= 1
                        if (remaining === 0) finishBatch(null)
                    })
                    .catch(() => {
                        remaining -= 1
                        if (remaining === 0) finishBatch(null)
                    })
            }
        })

        signal?.removeEventListener('abort', onParentAbort)
        if (winner) return winner
    }

    return null
}

export async function discoverServer({
    location = null,
    hostUri = null,
    platformOs = null,
    configuredUrls = [],
    savedUrl = null,
    ports = defaultPorts,
    fetchImpl = globalThis.fetch,
    timeoutMs = defaultProbeTimeoutMs,
    scanTimeoutMs = defaultScanTimeoutMs,
    scanBatchSize = defaultScanBatchSize,
    enableSubnetScan = true,
    signal = null
} = {}) {
    const candidates = buildCandidateServers({
        location,
        hostUri,
        platformOs,
        configuredUrls,
        savedUrl,
        ports
    })

    const discovered = await probeOrderedCandidates(candidates, {
        fetchImpl,
        timeoutMs,
        signal
    })
    if (discovered || !enableSubnetScan || signal?.aborted) return discovered

    const prefix = getSubnetPrefix({ location, hostUri, configuredUrls, savedUrl })
    if (!prefix) return null

    return scanSubnet(prefix, {
        excludeUrls: candidates,
        ports,
        fetchImpl,
        timeoutMs: scanTimeoutMs,
        batchSize: scanBatchSize,
        signal
    })
}
