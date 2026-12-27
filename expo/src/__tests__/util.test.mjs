import test from 'node:test'
import assert from 'node:assert/strict'
import { httpToWsUrl, generateDefaultDisplayName, formatMessageTime } from '../util.js'

test('converts HTTP and HTTPS URLs while preserving paths', () => {
    assert.equal(httpToWsUrl('http://localhost:13063/ws'), 'ws://localhost:13063/ws')
    assert.equal(httpToWsUrl('https://example.com/ws'), 'wss://example.com/ws')
    assert.throws(() => httpToWsUrl('ftp://example.com'))
})

test('generates a deterministic default display name from device ID', () => {
    assert.equal(generateDefaultDisplayName('a1b2-c3d4-e5f6'), 'Guest-A1B2')
    assert.match(generateDefaultDisplayName(''), /^Guest-\d{4}$/)
})

test('formats valid timestamps and handles invalid values', () => {
    const timestamp = '2026-01-01T12:00:00Z'
    assert.equal(formatMessageTime(timestamp), new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
    assert.equal(formatMessageTime('invalid'), '')
})
