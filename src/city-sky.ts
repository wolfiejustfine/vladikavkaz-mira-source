import * as THREE from 'three';
export class CitySky {
  readonly uniforms={zenith:{value:new THREE.Color()},middle:{value:new THREE.Color()},horizon:{value:new THREE.Color()},cloudLight:{value:new THREE.Color()},cloudShade:{value:new THREE.Color()},sunColor:{value:new THREE.Color()},sunDirection:{value:new THREE.Vector3()},night:{value:0},time:{value:0},detail:{value:4}};
  readonly mesh:THREE.Mesh;
  constructor(scene:THREE.Scene){
    const material=new THREE.ShaderMaterial({name:'procedural-city-sky',side:THREE.BackSide,depthWrite:false,uniforms:this.uniforms,
      vertexShader:`varying vec3 skyRay;void main(){skyRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`
        varying vec3 skyRay;uniform vec3 zenith,middle,horizon,cloudLight,cloudShade,sunColor,sunDirection;uniform float night,time,detail;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
        float fbm(vec2 p){float a=.54,n=0.0;for(int i=0;i<5;i++){if(float(i)>=detail)break;n+=a*noise(p);p=mat2(.8,-.6,.6,.8)*p*2.04+vec2(3.7,9.2);a*=.5;}return n;}
        void main(){
          vec3 d=normalize(skyRay);float h=max(d.y,0.0);vec3 color=mix(horizon,middle,smoothstep(0.0,.3,h));color=mix(color,zenith,smoothstep(.18,.9,h));
          vec2 cloudUv=d.xz/(max(d.y,.025)+.32)*1.15+vec2(time*.0035,time*.0009);cloudUv.x+=sin(cloudUv.y*1.5+time*.001)*.25;
          float n=fbm(cloudUv*2.4),cover=smoothstep(.46,.55,n)*smoothstep(.015,.12,d.y);
          vec3 cloud=mix(cloudShade,cloudLight,smoothstep(.43,.64,n));float glow=pow(max(0.0,dot(d,normalize(sunDirection))),18.0);
          cloud+=sunColor*glow*.18*(1.0-night);color=mix(color,cloud,cover*.94);
          float disk=smoothstep(.99965,.99986,dot(d,normalize(sunDirection)));float halo=pow(max(0.0,dot(d,normalize(sunDirection))),90.0);
          color+=sunColor*(disk*3.0+halo*.18)*(1.0-cover*.8);
          vec2 starUv=vec2(atan(d.z,d.x)/6.283185+.5,asin(clamp(d.y,-1.0,1.0))/3.14159+.5)*vec2(420,210);
          float stars=step(.995,hash(floor(starUv)))*(1.0-smoothstep(.025,.10,length(fract(starUv)-.5)))*smoothstep(.04,.25,d.y);
          color+=vec3(.8,.88,1.0)*stars*night*night*1.4*(1.0-cover);
          gl_FragColor=vec4(max(color,vec3(0.0)),1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    this.mesh=new THREE.Mesh(new THREE.SphereGeometry(900,32,16),material);this.mesh.name='city-sky';this.mesh.frustumCulled=false;this.mesh.renderOrder=-1000;scene.add(this.mesh);
  }
  update(camera:THREE.Camera,elapsed:number,quality:string){this.mesh.position.copy(camera.position);this.uniforms.time.value=elapsed;this.uniforms.detail.value=quality==='low'?3:5;}
}
