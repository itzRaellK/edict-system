import {useEffect,useRef,useState} from 'react';
import {Button} from '../../design-system/primitives';

const speeds=[1,1.25,1.5,2];
const clock=(seconds:number)=>{
 if(!Number.isFinite(seconds)||seconds<0)return '0:00';
 const whole=Math.floor(seconds),hours=Math.floor(whole/3600),minutes=Math.floor(whole%3600/60),rest=String(whole%60).padStart(2,'0');
 return hours?`${hours}:${String(minutes).padStart(2,'0')}:${rest}`:`${minutes}:${rest}`;
};

/** Shared audio/video controls in the app's own components and theme tokens. */
export function MediaPlayer({url,kind,name}:{url:string;kind:'audio'|'video';name:string}){
 const media=useRef<HTMLVideoElement&HTMLAudioElement>(null);
 const [playing,setPlaying]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0);
 const [muted,setMuted]=useState(false),[volume,setVolume]=useState(1),[speed,setSpeed]=useState(1);
 useEffect(()=>{const element=media.current;if(element)element.playbackRate=speed;},[speed]);
 useEffect(()=>{const element=media.current;if(element){element.volume=volume;element.muted=muted;}},[volume,muted]);
 function toggle(){const element=media.current;if(!element)return;if(element.paused)void element.play().catch(()=>{});else element.pause();}
 const events={
  onPlay:()=>setPlaying(true),onPause:()=>setPlaying(false),onEnded:()=>setPlaying(false),
  onTimeUpdate:()=>setTime(media.current?.currentTime??0),onLoadedMetadata:()=>setDuration(media.current?.duration??0),onDurationChange:()=>setDuration(media.current?.duration??0),
 };
 const controls=<div className="media-controls" role="group" aria-label={`Controles de ${name}`}>
  <Button iconOnly size="sm" label={playing?'Pausar':'Reproduzir'} icon={playing?'pause':'play'} onClick={toggle}/>
  <span className="media-time">{clock(time)} / {clock(duration)}</span>
  <input className="media-seek" type="range" min={0} max={duration||0} step={0.1} value={Math.min(time,duration||0)} aria-label="Posição"
   onChange={event=>{const element=media.current;if(element){element.currentTime=Number(event.target.value);setTime(element.currentTime);}}}/>
  <Button iconOnly size="sm" label={muted||!volume?'Ativar som':'Silenciar'} icon={muted||!volume?'muted':'sound'} onClick={()=>setMuted(current=>!current)}/>
  <input className="media-volume" type="range" min={0} max={1} step={0.05} value={muted?0:volume} aria-label="Volume" onChange={event=>{setVolume(Number(event.target.value));setMuted(false);}}/>
  <Button variant="bare" type="button" className="media-speed" aria-label={`Velocidade ${speed}x`} onClick={()=>setSpeed(current=>speeds[(speeds.indexOf(current)+1)%speeds.length])}>{speed}x</Button>
 </div>;
 if(kind==='video')return <div className="media-video">
  <video ref={media} src={url} onClick={toggle} {...events}/>
  {controls}
 </div>;
 return <div className="media-audio">
  <div className="media-audio-card"><span className="media-audio-wave" data-playing={playing} aria-hidden="true">{Array.from({length:24},(_,index)=><i key={index}/>)}</span><strong>{name}</strong></div>
  <audio ref={media} src={url} {...events}/>
  {controls}
 </div>;
}
