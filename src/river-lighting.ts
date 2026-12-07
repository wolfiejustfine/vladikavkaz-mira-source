import * as THREE from 'three';

/** Stylized cool sky fill and moving glints; no screen-space or Google reflections. */
export function installRiverLighting(material:THREE.MeshStandardMaterial,night:{value:number},time:{value:number}) {
  material.onBeforeCompile=shader=>{
    shader.uniforms.cityNight=night;shader.uniforms.cityRiverTime=time;
    shader.vertexShader=`varying vec2 vCityRiverWorld;\n`+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vCityRiverWorld=(modelMatrix*vec4(transformed,1.0)).xz;`);
    shader.fragmentShader=`varying vec2 vCityRiverWorld;uniform float cityNight,cityRiverTime;\n`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      float riverWave=sin(dot(vCityRiverWorld,vec2(.6,.22))+cityRiverTime*.8)*.55+sin(dot(vCityRiverWorld,vec2(-.1,1.7))-cityRiverTime*1.15)*.45;
      float riverGlint=pow(max(0.0,riverWave),10.0);
      totalEmissiveRadiance+=cityNight*(vec3(.008,.016,.032)+vec3(.022,.036,.065)*riverGlint);`);
  };
  material.customProgramCacheKey=()=> 'district-river-sky-fill-v1';material.needsUpdate=true;
}
