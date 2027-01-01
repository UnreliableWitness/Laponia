import * as T from "three";

export const waterLevel = { value: 0 };
export const reflection = { value: null };
export const mirrorEnabled = { value: false };
export const mirrorMatrix = { value: new T.Matrix4() };
export const overcast = { value: 0.17 };

export function skyDome() {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { overcast },
    vertexShader: `
    varying vec3 ray;
    void main(){
      ray=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position.z=gl_Position.w;
    }`,
    fragmentShader: `
    varying vec3 ray;
    uniform float overcast;
    float hash(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise2(vec2 uv){
      vec2 i=floor(uv),f=fract(uv);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                 mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
    }
    float fbm(vec2 p){
      float a=.5,s=0.;
      for(int i=0;i<6;i++){
        s+=a*noise2(p);
        p=mat2(1.7,-1.18,1.18,1.7)*p+5.73;
        a*=.5;
      }
      return s;
    }
    void main(){
      vec3 v=normalize(ray);
      float y=max(v.y,0.);
      float glow=max(dot(v,normalize(vec3(-.84,.23,-.52))),0.);
      vec3 sky=mix(vec3(1.,.79,.58),vec3(.15,.38,.61),smoothstep(0.,.62,y));
      sky=mix(sky,vec3(.52,.61,.68),overcast*.8);
      vec2 plane=v.xz/(y+.04);
      float cloud=fbm(plane*vec2(.76,1.35));
      float coverage=smoothstep(.48-.29*overcast,.69-.23*overcast,cloud);
      sky=mix(sky,mix(vec3(1.,.91,.79),vec3(.39,.46,.54),smoothstep(.48,.86,cloud)),coverage);
      sky+=vec3(1.,.69,.32)*(pow(glow,12.)*.58+pow(glow,370.)*2.)*(1.-overcast);
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(1, 48, 24), material);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

// Project the reflected camera's view onto the flat lake, keeping the elevations
// overlay separate because the mapped rivers span multiple heights.
export function lakePass(hdr = true) {
  const mirror = new T.PerspectiveCamera();
  const target = new T.WebGLRenderTarget(1024, 640, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
  });
  const clip = [new T.Plane(new T.Vector3(0, 1, 0), -0.001)];
  const flipY = new T.Matrix4().makeScale(1, -1, 1);
  const flipX = new T.Matrix4().makeScale(-1, 1, 1);
  const transform = new T.Matrix4();
  reflection.value = target.texture;
  return (renderer, scene, camera, water) => {
    mirrorEnabled.value = !!water;
    if (!water) return;
    const level = water.position?.y ?? 0;
    waterLevel.value = level;
    flipY.setPosition(0, 2 * level, 0);
    clip[0].constant = -level - 0.0002;
    camera.updateMatrixWorld();
    mirror.copy(camera, false);
    transform.copy(flipY).multiply(camera.matrixWorld).multiply(flipX);
    transform.decompose(mirror.position, mirror.quaternion, mirror.scale);
    mirror.updateMatrixWorld();
    mirrorMatrix.value.multiplyMatrices(
      mirror.projectionMatrix,
      mirror.matrixWorldInverse,
    );
    const previous = renderer.getRenderTarget(),
      planes = renderer.clippingPlanes,
      shadows = renderer.shadowMap.autoUpdate;
    water.visible = false;
    renderer.clippingPlanes = clip;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    try {
      renderer.render(scene, mirror);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.clippingPlanes = planes;
      renderer.shadowMap.autoUpdate = shadows;
      water.visible = true;
    }
  };
}
