// Original mechanical effects. The audio context starts only on a touch gesture.
export class Sound {
  muted = false

  unlock() {
    if (this.muted || !window.AudioContext) return
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(()=>{})
      return
    }
    try { this.ctx = new AudioContext() } catch { return }
    const ctx = this.ctx
    this.out = ctx.createGain()
    this.out.gain.value = .42
    this.out.connect(ctx.destination)

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const wind = ctx.createBufferSource()
    wind.buffer = noise
    wind.loop = true
    this.low = ctx.createBiquadFilter()
    this.low.type = 'lowpass'
    this.low.frequency.value = 600
    this.air = ctx.createGain()
    this.air.gain.value = 0
    wind.connect(this.low).connect(this.air).connect(this.out)
    wind.start()
    this.engine = ctx.createGain()
    this.engine.gain.value = 0
    this.engine.connect(this.out)
    this.motor = ctx.createOscillator()
    this.motor.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(9),
      new Float32Array([0,.61,.22,.41,.14,.11,.24,.15,.09])))
    this.motor.frequency.value = 52
    this.motor.connect(this.engine)
    this.motor.start()
  }

  update(flying, speed) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const ramp = (param, val) => param.setTargetAtTime(val, t, .13)
    ramp(this.out.gain, this.muted || document.hidden ? 0 : .42)
    ramp(this.air.gain, flying ? .25 + speed * .004 : 0)
    ramp(this.low.frequency, 300 + speed * 15)
    ramp(this.engine.gain, flying ? .19 : 0)
    ramp(this.motor.frequency, 28 + speed * .65 + Math.cos(26*t)*.47)
  }

  cue(type) {
    if (!this.ctx || this.muted) return
    const ctx = this.ctx, t = ctx.currentTime
    const tone = ctx.createOscillator(), envelope = ctx.createGain()
    const [from, to, len] = {
      gate: [670, 1460, .23], finish: [610, 1820, .67],
      miss: [240, 73, .29], start: [440, 970, .22], tick: [430, 410, .11],
    }[type]
    tone.type = type === 'miss' ? 'triangle' : 'sine'
    tone.frequency.setValueAtTime(from,t)
    tone.frequency.exponentialRampToValueAtTime(to,t+len)
    envelope.gain.setValueAtTime(0,t)
    envelope.gain.linearRampToValueAtTime(.23,t+.012)
    envelope.gain.exponentialRampToValueAtTime(.0001,t+len)
    tone.connect(envelope).connect(this.out)
    tone.start()
    tone.stop(t+len)
  }
}
