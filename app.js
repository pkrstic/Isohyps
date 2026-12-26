const $=id=>document.getElementById(id)
const canvas=$('map'), ctx=canvas.getContext('2d')
const presets={
  atlas:{low:'#dce7ca', high:'#fff7de', lake:'#adcfd6', line:'#344f31', deep:'#35719a', depthLine:'#174e69'},
  ink:{low:'#eeeeea', high:'#fffefa', lake:'#ced3d5', line:'#171918', deep:'#79838a', depthLine:'#374751'},
  night:{low:'#112934', high:'#254148', lake:'#0b1c2a', line:'#cae7da', deep:'#020611', depthLine:'#5795b1'}
}
const palettes=structuredClone(presets)
let layers=defaultLayers()
let style='atlas',seed,zoom=1,cx=0,cy=0,frame
const controls=['scale','interval','water']
let cache, playback=0, travelX=0, travelY=0
let ahead, worker, workerURL
let canPreRender=typeof Worker!=='undefined' && typeof OffscreenCanvas!=='undefined'
function discardAhead(){
  worker?.terminate()
  worker=null
  ahead?.surface.close()
  ahead=null
}
function requestDraw(){
  discardAhead()
  cache?.surface.close?.()
  cache=null
  if(!frame) frame=requestAnimationFrame(draw)
}
function reset(){
  stop()
  travelX=travelY=0
  zoom=1
  cx=cy=0
  requestDraw()
}
function apply(value){
  seed=value
  $('seed').value=value
  reset()
}
function randomize(){
  apply(String(crypto.getRandomValues(new Uint32Array(1))[0]))
}
function world(x,y){
  const dx=travelX,dy=travelY
  return [cx+(x-innerWidth/2-dx)/zoom,cy+(y-innerHeight/2-dy)/zoom]
}
function draw(){
  frame=0
  const dpr=Math.min(2,devicePixelRatio)
  const w=innerWidth,h=innerHeight
  if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)){
    canvas.width=w*dpr
    canvas.height=h*dpr
    canvas.style.width=w+'px'
    canvas.style.height=h+'px'
  }
  const dx=travelX,dy=travelY
  if(!covers(cache,dx,dy)){
    cache?.surface.close?.()
    if(covers(ahead,dx,dy)){
      cache=ahead
      ahead=null
    }else{
      discardAhead()
      cache=strip(dx,dy,w,h,dpr)
      cache.surface=paint(cache)
    }
    $('bar').style.width=cache.unit*zoom+'px'
    $('distance').textContent=cache.unit===200?'1 km':cache.unit*5+' m'
  }
  ctx.drawImage(cache.surface,(dx-cache.x)*dpr,(dy-cache.y)*dpr)
  if(playback && canPreRender && !ahead && !worker)preRender(w,h,dpr)
}
function covers(strip,x,y){
  return strip && x<=strip.x && y<=strip.y && x>=strip.minX && y>=strip.minY
}

// Overlap consecutive strips and keep all samples on the same 3px grid.
function strip(dx,dy,w,h,dpr){
  const angle=+$('direction').value*Math.PI/180
  const vx=Math.cos(angle),vy=Math.sin(angle)
  const ex=dx+600*vx,ey=dy+600*vy
  const x=3*Math.ceil(Math.max(dx,ex)/3)+3,y=3*Math.ceil(Math.max(dy,ey)/3)+3
  const minX=3*Math.floor(Math.min(dx,ex)/3)-3,minY=3*Math.floor(Math.min(dy,ey)/3)-3
  return {
    x,y,minX,minY,angle,nextX:dx+480*vx,nextY:dy+480*vy,
    w:w+x-minX,h:h+y-minY,dpr,left:cx-(w/2+x)/zoom,top:cy-(h/2+y)/zoom,
    zoom,seed,layers,unit:zoom<0.8?200:zoom<1.6?100:zoom<3.2?50:20,
    scale:100/+$('scale').value,interval:+$('interval').value,water:+$('water').value,
    palette:palettes[style],showLabels:$('labels').checked,
    showGrid:$('grid').checked
  }
}
function workerMain(){
  self.onmessage=({data})=>{
    const bitmap=paint(data).transferToImageBitmap()
    self.postMessage(bitmap,[bitmap])
  }
}
function preRender(w,h,dpr){
  const same=cache.angle===+$('direction').value*Math.PI/180
  const next=strip(same?cache.nextX:travelX,same?cache.nextY:travelY,w,h,dpr)
  function fallback(){
    discardAhead()
    canPreRender=false
  }
  try{
    // A Blob keeps the shared renderer usable when index.html is opened via file://.
    if(!workerURL){
      const source=['const noiseLayers='+JSON.stringify(noiseLayers)+';',terrain,contours,paint,
        '('+workerMain+')()'].join('\n')
      workerURL=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
    }
    const job=worker=new Worker(workerURL)
    job.onmessage=({data})=>{
      if(job!==worker){data.close();return}
      ahead={...next,surface:data}
      job.terminate()
      worker=null
    }
    job.onerror=()=>{if(job===worker)fallback()}
    job.postMessage(next)
  }catch{fallback()}
}

// This function runs both on the main thread and inside the worker.
function paint({w,h,dpr,left,top,zoom,seed,layers,scale,interval,water,palette,showLabels,showGrid,unit}){
  function surface(width,height){
    if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(width,height)
    const element=document.createElement('canvas')
    element.width=width
    element.height=height
    return element
  }
  const result=surface(Math.ceil(w*dpr),Math.ceil(h*dpr))
  const ctx=result.getContext('2d')
  ctx.setTransform(dpr,0,0,dpr,0,0)
  const field=terrain(seed,layers)
  const {low,high,lake,line,deep,depthLine}=palette
  const step=3,cols=Math.ceil(w/step)+1,rows=Math.ceil(h/step)+1
  const values=new Float32Array(cols*rows)
  const layer=surface(cols,rows)
  const raster=layer.getContext('2d'), pixels=raster.createImageData(cols,rows)
  const rgb=color=>color.slice(1).match(/../g).map(s=>parseInt(s,16))
  const lo=rgb(low),hi=rgb(high),blue=rgb(lake),bottom=rgb(deep)
  for(let i=0;i<values.length;i++){
    const z=values[i]=field((left+i%cols*step/zoom)*scale,(top+Math.floor(i/cols)*step/zoom)*scale)
    const t=Math.max(0,Math.min(1,(z-250)/550))
    const depth=z<water ? 1-Math.exp((z-water)/200) : 0
    for(let k=0;k<3;k++) pixels.data[i*4+k]=z<=water
      ? blue[k]+depth*(bottom[k]-blue[k]) : lo[k]+t*(hi[k]-lo[k])
    pixels.data[i*4+3]=255
  }
  raster.putImageData(pixels,0,0)
  ctx.drawImage(layer,-step/2,-step/2,cols*step,rows*step)
  const minor=new Path2D(),major=new Path2D(),labels=[]
  const submerged=new Path2D(),deepMajor=new Path2D()
  contours(values,cols,step,interval,water,(z,x,y,u,v)=>{
    const height=z-water
    const bold=height%(5*interval)===0
    const path=height<0 ? (bold?deepMajor:submerged)
      : (bold?major:minor)
    path.moveTo(x,y)
    path.lineTo(u,v)
    if(z<=water||!bold||!showLabels||x<30||y<25||x>w-30||y>h-25) return
    if(Math.hypot(u-x,v-y)<2.8||labels.some(l=>((x-l.x)/165)**2+((y-l.y)/112)**2<1)) return
    labels.push({x,y,z,angle:Math.atan((v-y)/(u-x))})
  })
  function stroke(path,color,width,alpha){
    ctx.strokeStyle=color
    ctx.lineWidth=width
    ctx.globalAlpha=alpha
    ctx.stroke(path)
    ctx.globalAlpha=1
  }
  ctx.lineCap='round'
  stroke(minor,line,0.85,0.92)
  stroke(major,line,1.55,0.92)
  stroke(submerged,depthLine,0.9,0.68)
  stroke(deepMajor,depthLine,1.55,0.92)
  const spacing=unit*2*zoom
  if(showGrid){
    const grid=new Path2D()
    for(let x=(-left*zoom)%spacing;x<w;x+=spacing){grid.moveTo(x,0);grid.lineTo(x,h)}
    for(let y=(-top*zoom)%spacing;y<h;y+=spacing){grid.moveTo(0,y);grid.lineTo(w,y)}
    stroke(grid,line,0.7,0.24)
  }
  ctx.font='bold 11px monospace'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.lineJoin='round'
  ctx.lineWidth=4
  ctx.fillStyle=line
  for(const {x,y,z,angle} of labels){
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(angle)
    ctx.strokeStyle=z>530?high:low
    ctx.strokeText(z-water,0,0)
    ctx.fillText(z-water,0,0)
    ctx.restore()
  }
  return result
}
function changeZoom(factor,x=innerWidth/2,y=innerHeight/2){
  const [a,b]=world(x,y)
  zoom=Math.max(0.5,Math.min(5,zoom*factor))
  const [u,v]=world(x,y)
  cx+=a-u
  cy+=b-v
  requestDraw()
}
canvas.onwheel=e=>{
  e.preventDefault()
  changeZoom(Math.exp(-e.deltaY*0.002),e.clientX,e.clientY)
}
let drag
canvas.onpointerdown=e=>{
  stop()
  canvas.setPointerCapture(e.pointerId)
  drag=[e.clientX,e.clientY,cx,cy]
}
canvas.onlostpointercapture=()=>drag=null
canvas.onpointermove=e=>{
  if(drag){
    cx=drag[2]+(drag[0]-e.clientX)/zoom
    cy=drag[3]+(drag[1]-e.clientY)/zoom
    requestDraw()
  }
}
$('generate').onclick=randomize
document.querySelector('form').onsubmit=e=>{
  e.preventDefault()
  apply($('seed').value)
}
for(const id of controls){
  const control=$(id)
  control.oninput=()=>{
    control.style.setProperty('--p',100*(control.value-control.min)/(control.max-control.min)+'%')
    $(id+'Value').value=control.value+(id==='scale'?'%':' m')
    requestDraw()
  }
  control.oninput()
}
for(const id of ['labels','grid']) $(id).onchange=requestDraw
const styles=document.querySelectorAll('[data-style]')
const colorNames={
  low:'Lowlands',high:'Highlands',line:'Land contours',
  lake:'Shallow water',deep:'Deep water',depthLine:'Depth contours'
}
function previewColors(){
  const preview=document.querySelector('[data-style="'+style+'"] span')
  const {low,high,line}=palettes[style]
  preview.style.background='repeating-radial-gradient(ellipse at 12% 120%,'+
    low+' 0 5px,'+line+' 6px,'+high+' 7px 10px)'
}
function buildColors(){
  $('colors').replaceChildren()
  for(const [key,name] of Object.entries(colorNames)){
    const row=document.createElement('div')
    row.className='colorRow'
    row.innerHTML='<label for="color-'+key+'">'+name+'</label>'+
      '<input type="text" maxlength="7" spellcheck="false" aria-label="'+name+' hex code">'+
      '<input type="color" id="color-'+key+'">'
    const [hex,picker]=row.querySelectorAll('input')
    hex.value=picker.value=palettes[style][key]
    function update(color){
      palettes[style][key]=color
      previewColors()
      requestDraw()
    }
    picker.oninput=()=>{
      hex.value=picker.value
      update(picker.value)
    }
    hex.oninput=()=>{
      if(!/^#?[0-9a-f]{6}$/i.test(hex.value))return
      picker.value='#'+hex.value.slice(-6)
      update(picker.value)
    }
    hex.onblur=()=>{hex.value=picker.value}
    hex.onkeydown=e=>{if(e.key==='Enter')hex.blur()}
    $('colors').append(row)
  }
  previewColors()
}
function setPalette(colors){
  palettes[style]=colors
  buildColors()
  requestDraw()
}
$('resetColors').onclick=()=>setPalette({...presets[style]})
$('randomColors').onclick=()=>{
  // Related hues and separate lightness ranges keep contour lines readable.
  const land=Math.floor(Math.random()*360)
  const water=land+90+Math.floor(Math.random()*180)
  const dark=style==='night'
  const saturation=style==='ink'?10:35+Math.floor(Math.random()*30)
  const color=document.createElement('canvas').getContext('2d')
  function tone(hue,light,night){
    color.fillStyle='hsl('+hue+', '+saturation+'%, '+(dark?night:light)+'%)'
    return color.fillStyle
  }
  setPalette({
    low:tone(land,81,13),high:tone(land+30,94,24),
    line:tone(land,19,87),
    lake:tone(water,75,20),
    deep:tone(water,40,6),depthLine:tone(water,14,65)
  })
}
buildColors()
for(const button of styles) button.onclick=()=>{
  style=button.dataset.style
  buildColors()
  for(const item of styles)item.setAttribute('aria-pressed',item===button)
  requestDraw()
}
$('collapse').onclick=()=>{
  const hidden=$('settings').hidden=!$('settings').hidden
  $('collapse').textContent=hidden?'+':'−'
  $('collapse').setAttribute('aria-expanded',!hidden)
}
$('save').onclick=()=>{
  if(frame){cancelAnimationFrame(frame);draw()}
  const link=document.createElement('a')
  link.download='isohyps-'+seed+'.png'
  link.href=canvas.toDataURL()
  link.click()
}
$('showScale').onchange=()=>{ $('status').hidden=!$('showScale').checked }
$('showScale').onchange()
function stop(){
  cancelAnimationFrame(playback)
  playback=0
  $('play').textContent='▶ Play'
}
const directions=['Right','Down right','Down','Down left','Left','Up left','Up','Up right']
$('direction').oninput=()=>{
  discardAhead()
  const degrees=+$('direction').value
  $('direction').style.setProperty('--p',degrees/360*100+'%')
  const direction=directions[Math.round(degrees/45)%8]
  $('direction').setAttribute('aria-valuetext',degrees+' degrees '+direction)
  $('angleValue').value=degrees+'°'
  $('heading').style.transform='rotate('+degrees+'deg)'
}
$('direction').oninput()
$('speed').oninput=()=>{
  const speed=$('speed')
  $('speedValue').value=speed.value+' px/s'
  speed.style.setProperty('--p',100*(speed.value-speed.min)/(speed.max-speed.min)+'%')
}
$('speed').oninput()
let fps=+$('fps').value
$('fps').oninput=()=>{
  if($('fps').validity.valid)fps=+$('fps').value
}
$('fps').onblur=()=>{$('fps').value=fps}
$('play').onclick=()=>{
  if(playback) return stop()
  if(!$('fps').reportValidity())return
  $('play').textContent='Ⅱ Pause'
  let last=performance.now()
  function tick(time){
    const delay=1000/fps
    const steps=Math.floor((time-last+0.01)/delay)
    if(steps>0){
      last+=steps*delay
      // Skip missed frames without jumping across the map after a background tab resumes.
      const distance=+$('speed').value*(steps*delay>1000?1:steps)/fps
      const angle=+$('direction').value*Math.PI/180
      travelX+=distance*Math.cos(angle)
      travelY+=distance*Math.sin(angle)
      if(frame)cancelAnimationFrame(frame)
      draw()
    }
    playback=requestAnimationFrame(tick)
  }
  playback=requestAnimationFrame(tick)
}
const panels={map:'terrainPanel',noise:'noisePanel',colors:'colorsPanel',motion:'motionPanel'}
for(const tab of Object.keys(panels)){
  $(tab+'Tab').onclick=()=>{
    for(const [key,panel] of Object.entries(panels)){
      $(panel).hidden=key!==tab
      $(key+'Tab').setAttribute('aria-pressed',key===tab)
    }
  }
}

function buildLayers(){
  $('layers').replaceChildren()
  noiseLayers.forEach(({name},i)=>{
    const group=document.createElement('fieldset')
    group.innerHTML='<legend>'+(i+1)+' · '+name+'</legend>'
    for(const key of ['strength','size']){
      const id=key+i
      const label=document.createElement('label')
      label.htmlFor=id
      label.innerHTML='<span>'+(key==='size'?'Feature size':'Strength')+'</span><output for="'+id+'"></output>'+
        '<input type="range" id="'+id+'" min="'+(key==='size'?25:0)+'" max="300" step="5">'
      const input=label.querySelector('input')
      const output=label.querySelector('output')
      input.value=layers[i][key]
      function display(){
        output.value=input.value+'%'
        input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%')
      }
      input.oninput=()=>{
        layers[i][key]=+input.value
        display()
        requestDraw()
      }
      display()
      group.append(label)
    }
    $('layers').append(group)
  })
}
$('randomNoise').onclick=()=>{
  for(const input of $('layers').querySelectorAll('input')){
    const steps=(input.max-input.min)/input.step
    input.value=Number(input.min)+Math.floor(Math.random()*(steps+1))*input.step
    input.oninput()
  }
}
$('resetNoise').onclick=()=>{
  layers=defaultLayers()
  buildLayers()
  requestDraw()
}
buildLayers()
window.onresize=requestDraw
randomize()
