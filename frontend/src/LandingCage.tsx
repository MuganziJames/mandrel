import { useEffect, useRef } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

function buildCage() {
  const cage = new T.Group();
  const steel = new T.MeshStandardMaterial({color:0x465055, roughness:.43, metalness:.22});
  const orange = new T.MeshStandardMaterial({color:0xf65b17, roughness:.38, metalness:.09});
  const bar = new T.CylinderGeometry(.077,.077,8,24);
  const rib = new T.TorusGeometry(.077,.012,6,18);
  const ribs = new T.InstancedMesh(rib,steel,6*76);
  const matrix = new T.Matrix4().makeRotationY(Math.PI/2-.2);
  let index = 0;
  for (const z of [-.61,0,.61]) for (const y of [-.95,.95]) {
    const rod = new T.Mesh(bar,steel);
    rod.rotation.z = Math.PI/2;
    rod.position.set(0,y,z);
    cage.add(rod);
    for (let i=0;i<76;i++) ribs.setMatrixAt(index++,matrix.setPosition((i-37.5)*.105,y,z));
  }
  cage.add(ribs);

  const path = new T.CurvePath<T.Vector3>();
  const corners = [[1,1],[-1,1],[-1,-1],[1,-1]].map(([y,z])=>new T.Vector3(0,y*1.07,z*.73));
  const towards = (i:number, offset:number) => {
    const point = corners[i%4];
    return corners[(i+offset+4)%4].clone().sub(point).setLength(.17).add(point);
  };
  corners.forEach((point,i)=>{
    path.add(new T.QuadraticBezierCurve3(towards(i,-1),point,towards(i,1)));
    path.add(new T.LineCurve3(towards(i,1),towards(i+1,-1)));
  });
  const link = new T.TubeGeometry(path,160,.043,12,true);
  for (const x of [0,.72,1.44,2.16,2.55,2.94,3.33,3.72]) {
    for (const position of x ? [-x,x] : [0]) {
      const mesh = new T.Mesh(link,orange);
      mesh.position.x = position;
      cage.add(mesh);
    }
  }
  return {cage, dispose:()=>[bar,rib,ribs,link,steel,orange].forEach(item=>item.dispose())};
}

export default function LandingCage({onUnavailable}:{onUnavailable:(ok:boolean)=>void}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el = host.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({antialias:true,alpha:true});
    } catch {
      onUnavailable(false);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    el.appendChild(renderer.domElement);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-5,5,3,-3,.1,100);
    camera.position.set(-11,8,13);
    const {cage,dispose} = buildCage();
    const key = new T.DirectionalLight(0xfff6ed,3.2);
    key.position.set(-4,7,2);
    const rim = new T.DirectionalLight(0xe5f1ff,2);
    rim.position.set(4,2,-4);
    scene.add(cage,key,rim,new T.HemisphereLight(0xffffff,0xbec3ce,1.3));
    const controls = new OrbitControls(camera,renderer.domElement);
    controls.enableZoom = controls.enablePan = false;
    controls.rotateSpeed = .65;
    const bounds = new T.Box3().setFromObject(cage);
    const render = () => {
      const {clientWidth:w,clientHeight:h} = el;
      if (!w || !h) return;
      camera.updateMatrixWorld();
      const size = bounds.clone().applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
      const width = Math.max(size.x,size.y*w/h)*1.07;
      camera.right = width/2;
      camera.left = -camera.right;
      camera.top = width*h/(2*w);
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
    };
    controls.addEventListener('change',render);
    const resize = new ResizeObserver(()=>{
      renderer.setSize(el.clientWidth,el.clientHeight,false);
      render();
    });
    resize.observe(el);
    return ()=>{
      resize.disconnect();
      controls.dispose();
      dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  },[onUnavailable]);
  return <div className="absolute inset-0" ref={host} role="img" aria-label="Rotatable steel reinforcement cage with orange links"/>;
}
