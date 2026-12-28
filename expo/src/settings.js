class Config {
    constructor() {
        this.vondoomWebApiUrl = 'http://192.168.101.10:13063'
        this.beastWebApiUrl = 'http://beast.9914.us:13063'
        this.apiPort = 13063
        this.proxyPort = 13064
        this.appScheme = 'snowchat'
        this.clientVersion = "1.0.2"
        this.debugSnowui = false
    }
}

export const config = new Config()

export function QuietReactWarning() {
    return null
}

export default QuietReactWarning
