import test from 'node:test'
import assert from 'node:assert/strict'
import { httpToWsUrl, sanitizeRoomId, formatMessageTime } from '../util.js'

test('converts HTTP and HTTPS URLs while preserving paths', () => {
    assert.equal(httpToWsUrl('http://localhost:10073/ws'), 'ws://localhost:10073/ws')
    assert.equal(httpToWsUrl('https://example.com/ws?room=1'), 'wss://example.com/ws?room=1')
    assert.throws(() => httpToWsUrl('ftp://example.com'))
})

test('validates trimmed room IDs against the protocol', () => {
    assert.equal(sanitizeRoomId(' family-room_1 '), 'family-room_1')
    assert.equal(sanitizeRoomId('a'.repeat(64)), 'a'.repeat(64))
    for (const value of ['', 'bad room', 'bad/room', 'a'.repeat(65), null]) {
        assert.equal(sanitizeRoomId(value), '')
    }
})

test('formats valid timestamps and handles invalid values', () => {
    const timestamp = '2026-01-01T12:00:00Z'
    assert.equal(formatMessageTime(timestamp), new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
    assert.equal(formatMessageTime('invalid'), '')
})
