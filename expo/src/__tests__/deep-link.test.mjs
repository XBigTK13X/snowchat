import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDeepLink } from '../deep-link.js'

test('accepts canonical, companion-wrapped, and package-name URLs', () => {
    for (const scheme of ['snowchat', 'deep-link://snowchat', 'com.simplepathstudios.snowchat']) {
        assert.deepEqual(parseDeepLink(`${scheme}://join/Family-room_1`), {
            roomId: 'Family-room_1',
            initialAudio: undefined,
            initialVideo: undefined
        })
    }
})

test('parses media flags and leaves omitted flags for client defaults', () => {
    assert.deepEqual(parseDeepLink('snowchat://join/family?audio=1&video=0'), {
        roomId: 'family',
        initialAudio: true,
        initialVideo: false
    })
    assert.deepEqual(parseDeepLink('snowchat://join/family?video=1&source=companion'), {
        roomId: 'family',
        initialAudio: undefined,
        initialVideo: true
    })
    assert.equal(parseDeepLink('snowchat://join/family?audio=0').initialAudio, false)
})

test('decodes, trims, and validates the room ID against server rules', () => {
    assert.equal(parseDeepLink('snowchat://join/%20family%2Droom_1%20').roomId, 'family-room_1')
    assert.equal(parseDeepLink(`snowchat://join/${'a'.repeat(64)}`).roomId.length, 64)
    for (const roomId of ['%20', 'bad%20room', 'bad%2Froom', 'a'.repeat(65)]) {
        assert.equal(parseDeepLink(`snowchat://join/${roomId}`), null)
    }
})

test('rejects empty, malformed, and unsupported links', () => {
    for (const value of [
        null, undefined, 42, '', ' ', 'join/family', 'https://join/family',
        'snowchat://room/family', 'snowchat://join/', 'snowchat://join/family/extra',
        'snowchat://join/family#fragment', 'snowchat://join:443/family',
        'snowchat://user@join/family', 'snowchat://join/%ZZ',
        'snowchat://join/family?audio=on', 'snowchat://join/family?video=%',
        'snowchat://join/family?audio=0&audio=1', 'deep-link://deep-link://snowchat://join/family'
    ]) {
        assert.equal(parseDeepLink(value), null, String(value))
    }
})
