// World coordinates are in units of five metres.
const noiseLayers = [
  {name:'Mountains & valleys', amplitude:710, frequency:1},
  {name:'Ridges', amplitude:275, frequency:2.1},
  {name:'Hills', amplitude:105, frequency:4.3},
  {name:'Surface variation', amplitude:38, frequency:8.7},
  {name:'Fine detail', amplitude:13, frequency:17},
  {name:'Micro detail', amplitude:4, frequency:34}
]
function defaultLayers(){
  return noiseLayers.map(()=>({strength:100,size:100}))
}

function terrain(seed, layers=defaultLayers()) {
  const gain=noiseLayers.map((layer,i)=>layer.amplitude*(layers[i].strength/100))
  const freq=noiseLayers.map((layer,i)=>layer.frequency/(layers[i].size/100))
  // Anchor changes of feature size at the map origin.
  const shift=noiseLayers.map((layer,i)=>layer.frequency-freq[i])
  const sx=shift.map(delta=>delta*13.43)
  const sy=shift.map(delta=>delta*31.79)
  let hash = 2166136261
  for (const c of seed) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  const table = new Uint8Array(256)
  for (let i=0;i<256;i++) {
    hash = Math.imul(1664525,hash) + 1013904223 | 0
    table[i] = hash >>> 24
  }
  const gx = Array.from(table, a=>Math.cos(a*Math.PI/128))
  const gy = Array.from(table, a=>Math.sin(a*Math.PI/128))
  function dot(i,j,x,y) {
    const k = (table[i&255]+j)&255
    return gx[k]*x + gy[k]*y
  }
  function noise(x,y) {
    const i=Math.floor(x),j=Math.floor(y)
    x-=i
    y-=j
    const u=x*x*x*(10+x*(6*x-15)), v=y*y*y*(10+y*(6*y-15))
    return (1-v)*((1-u)*dot(i,j,x,y)+u*dot(i+1,j,x-1,y))+
      v*((1-u)*dot(i,j+1,x,y-1)+u*dot(i+1,j+1,x-1,y-1))
  }
  return (x,y)=>{
    x=x/420+13.43
    y=y/420+31.79
    const a=x+0.17*noise(2*x,2*y), b=y+0.17*noise(2*y,2*x)
    let height=485
    for(let i=0;i<noiseLayers.length;i++){
      if(!gain[i])continue
      const u=freq[i]*a+sx[i],v=freq[i]*b+sy[i]
      // Keep the original orientation of each octave.
      const value=i===1?noise(v,-u):i===3?noise(v,u):i===4?noise(u,-v):noise(u,v)
      height+=gain[i]*value
    }
    return Math.max(0,height)
  }
}

// Marching squares. Interpolate each crossing and resolve saddle cells
// using the bilinear interpolant's asymptotic decider.
function contours(values,cols,step,interval,water,segment,showDepth=false) {
  const edges=[]
  for(let i=0;i<values.length-cols;i++){
    if((i+1)%cols===0) continue
    const a=values[i],b=values[i+1],c=values[i+cols+1],d=values[i+cols]
    const low=Math.min(a,b,c,d), high=Math.max(a,b,c,d)
    if(!showDepth && high<=water) continue
    const x=i%cols*step,y=Math.floor(i/cols)*step
    let h=low<=water ? water : (Math.floor(low/interval)+1)*interval
    // Submerged contours count down from the current water surface.
    if(showDepth && low<water) h=water-Math.floor((water-low)/interval)*interval
    for(;h<high;h=h<water?h+interval:(Math.floor(h/interval)+1)*interval){
      edges.length=0
      if((a>h)!==(b>h)) edges.push(x+step*(h-a)/(b-a),y)
      if((b>h)!==(c>h)) edges.push(x+step,y+step*(h-b)/(c-b))
      if((d>h)!==(c>h)) edges.push(x+step*(h-d)/(c-d),y+step)
      if((a>h)!==(d>h)) edges.push(x,y+step*(h-a)/(d-a))
      if(edges.length===8 && (a-h)*(c-h)<(b-h)*(d-h)){
        segment(h,edges[0],edges[1],edges[6],edges[7])
        segment(h,edges[2],edges[3],edges[4],edges[5])
      }else{
        for(let k=0;k<edges.length;k+=4) segment(h,...edges.slice(k,k+4))
      }
    }
  }
}
