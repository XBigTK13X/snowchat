import Common from '../common'
import { screenStyle } from './screen-style'

const { React, Snow, View } = Common

const styles = {
    wrapper: { gap: 8 },
    controls: { justifyContent: 'center', paddingVertical: 8 },
    cameraPicker: { alignItems: 'center', gap: 6 }
}

export default function CallControls({
    audio,
    video,
    ready,
    cameras = [],
    activeCameraId,
    onToggleAudio,
    onToggleVideo,
    onFlipCamera,
    onSelectCamera,
    onHangUp
}) {
    const hasMultipleCameras = cameras.length > 1
    const selectedIndex = cameras.findIndex(camera => camera.deviceId === activeCameraId)
    const valueIndex = selectedIndex >= 0 ? selectedIndex : 0
    const cameraOptions = cameras.map(camera => camera.label)

    const handleSelectCamera = chosenIndex => {
        const chosen = cameras[chosenIndex]
        if (chosen && onSelectCamera) onSelectCamera(chosen.deviceId)
    }

    return (
        <View style={styles.wrapper}>
            <Snow.View style={[screenStyle.row, styles.controls]} focusKey="call-controls">
                <Snow.TextButton xx={0} yy={0} title={audio ? 'Mute' : 'Unmute'} short disabled={!ready} onPress={onToggleAudio} />
                <Snow.TextButton xx={1} yy={0} title={video ? 'Video Off' : 'Video On'} short disabled={!ready} onPress={onToggleVideo} />
                <Snow.TextButton xx={2} yy={0} title="Flip Camera" short disabled={!video} onPress={onFlipCamera} />
                <Snow.TextButton xx={3} yy={0} title="Leave" short style={screenStyle.danger} onPress={onHangUp} />
            </Snow.View>
            {hasMultipleCameras ? (
                <View style={styles.cameraPicker}>
                    <Snow.Dropdown
                        focusKey="camera-picker"
                        title="Camera"
                        options={cameraOptions}
                        valueIndex={valueIndex}
                        onValueChange={handleSelectCamera}
                    />
                </View>
            ) : null}
        </View>
    )
}
