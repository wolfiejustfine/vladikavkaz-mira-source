// Served only by the local development server for offline Web Audio QA.
import {makeSoundBank,createMixer,createSpatialPanner} from '/src/audio-synth.ts';
function stats(buffer){return Array.from({length:buffer.numberOfChannels},(_,channel)=>{const data=buffer.getChannelData(channel);let peak=0,sum=0;for(const n of data){if(!Number.isFinite(n))throw Error('Non-finite audio');peak=Math.max(peak,Math.abs(n));sum+=n*n;}return{peak,rms:Math.sqrt(sum/data.length)};});}
async function render(kind,gain=1,x=0,z=-8){const context=new OfflineAudioContext(2,24000,24000),bank=makeSoundBank(context),mixer=createMixer(context);mixer.master.gain.value=gain;
  const source=context.createBufferSource();source.buffer=kind==='river'?bank.river:kind==='tram'?bank.tram:bank.steps[kind][0];source.loop=kind==='river'||kind==='tram';
  if(kind==='river'||kind==='tram'){const p=createSpatialPanner(context,12,180);p.positionX.value=x;p.positionZ.value=z;source.connect(p).connect(mixer.master);}else source.connect(mixer.master);
  source.start();return stats(await context.startRendering());
}
export async function testSignals(){const checks=[],record=(check,pass,extra={})=>checks.push({check,pass,...extra});
  const clips={};for(const kind of ['stone','asphalt','gravel','river','tram']){clips[kind]=await render(kind,.4);record('audible finite unclipped output: '+kind,clips[kind].every(c=>c.peak<.9&&c.rms>.0001),{channels:clips[kind]});}
  const mute=await render('stone',0);record('master zero is exact digital silence',mute.every(c=>c.peak===0));
  const left=await render('tram',.4,-20,-5),right=await render('tram',.4,20,-5);record('spatial sources pan to the correct channel',left[0].rms>left[1].rms*2&&right[1].rms>right[0].rms*2,{left,right});
  const near=await render('river',.4,0,-8),far=await render('river',.4,0,-110);record('distance attenuation lowers distant sources',near[0].rms>far[0].rms*4,{near,far});
  return{passed:checks.every(c=>c.pass),checks};
}
export async function previewWav(){const rate=24000,context=new OfflineAudioContext(2,rate*10,rate),bank=makeSoundBank(context),mixer=createMixer(context);mixer.master.gain.value=.398;
  for(const [surface,start] of [['stone',.12],['asphalt',1.7],['gravel',3.2]])for(let i=0;i<3;i++){const source=context.createBufferSource();source.buffer=bank.steps[surface][i];source.connect(mixer.master);source.start(start+i*.4);}
  const river=context.createBufferSource(),riverGain=context.createGain();river.buffer=bank.river;river.loop=true;riverGain.gain.setValueAtTime(0,4.8);riverGain.gain.linearRampToValueAtTime(1.1,5.1);riverGain.gain.setValueAtTime(1.1,6.5);riverGain.gain.linearRampToValueAtTime(0,6.9);river.connect(riverGain).connect(mixer.master);river.start(4.8);
  const tram=context.createBufferSource(),pan=createSpatialPanner(context,12,180);tram.buffer=bank.tram;tram.loop=true;pan.positionX.setValueAtTime(-30,7);pan.positionX.linearRampToValueAtTime(30,9.9);pan.positionZ.value=-8;tram.connect(pan).connect(mixer.master);tram.start(7);
  const motor=context.createOscillator(),motorGain=context.createGain();motor.frequency.setValueAtTime(62,7);motor.frequency.linearRampToValueAtTime(80,9.8);motorGain.gain.value=.09;motor.connect(motorGain).connect(pan);motor.start(7);
  const rendered=await context.startRendering(),samples=rendered.length,bytes=new Uint8Array(44+samples*4),view=new DataView(bytes.buffer),ascii=(offset,t)=>{for(let i=0;i<t.length;i++)view.setUint8(offset+i,t.charCodeAt(i));};ascii(0,'RIFF');view.setUint32(4,bytes.length-8,true);ascii(8,'WAVE');ascii(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true);view.setUint32(24,rate,true);view.setUint32(28,rate*4,true);view.setUint16(32,4,true);view.setUint16(34,16,true);ascii(36,'data');view.setUint32(40,samples*4,true);for(let i=0;i<samples;i++)for(let ch=0;ch<2;ch++)view.setInt16(44+(i*2+ch)*2,Math.max(-32767,Math.min(32767,Math.round(rendered.getChannelData(ch)[i]*32767))),true);return{bytes:Array.from(bytes),stats:stats(rendered)};
}
