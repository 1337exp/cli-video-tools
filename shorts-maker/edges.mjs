// The soft edge from Breakout E in 360-wide design coordinates. All masks
// are spatial. The renderer never needs a timeline or an adjacent frame.
function smooth(t) {
  t = Math.min(1, Math.max(0, t))
  return t*t*(3-2*t)
}

// Two sliding box filters per axis give a soft falloff with clamped edges.
function box(src, dst, width, height, radius, vertical) {
  const length = vertical ? height : width
  const lines = vertical ? width : height
  const step = vertical ? width*3 : 3
  const factor = 1/(2*radius+1)
  for (let line=0; line<lines; line++) for (let c=0; c<3; c++) {
    const base = (vertical ? line : line*width)*3+c
    let sum = src[base]*(radius+1)
    for (let k=1; k<=radius; k++) sum += src[base+k*step]
    for (let k=0; k<length; k++) {
      dst[base+k*step] = sum*factor
      sum += src[base+Math.min(length-1,k+radius+1)*step] - src[base+Math.max(0,k-radius)*step]
    }
  }
}

export function makeEdges(width, height, windowHeight) {
  const unit = width/360, stride = width*3
  const top = Math.round((height-windowHeight)*.48)
  const bottom = top+windowHeight
  const bw = width/2, bh = Math.min(56*unit, Math.floor(windowHeight/2))
  const banks = Array.from({length:5}, () => new Float32Array(bw*bh*3))
  const scratch = new Float32Array(banks[0].length)
  const line = new Float32Array(bw*3)
  const mix = (a,b,t) => a+(b-a)*t
  const inner = Math.min(43*unit, Math.floor(windowHeight*.18))
  const rows = []
  for (let dy=-inner; dy<=Math.max(top,height-bottom); dy++) {
    const d = dy<0 ? dy*43/inner : dy/unit
    const level = 1+smooth((d+33)/31)+smooth((d+12)/45)+smooth((d-12)/88)
    const lo = Math.min(3,Math.floor(level))
    const y = Math.min(bh-1.001,unit*.5*Math.sqrt(d*d+100)/(1+Math.max(0,d)/48))
    rows.push({
      dy, a:banks[lo], b:banks[lo+1], f:level-lo,
      offset:Math.floor(y)*bw*3, v:y-Math.floor(y), blend:smooth((d+43)/35),
      gain:Math.exp(-((Math.max(0,d+36)/81)**1.5)), sat:1+.22*smooth((d+30)/66)
    })
  }

  function diffuse(rgb, edge, sign, limit) {
    // Sample the inward-facing strip only. Both margins reflect the actual
    // colours on that side, with no second reticle or inverted subtitles.
    for (let y=0; y<bh; y++) for (let x=0; x<bw; x++) {
      const j = (edge-sign*2*y)*stride+x*6, h = j-sign*stride
      for (let c=0; c<3; c++) {
        banks[0][3*(y*bw+x)+c]=(rgb[j+c]+rgb[j+c+3]+rgb[h+c]+rgb[h+c+3])*.25
      }
    }
    for (let i=1; i<=4; i++) {
      const rx = [0,2,6,14,32][i]*unit, ry = Math.min(17*unit,rx,bh-1)
      box(banks[i-1],scratch,bw,bh,rx,false)
      box(scratch,banks[i],bw,bh,rx,false)
      box(banks[i],scratch,bw,bh,ry,true)
      box(scratch,banks[i],bw,bh,ry,true)
    }
    for (const {dy,a,b,f,offset,v,blend,gain,sat} of rows) {
      if (dy>limit) break
      for (let k=0; k<line.length; k+=3) {
        let avg = 0
        for (let c=0; c<3; c++) {
          const i=offset+k+c, j=i+bw*3
          line[k+c]=mix(mix(a[i],a[j],v),mix(b[i],b[j],v),f)*gain
          avg+=line[k+c]/3
        }
        for (let c=0; c<3; c++) line[k+c]=mix(avg,line[k+c],sat)
      }
      let p=(edge+dy*sign)*stride
      for (let k=0; k<line.length; k+=3) {
        const next=k+3<line.length ? k+3 : k
        for (let c=0; c<3; c++) {
          const value=line[k+c]
          rgb[p+c]=mix(rgb[p+c],value,blend)
          rgb[p+c+3]=mix(rgb[p+c+3],(value+line[next+c])*.5,blend)
        }
        p+=6
      }
    }
  }

  return input => {
    const rgb = new Uint8ClampedArray(stride*height)
    rgb.set(input,top*stride)
    if (top) diffuse(rgb,top,-1,top)
    if (bottom<height) diffuse(rgb,bottom-1,1,height-bottom)
    return Buffer.from(rgb.buffer)
  }
}
