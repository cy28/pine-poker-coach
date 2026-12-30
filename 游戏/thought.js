'use strict'
// 思考时肘部仍撑在桌沿，前臂以肘为轴，手掌绕腕单独转动。
// 图块仅在创建关节时裁一次，抬起和放回共用同一条空间轨迹。
const PokerThought=(()=>{
  const smooth=t=>t<0?0:t>1?1:t*t*(3-2*t)
  function piece(img,[x,y,w,h],path,feather=0,opacity){
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    const g=canvas.getContext('2d')
    g.save()
    g.translate(-x,-y)
    const outline=new Path2D(path)
    g.clip(outline)
    g.drawImage(img,0,0)
    // 只柔化关节及衣料的接缝。手指、眼镜边缘和指甲继续采用原有的清晰轮廓。
    if(feather){
      g.globalCompositeOperation='destination-out'
      g.lineJoin='round'
      for(let i=4;i>0;i--){
        g.lineWidth=feather*i/2
        g.globalAlpha=1/(i+1)
        g.stroke(outline)
      }
    }
    g.restore()
    // 仅在裁片时处理相接的区域，运行中不用读回像素，保留布纹和皮肤轮廓。
    if(opacity){
      const image=g.getImageData(0,0,w,h)
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        image.data[(j*w+i)*4+3]*=opacity(x+i,y+j)
      }
      g.putImageData(image,0,0)
    }
    return ctx=>ctx.drawImage(canvas,x,y)
  }

  // 连接肘和腕。只改变纵向投影长度，保留袖口宽度。
  function forearm(img,box,path,ex,ey,wx,wy,opacity){
    const paint=piece(img,box,path,1.5,opacity)
    const length=Math.hypot(wx-ex,wy-ey),angle=Math.atan2(wy-ey,wx-ex)
    return (ctx,x,y)=>{
      ctx.save()
      ctx.translate(ex,ey)
      ctx.rotate(Math.atan2(y-ey,x-ex))
      ctx.scale(Math.hypot(x-ex,y-ey)/length,1)
      ctx.rotate(-angle)
      ctx.translate(-ex,-ey)
      paint(ctx)
      ctx.restore()
    }
  }

  function joint(img,x,y,r){
    return (ctx,px,py)=>{
      ctx.save()
      ctx.beginPath()
      ctx.arc(px,py,r,0,Math.PI*2)
      ctx.clip()
      ctx.drawImage(img,x-r,y-r,r*2,r*2,px-r,py-r,r*2,r*2)
      ctx.restore()
    }
  }

  function rig(id,{base,ponder,look}){
    // 以腕关节为局部原点。起点、弧高和旋腕量按座位及手势分别指定。
    function gesture({under,front,arm,cuff,second,hand,wrist:[wx,wy],rest:[rx,ry],arc:[ax,ay],roll,glasses}){
      return (ctx,amount,dx=0,dy=0)=>{
        if(!(amount>0))return
        // 扶镜时先让手掌离桌，再加速抬腕；接触镜框的时刻保持不变。
        const t=glasses&&amount<.19?amount*(1-(1-amount/.19)**2):Math.min(1,amount)
        const u=1-t,bend=4*t*u
        // 离桌时先让手臂自己走，贴到脸上才完全跟随头部，避免提前跟着视线横摆。
        const follow=t*t*(3-2*t)
        // 起手绕开肘部，后半程从脸颊外侧靠近镜腿，手指到达前已基本转正。
        const x=rx*u+wx*t+dx*follow+(glasses?ax-45*t:ax)*bend
        const y=ry*u+wy*t+dy*follow+ay*bend
        const theta=roll*u*(glasses?1+.3*t-1.3*t*t:1+.25*t)
        ctx.save()
        under?.(ctx,t)
        if(second){
          // 交握的双手作为整体旋转，另一只手腕从两腕的相对位置反推。
          const [far,ox,oy]=second,c=Math.cos(theta),s=Math.sin(theta)
          far(ctx,x+c*ox-s*oy,y+s*ox+c*oy)
        }
        cuff?.(ctx,x,y)
        arm(ctx,x,y)
        ctx.save()
        ctx.translate(x,y)
        ctx.rotate(theta)
        ctx.translate(-wx,-wy)
        hand(ctx)
        ctx.restore()
        front?.(ctx)
        ctx.restore()
      }
    }
    // James 的白色衬衫袖口整圈随前臂转。手背只在袖口的弧线上方渐隐，避免两道白边。
    if(id===1)return gesture({
      under:piece(look,[170,588,226,199],'M173 611 L266 592 388 651 377 780 213 770Z',9),
      cuff:joint(ponder,249,490,32),
      arm:forearm(ponder,[168,505,192,365],'M176 808 Q208 761 215 571 L213 554 Q215 522 223 507 L284 507 Q286 529 293 547 L302 565 348 616 Q339 687 335 781 Q337 850 268 862Z',254,797,257,551,
        (_,y)=>smooth((y-510)/23)*smooth((838-y)/90)),
      hand:piece(ponder,[123,408,172,167],'M218 555 Q215 531 182 514 Q161 503 157 477 L130 437 Q123 422 142 423 Q161 426 179 458 Q190 466 194 447 L221 415 Q236 412 249 422 Q269 417 274 435 Q292 448 292 473 L287 519 290 548 Q252 525 218 558Z',1,
        (x,y)=>smooth((541+.009*(x-253)**2-y)/16)),
      front:piece(base,[96,591,228,320],'M98 598 Q159 650 241 742 L308 849 244 900 H98Z',8),
      wrist:[257,551],rest:[264,731],arc:[23,-5],roll:.28
    })
    if(id===2){
      // Sophia 抬起交握的双手时，近侧上臂的褶皱向肘部收拢；两腕分别接入袖管。
      const fold=piece(ponder,[239,271,115,155],'M247 277 L288 295 311 338 322 359 333 381 322 422 247 417 242 358 254 351 263 345 261 323Z',8,
        (x,y)=>smooth((x-243)/32)*smooth((343-x)/30)*smooth((418-y)/15))
      const shirt=piece(ponder,[288,310,190,112],'M298 376 L356 354 Q393 292 452 344 L472 397 295 413Z',12,
        (x,y)=>smooth((y-317)/40))
      const rail=piece(ponder,[257,355,250,89],'M289 391 Q343 375 417 374 L476 359 Q498 361 502 389 L499 413 296 433Z',10)
      return gesture({
        under:(ctx,t)=>{
          shirt(ctx)
          rail(ctx)
          const pull=smooth(t/.51)
          ctx.save()
          ctx.globalAlpha*=smooth(t/.33)
          ctx.translate(-5*(1-pull),3*(1-pull))
          fold(ctx)
          ctx.restore()
        },
        cuff:joint(ponder,355,337,16),
        arm:forearm(ponder,[255,309,134,126],'M260 391 Q281 362 307 352 L343 314 Q363 317 379 338 L343 412 Q334 437 302 418 Q277 403 260 391Z',315,394,360,322,
          (x,y)=>smooth((x-269)/37)*smooth((427-y)/23)),
        second:[forearm(ponder,[419,311,83,92],'M433 311 Q443 316 462 313 Q478 325 491 353 C493 398 435 409 427 372Z',470,378,451,330,
          (x,y)=>smooth((404-y)/35)*smooth((y-311)/16)),91,8],
        hand:piece(ponder,[340,234,135,114],'M345 315 Q359 283 381 262 Q371 260 380 254 L396 241 Q415 237 418 242 Q437 246 434 253 Q440 258 435 263 Q449 276 451 292 L464 319 Q461 345 441 340 L426 298 Q425 290 409 281 Q396 296 383 299 L373 332Z',1,
          (x,y)=>smooth(((x<405?328:345)-y)/12)),
        wrist:[360,322],rest:[355,389],arc:[-2,3],roll:-.32
      })
    }
    if(id===3){
      // Ethan 的袖口是斜的。腕部和前臂沿 x-y 的方向重叠，保留黑色内衬和袖扣。
      const rail=piece(ponder,[842,297,198,105],'M845 318 Q915 317 943 324 L968 308 1022 320 1033 351 1020 395 846 377Z',8,
        (x,y)=>smooth((y-308)/24)*smooth((x-845)/19))
      const watch=piece(ponder,[955,331,114,71],'M956 368 L974 340 1007 337 1066 336 1067 388 974 400 959 391Z',6)
      return gesture({
        under:ctx=>{rail(ctx);watch(ctx)},
        cuff:joint(ponder,939,273,15),
        arm:forearm(ponder,[841,220,150,150],'M850 337 Q846 313 873 295 L946 244 953 235 975 259 964 272 Q960 291 952 302 L899 350 Q861 375 850 337Z',869,337,954,260,
          (x,y)=>smooth((x-845)/25)*smooth((363-y)/24)*smooth((724-x+y)/26)),
        hand:piece(ponder,[936,186,89,96],'M948 251 Q951 239 954 225 L965 201 Q960 187 969 195 L974 210 Q1016 186 1019 196 Q1021 201 987 216 Q1006 215 999 227 Q1009 229 1003 238 Q1012 245 998 253 L974 262 962 272Z',1,
          (x,y)=>smooth((x-y-692)/12)),
        wrist:[954,260],rest:[917,347],arc:[6,-8],roll:.99
      })
    }
    if(id===4){
      // 桌沿和另一只手保持静止。卷起的袖口贴着上臂移动，肘尖仍搭在桌边。
      const rail=piece(ponder,[1151,322,211,137],'M1160 363 Q1176 336 1195 341 Q1208 340 1223 351 L1261 346 L1356 357 1344 450 1202 438 1160 397Z',5,
        (x,y)=>1-smooth((x-1215)/9)*(1-smooth((y-349)/20)))
      const sleeve=piece(base,[1155,315,106,96],'M1159 370 L1179 322 Q1197 315 1213 327 Q1247 335 1249 361 L1222 379 Q1219 405 1180 395 L1155 390Z',8,
        (x,y)=>1-smooth((x-1189)/42)*smooth((y-342)/34))
      const elbow=piece(ponder,[1156,297,140,120],'M1164 370 Q1172 341 1186 331 Q1193 327 1212 333 L1231 339 1248 379 1192 410 1161 396Z',6,
        (x,y)=>1-smooth((x-1217)/13)*(1-smooth((y-344)/26)))
      return gesture({
        under:(ctx,t)=>{
          rail(ctx)
          const pull=smooth(t/.43)
          ctx.save()
          ctx.globalAlpha*=1-smooth((t-.07)/.39)
          ctx.translate(pull*3,-pull*6)
          sleeve(ctx)
          ctx.restore()
          ctx.save()
          ctx.globalAlpha*=smooth((t-.15)/.50)
          elbow(ctx)
          ctx.restore()
        },
        cuff:joint(ponder,1206,271,12),
        arm:forearm(ponder,[1165,242,65,151],'M1176 356 Q1176 333 1187 308 Q1194 278 1199 250 L1223 244 Q1216 288 1219 323 Q1225 348 1220 356 Q1196 377 1176 356Z',1197,362,1209,254,
          (_,y)=>smooth((365-y)/38)),
        hand:piece(ponder,[1184,181,78,89],'M1198 256 Q1200 247 1201 227 L1202 214 Q1208 205 1220 201 L1232 187 Q1255 185 1256 191 Q1254 197 1240 194 Q1249 206 1246 213 L1234 233 Q1230 245 1220 253 L1197 258Z',1,
          (_,y)=>smooth((260-y)/13)),
        wrist:[1209,254],rest:[1230,386],arc:[25,9],roll:1.53,glasses:true
      })
    }
    // Isabella 的前臂从身侧绕出。手腕越过前景袖褶后才露出袖管，留住桌上的另一只手。
    const lift=forearm(ponder,[1256,526,248,349],'M1297 795 Q1305 741 1359 673 L1417 566 Q1421 557 1431 527 L1495 546 Q1486 566 1484 580 L1456 640 1348 810Z',1310,785,1459,570,
      (x,y)=>smooth((y-528-.3*(x-1431))/21)*smooth((x-1423+.63*(y-562))/6)*smooth((778-y)/49))
    return gesture({
      cuff:joint(ponder,1437,608,30),
      arm:(ctx,x,y)=>{
        ctx.save()
        ctx.globalAlpha*=smooth((713-y)/31)
        lift(ctx,x,y)
        ctx.restore()
      },
      hand:piece(ponder,[1420,364,166,225],'M1430 561 Q1446 534 1450 494 L1466 458 Q1481 424 1527 381 Q1540 375 1537 389 L1518 418 1548 376 Q1565 369 1556 392 L1528 434 1564 395 Q1576 391 1570 414 L1542 460 1560 441 Q1575 434 1552 492 Q1534 523 1500 548 L1483 582 Q1458 558 1430 561Z',1,
        (x,y)=>smooth((558+.3*(x-1431)-y)/18)),
      front:piece(base,[1210,506,415,405],'M1211 870 L1270 831 1318 774 1355 726 1394 705 Q1417 676 1428 669 Q1446 672 1455 643 L1498 611 1557 554 1624 511 V908 H1211Z',3),
      wrist:[1459,570],rest:[1510,864],arc:[-61,-11],roll:-.39
    })
  }
  return {rig}
})()
