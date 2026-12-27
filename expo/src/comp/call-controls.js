import Common from '../common'
import { screenStyle } from './screen-style'

const { React, Snow } = Common

const styles = {
    controls: { justifyContent: 'center', paddingVertical: 8 }
}

export default function CallControls({ audio, video, ready, onToggleAudio, onToggleVideo, onFlipCamera, onHangUp }) {
    return (
        <Snow.View style={[screenStyle.row, styles.controls]} focusKey="call-controls">
            <Snow.TextButton xx={0} yy={0} title={audio ? 'Mute' : 'Unmute'} short disabled={!ready} onPress={onToggleAudio} />
            <Snow.TextButton xx={1} yy={0} title={video ? 'Video Off' : 'Video On'} short disabled={!ready} onPress={onToggleVideo} />
            <Snow.TextButton xx={2} yy={0} title="Flip Camera" short disabled={!ready || !video} onPress={onFlipCamera} />
            <Snow.TextButton xx={3} yy={0} title="Hang Up" short style={screenStyle.danger} onPress={onHangUp} />
        </Snow.View>
    )
}
