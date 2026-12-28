import assert from 'node:assert/strict'
import test from 'node:test'
import { computeCallGridLayout, resolveFullscreenTileId } from '../comp/call-grid-layout.js'

test('single video fills the full available grid viewport', () => {
    const landscape = computeCallGridLayout({ tileCount: 1, width: 1280, height: 720, gap: 8 })
    assert.deepEqual(landscape, {
        columns: 1,
        rows: 1,
        tileWidth: 1280,
        tileHeight: 720,
        scrollable: false
    })

    const portrait = computeCallGridLayout({ tileCount: 1, width: 390, height: 680, gap: 8 })
    assert.deepEqual(portrait, {
        columns: 1,
        rows: 1,
        tileWidth: 390,
        tileHeight: 680,
        scrollable: false
    })
})

test('two videos split side by side in landscape and stack vertically in portrait', () => {
    const landscape = computeCallGridLayout({ tileCount: 2, width: 1280, height: 720, gap: 8 })
    assert.deepEqual(landscape, {
        columns: 2,
        rows: 1,
        tileWidth: 636,
        tileHeight: 720,
        scrollable: false
    })

    const portrait = computeCallGridLayout({ tileCount: 2, width: 390, height: 680, gap: 8 })
    assert.deepEqual(portrait, {
        columns: 1,
        rows: 2,
        tileWidth: 390,
        tileHeight: 336,
        scrollable: false
    })
})

test('multi-party grids fill viewport without overflow and scroll only when crowded', () => {
    const fourLandscape = computeCallGridLayout({ tileCount: 4, width: 1280, height: 720, gap: 8 })
    assert.deepEqual(fourLandscape, {
        columns: 2,
        rows: 2,
        tileWidth: 636,
        tileHeight: 356,
        scrollable: false
    })

    const sixLandscape = computeCallGridLayout({ tileCount: 6, width: 1280, height: 720, gap: 8 })
    assert.deepEqual(sixLandscape, {
        columns: 3,
        rows: 2,
        tileWidth: 421,
        tileHeight: 356,
        scrollable: false
    })

    const crowdedPortrait = computeCallGridLayout({ tileCount: 16, width: 390, height: 600, gap: 8 })
    assert.equal(crowdedPortrait.scrollable, true)
    assert.equal(crowdedPortrait.columns, 2)
    assert.equal(crowdedPortrait.rows, 8)
    assert.ok(crowdedPortrait.tileWidth >= 140)
    assert.ok(crowdedPortrait.tileHeight >= 140)
})

test('invalid or empty grid dimensions return zeroed non-scrolling layout', () => {
    assert.deepEqual(computeCallGridLayout({ tileCount: 0, width: 800, height: 600 }), {
        columns: 1,
        rows: 0,
        tileWidth: 0,
        tileHeight: 0,
        scrollable: false
    })
    assert.deepEqual(computeCallGridLayout({ tileCount: 2, width: 0, height: 600 }), {
        columns: 1,
        rows: 0,
        tileWidth: 0,
        tileHeight: 0,
        scrollable: false
    })
})

test('resolveFullscreenTileId keeps local and active remote peers and clears stale peers', () => {
    const peers = [{ peerId: 'peer-a' }, { peerId: 'peer-b' }]

    assert.equal(resolveFullscreenTileId('local', true, peers), 'local')
    assert.equal(resolveFullscreenTileId('peer-a', true, peers), 'peer-a')
    assert.equal(resolveFullscreenTileId('peer-gone', true, peers), null)
    assert.equal(resolveFullscreenTileId('local', false, peers), null)
    assert.equal(resolveFullscreenTileId(null, true, peers), null)
})
