export function resolveFullscreenTileId(fullscreenTileId, inCall, remotePeers = []) {
    if (!inCall || !fullscreenTileId) return null
    if (fullscreenTileId === 'local') return 'local'
    return remotePeers.some(peer => peer?.peerId === fullscreenTileId) ? fullscreenTileId : null
}

function scoreGridCandidate(cellWidth, cellHeight, targetRatio) {
    const fitWidth = Math.min(cellWidth, cellHeight * targetRatio)
    const fitHeight = fitWidth / targetRatio
    return fitWidth * fitHeight
}

export function computeCallGridLayout({
    tileCount,
    width,
    height,
    gap = 8,
    minTileHeight = 140,
    minTileWidth = 140
}) {
    if (!Number.isFinite(tileCount) || tileCount <= 0 || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return { columns: 1, rows: 0, tileWidth: 0, tileHeight: 0, scrollable: false }
    }

    if (tileCount === 1) {
        return {
            columns: 1,
            rows: 1,
            tileWidth: Math.floor(width),
            tileHeight: Math.floor(height),
            scrollable: false
        }
    }

    const targetRatio = width >= height ? 4 / 3 : 3 / 4
    const effectiveMinWidth = Math.min(minTileWidth, width)
    const effectiveMinHeight = Math.min(minTileHeight, height)
    let bestFitting = null

    for (let columns = 1; columns <= tileCount; columns += 1) {
        const rows = Math.ceil(tileCount / columns)
        const cellWidth = (width - gap * (columns - 1)) / columns
        const cellHeight = (height - gap * (rows - 1)) / rows
        if (cellWidth < effectiveMinWidth || cellHeight < effectiveMinHeight) continue

        const score = scoreGridCandidate(cellWidth, cellHeight, targetRatio)
        const candidate = {
            columns,
            rows,
            tileWidth: Math.floor(cellWidth),
            tileHeight: Math.floor(cellHeight),
            score
        }

        if (!bestFitting || candidate.score > bestFitting.score) {
            bestFitting = candidate
        }
    }

    if (bestFitting) {
        return {
            columns: bestFitting.columns,
            rows: bestFitting.rows,
            tileWidth: bestFitting.tileWidth,
            tileHeight: bestFitting.tileHeight,
            scrollable: false
        }
    }

    const columns = Math.max(1, Math.min(tileCount, Math.floor((width + gap) / (effectiveMinWidth + gap))))
    const rows = Math.ceil(tileCount / columns)
    const tileWidth = Math.max(1, Math.floor((width - gap * (columns - 1)) / columns))
    const tileHeight = Math.max(effectiveMinHeight, Math.round(tileWidth / targetRatio))
    return {
        columns,
        rows,
        tileWidth,
        tileHeight,
        scrollable: true
    }
}
