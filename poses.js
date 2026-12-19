import * as T from 'three';
import { OrbitControls } from './assets/three/OrbitControls.js';
export async function createViewer(canvas, select) {
  const poses = {"1": "Large Diameter", "2": "Small Diameter", "3": "Medium Wrap", "4": "Adducted Thumb", "5": "Light Tool", "6": "Prismatic 4 Finger", "7": "Prismatic 3 Finger", "8": "Prismatic 2 Finger", "9": "Palmar Pinch", "10": "Power Disk", "11": "Power Sphere", "12": "Precision Disk", "13": "Precision Sphere", "14": "Tripod", "15": "Fixed Hook", "16": "Lateral", "17": "Index Finger Extension", "18": "Extensior Type", "20": "Writing Tripod", "22": "Parallel Extension", "23": "Adduction Grip", "24": "Tip Pinch", "25": "Lateral Tripod", "26": "Sphere 4 Finger", "27": "Quadpod", "28": "Sphere 3 Finger", "29": "Stick", "30": "Palmar", "31": "Ring", "32": "Ventral", "33": "Inferior Pincer"};
  const response = await fetch('assets/hand/surfaces.bin');
  if (!response.ok) throw Error('Pose gallery unavailable');
  const packed = await response.arrayBuffer();
  const indexCount = 179574, vertexCount = 30107;
  const scene = new T.Scene();
  const cam = new T.OrthographicCamera(-1,1,1,-1,0.001,4);
  cam.up.set(0,0,1);
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));
  const controls = new OrbitControls(cam,canvas);
  controls.enablePan = false;
  controls.minZoom = .7;
  controls.maxZoom = 2.5;
  // Studio highlights in view space stay fixed as the hand rotates.
  const material = new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying vec3 n;
      void main(){
        n = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 n;
      void main(){
        vec3 N = normalize(n) * (gl_FrontFacing ? 1. : -1.);
        vec3 r = reflect(vec3(0.,0.,-1.),N);
        float softbox = smoothstep(.12,.84,r.y);
        float edge = pow(1.-max(N.z,0.),3.);
        float strip = pow(max(0.,dot(r,normalize(vec3(-.9,.15,.34)))),12.);
        float shade = .69 + .16*N.y - .05*N.x + .16*softbox + .23*strip + .21*edge;
        shade -= .09*exp(-90.*pow(abs(r.y+.46),2.));
        gl_FragColor = vec4(shade*vec3(1.025,1.,.96),1.);
      }`
  });
  const geometry = new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(new Uint16Array(packed,0,indexCount),1));
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(vertexCount*3),3));
  scene.add(new T.Mesh(geometry,material));
  const ids = Object.keys(poses);
  for (const id of ids) select.add(new Option(id+' · '+poses[id],id));
  const draw = () => renderer.render(scene,cam);
  controls.addEventListener('change',draw);
  let span;
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h || !span) return;
    const unit=span*.58/Math.min(w,h);
    Object.assign(cam,{left:-w*unit,right:w*unit,top:h*unit,bottom:-h*unit});
    cam.updateProjectionMatrix();
    renderer.setSize(w,h,false);
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  return id => {
    const start = indexCount + ids.indexOf(String(id))*vertexCount*3;
    const xyz = new Int16Array(packed, start*2, vertexCount*3);
    const pos = geometry.attributes.position;
    for (let i=0;i<xyz.length;i++) pos.array[i] = xyz[i]/32767;
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    span = 1;
    cam.zoom = 1;
    controls.target.set(0,0,0);
    cam.position.set(.664,-.688,.292).add(controls.target);
    controls.update();
    resize();
  };
}
