'use strict'
// 同一网格、卡通色块 和蒙皮矩阵用于检视器与实战。表情参数只来自本席动画时钟。
const PokerSpotlight=(()=>{
  const {cameras,project}=typeof PokerContact==='undefined'?require('./contact.js'):PokerContact
  const vs=`#version 300 es
    precision highp float;
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec3 color;
    layout(location=3) in uvec4 joints;
    layout(location=4) in vec4 weights;
    layout(location=5) in vec2 coord;
    layout(location=6) in float material;
    uniform vec4 ocular;
    uniform mat4 bones[22];
    uniform vec4 view,lens,eyes,mouth;
    uniform vec3 pivot,head;
    uniform bool table,depthOnly,outline;
    out vec3 N,C,sunPoint,local;
    out vec2 uv;
    flat out int kind;
    vec3 spin(vec3 p){
      float s=lens.x,c=lens.y;
      vec3 q=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);
      return vec3(q.x,lens.w*q.y-lens.z*q.z,lens.w*q.z+lens.z*q.y);
    }
    void main(){
      kind=int(material+.5);
      uv=coord;
      local=position-head;
      vec3 vertex=position;
      if(kind>=11&&kind<=15){
        float sx=sign(local.x);
        float a=abs(local.x)-ocular.x;
        float y=local.y-ocular.y-ocular.z*a;
        float shift=(kind>=12&&kind<=14)?clamp(eyes.x,-1.,1.)*.365:0.;
        float slope=(kind>=12&&kind<=14)?clamp(eyes.y,-1.,1.)*.19:0.;
        float b=a+sx*shift;
        float blink=clamp(eyes.z,0.,1.);
        float t=mix(y-slope,.115*b*b-.28,blink*.995);
        vertex.x+=shift;
        vertex.y+=t-y+ocular.z*(b-a);
        vertex.z+=-.422*(b-a)-.182*(b*b-a*a)-.247*(t*t-y*y);
        if(kind==15)vertex.z+=.19*blink;
      }
      if(kind==16)vertex.y+=.69*mouth.w+.27*eyes.w;
      if((kind==1||kind==8||kind==17||kind==18)&&local.z>4.){
        vec2 d=local.xy+vec2(0.,5.07);
        float lips=exp(-dot(d*d,vec2(.103,.55)));
        float corner=exp(-dot(pow(abs(abs(d)-vec2(2.32,0.)),vec2(2.)),vec2(.71,.8)));
        vertex.x+=lips*d.x*(.19*mouth.y-.26*mouth.x);
        vertex.z+=lips*mouth.x*.43;
        vertex.y+=eyes.w*corner*.63-lips*d.y*mouth.z*.27;
        vertex.y+=mouth.w*.32*exp(-pow(abs(local.y-3.38),2.));
      }
      mat4 M=bones[joints.x]*weights.x+bones[joints.y]*weights.y+bones[joints.z]*weights.z+bones[joints.w]*weights.w;
      vec3 world=(M*vec4(vertex,1.)).xyz;
      vec3 p=spin(world-pivot);
      N=spin(mat3(M)*normal);
      C=color;
      if(outline){
        float size=(kind==1||kind==3||kind==18)?.147:.105;
        p.xy+=N.xy*size;
        p.z-=3.15;
      }
      if(table){
        bool nearSeat=abs(lens.x)>.9;
        if(nearSeat)p.x-=sign(lens.x)*max(0.,sign(lens.x)*p.x-15.)*.5;
        p.y*=mix(1.,abs(view.z/view.w),smoothstep(-17.,-7.,world.y-pivot.y));
        vec2 screen=(view.xy+p.xy*view.zw)/vec2(1672.,941.);
        float layer=nearSeat?.55:abs(lens.x)>.42?.22:0.;
        gl_Position=vec4(screen*vec2(2.,-2.)+vec2(-1.,1.),-p.z*.004-layer,1.);
        sunPoint=vec3(0.);
      }else{
        vec3 space=spin(world-vec3(0.,12.,12.));
        vec3 light=normalize(vec3(-.56,.82,.69));
        vec3 right=normalize(cross(vec3(0.,1.,0.),light));
        sunPoint=vec3(dot(space,right),dot(space,cross(light,right)),-dot(space,light))/108.;
        if(depthOnly)gl_Position=vec4(sunPoint,1.);
        else gl_Position=vec4(p.xy*view.xy,-p.z*.005,1.-p.z*.00155);
      }
    }`
  const fs=`#version 300 es
    precision highp float;
    uniform bool table,depthOnly,shadowed,outline;
    uniform sampler2D shadow;
    uniform vec4 ocular,lens;
    uniform float facing;
    in vec3 N,C,sunPoint,local;
    in vec2 uv;
    flat in int kind;
    out vec4 frag;
    float lightAt(float incidence){
      if(!shadowed)return 1.;
      vec3 co=.5+.5*sunPoint;
      float base=co.z-(.00078+.0026*(1.-incidence));
      float occlusion=0.;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        vec2 ds=vec2(float(i),float(j))*.00085;
        occlusion+=smoothstep(.0,.0017,base-texture(shadow,co.xy+ds).r);
      }
      return 1.-occlusion/9.;
    }
    float blush(vec2 d,vec2 width){d/=width;return exp(-dot(d,d));}
    void main(){
      if(depthOnly){frag=vec4(1.);return;}
      if(table){
        if(kind==7)discard;

        if(abs(lens.x)<.9&&kind!=4&&kind!=5&&kind!=9){
          float x=(gl_FragCoord.x-822.)/825.;
          float edge=364.+282.*(1.-sqrt(max(0.,1.-x*x)));
          if(941.-gl_FragCoord.y>edge)discard;
        }
      }
      if(abs(facing)>.875&&kind>=11&&kind<=16&&facing*local.x>0.)discard;
      if(outline){
        if(kind==8||kind>10&&kind!=18)discard;
        frag=vec4(.114,.065,.113,1.);
        return;
      }
      vec3 n=normalize(N);
      vec3 key=normalize(vec3(-.48,.82,.76));
      float light=dot(n,key),sky=.5*n.y+.5;
      float v=lightAt(max(0.,light));
      float band=smoothstep(-.03,.13,light);
      float hot=smoothstep(.58,.93,light);
      float velvet=pow(1.-clamp(abs(n.z),.0,1.),3.);
      float edge=pow(max(0.,dot(n,normalize(vec3(.64,.41,-.59)))),2.);
      float back=pow(max(0.,dot(n,normalize(vec3(-.84,.49,-.55)))),2.);
      float spec=max(0.,dot(n,normalize(key+vec3(0.,0.,1.))));
      vec3 gold=vec3(1.,.65,.29),cool=vec3(.4,.62,1.);
      vec3 rim=gold*(edge*.37+.15*velvet)*(.35+.65*sky)+cool*back*.29;
      vec3 shade=mix(vec3(.51,.44,.59),vec3(.91,.86,.88),band*.47+.53*sky);
      vec3 lum=(shade+.145*hot+max(.0,light)*vec3(.13,.08,.028))*(.76+.24*v);
      vec3 rgb=C*lum+rim+vec3(.043,.025,.042)*sky;
      if(kind==1||kind==2||kind==4||kind==10){
        vec3 hue=C;
        float ao=1.;
        if(kind==1){
          vec2 p=vec2(abs(local.x),local.y);
          float front=smoothstep(2.,6.,local.z);
          float cheek=blush(p-vec2(4.76,-1.93),vec2(2.24,1.41));
          float nose=blush(p-vec2(0.,-1.81),vec2(1.35,1.14));
          float lid=blush(p-vec2(ocular.x,ocular.y+.77),vec2(2.55,1.78));
          float shadowNose=blush(p-vec2(.19,-2.82),vec2(1.28,.51));
          hue=mix(C,C*vec3(1.04,.48,.56),front*(.36*cheek+.29*nose+.134*lid));
          ao-=front*(.18*shadowNose+.14*lid);
          ao-=.165*smoothstep(5.74,9.5,local.y);
        }
        if(kind==2)ao=mix(1.,.56,smoothstep(-19.,-8.,local.y));
        if(kind==4)ao*=.80+.22*sky;
        vec3 baseLight=mix(vec3(.74,.53,.54),vec3(.97,.88,.86),.67*smoothstep(-.43,.23,light)+.33*sky);
        rgb=hue*(baseLight+.14*max(0.,light)+.06*hot)*ao*(.83+.17*v)+rim*.72;
        rgb+=vec3(1.,.84,.63)*(.092*smoothstep(.965,.997,spec)+.021*velvet);
      }else if(kind==3||kind==18){
        float sheen=smoothstep(.78,.89,spec)*(1.-smoothstep(.92,.99,spec));
        float glint=pow(spec,23.);
        rgb=C*(lum+.045)+rim*1.12+vec3(.146,.101,.149)*(.84*glint+.27*sheen+.22*hot);
        if(kind==18)rgb=mix(rgb,C,.26);
      }else if(kind==6){
        rgb=C*(.49+.69*lum)+gold*.19*hot+rim+smoothstep(.84,.96,spec)*vec3(.58,.44,.28);
      }else if(kind==8||kind==15||kind==16||kind==19)rgb=C*(.8+.22*sky);
      else if(kind==17)rgb=C*(.68+.39*sky)+vec3(.2,.09,.065)*pow(spec,22.);
      else if(kind==11){
        float top=smoothstep(.45,1.64,local.y-ocular.y);
        rgb=mix(vec3(1.,.976,.913),vec3(.73,.65,.72),top);
      }else if(kind==12)rgb=C*(.77-.32*(local.y-ocular.y))+.04;
      else if(kind==13||kind==14)rgb=C;
      else if(kind==9){
        vec2 grid=fract(uv*vec2(16.,12.))-.5;
        float border=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        rgb=border<.075?vec3(1.,.88,.68):vec3(.13,.25,.36)+.135*step(.28,abs(grid.x)+abs(grid.y));
      }else{
        float chin=blush(local.xy+vec2(0.,11.),vec2(8.,7.));
        rgb*=1.-chin*.28;
        rgb+=.033*hot;
        if(table)rgb*=1.-.17*smoothstep(29.,59.,-local.y);
      }
      if(kind!=11&&kind!=12&&kind!=13&&kind!=14&&kind!=15){
        rgb*=1.-.33*(1.-smoothstep(.0,.19,abs(n.z)));
      }
      frag=vec4(rgb,1.);
    }`
  function create(canvas,table=false){
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
    if(!gl)return null
    const program=gl.createProgram()
    function compile(source,type){
      const shader=gl.createShader(type)
      gl.shaderSource(shader,source);gl.compileShader(shader)
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program,shader);gl.deleteShader(shader)
    }
    compile(vs,gl.VERTEX_SHADER);compile(fs,gl.FRAGMENT_SHADER)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const u=name=>gl.getUniformLocation(program,name)
    const outline=u('outline'),palette=u('bones[0]'),view=u('view'),lens=u('lens'),pivot=u('pivot')
    gl.enable(gl.DEPTH_TEST)
    gl.uniform1i(u('table'),table?1:0)
    const facing=u('facing'),headOrigin=u('head'),eyeShape=u('ocular'),eyes=u('eyes'),mouth=u('mouth')
    const depthOnly=u('depthOnly'),shadowed=u('shadowed')
    gl.uniform1i(u('shadow'),2)
    let lightMap,depth
    if(!table){
      lightMap=gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER,lightMap)
      gl.activeTexture(gl.TEXTURE2)
      depth=gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D,depth)
      gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,2048,2048)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0)
      gl.drawBuffers([gl.NONE])
      gl.readBuffer(gl.NONE)
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)lightMap=null
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    }
    let drawingShadow=false
    function attach(model){
      const vao=gl.createVertexArray()
      gl.bindVertexArray(vao)
      function attribute(k,data,size,byte=false){
        gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
        gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)
        gl.enableVertexAttribArray(k)
        if(k===3)gl.vertexAttribIPointer(k,4,gl.UNSIGNED_BYTE,0,0)
        else gl.vertexAttribPointer(k,size,byte?gl.UNSIGNED_BYTE:gl.FLOAT,byte,0,0)
      }
      attribute(0,model.positions,3)
      attribute(1,model.normals,3)
      attribute(2,model.colors,3,true)
      attribute(3,model.joints,4,true)
      attribute(4,model.weights,4)
      if(model.uv)attribute(5,model.uv,2)
      if(model.kind)attribute(6,model.kind,1)
      const elements=model.indices
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,elements,gl.STATIC_DRAW)
      const compact=new Float32Array(16*model.bones.length)
      const id=model.id,head=model.b.head
      return function draw(frame,orbit){
        for(let j=0;j<frame.matrices.length;j++){
          const m=frame.matrices[j]
          for(let k=0;k<12;k++)compact[j*16+k+(k/3|0)]=m[k]
          compact[j*16+15]=1
        }
        gl.uniformMatrix4fv(palette,false,compact)
        const f=frame.face||{},a=frame.voice||{}
        const rot=frame.matrices[4],az=table?Math.asin(cameras[id][4]):orbit.yaw
        gl.uniform1f(facing,rot[6]*Math.cos(az)+rot[8]*Math.sin(az))
        const feature=PokerPortrait.features[id]
        gl.uniform3fv(headOrigin,head)
        gl.uniform4f(eyeShape,feature[2],PokerPortrait.eyeLine[id],feature[4]/feature[3],feature[5])
        gl.uniform4f(eyes,f.eyeX||0,f.eyeY||0,f.blink||0,f.smile||0)
        gl.uniform4f(mouth,a.round||0,a.wide||0,f.press||0,f.brow||0)
        if(table){
          const [x,y,w,h,s,t]=cameras[id]
          gl.uniform4f(view,x,y,w,-h)
          gl.uniform4f(lens,s,Math.sqrt(1-s*s),t,Math.sqrt(1-t*t))
          gl.uniform3fv(pivot,head)
        }else{
          const {yaw,pitch,size,target}=orbit
          gl.uniform4f(lens,Math.sin(yaw),Math.cos(yaw),Math.sin(pitch),Math.cos(pitch))
          gl.uniform3fv(pivot,target)
          gl.uniform4f(view,canvas.height/(size*canvas.width),1/size,0,0)
        }
        gl.bindVertexArray(vao)
        gl.drawElements(gl.TRIANGLES,elements.length,gl.UNSIGNED_INT,0)
        if(!drawingShadow&&model.kind&&elements.length>300){
          gl.uniform1i(outline,1)
          gl.drawElements(gl.TRIANGLES,elements.length,gl.UNSIGNED_INT,0)
          gl.uniform1i(outline,0)
        }
      }
    }
    function clear(){
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    }
    function stage(draw){
      if(lightMap){
        gl.activeTexture(gl.TEXTURE2)
        gl.bindTexture(gl.TEXTURE_2D,null)
        gl.bindFramebuffer(gl.FRAMEBUFFER,lightMap)
        gl.viewport(0,0,2048,2048)
        gl.uniform1i(depthOnly,1)
        gl.clear(gl.DEPTH_BUFFER_BIT)
        drawingShadow=true
        draw()
        drawingShadow=false
        gl.bindFramebuffer(gl.FRAMEBUFFER,null)
        gl.bindTexture(gl.TEXTURE_2D,depth)
        gl.uniform1i(depthOnly,0)
        gl.uniform1i(shadowed,1)
      }
      clear()
      draw()
    }
    return {attach,clear,stage}
  }
  return {create,project,cameras}
})()
if(typeof module!=='undefined')module.exports=PokerSpotlight
