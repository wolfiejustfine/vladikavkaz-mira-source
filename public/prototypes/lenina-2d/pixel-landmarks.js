import {getView,project} from './math.js';
import {MONUMENT_SIZE,FOUNTAIN} from './landscape.js';
// Hand-authored isometric drawings on the same metre coordinates as the map.
const INK='#394957',DARK='#304e58',CREAM='#fff0ca',GOLD='#d4a66f',CYAN='#7fbabc',GLASS='#386c80',SHADE='#507a79';
export function drawPixelHotel(c,polygon,A){
  const {polygon:poly,line}=A,h=12.8,points=[...polygon];
  if(points.reduce((s,p,i)=>s+p[0]*points[(i+1)%points.length][1]-points[(i+1)%points.length][0]*p[1],0)<0)points.reverse();
  // Each visible frontage is built from the surveyed footprint, with tall
  // arched windows, broad cornices and a rounded corner as on the hotel.
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if(getView()*dy-dx<=0||len<.1)continue;
    const face=(t,z,offset=.025)=>[a[0]+dx*t+dy/len*offset,a[1]+dy*t-dx/len*offset,z];
    const panel=(u,v,z0,z1,color,stroke=null)=>poly(c,[face(u,z0),face(v,z0),face(v,z1),face(u,z1)],color,stroke,.075);
    const pale=dy<0?'#f2d5aa':'#e9bd96';
    panel(0,1,0,h,pale,INK);panel(0,1,0,.55,'#55776d',INK);
    panel(0,1,.58,.78,'#f8d59e');panel(0,1,9.95,10.26,'#d49a78');panel(0,1,10.28,10.64,CREAM,INK);
    if(len>5){
      const bays=Math.max(1,Math.round(len/5.6));
      for(let n=0;n<bays;n++){
        const centre=(n+.5)/bays,half=.34/bays,l=centre-half,r=centre+half,z=2.0,top=8.9;
        const arch=(inset,z0,z1)=>{const l0=l+inset,r0=r-inset,m=(l0+r0)/2,shoulder=z1-.6;return [face(l0,z0,.05),face(r0,z0,.05),face(r0,shoulder,.05),face(m+(r0-l0)*.37,shoulder+.37,.05),face(m, z1,.05),face(m-(r0-l0)*.37,shoulder+.37,.05),face(l0,shoulder,.05)];};
        poly(c,arch(0,z,top),CREAM,INK,.075);poly(c,arch(.075/bays,z+.18,top-.22),GLASS,INK,.05);
        panel(centre-.018/bays,centre+.018/bays,z+.2,top-.38,'#b8d8c9');
        for(const zBand of [4.05,6.1])panel(l+.075/bays,r-.075/bays,zBand,zBand+.10,'#cce1c9');
        panel(l+.10/bays,centre-.04/bays,2.15,2.6,'#224f65');
        panel(l-.025/bays,r+.025/bays,1.79,1.98,'#b78768',INK);
        panel(l+.12/bays,r-.12/bays,10.9,11.85,'#537d7c',INK);panel(centre-.012/bays,centre+.012/bays,10.95,11.8,CREAM);
      }
    }
    // The south-facing frontage has the hotel's recessed entrance and canopy.
    if(dx < -15){
      panel(.35,.65,.05,3.15,'#315b68',INK);
      panel(.37,.63,.15,3.0,'#274753',INK);panel(.495,.505,.18,2.85,'#e3d1ab');
      for(const t of [.4,.6])panel(t-.012,t+.012,.85,1.55,'#deb965');
      poly(c,[face(.31,3.13,.06),face(.69,3.13,.06),face(.69,3.13,1.45),face(.31,3.13,1.45)],'#334d59',INK,.09);
      poly(c,[face(.31,2.91,1.45),face(.69,2.91,1.45),face(.69,3.13,1.45),face(.31,3.13,1.45)],'#253f4f',CREAM,.06);
      for(const t of [.34,.66])line(c,[face(t,0,1.35),face(t,2.92,1.35)],'#4e6867',.11);
      for(const t of [.36,.44,.52,.60]){line(c,[face(t,3.1,.1),face(t-.05,4.15,.9)],'#c3d5bd',.07);poly(c,[face(t-.05,4.15,.9),face(t+.02,3.97,.9),face(t-.035,3.82,.9)],'#d96b5c',INK,.04);}
    }
    for(const t of [0,1])panel(Math.max(0,t-.015),Math.min(1,t+.015),.76,10.2,'#ffe7b9',INK);
    for(const z of [12,12.35,12.7])panel(0,1,z,Math.min(h,z+.12),CREAM,INK);
    if(len>5){const count=Math.floor(len/1.05);for(let j=0;j<count;j++)panel((j+.12)/count,(j+.3)/count,12.42,12.62,'#bb896d');}
  }
  poly(c,points.map(p=>[...p,h]),'#78918a',INK,.12);
  poly(c,points.map(p=>[...p,h+.19]),'#a8b8a2',INK,.11);
  for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];line(c,[[...a,h+.2],[...b,h+.2]],CREAM,.16);}
}
function ring(r,z,n=16){return Array.from({length:n},(_,i)=>[Math.cos(i*Math.PI*2/n)*r,Math.sin(i*Math.PI*2/n)*r,z]);}
export function drawPixelMonument(c,A){
  const {box,polygon,line}=A;
  for(let i=0;i<4;i++)box(c,0,0,MONUMENT_SIZE.width-i*.65,MONUMENT_SIZE.depth-i*.65,.15,['#adbec0','#8e9f9d','#7c908e','#ccd1be'][i],i*.15);
  box(c,0,0,4.45,4.2,.23,INK,.6);
  for(const [r,z,h,col] of [[1.83,.83,.35,'#63777a'],[1.5,1.18,.38,'#485f64'],[1.25,1.56,3.15,'#50656a'],[1.44,4.71,.27,'#82918a'],[1.55,4.98,.23,'#43585c']]){
    for(let i=0;i<16;i++){let a=ring(r,z)[i],b=ring(r,z)[(i+1)%16];if(getView()*(b[1]-a[1])-(b[0]-a[0])<=0)continue;polygon(c,[a,b,[b[0],b[1],z+h],[a[0],a[1],z+h]],col,INK,.055);}
    polygon(c,ring(r,z+h),col,INK,.07);
  }
  box(c,0,0,.85,.65,2.5,'#405a59',5.28);box(c,.1,0,.63,.54,.48,'#718782',7.78);
  line(c,[[0,0,5.4],[0,0,7.55]],'#a1b0a1',.10);
  line(c,[[.45,-.1,7.3],[.75,-.1,6.7],[.4,-.1,6.65]],'#3c5054',.20);
}
export function drawPixelFountain(c,A){
  const {polygon,line,box}=A,r=FOUNTAIN.radius;
  polygon(c,ring(r,0),'#b7897f',INK,.1);polygon(c,ring(r,.48),'#eac0a4',INK,.12);
  polygon(c,ring(r-.3,.51),'#6eafbc',INK,.08);
  for(const rr of [1.8,2.8,3.5])line(c,[...ring(rr,.52),[rr,0,.52]],'#c1e3d1',.08);
  for(const [w,h,z,col] of [[2.5,.25,.52,'#e9bea4'],[1.8,.65,.77,'#b78379'],[.8,1.15,1.42,'#987e73'],[1.7,.23,2.57,'#d6a99a'],[1.25,.55,2.8,'#59877d']])box(c,0,0,w,w,h,col,z);
  box(c,0,0,.58,.58,1.55,'#486f70',3.35);box(c,0,0,.48,.48,.42,'#7ba599',4.9);
  for(let i=0;i<8;i++){const a=i*Math.PI/4;line(c,[[Math.cos(a)*.85,Math.sin(a)*.85,2.9],[Math.cos(a)*1.65,Math.sin(a)*1.65,2.35],[Math.cos(a)*2.6,Math.sin(a)*2.6,.7]],'#d9efdd',.10);}
}
