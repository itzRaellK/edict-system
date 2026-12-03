import type {NeuralState} from './ReferenceOrbRenderer';

const states:readonly NeuralState[]=['idle','attentive','thinking','acting','success','error'];
export interface CubePose {yaw:number;tilt:number;roll:number;scale:number;activity:number;error:number}
/** State weights and integrated phases keep the object continuous across transitions. */
export class CubeMotion {
 private target:NeuralState='idle';
 private weights:Record<NeuralState,number>={idle:1,attentive:0,thinking:0,acting:0,success:0,error:0};
 private time=0;private yaw=-.56;private tilt=.29;private roll=0;
 private pose:CubePose={yaw:-.56,tilt:.29,roll:0,scale:1,activity:.04,error:0};
 setState(state:NeuralState){this.target=state;}
 sample(delta:number,animated:boolean):CubePose {
  const dt=Math.max(0,Math.min(.05,Number.isFinite(delta)?delta:0)),blend=1-Math.exp(-dt*6);
  for(const state of states)this.weights[state]=animated?this.weights[state]+((state===this.target?1:0)-this.weights[state])*blend:state===this.target?1:0;
  const w=this.weights;
  if(animated){
   this.time+=dt;
   const speed=.035*(1+w.attentive*.15+w.thinking*.8+w.acting*.45);
   this.yaw+=dt*speed;this.tilt+=dt*speed/Math.sqrt(2);this.roll+=dt*speed/Math.sqrt(3);
  }
  const oscillation=animated?(w.thinking*.004+w.acting*.007):0,t=this.time;
  this.pose.yaw=this.yaw+Math.sin(t*5.3)*oscillation;
  this.pose.tilt=this.tilt+Math.sin(t*4.1+1)*oscillation*.65;
  this.pose.roll=this.roll+Math.sin(t*3.7)*oscillation*.4;
  this.pose.scale=1+(animated?Math.sin(t*1.9)*w.thinking*.008+w.success*Math.sin(t*3.2)*.006:0);
  const pulse=animated ? .5+.5*Math.sin(t*2.4) : .55;
  this.pose.activity=.04+w.attentive*.15+w.thinking*(.16+pulse*.24)+w.acting*(.25+pulse*.17)+w.success*.5+w.error*.38;
  this.pose.error=w.error;return this.pose;
 }
}
