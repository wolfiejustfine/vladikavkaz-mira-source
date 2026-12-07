import * as THREE from 'three';
import {rasterizeStreetPools} from './street-lighting';
import type {PoolLamp} from './street-lighting';
import {visualConfig} from './visual-model';

/** Shared scalar lightmap affects existing land surfaces, never water or empty air. */
export function createGroundLighting(lamps:PoolLamp[],bounds:number[],night:{value:number}) {
  const raster=rasterizeStreetPools(lamps,bounds,visualConfig.budgets.lightmapSize,visualConfig.streetLighting.poolRadius);
  const texture=new THREE.DataTexture(raster.pixels,raster.size,raster.size,THREE.RedFormat,THREE.UnsignedByteType);
  texture.name='district-street-lightmap';texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;
  const transform={value:new THREE.Vector4(...raster.transform)};
  return {texture,install(material:THREE.MeshStandardMaterial) {
    material.onBeforeCompile=shader=>{
      shader.uniforms.cityStreetMap={value:texture};shader.uniforms.cityStreetTransform=transform;shader.uniforms.cityNight=night;
      shader.vertexShader=`varying vec2 vCityStreetUv;uniform vec4 cityStreetTransform;\n`+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        vec3 cityGroundWorld=(modelMatrix*vec4(transformed,1.0)).xyz;
        vCityStreetUv=(cityGroundWorld.xz-cityStreetTransform.xy)/cityStreetTransform.zw;`);
      shader.fragmentShader=`varying vec2 vCityStreetUv;uniform sampler2D cityStreetMap;uniform float cityNight;\n`+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        if(cityNight>.001)totalEmissiveRadiance+=vec3(1.0,.623,.283)*texture2D(cityStreetMap,vCityStreetUv).r*cityNight*.43;`);
    };
    material.customProgramCacheKey=()=> 'district-ground-lightmap-v1';material.needsUpdate=true;
  }};
}
