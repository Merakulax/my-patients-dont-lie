// Install inside the browser. Only the Realtime transport is simulated.
export function mockVoicePeer() {
  class MockPeer {
    ontrack?: (event: {
      streams: MediaStream[]
      track: MediaStreamTrack
    }) => void
    createDataChannel() {
      const sent: string[] = []
      const channel = {
        onopen: () => {},
        onmessage: (_event: { data: string }) => {},
        close: () => {
          channel.readyState = 'closed'
        },
        readyState: 'open',
        send: (data: string) => {
          sent.push(JSON.parse(data).type)
        },
      }
      Object.assign(window, {
        captionChannelOpen: () => channel.readyState === 'open',
        sentEventTypes: sent,
        emitCaption: (event: object) =>
          channel.onmessage({ data: JSON.stringify(event) }),
      })
      queueMicrotask(() => channel.onopen())
      return channel
    }
    async createOffer() {
      return { type: 'offer', sdp: 'mock' }
    }
    addTrack(track: MediaStreamTrack) {
      Object.assign(window, {
        outgoingMicrophone: track,
        playPatientAudio: (stream: MediaStream) =>
          this.ontrack?.({
            streams: [stream],
            track: stream.getAudioTracks()[0],
          }),
      })
    }
    async setLocalDescription() {}
    async setRemoteDescription() {}
    close() {}
  }
  Object.assign(window, { RTCPeerConnection: MockPeer })
}
