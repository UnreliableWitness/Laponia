import * as T from "three";
import {
  reflection,
  mirrorEnabled,
  mirrorMatrix,
  waterLevel,
  overcast,
} from "./atmosphere.js";
export const breeze = { value: 0 },
  gust = { value: 0.65 };
const impacts = {
  value: Array.from({ length: 4 }, () => new T.Vector3(0, 0, -100)),
};
let cursor = 0;
export function touchWater(p) {
  impacts.value[cursor++ % 4].set(p.x, p.z, breeze.value);
}

// A periodic slope field avoids visible seams. Each spatial band is advected
// independently in the shader. Mip filtering suppresses glints in the distance.
function spectrum() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  const modes = Array.from({ length: 27 }, (_, i) => {
    const a = Math.sin(i * 17.3) * 0.95;
    const k = 3 + Math.pow(i / 26, 2) * 58;
    return [Math.round(k * Math.sin(a)), Math.round(k * Math.cos(a)), i * 1.83];
  });
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let u = 0,
        v = 0,
        h = 0;
      for (const [a, b, phase] of modes) {
        const t = ((a * x + b * y) * Math.PI * 2) / size + phase;
        const f = Math.cos(t) / (Math.abs(a) + Math.abs(b));
        u += a * f;
        v += b * f;
        h += Math.sin(t);
      }
      const i = (y * size + x) * 4;
      pixels[i] = T.MathUtils.clamp(128 + u * 19, 0, 255);
      pixels[i + 1] = T.MathUtils.clamp(128 + v * 15, 0, 255);
      pixels[i + 2] = T.MathUtils.clamp(128 + h * 12, 0, 255);
      pixels[i + 3] = 255;
    }
  const map = new T.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return { value: map };
}
const slopes = spectrum();

export function lake(object, frozen, valley) {
  const { geometry, material } = object;
  if (valley) {
    const p = geometry.attributes.position;
    geometry.setAttribute(
      "depthBelow",
      new T.BufferAttribute(
        Float32Array.from(
          { length: p.count },
          (_, i) => -valley(p.getX(i), p.getZ(i)),
        ),
        1,
      ),
    );
  }
  material.color.set(0xffffff);
  material.roughness = frozen ? 0.48 : 0.17;
  material.customProgramCacheKey = () => "lake-" + !!valley + "-" + frozen;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      breeze,
      reflection,
      mirrorEnabled,
      mirrorMatrix,
      waterLevel,
      slopes,
      impacts,
      overcast,
      gust,
    });
    shader.vertexShader =
      `
     varying vec2 lakeXZ;
     varying float lakeDepth;
     ${valley ? "attribute float depthBelow;" : ""}
   ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
     #include <begin_vertex>
     lakeXZ=position.xz;
     lakeDepth=${valley ? "depthBelow" : ".19"};
   `,
      );
    shader.fragmentShader =
      swash +
      `
     uniform sampler2D reflection, slopes;
     uniform float breeze,waterLevel,overcast,gust;
     uniform vec3 impacts[4];
     uniform bool mirrorEnabled;
     uniform mat4 mirrorMatrix;
     varying vec2 lakeXZ;
     varying float lakeDepth;
   ` +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
    #include <map_fragment>
    float depthLake=max(lakeDepth,.0001);
    #ifdef USE_MAP
      if(diffuseColor.a<.02) discard;
      float nearBank=textureLod(map,vMapUv,3.).a;
      float offshore=textureLod(map,vMapUv,5.5).a;
      depthLake=.002+.046*smoothstep(.48,1.,nearBank)+.17*smoothstep(.54,1.,offshore);
    #endif
    ${valley ? "" : "depthLake=max(depthLake,.024);"}
    vec2 p=lakeXZ;
    float t=${frozen ? "0." : "breeze"};
    vec3 longWave=texture2D(slopes,p*.68+vec2(.012,-.022)*t).rgb-.5;
    vec3 midWave=texture2D(slopes,mat2(.8,.6,-.6,.8)*p*2.7+vec2(-.024,.045)*t+longWave.xy*.032).rgb-.5;
    vec3 fineWave=texture2D(slopes,p.yx*9.1+vec2(.06,-.07)*t).rgb-.5;
    vec2 tilt=(longWave.xy*.21+midWave.xy*.17+fineWave.yx*.115)*gust;
    for(int i=0;i<4;i++){
      float age=t-impacts[i].z;
      if(age>=0.&&age<3.){
        vec2 delta=p-impacts[i].xy;
        float d=length(delta);
        float front=d-.119*age;
        tilt+=delta/max(d,.0001)*sin(390.*front)*exp(-abs(front)*42.-age*1.15)*.29;
      }
    }
    vec3 lakeNormal=normalize(vec3(tilt.x,1.,tilt.y));
    vec3 eyeLake=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
    float cosine=clamp(dot(mat3(viewMatrix)*lakeNormal,eyeLake),0.,1.);
    float fresnel=.021+.979*pow(1.-cosine,5.);
    // Refract the view onto a synthetic gravel bed. No measured bathymetry.
    vec3 rayLake=refract(-eyeLake*mat3(viewMatrix),lakeNormal,.7519);
    vec2 floorUV=p+rayLake.xz*depthLake/max(.26,-rayLake.y);
    vec3 gravel=texture2D(slopes,floorUV*2.3).rgb;
    float caustic=pow(1.-abs(sin((gravel.b+midWave.z*.35)*7.)),6.);
    vec3 bed=mix(vec3(.135,.102,.056),vec3(.48,.43,.28),gravel.r);
    bed*=.83+.41*gravel.g+.36*caustic*(1.-overcast);
    vec3 transmission=exp(-vec3(34.,14.,11.)*depthLake/max(.34,cosine));
    vec3 body=mix(vec3(.012,.112,.127),vec3(.04,.31,.285),exp(-depthLake*12.));
    float glitter=smoothstep(.25,.42,midWave.z+fineWave.z*.5);
    vec3 waterTint=mix(body,bed,transmission);
    waterTint+=vec3(.48,.55,.49)*(1.-smoothstep(.0,.009,depthLake))*(.32+glitter);
    diffuseColor.rgb=${frozen ? "mix(vec3(.49,.72,.81),waterTint,.18)" : "waterTint"};
   `,
      );
    if (frozen) return;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <normal_fragment_maps>",
        `
     #include <normal_fragment_maps>
     normal=normalize(mat3(viewMatrix)*lakeNormal);
   `,
      )
      .replace(
        "#include <opaque_fragment>",
        `
     vec3 skyLake=mix(vec3(.37,.58,.72),vec3(.81,.87,.87),1.-cosine);
     float reflectivity=.065+${valley ? ".9" : ".29"}*fresnel;
     ${
       valley
         ? `
       if(mirrorEnabled){
         vec4 q=mirrorMatrix*vec4(p.x,waterLevel,p.y,1.);
         vec2 uvLake=.5+.5*q.xy/q.w;
         vec3 distortion=mat3(viewMatrix)*vec3(tilt.x,0.,tilt.y);
         uvLake+=distortion.xy*vec2(.092,.24)*smoothstep(.001,.036,depthLake);
         skyLake=texture2D(reflection,clamp(uvLake,.001,.999)).rgb;
         reflectivity=.165+.83*fresnel;
       }`
         : ""
     }
     outgoingLight=mix(outgoingLight,skyLake,reflectivity);
     // Keep the crest broken and let the previous wave fade on retreat.
     float wash=shoreWave(p,t);
     float crestDepth=.003+(.002+.013*gust)*(1.-wash);
     float broken=midWave.z+fineWave.y*.65;
     float crest=abs(depthLake-crestDepth-.006*broken);
     float band=max(.002,fwidth(depthLake)*.78);
     float lace=(1.-smoothstep(.0,band*1.65,crest))*smoothstep(-.19,.1,broken);
     float trailFoam=(1.-smoothstep(.0,.018,depthLake))*smoothstep(.07,.24,broken);
     float foam=clamp(.79*lace+.42*trailFoam,0.,.86)*smoothstep(.04,.8,gust);
     outgoingLight=mix(outgoingLight,vec3(.82,.93,.91),foam*(1.-.36*overcast));
     #include <opaque_fragment>
   `,
      );
  };
}

// The same phase drives the wash on the water and dampening on the bank.
const swash = `
  float shoreWave(vec2 xz,float time){
    float phase=dot(xz,vec2(6.7,3.8))+1.2*sin(xz.y*13.+xz.x*7.);
    return .5+.31*sin(time*2.15+phase)+.19*sin(3.47*time-phase*.59);
  }
`;
export function wetShore(land, level, isLake) {
  const p = land.geometry.attributes.position;
  const influence = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      h = p.getY(i) - level;
    if (h < -0.02 || h > 0.045) continue;
    if (
      !isLake ||
      isLake(x, z) ||
      isLake(x - 0.048, z) ||
      isLake(x + 0.048, z) ||
      isLake(x, z - 0.048) ||
      isLake(x, z + 0.048)
    )
      influence[i] = 1;
  }
  land.geometry.setAttribute("shoreMask", new T.BufferAttribute(influence, 1));
  land.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      breeze,
      gust,
      shoreDatum: { value: level },
    });
    shader.vertexShader =
      "varying vec3 bankPos; varying float shoreWeight; attribute float shoreMask;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
    #include <begin_vertex>
    bankPos=position; shoreWeight=shoreMask;
   `,
      );
    shader.fragmentShader =
      "varying vec3 bankPos; varying float shoreWeight; uniform float breeze,gust,shoreDatum;\n" +
      swash +
      shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `
    #include <roughnessmap_fragment>
    float runup=.004+.012*gust*shoreWave(bankPos.xz,breeze);
    float damp=shoreWeight*(1.-smoothstep(runup,runup+.013,bankPos.y-shoreDatum));
    diffuseColor.rgb*=1.-.39*damp;
    roughnessFactor=mix(roughnessFactor,.24,damp);
   `,
      );
  };
}
