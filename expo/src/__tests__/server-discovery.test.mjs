import test from 'node:test'
import assert from 'node:assert/strict'
import {
    buildCandidateServers,
    discoverServer,
    extractHostFromUri,
    getSubnetPrefix,
    isLocalHost,
    isPrivateIp,
    probeOrderedCandidates
} from '../server-discovery.js'

function mockFetchFor(responders) {
    return async (url, { signal } = {}) => {
        const baseUrl = url.replace(/\/api\/health$/, '')
        const handler = responders[baseUrl]
        if (!handler) throw new Error('ECONNREFUSED')
        return handler({ url, signal })
    }
}

function okHealthResponse() {
    return {
        ok: true,
        async json() {
            return { status: 'ok', version: '0.1.0', participant_count: 0, call_participant_count: 0 }
        }
    }
}

test('classifies localhost, private IPs, and extracts hosts from URIs', () => {
    assert.equal(isLocalHost('localhost'), true)
    assert.equal(isLocalHost('127.0.0.1'), true)
    assert.equal(isLocalHost('192.168.101.10'), false)
    assert.equal(isPrivateIp('192.168.101.10'), true)
    assert.equal(isPrivateIp('10.0.0.5'), true)
    assert.equal(isPrivateIp('172.16.4.2'), true)
    assert.equal(isPrivateIp('172.32.4.2'), false)
    assert.equal(isPrivateIp('beast.9914.us'), false)
    assert.equal(extractHostFromUri('192.168.101.10:8081'), '192.168.101.10')
    assert.equal(extractHostFromUri('exp://192.168.101.25:8081'), '192.168.101.25')
})

test('orders localhost and client same IP ahead of LAN and external servers', () => {
    const candidates = buildCandidateServers({
        location: {
            protocol: 'http:',
            hostname: '192.168.101.50',
            origin: 'http://192.168.101.50:8081'
        },
        configuredUrls: ['http://beast.9914.us:13063', 'http://192.168.101.10:13063'],
        savedUrl: 'http://beast.9914.us:13063'
    })

    const localhostIndex = candidates.indexOf('http://localhost:13063')
    const sameIpIndex = candidates.indexOf('http://192.168.101.50:13063')
    const lanIndex = candidates.indexOf('http://192.168.101.10:13063')
    const externalIndex = candidates.indexOf('http://beast.9914.us:13063')

    assert.ok(localhostIndex >= 0)
    assert.ok(sameIpIndex > localhostIndex)
    assert.ok(lanIndex > sameIpIndex)
    assert.ok(externalIndex > lanIndex)
})

test('prefers localhost over an external server even when external responds faster', async () => {
    const fetchImpl = mockFetchFor({
        'http://localhost:13063': async () => {
            await new Promise(resolve => setTimeout(resolve, 25))
            return okHealthResponse()
        },
        'http://beast.9914.us:13063': async () => okHealthResponse()
    })

    const found = await discoverServer({
        location: {
            protocol: 'http:',
            hostname: 'beast.9914.us',
            origin: 'http://beast.9914.us:13064'
        },
        configuredUrls: ['http://192.168.101.10:13063', 'http://beast.9914.us:13063'],
        fetchImpl,
        timeoutMs: 200,
        enableSubnetScan: false
    })

    assert.equal(found, 'http://localhost:13063')
})

test('prefers client same IP over external server when localhost is unavailable', async () => {
    const fetchImpl = mockFetchFor({
        'http://192.168.101.55:13063': async () => okHealthResponse(),
        'http://beast.9914.us:13063': async () => okHealthResponse()
    })

    const found = await discoverServer({
        hostUri: '192.168.101.55:8081',
        configuredUrls: ['http://beast.9914.us:13063'],
        fetchImpl,
        timeoutMs: 200,
        enableSubnetScan: false
    })

    assert.equal(found, 'http://192.168.101.55:13063')
})

test('falls back to LAN server and ignores non-snowchat HTTP servers', async () => {
    const fetchImpl = mockFetchFor({
        'http://localhost:13063': async () => ({
            ok: true,
            async json() {
                return { status: 'ok', unrelated: true }
            }
        }),
        'http://192.168.101.10:13063': async () => okHealthResponse()
    })

    const found = await discoverServer({
        configuredUrls: ['http://192.168.101.10:13063', 'http://beast.9914.us:13063'],
        fetchImpl,
        timeoutMs: 200,
        enableSubnetScan: false
    })

    assert.equal(found, 'http://192.168.101.10:13063')
})

test('discovers an unknown server via subnet scan fallback', async () => {
    assert.equal(getSubnetPrefix({ configuredUrls: ['http://192.168.101.10:13063'] }), '192.168.101')

    const fetchImpl = mockFetchFor({
        'http://192.168.101.42:13063': async () => okHealthResponse()
    })

    const found = await discoverServer({
        configuredUrls: ['http://192.168.101.10:13063'],
        fetchImpl,
        timeoutMs: 50,
        scanTimeoutMs: 50,
        scanBatchSize: 64,
        enableSubnetScan: true
    })

    assert.equal(found, 'http://192.168.101.42:13063')
})

test('aborts remaining lower-priority probes once winner is selected', async () => {
    let abortedLower = false
    const fetchImpl = mockFetchFor({
        'http://localhost:13063': async () => okHealthResponse(),
        'http://192.168.101.10:13063': ({ signal }) => new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => {
                abortedLower = true
                reject(new Error('aborted'))
            })
        })
    })

    const winner = await probeOrderedCandidates(
        ['http://localhost:13063', 'http://192.168.101.10:13063'],
        { fetchImpl, timeoutMs: 500 }
    )
    assert.equal(winner, 'http://localhost:13063')
    assert.equal(abortedLower, true)
})
