// Optional, explicit, on-device pitch check. No microphone, network, recording
// or inference of the speaker's identity. This is not a synthetic speech classifier.
const PitchCheck = (() => {
  'use strict';
  function pitch(frame, rate) {
    // Downsample to roughly 8 kHz, then find a strong autocorrelation peak.
    const step = Math.max(1, Math.round(rate/8000));
    const small = new Float32Array(Math.floor(frame.length / step));
    let energy = 0;
    for (let i = 0; i < small.length; i++) {
      let sum = 0;
      for (let k = 0; k < step; k++) sum += frame[i*step+k];
      small[i] = sum/step;
      energy += small[i] * small[i];
    }
    if (energy < small.length * 0.00008) return 0;
    const hz = rate / step;
    const end = Math.min(small.length >> 1, Math.ceil(hz / 78));
    let prior = 0, rising = false;
    for (let lag = Math.floor(hz / 370); lag <= end; lag++) {
      let dot = 0, a = 0, b = 0;
      for (let j = 0; j < small.length-lag; j++) {
        const x = small[j], y = small[j+lag];
        dot += x*y;
        a += x*x;
        b += y*y;
      }
      const r = dot / (Math.sqrt(a*b) || 1);
      if (rising && prior > 0.78 && r < prior) return hz / (lag - 1);
      rising = r > prior;
      prior = r;
    }
    return 0;
  }

  function describe(values) {
    const tones = values.filter(Boolean).sort((a,b)=>a-b);
    if (values.length < 40 || tones.length < Math.max(24, values.length*0.35)) {
      return '可用音调样本不足，需手动听辨';
    }
    const q = p => tones[Math.floor(tones.length*p)];
    const spread = 12 * Math.log2(q(.9)/q(.1));
    return spread < 2.5 ? '声调变化小 · 请听辨，并非 AI 判定' : '声调有变化 · 不能判断是否 AI';
  }

  let running = false;
  async function check(video, current) {
    if (running) return '另一个视频正在检查';
    if (!video || video.paused || video.muted || !video.volume) return '请先播放并开启视频声音';
    if (!video.captureStream || !window.AudioContext) return '浏览器不支持读取音轨';
    running = true;
    let ctx, stream;
    try {
      const url = video.currentSrc;
      stream = video.captureStream();
      for (const track of stream.getVideoTracks()) track.stop();
      const track = stream.getAudioTracks()[0];
      if (!track) return '无法读取音轨，需手动听辨';
      ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(new MediaStream([track]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048;
      source.connect(analyser);
      if (ctx.state !== 'running') {
        await Promise.race([ctx.resume(),new Promise(resolve=>setTimeout(resolve,750))]);
      }
      if (ctx.state !== 'running') return '音频不可用，需手动听辨';
      const frame = new Float32Array(analyser.fftSize), tones = [];
      for (let i = 0; i < 80; i++) {
        await new Promise(resolve=>setTimeout(resolve,100));
        if (!video.isConnected || document.hidden || !current() || video.currentSrc !== url ||
            video.paused || video.muted || !video.volume || track.readyState === 'ended') break;
        analyser.getFloatTimeDomainData(frame);
        tones.push(pitch(frame,ctx.sampleRate));
      }
      return describe(tones);
    } catch {
      return '无法读取音轨，需手动听辨';
    } finally {
      stream?.getTracks().forEach(t=>t.stop());
      if (ctx) await ctx.close().catch(()=>{});
      running = false;
    }
  }
  return {pitch,describe,check};
})();
if (typeof module !== 'undefined') module.exports = PitchCheck;
