'use strict'
// 同一机位的原画，坐标为 1672 × 941 像素。肘、腕、指节共用牌桌上的关节轨迹。
const PokerArmArt=(()=>{
  const boxes=[null,[109,514,384,381],[204,252,332,326],[814,252,393,264],
    [1125,274,330,307],[1150,474,478,330]]
  function rig(id,{base,start,reach,lift,look}){
    const [left,top,width,height]=boxes[id]
    // 裁片只做一次。fade 每四个坐标指定一段从透明到不透明的渐变，分别处理关节两端。
    function texture(img,outline,edge=1.3,fade=[],offsetX=0){
      const c=document.createElement('canvas')
      c.width=width;c.height=height
      const g=c.getContext('2d'),path=new Path2D(outline)
      g.save()
      g.translate(-left,-top)
      g.clip(path)
      g.drawImage(img,offsetX,0)
      g.globalCompositeOperation='destination-out'
      g.lineJoin='round'
      for(let i=4;i>0;i--){
        g.lineWidth=edge*i/2
        g.globalAlpha=1/(i+.1)
        g.stroke(path)
      }
      g.restore()
      for(let i=0;i<fade.length;i+=4){
        g.globalCompositeOperation='destination-out'
        const [x,y,tx,ty]=fade.slice(i,i+4)
        const alpha=g.createLinearGradient(x-left,y-top,tx-left,ty-top)
        alpha.addColorStop(0,'black')
        alpha.addColorStop(1,'transparent')
        g.fillStyle=alpha
        g.fillRect(0,0,width,height)
      }
      return ctx=>ctx.drawImage(c,left,top)
    }
    // 骨段沿关节间连线转动，长度按透视缩短，厚度保持不变。
    function link(img,outline,x,y,x2,y2,edge,fade,thickness=1){
      const draw=texture(img,outline,edge,fade)
      const angle=Math.atan2(y2-y,x2-x),length=Math.hypot(x2-x,y2-y)
      return (g,a,b)=>{
        g.save()
        g.translate(a.x,a.y)
        g.rotate(Math.atan2(b.y-a.y,b.x-a.x))
        g.scale(Math.hypot(b.x-a.x,b.y-a.y)/length,thickness)
        g.rotate(-angle)
        g.translate(-x,-y)
        draw(g)
        g.restore()
      }
    }
    // 袖口和表带不随前臂缩短。袖口随屈腕略转，出手时向肘部退几像素。
    function cuff(img,outline,fade,x,y,armAngle,palmAngle,flex,pull){
      const draw=texture(img,outline,1.3,fade)
      // 角差取最短方向，避免手腕跨过 ±π 时袖口反转。
      const turn=(a,b,ref)=>{
        const d=Math.atan2(b.y-a.y,b.x-a.x)-ref
        return Math.atan2(Math.sin(d),Math.cos(d))
      }
      return (g,{elbow,wrist,knuckle,reach})=>{
        const a=turn(elbow,wrist,armAngle),b=turn(wrist,knuckle,palmAngle)
        const slip=pull*reach
        g.save()
        g.translate(wrist.x-slip*Math.cos(a+armAngle),wrist.y-slip*Math.sin(a+armAngle))
        g.rotate(a+flex*(b-a))
        g.translate(-x,-y)
        draw(g)
        g.restore()
      }
    }
    function joint(img,cx,cy,r){
      const draw=texture(img,`M${cx-r} ${cy}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`,r*.24)
      return (g,p)=>{
        g.save()
        g.translate(p.x-cx,p.y-cy)
        draw(g)
        g.restore()
      }
    }
    // James 让白衬衫袖边和西装袖扣分别取自同一张抬手原画。
    if(id===1)return {
      clear:texture(look,'M168 610 L268 588 389 651 378 793 206 776Z',6),
      joint:joint(start,278,650,27),
      sleeve:link(lift,'M217 707 Q229 616 238 597 Q250 571 312 594 Q337 610 351 650 Q340 715 335 791 L282 837Z',276,757,274,591,3,[271,788,272,736],.88),
      palm:link(start,'M215 678 Q230 671 271 613 Q294 594 324 592 Q343 623 336 651 Q315 678 281 685 Q253 671 216 686Z',253,676,328,646,1.8,[336,637,305,647,251,687,252,670]),
      fingers:link(start,'M278 607 Q320 579 354 594 Q381 606 378 616 L371 614 Q394 628 384 635 L372 630 Q389 648 379 651 Q352 640 336 651 Q317 669 296 652Z',328,646,382,628,1.4,[298,650,316,641]),
      cuff:cuff(lift,'M231 620 Q232 563 274 567 Q315 568 328 622Z',[276,617,276,596],274,581,-1.58,-.415,.09,2.4),
      front:texture(base,'M111 607 Q176 674 253 771 L289 852 245 891 H111Z',22)
    }
    // Sophia 的宽袖沿腕部弧线搭在手背上，衣褶从上臂接到前臂。
    if(id===2){
      const rail=texture(lift,'M258 380 Q321 374 380 377 L450 411 409 439 267 442Z',8,[314,374,318,388,264,390,294,390])
      const far=texture(reach,'M339 325 Q398 356 501 335 L489 415 402 419 375 396Z',7,[371,340,376,376,366,385,386,377])
      return {
        clear:g=>{rail(g);far(g)},
        joint:joint(reach,414,455,16),
        upper:link(reach,'M242 294 Q260 244 302 298 Q324 333 338 375 L362 413 316 436 Q268 405 254 350Z',272,299,311,398,5,[268,280,279,323]),
        shoulder:{x:273,y:299},
        sleeve:link(reach,'M282 407 Q295 349 331 367 Q337 383 368 397 Q382 421 400 434 Q378 443 379 466 Q328 451 299 430Z',311,398,392,450,2.2,[287,385,317,405]),
        palm:link(reach,'M389 462 Q394 445 409 441 Q438 447 457 448 L465 483 Q430 485 414 473 L387 462Z',399,451,453,471,2,[461,472,441,465]),
        fingers:link(reach,'M433 447 Q459 444 475 455 Q493 464 509 491 Q510 496 504 494 Q507 503 493 497 Q487 505 474 489 Q465 481 459 478 L470 495 Q470 502 459 494 L436 479Z',453,471,496,496,1.2,[435,461,450,468]),
        cuff:cuff(reach,'M342 423 Q355 397 372 408 L405 438 Q387 438 380 463 Q369 464 335 440Z',[347,423,375,441],392,450,.57,.36,.21,1.2)
      }
    }
    // Ethan 的表带随腕部转向。露出的桌沿取自抬手图，金边对齐两侧的原画。
    if(id===3){
      const chest=texture(base,'M923 277 H1118 L1132 330 H923Z',5,[1129,314,1102,314,1018,279,1018,301])
      const rail=texture(lift,'M933 360 Q980 355 1045 357 L1073 359 1073 397 934 399Z',5,[1071,380,1053,380],134)
      const far=texture(start,'M843 310 L951 292 961 374 841 363Z',4)
      return {
        clear:g=>{
          g.save()
          g.translate(0,381)
          g.scale(1,2.1)
          g.translate(0,-330)
          chest(g)
          g.restore()
          g.save()
          g.translate(942,3.5)
          g.transform(207/127,23/127,0,1,0,0)
          g.translate(-942,0)
          rail(g)
          g.restore()
          far(g)
        },
        joint:joint(reach,904,385,17),
        sleeve:link(base,'M1052 340 Q1095 339 1114 324 Q1156 301 1159 349 Q1161 389 1121 380 L1067 375 Q1051 373 1052 340Z',1124,346,1041,354,3,[1146,350,1115,354]),
        palm:link(reach,'M885 367 Q898 354 918 357 Q930 379 937 397 L938 417 881 421 880 400Z',904,366,910,412,1.6,[913,421,910,402]),
        fingers:link(reach,'M881 387 L933 387 Q944 405 935 426 L931 447 Q922 455 919 447 L916 421 912 446 Q905 455 900 447 L900 431 Q891 436 883 427Z',910,412,915,448,1.3,[910,390,910,409]),
        cuff:cuff(base,'M1035 342 Q1054 339 1066 341 L1090 357 Q1091 376 1064 375 Q1036 373 1042 363 Q1047 355 1035 350Z',[1084,348,1063,353],1042,354,3.04,2.74,.14,1.4)
      }
    }
    // Daniel 的卷袖停在肘部，只有露出的前臂随手腕伸展。
    if(id===4){
      const rail=texture(reach,'M1196 357 Q1254 314 1310 342 L1356 371 1346 451 1208 439Z',9,[1201,381,1225,381,1260,331,1260,367])
      const elbow=texture(reach,'M1160 384 Q1167 342 1207 335 L1250 344 1233 390 Q1209 420 1160 384Z',6,[1198,407,1196,369,1256,353,1224,356])
      return {
        clear:g=>{rail(g);elbow(g)},
        joint:joint(reach,1186,411,17),
        sleeve:link(reach,'M1164 389 Q1161 367 1184 353 Q1217 345 1224 378 Q1229 394 1203 402 L1203 405 Q1180 412 1168 403Z',1194,375,1186,408,2.4,[1192,362,1187,384]),
        palm:link(reach,'M1167 400 Q1181 379 1203 398 L1204 445 1150 450 Q1134 424 1166 404Z',1186,400,1170,440,3,[1170,448,1178,419,1186,393,1186,402]),
        fingers:link(reach,'M1145 418 Q1168 410 1205 418 L1200 444 Q1190 470 1179 468 L1170 465 1157 483 Q1144 489 1148 478 L1157 461 Q1141 460 1145 418Z',1170,440,1153,482,1.2,[1173,412,1169,434])
      }
    }
    // Isabella 的针织袖口从身体后方伸出，前景的另一只袖子始终盖住肘部。
    return {
      joint:joint(start,1420,622,17),
      sleeve:link(reach,'M1372 579 Q1434 570 1500 555 L1502 624 1469 638 1372 631Z',1480,601,1366,606,2,[1498,602,1442,605]),
      palm:link(start,'M1460 633 Q1432 646 1396 645 L1370 651 Q1386 628 1394 620 L1376 584 Q1413 592 1451 608 Q1465 615 1460 633Z',1453,623,1376,624,1.5,[1375,616,1400,617]),
      fingers:link(start,'M1385 584 L1417 607 1399 642 Q1387 648 1361 652 Q1350 652 1352 647 Q1350 636 1376 628 L1391 624 Q1373 590 1324 644 Q1308 651 1321 632 L1336 612 1316 624 Q1298 629 1311 614 L1340 591Z',1376,624,1317,637,1.3,[1412,614,1380,614]),
      cuff:cuff(reach,'M1364 579 Q1395 577 1421 574 L1420 629 1365 631 Q1371 606 1364 579Z',[1418,603,1382,606],1366,606,3.08,3.13,.12,1),
      front:texture(base,'M1250 802 L1318 756 Q1378 709 1403 705 L1442 658 1492 612 Q1548 554 1625 517 V800Z',6)
    }
  }
  function hand(g,art,pose){
    const {wrist,knuckle,tip}=pose
    art.palm(g,wrist,knuckle)
    art.fingers(g,knuckle,tip)
    art.cuff?.(g,pose)
  }

  function paint(g,art,pose){
    const {elbow,wrist,knuckle,tip,lift=0}=pose
    g.save()
    if(art.upper){
      g.clip(new Path2D('M251 265 L258 310 267 353 239 370 231 393 219 432 217 588 H535 V265Z'))
    }
    art.clear?.(g)
    // 指尖接近台面时阴影变实，离桌时散开。
    g.save()
    g.translate((knuckle.x+tip.x)*.5,tip.y+3+lift*.84)
    g.scale(.76+lift*.013,.19+lift*.004)
    const shade=g.createRadialGradient(0,0,0,0,0,78)
    shade.addColorStop(0,'rgba(0,0,0,.62)')
    shade.addColorStop(1,'transparent')
    g.globalAlpha=pose.reach*Math.exp(-lift*.054)
    g.fillStyle=shade
    g.fillRect(-78,-78,156,156)
    g.restore()
    if(art.upper){
      const s=pose.shoulder
      art.upper(g,s?{x:art.shoulder.x+s.sx,y:art.shoulder.y+s.sy}:art.shoulder,elbow)
    }
    art.joint(g,wrist)
    art.sleeve(g,elbow,wrist)
    hand(g,art,pose)
    art.front?.(g)
    g.restore()
  }
  return {boxes,rig,paint,hand}
})()
