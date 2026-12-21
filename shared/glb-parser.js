// Minimal GLB 2.0 static-mesh reader used by the local WebGL battlefield.
// Supports node transforms, triangle primitives, indexed/non-indexed meshes and vertex colors.
function toArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  throw new TypeError('parseGlb expects an ArrayBuffer or typed-array view.');
}

function identity() {
  return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
}
function multiply(a,b) {
  const out = new Array(16);
  for (let c=0;c<4;c++) for (let r=0;r<4;r++) {
    out[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
  }
  return out;
}
function trs(t=[0,0,0],q=[0,0,0,1],s=[1,1,1]) {
  const [x,y,z,w]=q, x2=x+x, y2=y+y, z2=z+z;
  const xx=x*x2, xy=x*y2, xz=x*z2, yy=y*y2, yz=y*z2, zz=z*z2;
  const wx=w*x2, wy=w*y2, wz=w*z2;
  return [
    (1-(yy+zz))*s[0], (xy+wz)*s[0], (xz-wy)*s[0], 0,
    (xy-wz)*s[1], (1-(xx+zz))*s[1], (yz+wx)*s[1], 0,
    (xz+wy)*s[2], (yz-wx)*s[2], (1-(xx+yy))*s[2], 0,
    t[0],t[1],t[2],1
  ];
}
function transformPoint(m,p) {
  const [x,y,z]=p;
  return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
}
function componentInfo(componentType) {
  switch (componentType) {
    case 5120: return {bytes:1,read:(view,offset)=>view.getInt8(offset),max:127};
    case 5121: return {bytes:1,read:(view,offset)=>view.getUint8(offset),max:255};
    case 5122: return {bytes:2,read:(view,offset)=>view.getInt16(offset,true),max:32767};
    case 5123: return {bytes:2,read:(view,offset)=>view.getUint16(offset,true),max:65535};
    case 5125: return {bytes:4,read:(view,offset)=>view.getUint32(offset,true),max:4294967295};
    case 5126: return {bytes:4,read:(view,offset)=>view.getFloat32(offset,true),max:1};
    default: throw new Error(`Unsupported glTF componentType: ${componentType}`);
  }
}
function typeSize(type) {
  const sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
  if (!sizes[type]) throw new Error(`Unsupported glTF accessor type: ${type}`);
  return sizes[type];
}

export function parseGlb(input) {
  const buffer=toArrayBuffer(input);
  if (buffer.byteLength<20) throw new Error('GLB file is too short.');
  const header=new DataView(buffer);
  if (header.getUint32(0,true)!==0x46546c67) throw new Error('Invalid GLB magic.');
  if (header.getUint32(4,true)!==2) throw new Error('Only GLB 2.0 is supported.');
  if (header.getUint32(8,true)!==buffer.byteLength) throw new Error('GLB declared length does not match the file size.');

  let offset=12, json=null, binaryView=null;
  while (offset+8<=buffer.byteLength) {
    const chunkLength=header.getUint32(offset,true);
    const chunkType=header.getUint32(offset+4,true);
    offset+=8;
    if (offset+chunkLength>buffer.byteLength) throw new Error('GLB chunk extends beyond the file.');
    if (chunkType===0x4e4f534a) {
      const jsonBytes=new Uint8Array(buffer,offset,chunkLength);
      json=JSON.parse(new TextDecoder().decode(jsonBytes).replace(/[\0 ]+$/g,''));
    } else if (chunkType===0x004e4942) {
      // Accessor offsets are relative to the start of the BIN chunk, not the GLB file header.
      binaryView=new DataView(buffer,offset,chunkLength);
    }
    offset+=chunkLength;
  }
  if (!json || !binaryView) throw new Error('GLB JSON or BIN chunk is missing.');
  if (!json.buffers?.length || json.buffers[0].byteLength>binaryView.byteLength) throw new Error('GLB binary buffer is incomplete.');

  const accessors=json.accessors||[], views=json.bufferViews||[];
  const readAccessor=(index)=>{
    const accessor=accessors[index];
    if (!accessor || accessor.bufferView===undefined) throw new Error(`GLB accessor ${index} has no bufferView.`);
    const bufferView=views[accessor.bufferView];
    if (!bufferView || (bufferView.buffer??0)!==0) throw new Error(`GLB accessor ${index} references an unsupported buffer.`);
    const info=componentInfo(accessor.componentType), count=typeSize(accessor.type);
    const offset=(bufferView.byteOffset||0)+(accessor.byteOffset||0);
    const stride=bufferView.byteStride||count*info.bytes;
    const normalized=!!accessor.normalized;
    const values=[];
    for (let i=0;i<accessor.count;i++) {
      const row=[];
      for (let j=0;j<count;j++) {
        const byteOffset=offset+i*stride+j*info.bytes;
        if (byteOffset+info.bytes>binaryView.byteLength) throw new Error(`GLB accessor ${index} reads past the BIN chunk.`);
        let value=info.read(binaryView,byteOffset);
        if (normalized && info.bytes<4) value=accessor.componentType===5120||accessor.componentType===5122?Math.max(-1,value/info.max):value/info.max;
        row.push(value);
      }
      values.push(row);
    }
    return values;
  };

  const nodes=json.nodes||[], parents=new Map();
  nodes.forEach((node,index)=>(node.children||[]).forEach(child=>parents.set(child,index)));
  const local=(node)=>node.matrix?node.matrix:trs(node.translation||[0,0,0],node.rotation||[0,0,0,1],node.scale||[1,1,1]);
  const worldOf=(index)=>{
    const chain=[];let current=index;
    while(current!==undefined){chain.unshift(current);current=parents.get(current);}
    return chain.reduce((matrix,nodeIndex)=>multiply(matrix,local(nodes[nodeIndex])),identity());
  };

  const meshes=[];
  nodes.forEach((node,index)=>{
    if (node.mesh===undefined) return;
    const mesh=json.meshes?.[node.mesh];
    if (!mesh) throw new Error(`GLB node ${index} references a missing mesh.`);
    const world=worldOf(index);
    for (const primitive of mesh.primitives||[]) {
      if ((primitive.mode??4)!==4) continue;
      if (primitive.attributes?.POSITION===undefined) continue;
      const positions=readAccessor(primitive.attributes.POSITION);
      const colors=primitive.attributes.COLOR_0!==undefined?readAccessor(primitive.attributes.COLOR_0):positions.map(()=>[0.65,0.65,0.65,1]);
      const indices=primitive.indices!==undefined?readAccessor(primitive.indices).flat().map(Number):positions.map((_,i)=>i);
      const vertices=[];
      for (let i=0;i+2<indices.length;i+=3) {
        const tri=[indices[i],indices[i+1],indices[i+2]];
        const points=tri.map(vertexIndex=>transformPoint(world,positions[vertexIndex]));
        const a=points[1].map((value,k)=>value-points[0][k]), b=points[2].map((value,k)=>value-points[0][k]);
        let normal=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
        const length=Math.hypot(...normal)||1;normal=normal.map(value=>value/length);
        for (let k=0;k<3;k++) {
          const color=colors[tri[k]]||[0.65,0.65,0.65,1];
          vertices.push({p:points[k],c:[color[0],color[1],color[2]].map(value=>Math.max(0,Math.min(1,value))),n:normal});
        }
      }
      if (vertices.length) meshes.push(vertices);
    }
  });
  if (!meshes.length) throw new Error('GLB contains no triangle meshes.');
  return meshes;
}
