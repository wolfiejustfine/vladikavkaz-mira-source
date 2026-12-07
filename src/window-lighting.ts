import * as THREE from 'three';
/** Adds emission only to facade panes, never to the surrounding wall texture. */
export function installWindowLighting(material:THREE.MeshStandardMaterial,kind:'facade'|'glass'|'lantern',night:{value:number}){
  material.onBeforeCompile=shader=>{
    shader.uniforms.cityNight=night;
    shader.vertexShader=`varying vec3 vCityWorld;varying vec2 vCityUv;\n`+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vec4 cityPosition=vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        cityPosition=instanceMatrix*cityPosition;
      #endif
      vCityWorld=(modelMatrix*cityPosition).xyz;vCityUv=uv;`);
    shader.fragmentShader=`varying vec3 vCityWorld;varying vec2 vCityUv;uniform float cityNight;
      float cityHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      `+shader.fragmentShader;
    const mask=kind==='facade'?`
      vec2 tile=fract(vCityUv);float px=tile.x*256.0,py=(1.0-tile.y)*128.0;
      float pane=((step(39.0,px)-step(85.0,px))+(step(167.0,px)-step(213.0,px)))*(step(32.0,py)-step(97.0,py));
      pane*=1.0-(step(60.0,px)-step(64.0,px))-(step(188.0,px)-step(192.0,px));pane*=1.0-(step(64.0,py)-step(68.0,py));
      float room=cityHash(floor(vCityUv*vec2(2.0,1.0))+floor(vCityWorld.xz/50.0));
      pane*=step(.54,room);
      vec3 roomColor=mix(vec3(1.0,.28,.045),vec3(1.0,.58,.18),fract(room*7.0));
      totalEmissiveRadiance+=roomColor*pane*cityNight*(1.2+room*.9);`
      :kind==='glass'?`
      float room=cityHash(vec2(floor((vCityWorld.x+vCityWorld.z)/7.0),floor(vCityWorld.y/3.2)));float pane=step(.55,room);
      vec3 roomColor=mix(vec3(1.0,.28,.045),vec3(1.0,.58,.18),fract(room*7.0));
      totalEmissiveRadiance+=roomColor*pane*cityNight*(1.3+room*.8);`
      :`totalEmissiveRadiance=vec3(1.0,.65,.28)*(.025+cityNight*3.0);`;
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\n${mask}`);
  };
  material.customProgramCacheKey=()=>`city-window-v2-district-${kind}`;material.needsUpdate=true;
}
