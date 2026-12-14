/* ================= ZIP ================= */
var DLZip = (function(){
  function u16(dv,o){return dv.getUint16(o,true)}
  function u32(dv,o){return dv.getUint32(o,true)}
  async function inflateRaw(bytes){
    if(typeof DecompressionStream==='undefined') throw new Error('المتصفح ده مش بيدعم فك الضغط (deflate-raw).');
    var ds=new DecompressionStream('deflate-raw');
    var stream=new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function open(buf){
    var u8=new Uint8Array(buf), dv=new DataView(buf);
    var eocd=-1, min=Math.max(0,u8.length-66000);
    for(var i=u8.length-22;i>=min;i--){ if(u32(dv,i)===0x06054b50){eocd=i;break;} }
    if(eocd<0) throw new Error('الملف مش ZIP صالح. متأكد إنه APK؟');
    var count=u16(dv,eocd+10), cdOff=u32(dv,eocd+16);
    var entries=[], p=cdOff;
    for(var k=0;k<count;k++){
      if(p+46>u8.length || u32(dv,p)!==0x02014b50) break;
      var method=u16(dv,p+10), compSize=u32(dv,p+20), uncompSize=u32(dv,p+24);
      var nameLen=u16(dv,p+28), extraLen=u16(dv,p+30), cmtLen=u16(dv,p+32);
      var lho=u32(dv,p+42);
      var name=new TextDecoder('utf-8').decode(u8.subarray(p+46,p+46+nameLen));
      entries.push({name:name,method:method,compSize:compSize,uncompSize:uncompSize,lho:lho});
      p+=46+nameLen+extraLen+cmtLen;
    }
    async function read(e){
      var lp=e.lho;
      if(u32(dv,lp)!==0x04034b50) throw new Error('تلف في الملف: '+e.name);
      var nl=u16(dv,lp+26), el=u16(dv,lp+28);
      var start=lp+30+nl+el;
      var size=e.compSize||e.uncompSize;
      var raw=u8.subarray(start,start+size);
      if(e.method===0) return raw.slice();
      if(e.method===8) return await inflateRaw(raw);
      throw new Error('طريقة ضغط غير مدعومة ('+e.method+') في '+e.name);
    }
    return {entries:entries, read:read};
  }
  return {open:open, inflateRaw:inflateRaw};
})();
/* ================= BINARY XML (AXML) ================= */
var DLAxml = (function(){
  var ATTRS = {
    0x01010000:'theme',0x01010001:'label',0x01010002:'icon',0x01010003:'name',
    0x01010004:'manageSpaceActivity',0x01010005:'allowClearUserData',0x01010006:'permission',
    0x01010007:'readPermission',0x01010008:'writePermission',0x01010009:'protectionLevel',
    0x0101000a:'permissionGroup',0x0101000b:'sharedUserId',0x0101000c:'hasCode',
    0x0101000e:'enabled',0x0101000f:'debuggable',0x01010010:'exported',0x01010011:'process',
    0x01010012:'taskAffinity',0x01010013:'multiprocess',0x01010014:'finishOnTaskLaunch',
    0x01010015:'clearTaskOnLaunch',0x01010016:'stateNotNeeded',0x01010017:'excludeFromRecents',
    0x01010018:'authorities',0x01010019:'syncable',0x0101001a:'initOrder',0x0101001b:'grantUriPermissions',
    0x0101001c:'priority',0x0101001d:'launchMode',0x0101001e:'screenOrientation',
    0x0101001f:'configChanges',0x01010020:'description',0x01010021:'targetPackage',
    0x01010022:'handleProfiling',0x01010023:'functionalTest',0x01010024:'value',
    0x01010025:'resource',0x01010026:'mimeType',0x01010027:'scheme',0x01010028:'host',
    0x01010029:'port',0x0101002a:'path',0x0101002b:'pathPrefix',0x0101002c:'pathPattern',
    0x0101002d:'action',0x0101002e:'data',0x0101002f:'targetClass',
    0x01010030:'colorForeground',0x01010031:'colorBackground',0x01010032:'dimension',
    0x01010033:'style',0x01010034:'type',0x01010035:'id',0x01010036:'tag',
    0x01010037:'orientation',0x01010038:'gravity',0x01010039:'minSdkVersion',
    0x0101003a:'maxSdkVersion',0x0101003b:'requestedFeatures',0x0101003c:'testOnly',
    0x0101003d:'labelRes',0x0101003e:'iconLevel',0x0101003f:'launchMode',
    0x01010040:'text',0x01010041:'textColor',0x01010042:'textSize',0x01010043:'textStyle',
    0x01010044:'textAppearance',0x01010045:'textColorHint',0x01010046:'textColorLink',
    0x01010047:'background',0x01010048:'padding',0x01010049:'paddingLeft',
    0x0101004a:'paddingTop',0x0101004b:'paddingRight',0x0101004c:'paddingBottom',
    0x0101004d:'paddingStart',0x0101004e:'paddingEnd',0x0101004f:'layout_width',
    0x01010050:'layout_height',0x01010051:'layout_margin',0x01010052:'layout_marginLeft',
    0x01010053:'layout_marginTop',0x01010054:'layout_marginRight',0x01010055:'layout_marginBottom',
    0x01010056:'layout_gravity',0x01010057:'layout_weight',0x01010058:'clickable',
    0x01010059:'focusable',0x0101005a:'drawable',0x0101005b:'drawablePadding',
    0x0101005c:'hint',0x0101005d:'inputType',0x0101005e:'singleLine',0x0101005f:'ellipsize',
    0x01010060:'maxLines',0x01010061:'minLines',0x01010062:'lines',
    0x01010063:'textAllCaps',0x01010064:'textScaleX',0x01010065:'textIsSelectable',
    0x01010066:'cursorVisible',0x01010067:'fadingEdge',0x01010068:'fadingEdgeLength',
    0x01010069:'visibility',0x0101006a:'alpha',0x0101006b:'elevation',
    0x0101006c:'translationX',0x0101006d:'translationY',0x0101006e:'rotation',
    0x0101006f:'rotationX',0x01010070:'rotationY',0x01010071:'scaleX',0x01010072:'scaleY',
    0x01010073:'pivotX',0x01010074:'pivotY',0x01010075:'shadowColor',0x01010076:'shadowRadius',
    0x01010077:'shadowDx',0x01010078:'shadowDy',0x01010079:'minWidth',0x0101007a:'minHeight',
    0x0101007b:'maxWidth',0x0101007c:'maxHeight',0x0101007d:'layerType',
    0x0101007e:'layout_centerHorizontal',0x0101007f:'layout_centerVertical',
    0x01010080:'layout_centerInParent',0x01010081:'layout_alignParentTop',
    0x01010082:'layout_alignParentBottom',0x01010083:'layout_alignParentLeft',
    0x01010084:'layout_alignParentRight',0x01010085:'layout_above',0x01010086:'layout_below',
    0x01010087:'layout_toLeftOf',0x01010088:'layout_toRightOf',0x01010089:'layout_alignTop',
    0x0101008a:'layout_alignBottom',0x0101008b:'layout_alignLeft',0x0101008c:'layout_alignRight',
    0x0101008d:'layout_alignBaseline',0x0101008e:'layout_alignWithParentIfMissing',
    0x0101008f:'layout_scale',0x01010090:'layout_column',0x01010091:'layout_span',
    0x01010092:'layout_row',0x01010093:'layout_rowSpan',0x01010094:'layout_columnSpan',
    0x01010095:'backgroundTint',0x01010096:'foreground',0x01010097:'foregroundGravity',
    0x01010098:'fontFamily',0x01010099:'font',0x0101009a:'fontStyle',0x0101009b:'fontWeight',
    0x0101009c:'letterSpacing',0x0101009d:'lineSpacingExtra',0x0101009e:'lineSpacingMultiplier',
    0x0101009f:'includeFontPadding',0x010100a0:'textAllCaps',0x010100a1:'colorAccent',
    0x010100a2:'colorPrimary',0x010100a3:'colorPrimaryDark',0x010100a4:'colorControlNormal',
    0x010100a5:'colorControlActivated',0x010100a6:'colorControlHighlight',
    0x010100a7:'colorButtonNormal',0x010100a8:'colorSwitchThumbNormal',
    0x010100a9:'colorEdgeEffect',0x010100aa:'statusBarColor',0x010100ab:'navigationBarColor',
    0x010100ac:'windowBackground',0x010100ad:'windowIsTranslucent',0x010100ae:'windowNoTitle',
    0x010100af:'windowFullscreen',0x010100b0:'windowContentOverlay',0x010100b1:'windowAnimationStyle',
    0x010100b2:'windowEnterAnimation',0x010100b3:'windowExitAnimation',0x010100b4:'windowEnterStyle',
    0x010100b5:'windowExitStyle',0x010100b6:'windowSoftInputMode',0x010100b7:'windowActionBar',
    0x010100b8:'windowActionBarOverlay',0x010100b9:'windowActionModeOverlay',
    0x010100ba:'windowNoDisplay',0x010100bb:'windowBackground',0x010100bc:'windowCloseOnTouchOutside',
    0x010100bd:'windowDisablePreview',0x010100be:'windowEnableSplitTouch',
    0x010100bf:'windowIsFloating',0x010100c0:'windowMinWidthMajor',0x010100c1:'windowMinWidthMinor',
    0x010100c2:'windowNoTitle',0x010100c3:'windowOverscan',0x010100c4:'windowShowWallpaper',
    0x010100c5:'windowTitleBackgroundStyle',0x010100c6:'windowTitleSize',0x010100c7:'windowTitleStyle',
    0x010100c8:'windowTransitionBackgroundFadeDuration',0x010100c9:'duration',
    0x010100ca:'startOffset',0x010100cb:'repeatCount',0x010100cc:'repeatMode',
    0x010100cd:'fillBefore',0x010100ce:'fillAfter',0x010100cf:'fillEnabled',
    0x010100d0:'id',0x010100d1:'fromXScale',0x010100d2:'toXScale',0x010100d3:'fromYScale',
    0x010100d4:'toYScale',0x010100d5:'fromXDelta',0x010100d6:'toXDelta',0x010100d7:'fromYDelta',
    0x010100d8:'toYDelta',0x010100d9:'fromAlpha',0x010100da:'toAlpha',0x010100db:'interpolator',
    0x010100dc:'startOffset',0x010100dd:'zAdjustment',0x010100de:'detachWallpaper',
    0x010100df:'showWallpaper',0x010100e0:'color',0x010100e1:'interpolator',
    0x010100e2:'animation',0x010100e3:'layoutAnimation',0x010100e4:'radius',
    0x010100e5:'topLeftRadius',0x010100e6:'topRightRadius',0x010100e7:'bottomLeftRadius',
    0x010100e8:'bottomRightRadius',0x010100e9:'innerRadius',0x010100ea:'thickness',
    0x010100eb:'useLevel',0x010100ec:'shape',0x010100ed:'dither',0x010100ee:'variablePadding',
    0x010100ef:'visible',0x010100f0:'scaleWidth',0x010100f1:'scaleHeight',0x010100f2:'scaleGravity',
    0x010100f3:'useIntrinsicSizeAsMinimum',0x010100f4:'centerColor',0x010100f5:'endColor',
    0x010100f6:'angle',0x010100f7:'startColor',0x010100f8:'gradientRadius',0x010100f9:'type',
    0x010100fa:'centerX',0x010100fb:'centerY',0x010100fc:'tileMode',0x010100fd:'dashWidth',
    0x010100fe:'dashGap',0x010100ff:'width',0x01010100:'height',0x01010101:'color',
    0x01010102:'left',0x01010103:'top',0x01010104:'right',0x01010105:'bottom',
    0x01010106:'drawable',0x01010107:'gravity',0x01010108:'layout_gravity',
    0x01010109:'layout_width',0x0101010a:'layout_height',0x0101010b:'weightSum',
    0x0101010c:'orientation',0x0101010d:'textAppearance',0x0101010e:'textColor',
    0x0101010f:'textSize',0x01010110:'textStyle',0x01010111:'text',0x01010112:'hint',
    0x01010113:'colorForeground',0x01010114:'colorBackground',0x01010115:'background',
    0x01010116:'padding',0x01010117:'paddingLeft',0x01010118:'paddingTop',
    0x01010119:'paddingRight',0x0101011a:'paddingBottom',0x0101011b:'alpha',
    0x0101011c:'elevation',0x0101011d:'translationZ',0x0101011e:'clipToOutline',
    0x0101011f:'fontFamily',0x01010120:'lineHeight',0x01010121:'textSize',
    0x01010122:'colorPrimary',0x01010123:'colorSecondary'
  };
  var ANDROID_NS='http://schemas.android.com/apk/res/android';
  var A='http://schemas.android.com/apk/res-auto';

  function readStringPool(dv, u8a, start){
    var type=u16(dv,start), hs=u16(dv,start+2), size=u32(dv,start+4);
    var count=u32(dv,start+8), flags=u32(dv,start+16), strStart=u32(dv,start+20);
    var utf8=!!(flags&0x100);
    var out=[], base=start+strStart;
    for(var i=0;i<count;i++){
      var off=u32(dv,start+hs+i*4), p=base+off;
      if(utf8){
        var n=u8a[p++]; if(n&0x80){ n=((n&0x7f)<<8)|u8a[p++]; }
        var n2=u8a[p++]; if(n2&0x80){ n2=((n2&0x7f)<<8)|u8a[p++]; }
        out.push(new TextDecoder('utf-8').decode(u8a.subarray(p,p+n2)));
      }else{
        var len=u16(dv,p); p+=2;
        if(len&0x8000){ len=((len&0x7fff)<<16)|u16(dv,p); p+=2; }
        out.push(new TextDecoder('utf-16le').decode(u8a.subarray(p,p+len*2)));
      }
    }
    return out;
  }
  function u8(dv,o){return dv.getUint8(o)}
  function u16(dv,o){return dv.getUint16(o,true)}
  function u32(dv,o){return dv.getUint32(o,true)}
  function i32(dv,o){return dv.getInt32(o,true)}

  var FW_RES={};
  function setFwRes(m){ FW_RES=m||{}; }
  function fmtValue(type,data,strings,pool){
    switch(type){
      case 0x00: return 'null';
      case 0x01: return FW_RES[hex8(data)] ? ('@android:'+FW_RES[hex8(data)]) : ('@ref/'+hex8(data));
      case 0x02: return '?attr/'+hex8(data);
      case 0x03: return strings[data]!==undefined?strings[data]:'';
      case 0x04: return f32(data).toString();
      case 0x05: return dim(data);
      case 0x06: return (Math.round(complexFloat(data)*100*1000)/1000)+'%';
      case 0x07: return FW_RES[hex8(data)] ? ('@android:'+FW_RES[hex8(data)]) : ('@dynref/'+hex8(data));
      case 0x08: return '?dynattr/'+hex8(data);
      case 0x10: return String(i32s(data));
      case 0x11: return '0x'+data.toString(16);
      case 0x12: return data!==0?'true':'false';
      case 0x1c: case 0x1d: case 0x1e: case 0x1f: return color(data);
      default: return '0x'+data.toString(16);
    }
  }
  function i32s(d){ return d>0x7fffffff ? d-0x100000000 : d; }
  function f32(d){ var b=new ArrayBuffer(4), v=new DataView(b); v.setUint32(0,d,true); return v.getFloat32(0,true); }
  function color(d){ return '#'+((d>>>24)&0xff).toString(16).padStart(2,'0').toUpperCase()+((d>>>16)&0xff).toString(16).padStart(2,'0').toUpperCase()+((d>>>8)&0xff).toString(16).padStart(2,'0').toUpperCase()+((d)&0xff).toString(16).padStart(2,'0').toUpperCase(); }
  function hex8(d){ return '0x'+('00000000'+d.toString(16)).slice(-8); }
  /* android framework attribute ids (0x0101xxxx) are not in the APK string pool;
     these names come from aapt2 xmltree dumps of real layouts, so style maps
     that set android:textSize / textColor / textStyle can be read. */
  var FW_ATTRS={0x01010000:"theme",0x01010002:"icon",0x01010003:"name",0x0101000d:"persistent",0x0101000e:"enabled",0x01010024:"value",0x01010026:"mimeType",0x0101002d:"action",0x0101002f:"targetClass",0x01010034:"textAppearance",0x0101007f:"scrollbarStyle",0x01010095:"textSize",0x01010096:"typeface",0x01010097:"textStyle",0x01010098:"textColor",0x0101009b:"textColorLink",0x0101009c:"state_focused",0x0101009d:"state_window_focused",0x0101009e:"state_enabled",0x0101009f:"state_checkable",0x010100a0:"state_checked",0x010100a1:"state_selected",0x010100a3:"state_single",0x010100a4:"state_first",0x010100a5:"state_middle",0x010100a6:"state_last",0x010100a7:"state_pressed",0x010100ab:"ellipsize",0x010100af:"gravity",0x010100b2:"entries",0x010100b3:"layout_gravity",0x010100c4:"orientation",0x010100d0:"id",0x010100d1:"tag",0x010100d4:"background",0x010100d5:"padding",0x010100d6:"paddingLeft",0x010100d7:"paddingTop",0x010100d8:"paddingRight",0x010100d9:"paddingBottom",0x010100da:"focusable",0x010100db:"focusableInTouchMode",0x010100dc:"visibility",0x010100dd:"fitsSystemWindows",0x010100de:"scrollbars",0x010100df:"fadingEdge",0x010100e5:"clickable",0x010100e6:"longClickable",0x010100e9:"duplicateParentState",0x010100ea:"clipChildren",0x010100eb:"clipToPadding",0x010100f0:"addStatesFromChildren",0x010100f1:"descendantFocusability",0x010100f2:"layout",0x010100f3:"inflatedId",0x010100f4:"layout_width",0x010100f5:"layout_height",0x010100f6:"layout_margin",0x010100f7:"layout_marginLeft",0x010100f8:"layout_marginTop",0x010100f9:"layout_marginRight",0x010100fa:"layout_marginBottom",0x010100fb:"listSelector",0x010100fd:"stackFromBottom",0x01010106:"checked",0x01010108:"checkMark",0x01010109:"foreground",0x01010114:"horizontalSpacing",0x01010115:"verticalSpacing",0x01010119:"src",0x0101011d:"scaleType",0x0101011e:"adjustViewBounds",0x0101011f:"maxWidth",0x01010120:"maxHeight",0x01010121:"tint",0x01010126:"baselineAligned",0x01010128:"weightSum",0x01010129:"divider",0x0101012a:"dividerHeight",0x0101012b:"choiceMode",0x01010136:"max",0x01010137:"progress",0x01010139:"indeterminate",0x0101013c:"progressDrawable",0x0101013f:"minWidth",0x01010140:"minHeight",0x01010141:"interpolator",0x01010149:"stretchColumns",0x0101014a:"shrinkColumns",0x0101014f:"text",0x01010150:"hint",0x01010152:"cursorVisible",0x01010153:"maxLines",0x01010154:"lines",0x01010155:"height",0x01010158:"ems",0x01010159:"width",0x0101015d:"singleLine",0x0101015f:"includeFontPadding",0x01010160:"maxLength",0x0101016f:"drawableLeft",0x01010171:"drawablePadding",0x0101017a:"fillViewport",0x01010181:"layout_weight",0x01010184:"layout_above",0x01010185:"layout_below",0x01010187:"layout_alignLeft",0x0101018c:"layout_alignParentTop",0x0101018e:"layout_alignParentBottom",0x0101018f:"layout_centerInParent",0x01010190:"layout_centerHorizontal",0x01010191:"layout_centerVertical",0x01010192:"layout_alignWithParentIfMissing",0x01010194:"visible",0x01010196:"constantSize",0x01010198:"duration",0x01010199:"drawable",0x0101019a:"shape",0x0101019d:"startColor",0x0101019e:"endColor",0x010101a0:"angle",0x010101a1:"type",0x010101a2:"centerX",0x010101a3:"centerY",0x010101a4:"gradientRadius",0x010101a5:"color",0x010101a8:"radius",0x010101a9:"topLeftRadius",0x010101aa:"topRightRadius",0x010101ab:"bottomLeftRadius",0x010101ac:"bottomRightRadius",0x010101ad:"left",0x010101ae:"top",0x010101af:"right",0x010101b0:"bottom",0x010101b5:"pivotX",0x010101b6:"pivotY",0x010101b7:"insetLeft",0x010101b8:"insetRight",0x010101b9:"insetTop",0x010101ba:"insetBottom",0x010101bb:"shareInterpolator",0x010101bc:"fillBefore",0x010101bd:"fillAfter",0x010101be:"startOffset",0x010101bf:"repeatCount",0x010101c1:"zAdjustment",0x010101c2:"fromXScale",0x010101c3:"toXScale",0x010101c4:"fromYScale",0x010101c5:"toYScale",0x010101c6:"fromXDelta",0x010101c7:"toXDelta",0x010101c8:"fromYDelta",0x010101c9:"toYDelta",0x010101ca:"fromAlpha",0x010101cb:"toAlpha",0x010101cc:"delay",0x010101cd:"animation",0x010101ce:"animationOrder",0x010101df:"orderInCategory",0x010101e0:"checkableBehavior",0x010101e1:"title",0x010101e5:"checkable",0x010101e6:"selectable",0x010101e8:"key",0x010101e9:"summary",0x010101ec:"dependency",0x010101ed:"defaultValue",0x010101f1:"disableDependentsState",0x010101f8:"entryValues",0x010101f9:"ringtoneType",0x010101fc:"scaleWidth",0x01010201:"tileMode",0x01010215:"soundEffectsEnabled",0x01010216:"keepScreenOn",0x01010217:"lineSpacingExtra",0x0101021d:"marqueeRepeatLimit",0x01010220:"inputType",0x0101024e:"isScrollContainer",0x0101024f:"fillEnabled",0x01010263:"dropDownAnchor",0x01010264:"imeOptions",0x01010273:"contentDescription",0x01010283:"dropDownHeight",0x010102ac:"dropDownHorizontalOffset",0x010102ad:"dropDownVerticalOffset",0x010102c1:"overScrollMode",0x010102c4:"filterTouchesWhenObscured",0x010102de:"valueFrom",0x010102df:"valueTo",0x010102e0:"valueType",0x010102e1:"propertyName",0x010102e2:"ordering",0x010102e3:"fragment",0x010102fe:"state_activated",0x0101030d:"exitFadeDuration",0x0101031b:"state_accelerated",0x0101031f:"alpha",0x01010324:"scaleX",0x01010325:"scaleY",0x01010326:"rotation",0x01010362:"textCursorDrawable",0x01010367:"state_hovered",0x0101038c:"textAllCaps",0x01010392:"drawableStart",0x010103aa:"importantForAccessibility",0x010103ac:"fontFamily",0x010103b1:"textAlignment",0x010103b2:"layoutDirection",0x010103b3:"paddingStart",0x010103b4:"paddingEnd",0x010103b5:"layout_marginStart",0x010103b6:"layout_marginEnd",0x010103b7:"layout_toStartOf",0x010103b8:"layout_toEndOf",0x010103b9:"layout_alignStart",0x010103bb:"layout_alignParentStart",0x010103bc:"layout_alignParentEnd",0x010103e2:"startDelay",0x010103ea:"autoMirrored",0x010103ee:"accessibilityLiveRegion",0x010103fa:"translationZ",0x010103fc:"controlX1",0x010103fd:"controlY1",0x010103fe:"controlX2",0x010103ff:"controlY2",0x01010402:"viewportWidth",0x01010403:"viewportHeight",0x01010404:"fillColor",0x01010405:"pathData",0x01010406:"strokeColor",0x01010407:"strokeWidth",0x01010408:"trimPathStart",0x01010409:"trimPathEnd",0x0101040a:"trimPathOffset",0x0101040b:"strokeLineCap",0x0101040c:"strokeLineJoin",0x01010440:"elevation",0x01010449:"toId",0x0101044a:"fromId",0x0101045a:"translateX",0x0101045b:"translateY",0x01010469:"indeterminateTint",0x0101046b:"backgroundTint",0x010104b6:"letterSpacing",0x010104cb:"strokeAlpha",0x010104cc:"fillAlpha",0x010104d1:"accessibilityTraversalBefore",0x010104d2:"accessibilityTraversalAfter",0x010104db:"start",0x010104dc:"end",0x010104dd:"breakStrategy",0x010104e6:"scrollIndicators",0x01010510:"startX",0x01010511:"startY",0x01010512:"endX",0x01010513:"endY",0x01010514:"offset",0x0101051e:"fillType",0x0101053b:"layout_marginHorizontal",0x0101053c:"layout_marginVertical",0x0101053d:"paddingHorizontal",0x0101053e:"paddingVertical",0x0101057b:"fallbackLineSpacing",0x01010647:"lStar",0x0101065f:"fromExtendLeft",0x01010660:"fromExtendTop",0x01010661:"fromExtendRight",0x01010662:"fromExtendBottom",0x01010663:"toExtendLeft",0x01010664:"toExtendTop",0x01010665:"toExtendRight",0x01010666:"toExtendBottom"};
  function attrName(id){ return ATTRS[id]||FW_ATTRS[id]||('attr_'+hex8(id)); }
  function complexFloat(c){
    var m=(c&0xFFFFFF00)|0, r=(c>>4)&3;
    var mult=[1/256,1/32768,1/8388608,1/2147483648][r];
    return m*mult;
  }
  function dim(d){
    var unit=d&0xf, val=complexFloat(d);
    var u=['px','dp','sp','pt','in','mm'][unit]||('u'+unit);
    return (Math.round(val*1000)/1000)+u;
  }

  function decode(buf, opts){
    var dv=new DataView(buf), u8a=new Uint8Array(buf);
    if(u32(dv,0)!==0x00080003) throw new Error('مش XML ثنائي');
    var strings=[], resMap=[], root=null, stack=[], p=8, size=u32(dv,4);
    var elements=[];
    while(p+8<=size){
      var type=u16(dv,p), hs=u16(dv,p+2), csize=u32(dv,p+4);
      if(csize<8) break;
      if(type===0x0001){ strings=readStringPool(dv,u8a,p); }
      else if(type===0x0180){ var n=(csize-hs)/4; for(var i=0;i<n;i++) resMap.push(u32(dv,p+hs+i*4)); }
      else if(type===0x0102){
        var ext=p+hs;
        var name=strings[u32(dv,ext+4)];
        var aStart=u16(dv,ext+8), aSize=u16(dv,ext+10), aCount=u16(dv,ext+12);
        var attrs=[];
        for(var a=0;a<aCount;a++){
          var ao=ext+aStart+a*aSize;
          var ns=u32(dv,ao), nm=u32(dv,ao+4), raw=u32(dv,ao+8);
          var vsize=u16(dv,ao+12), vtype=u8(dv,ao+15), vdata=u32(dv,ao+16);
          var attrId=resMap[nm];
          if(attrId && strings[nm] && !ATTRS[attrId]) ATTRS[attrId]=strings[nm];
          attrs.push({
            ns:ns?strings[ns]:'', name:strings[nm], nameId:attrId||0,
            androidName:attrId?attrName(attrId):(strings[nm]||''),
            raw: raw?strings[raw]:'', type:vtype, data:vdata,
            value: fmtValue(vtype,vdata,strings)
          });
        }
        var el={name:name||'',attrs:attrs,children:[]};
        if(stack.length) stack[stack.length-1].children.push(el); else if(!root) root=el;
        elements.push(el); stack.push(el);
      }
      else if(type===0x0103){ stack.pop(); }
      p+=csize;
    }
    return {root:root, strings:strings, resMap:resMap, elements:elements, plain:false};
  }

  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  function toXml(parsed, resolveRef){
    var out=[];
    function attrNameFor(a){
      /* the string pool carries the real attribute name; the id table is only a fallback */
      var nm=a.name||ATTRS[a.nameId]||('attr_0x'+('00000000'+(a.nameId>>>0).toString(16)).slice(-8));
      if(a.ns && a.ns.indexOf('res-auto')>=0) return 'app:'+nm;
      if(a.ns && a.ns.indexOf('android')>=0) return 'android:'+nm;
      if(a.nameId) return 'android:'+nm;
      return nm;
    }
    function val(a){
      var v=a.value;
      if(a.type===0x04 && resolveRef){ var r=resolveRef(a.data); if(r) v=r; }
      if(a.type===0x03) return '"'+esc(a.raw||v)+'"';
      if(a.type===0x04) return '"'+v+'"';
      return '"'+esc(v)+'"';
    }
    function walk(el,d){
      if(!el) return;
      var pad=new Array(d+1).join('    ');
      var attrs=el.attrs.map(function(a){return attrNameFor(a)+'='+val(a);}).join(' ');
      if(el.children.length){
        out.push(pad+'<'+el.name+(attrs?' '+attrs:'')+'>');
        el.children.forEach(function(c){walk(c,d+1);});
        out.push(pad+'</'+el.name+'>');
      }else{
        out.push(pad+'<'+el.name+(attrs?' '+attrs:'')+'/>');
      }
    }
    out.push('<?xml version="1.0" encoding="utf-8"?>');
    walk(parsed.root,0);
    return out.join('\n');
  }
  function isBinary(buf){
    if(buf.byteLength<8) return false;
    var dv=new DataView(buf);
    return dv.getUint32(0,true)===0x00080003;
  }
  return {decode:decode,toXml:toXml,isBinary:isBinary,ATTRS:ATTRS,FW_ATTRS:FW_ATTRS,ANDROID_NS:ANDROID_NS,setFwRes:setFwRes,fwRes:function(){return FW_RES;}};
})();
/* ================= RESOURCES.ARSC ================= */
var DLArsc = (function(){
  function u8(dv,o){return dv.getUint8(o)}
  function u16(dv,o){return dv.getUint16(o,true)}
  function u32(dv,o){return dv.getUint32(o,true)}
  function i32(dv,o){return dv.getInt32(o,true)}
  function readPool(dv,u8a,start){
    var count=u32(dv,start+8), flags=u32(dv,start+16), strStart=u32(dv,start+20);
    var hs=u16(dv,start+2), utf8=!!(flags&0x100), out=[], base=start+strStart;
    for(var i=0;i<count;i++){
      var off=u32(dv,start+hs+i*4), p=base+off;
      if(p>=u8a.length){ out.push(''); continue; }
      if(utf8){
        var n=u8a[p++]; if(n&0x80){ n=((n&0x7f)<<8)|u8a[p++]; }
        var n2=u8a[p++]; if(n2&0x80){ n2=((n2&0x7f)<<8)|u8a[p++]; }
        out.push(new TextDecoder('utf-8').decode(u8a.subarray(p,p+n2)));
      }else{
        var len=u16(dv,p); p+=2;
        if(len&0x8000){ len=((len&0x7fff)<<16)|u16(dv,p); p+=2; }
        out.push(new TextDecoder('utf-16le').decode(u8a.subarray(p,p+len*2)));
      }
    }
    return out;
  }
  function f32(d){ var b=new ArrayBuffer(4), v=new DataView(b); v.setUint32(0,d,true); return v.getFloat32(0,true); }
  function color(d){ return '#'+((d>>>24)&0xff).toString(16).padStart(2,'0').toUpperCase()+((d>>>16)&0xff).toString(16).padStart(2,'0').toUpperCase()+((d>>>8)&0xff).toString(16).padStart(2,'0').toUpperCase()+((d)&0xff).toString(16).padStart(2,'0').toUpperCase(); }
  function complexFloat(c){
    var m=(c&0xFFFFFF00)|0, r=(c>>4)&3;
    var mult=[1/256,1/32768,1/8388608,1/2147483648][r];
    return m*mult;
  }
  function dim(d){
    var unit=d&0xf, val=complexFloat(d);
    var u=['px','dp','sp','pt','in','mm'][unit]||('u'+unit);
    return (Math.round(val*1000)/1000)+u;
  }
  function valueOf(type,data,strings){
    switch(type){
      case 0x00: return 'null';
      case 0x01: return '@ref/'+hex(data);
      case 0x02: return '?attr/'+hex(data);
      case 0x03: return strings[data]!==undefined?strings[data]:('@str/'+data);
      case 0x04: return String(Math.round(f32(data)*1000)/1000);
      case 0x05: return dim(data);
      case 0x06: return (Math.round(complexFloat(data)*100*1000)/1000)+'%';
      case 0x07: return '@dynref/'+hex(data);
      case 0x08: return '?dynattr/'+hex(data);
      case 0x10: return String(i32s(data));
      case 0x11: return '0x'+data.toString(16);
      case 0x12: return data!==0?'true':'false';
      case 0x1c: case 0x1d: case 0x1e: case 0x1f: return color(data);
      default: return '0x'+data.toString(16);
    }
  }
  function i32s(d){ return d>0x7fffffff ? d-0x100000000 : d; }
  function hex(d){ return '0x'+('00000000'+d.toString(16)).slice(-8); }
  function configLabel(dv,o){
    var size=u32(dv,o);
    if(size<4) return 'default';
    var lang='',country='',density=0,sdk=0,uiMode=0,orient=0,sw=0;
    if(size>=12){ lang=String.fromCharCode(u8(dv,o+8))+(u8(dv,o+9)?String.fromCharCode(u8(dv,o+9)):''); country=String.fromCharCode(u8(dv,o+10))+(u8(dv,o+11)?String.fromCharCode(u8(dv,o+11)):''); }
    if(size>=16) density=u16(dv,o+14);
    if(size>=28) sdk=u16(dv,o+24);
    if(size>=30) uiMode=u8(dv,o+29);
    if(size>=14) orient=u8(dv,o+12);
    if(size>=32) sw=u16(dv,o+30);
    if(lang==='\u0000'||lang==='\u0000\u0000') lang='';
    if(country==='\u0000'||country==='\u0000\u0000') country='';
    var parts=[];
    if(lang) parts.push(lang+(country?'-r'+country:''));
    if(density){
      var dn={120:'ldpi',160:'mdpi',213:'tvdpi',240:'hdpi',320:'xhdpi',480:'xxhdpi',640:'xxxhdpi',0:'any',0xffff:'nodpi',0xfffe:'anydpi',65534:'anydpi'}[density]||(density+'dpi');
      parts.push(dn);
    }
    if(orient===1) parts.push('port'); else if(orient===2) parts.push('land');
    if(uiMode&0x30){ var m=uiMode&0x30; parts.push(m===0x20?'night':m===0x10?'notnight':(m===0x04?'car':m===0x08?'desk':m===0x0c?'television':m===0x0c?'appliance':'')); }
    if(sw) parts.push('sw'+sw+'dp');
    if(sdk) parts.push('v'+sdk);
    var label=parts.filter(Boolean).join('-');
    return label||'default';
  }
  function decode(buf){
    var dv=new DataView(buf), u8a=new Uint8Array(buf);
    if(u16(dv,0)!==0x0002) throw new Error('resources.arsc غير معروف');
    var pkgCount=u32(dv,8), p=u16(dv,2);
    var globalPool=null, packages=[];
    while(p+8<=buf.byteLength){
      var type=u16(dv,p), hs=u16(dv,p+2), size=u32(dv,p+4);
      if(size<8) break;
      if(type===0x0001 && !globalPool){ globalPool=readPool(dv,u8a,p); }
      else if(type===0x0200){ packages.push(readPackage(dv,u8a,p,hs,size,globalPool||[])); }
      p+=size;
    }
    return {packages:packages, globalPool:globalPool||[], pkgCount:pkgCount};
  }
  function readPackage(dv,u8a,start,hs,size,globalPool){
    var id=u32(dv,start+8);
    var nameChars=[];
    for(var i=0;i<128;i++){ var c=u16(dv,start+12+i*2); if(!c) break; nameChars.push(String.fromCharCode(c)); }
    var typeStrings=u32(dv,start+268), keyStrings=u32(dv,start+276);
    var types=typeStrings?readPool(dv,u8a,start+typeStrings):[];
    var keys=keyStrings?readPool(dv,u8a,start+keyStrings):[];
    var entries=[], p=start+hs, end=start+size;
    var curTypeId=0;
    while(p+8<=end){
      var t=u16(dv,p), chs=u16(dv,p+2), csize=u32(dv,p+4);
      if(csize<8) break;
      if(t===0x0201){
        var typeId=u8(dv,p+8), flags=u8(dv,p+9), entryCount=u32(dv,p+12), entriesStart=u32(dv,p+16);
        var cfg=configLabel(dv,p+20);
        var typeName=types[typeId-1]||('type'+typeId);
        var offBase=p+chs;
        var entriesBase=p+entriesStart;
        for(var e=0;e<entryCount;e++){
          var eoff=0, present=true;
          if(flags&0x01){
            var pair=offBase+e*4, idx=u16(dv,pair);
            if(idx!==e){ present=false; }
            eoff=u16(dv,pair+2)*4;
          }else if(flags&0x02){
            eoff=u16(dv,offBase+e*2)*4;
          }else{
            eoff=u32(dv,offBase+e*4);
          }
          if(!present || eoff===0xffffffff) continue;
          var ep=entriesBase+eoff;
          if(ep+8>end) continue;
          var esize=u16(dv,ep), eflags=u16(dv,ep+2), keyIdx=u32(dv,ep+4);
          var key=keys[keyIdx]||('res_'+e);
          var rec={eabs:ep,esize:esize,eflags:eflags,pkg:nameChars.join(''),pkgId:id,type:typeName,typeId:typeId,config:cfg,
                   name:key,id:(id<<24)|(typeId<<16)|e,complex:false,parent:0,map:null,
                   valueType:0,data:0,value:''};
          if(eflags&0x0008){
            // compact entry: data lives in the size field, dataType in flags high byte
            var dt=(eflags>>8)&0xff;
            if(dt>=0x01&&dt<=0x1f){ rec.valueType=dt; rec.data=esize; }
            else { rec.valueType=u8(dv,ep+3); rec.data=u32(dv,ep+esize); }
            rec.value=valueOf(rec.valueType,rec.data,globalPool);
          } else if(eflags&0x0001){
            rec.complex=true;
            rec.parent=u32(dv,ep+8);
            var cnt=u32(dv,ep+12), map=[];
            for(var m=0;m<cnt;m++){
              var mo=ep+16+m*12;
              var mname=u32(dv,mo), mtype=u8(dv,mo+7), mdata=u32(dv,mo+8);
              map.push({name:mname,type:mtype,data:mdata,value:valueOf(mtype,mdata,globalPool)});
            }
            rec.map=map; rec.value='{'+map.length+' attrs}';
          } else {
            var vp=ep+esize;
            rec.valueType=u8(dv,vp+3); rec.data=u32(dv,vp+4);
            rec.value=valueOf(rec.valueType,rec.data,globalPool);
          }
          entries.push(rec);
        }
      }
      p+=csize;
    }
    return {id:id,name:nameChars.join(''),types:types,keys:keys,entries:entries};
  }
  /* index: id -> best (default config preferred) entry */
  function index(table){
    var byId={}, byName={};
    table.packages.forEach(function(pk){
      pk.entries.forEach(function(e){
        var cur=byId[e.id];
        var score=e.config==='default'?2:1;
        if(!cur || score>(cur._score||0)){ e._score=score; byId[e.id]=e; }
        var k=e.type+'/'+e.name;
        if(!byName[k] || score>(byName[k]._score||0)) byName[k]=e;
      });
    });
    return {byId:byId,byName:byName};
  }
  return {decode:decode,index:index,valueOf:valueOf,color:color,hex:hex};
})();
/* ================= APK PIPELINE ================= */
var DLApp = (function(){
  var DESIGN_DIRS=['res/layout','res/drawable','res/color','res/anim','res/animator','res/xml','res/menu','res/font','res/interpolator','res/values','res/mipmap','res/raw','res/navigation','res/transition'];
  function extOf(p){ var i=p.lastIndexOf('.'); return i<0?'':p.slice(i+1).toLowerCase(); }
  function baseOf(p){ var i=p.lastIndexOf('/'); return i<0?p:p.slice(i+1); }
  function dirOf(p){ var i=p.lastIndexOf('/'); return i<0?'':p.slice(0,i); }
  function human(n){ if(n>1048576) return (n/1048576).toFixed(1)+' MB'; if(n>1024) return Math.round(n/1024)+' KB'; return n+' B'; }

  function detectType(entries){
    var names=entries.map(function(e){return e.name});
    var has=function(re){ return names.some(function(n){return re.test(n)}) };
    var ev=[];
    if(has(/^assets\/flutter_assets\//)||has(/lib\/[^/]+\/libapp\.so/)){
      ev.push('assets/flutter_assets + libapp.so');
      return {kind:'flutter',label:'Flutter',why:'فيها assets/flutter_assets و libapp.so — الواجهة مترجّمة مش XML.',evidence:ev};
    }
    if(has(/^assets\/bin\/Data\//)||has(/lib\/[^/]+\/libunity\.so/)){
      ev.push('assets/bin/Data أو libunity.so');
      return {kind:'unity',label:'Unity',why:'فيها ملفات Unity (assets/bin/Data أو libunity.so) — الواجهة جوه المحرك مش موارد أندرويد.',evidence:ev};
    }
    if(has(/^assets\/index\.android\.bundle$/)){
      ev.push('assets/index.android.bundle');
      return {kind:'react-native',label:'React Native',why:'فيها assets/index.android.bundle — الواجهة JavaScript مترجّمة، والموارد أندرويد عادية بس التصميم جوه الـ bundle.',evidence:ev};
    }
    if(has(/^assets\/www\//)){
      ev.push('assets/www/');
      return {kind:'cordova',label:'Cordova / WebView',why:'فيها assets/www — التطبيق صفحة ويب جوه WebView، فالتصميم CSS/HTML مش XML.',evidence:ev};
    }
    if(has(/^assemblies\//)||has(/^lib\/[^/]+\/libmonodroid\.so/)){
      ev.push('assemblies/');
      return {kind:'xamarin',label:'Xamarin / .NET',why:'فيها assemblies — .NET، والواجهة في DLL مش XML.',evidence:ev};
    }
    if(has(/^classes\.dex$/)||has(/^resources\.arsc$/)){
      ev.push('classes.dex + resources.arsc');
      return {kind:'native',label:'أندرويد أصلي (Native)',why:'فيها resources.arsc و res/ بنظام أندرويد العادي — التصميم كله XML وموارد نقدر نفكها.',evidence:ev};
    }
    return {kind:'unknown',label:'غير معروف',why:'مفيش علامات معروفة كفاية.',evidence:ev};
  }

  function classify(path){
    var ext=extOf(path), dir=dirOf(path), name=baseOf(path);
    if(ext==='xml') return {kind:'xml',design:true};
    if(['png','webp','jpg','jpeg','gif','9.png'].indexOf(ext)>=0) return {kind:'image',design:true};
    if(['ttf','otf','woff','woff2','ttc'].indexOf(ext)>=0) return {kind:'font',design:true};
    if(ext==='json'&&path.indexOf('flutter_assets')>=0) return {kind:'json',design:true};
    if(ext==='arsc') return {kind:'table',design:true};
    if(ext==='dex'||ext==='so'||ext==='jar'||ext==='bin'||ext==='proto'||ext==='kotlin_builtins') return {kind:'code',design:false};
    if(path.indexOf('META-INF/')===0) return {kind:'meta',design:false};
    return {kind:'other',design:false};
  }

  /* guess what an obfuscated / unnamed xml file is from its decoded content */
  function guessXmlKind(text){
    var t=text;
    var tags={};
    (t.match(/<([a-zA-Z0-9_.:]+)/g)||[]).forEach(function(m){ var n=m.slice(1); tags[n]=(tags[n]||0)+1; });
    function has(re){ return re.test(t); }
    var roots=(t.match(/^<\?xml[^>]*\?>\s*<([a-zA-Z0-9_.:]+)/m)||[])[1]||'';
    if(/<selector/i.test(t)) return {label:'محدّد حالات (selector)',kind:'selector'};
    if(/<animated-selector/i.test(t)) return {label:'محدّد متحرك',kind:'animated-selector'};
    if(/<shape/i.test(t)){
      var hasCorners=/<corners/i.test(t), hasGrad=/<gradient/i.test(t), hasStroke=/<stroke/i.test(t);
      return {label:'شكل خلفية (shape)'+(hasCorners?' بحواف':'')+(hasGrad?' بتدرّج':'')+(hasStroke?' بحدود':''),kind:'shape'};
    }
    if(/<vector/i.test(t)) return {label:'أيقونة SVG (vector)',kind:'vector'};
    if(/<layer-list/i.test(t)) return {label:'طبقات (layer-list)',kind:'layer-list'};
    if(/<adaptive-icon/i.test(t)) return {label:'أيقونة تكيّفية',kind:'adaptive-icon'};
    if(/<set[\s>]/i.test(t)&&/<(alpha|translate|scale|rotate|set)/i.test(t)) return {label:'أنيميشن (anim set)',kind:'anim'};
    if(/<objectAnimator|<valueAnimator|<animator/i.test(t)) return {label:'أنيميشن خصائص (animator)',kind:'animator'};
    if(/<pathInterpolator/i.test(t)) return {label:'منحنى سرعة (interpolator)',kind:'interpolator'};
    if(/<style[\s>]/i.test(t)) return {label:'ستايل / ثيم',kind:'style'};
    if(/<dimen/i.test(t)&&!/<(LinearLayout|RelativeLayout|FrameLayout|ConstraintLayout)/i.test(t)) return {label:'أبعاد (dimen)',kind:'dimen'};
    if(/<color[\s>]/i.test(t)&&!/<(LinearLayout|RelativeLayout)/i.test(t)) return {label:'ألوان',kind:'color'};
    if(/<string/i.test(t)&&!/<(LinearLayout|RelativeLayout)/i.test(t)) return {label:'نصوص (strings)',kind:'string'};
    if(/<item[\s>]/i.test(t)&&/type="id"/i.test(t)) return {label:'معرّفات (ids)',kind:'ids'};
    if(/<(LinearLayout|RelativeLayout|FrameLayout|ConstraintLayout|CoordinatorLayout|ScrollView|TextView|ImageView|Button|RecyclerView|ViewPager|Toolbar|include|merge|com\.)/i.test(t)) return {label:'شاشة (layout)',kind:'layout'};
    if(/<preference|<PreferenceScreen/i.test(t)) return {label:'إعدادات (preferences)',kind:'preferences'};
    if(/<network-security-config|<searchable|< shortcuts|<shortcuts/i.test(t)) return {label:'إعدادات نظام',kind:'config'};
    if(/<manifest/i.test(t)) return {label:'مانيفست',kind:'manifest'};
    if(has(/<resources/)) return {label:'ملف موارد',kind:'resources'};
    return {label:'XML',kind:'xml'};
  }

  async function analyze(buf, onProgress){
    var zip=DLZip.open(buf);
    var entries=zip.entries.filter(function(e){return !/\/$/.test(e.name)});
    var type=detectType(entries);
    var rep={type:type, entries:entries, files:[], counts:{}, table:null, manifest:null, resolve:null, flutter:null, zipRef:zip};
    var step=0, total=Math.min(entries.length, 4000);
    function prog(label){
      step++;
      if(onProgress && (step%8===0 || step===1)) onProgress(Math.min(0.95, step/ total), label);
    }
    /* --- manifest --- */
    var manE=entries.find(function(e){return e.name==='AndroidManifest.xml'});
    if(manE){
      try{
        var mb=await zip.read(manE);
        if(DLAxml.isBinary(mb.buffer.slice(mb.byteOffset,mb.byteOffset+mb.byteLength))){
          rep.manifest=DLAxml.decode(mb.buffer.slice(mb.byteOffset,mb.byteOffset+mb.byteLength));
        }
      }catch(err){ rep.manifestError=String(err); }
    }
    /* --- resource table --- */
    var arscE=entries.find(function(e){return e.name==='resources.arsc'});
    if(arscE){
      try{
        var ab=await zip.read(arscE);
        rep.table=DLArsc.decode(ab.buffer.slice(ab.byteOffset,ab.byteOffset+ab.byteLength));
        rep.index=DLArsc.index(rep.table);
        rep.resolve=function(id){
          var e=rep.index.byId[id];
          if(!e) return null;
          var t=e.type==='mipmap'?'drawable':e.type;
          return '@'+t+'/'+e.name;
        };
      }catch(err){ rep.tableError=String(err); }
    }
    /* --- files --- */
    var xmlFiles=[], texts={};
    for(var i=0;i<entries.length;i++){
      var e=entries[i], c=classify(e.name);
      var f={path:e.name,size:e.uncompSize||e.compSize,ext:extOf(e.name),kind:c.kind,design:c.design,entry:e};
      rep.files.push(f);
      prog('بقرا '+baseOf(e.name));
      if(c.kind==='xml' && e.uncompSize<500000 && xmlFiles.length<1800){
        try{
          var b=await zip.read(e);
          var ab2=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
          var text, binary=false;
          if(DLAxml.isBinary(ab2)){
            binary=true;
            var parsed=DLAxml.decode(ab2);
            text=DLAxml.toXml(parsed, rep.resolve);
          } else {
            text=new TextDecoder('utf-8').decode(b);
          }
          f.binary=binary;
          f.text=text;
          f.bytes=ab2.byteLength;
          var g=guessXmlKind(text);
          f.xmlKind=g.kind; f.label=g.label;
          texts[e.name]=text;
        }catch(err){ f.error=String(err); }
      }
    }
    /* obfuscated names: short, no meaning */
    rep.files.forEach(function(f){
      var n=baseOf(f.path).replace(/\.[a-z0-9]+$/i,'');
      f.obfuscated = /^[a-zA-Z0-9_]{1,4}$/.test(n) && !/^(ic|bg|abc|m3|design)/.test(n);
    });
    /* --- counts --- */
    var byKind={}, byDesign=0;
    rep.files.forEach(function(f){ byKind[f.kind]=(byKind[f.kind]||0)+1; if(f.design) byDesign++; });
    rep.counts={byKind:byKind, design:byDesign, total:rep.files.length};
    rep.texts=texts;
    /* --- react native bundle --- */
    if(type.kind==='react-native'){
      var be=entries.filter(function(e){return /(^|\/)index\.android\.bundle$/.test(e.name)})[0];
      if(be && (be.uncompSize||0) < 90*1024*1024){
        try{
          var bb=await zip.read(be);
          rep.bundle=DLBundle.extract(bb);
          rep.bundle.path=be.name;
        }catch(err){ rep.bundleError=String(err); }
      }
    }
    /* --- flutter assets --- */
    if(type.kind==='flutter'){
      var fa=rep.files.filter(function(f){return f.path.indexOf('assets/flutter_assets/')===0});
      var fonts=fa.filter(function(f){return ['ttf','otf','ttc'].indexOf(f.ext)>=0});
      var imgs=fa.filter(function(f){return ['png','jpg','jpeg','webp','gif'].indexOf(f.ext)>=0});
      var lottie=fa.filter(function(f){return f.ext==='json'&&/lottie|anim|assets\//i.test(f.path)});
      rep.flutter={assets:fa,fonts:fonts,images:imgs,lottie:lottie,manifest:null,fontManifest:null};
      var am=fa.find(function(f){return /AssetManifest\.json$/.test(f.path)});
      if(am){ try{ var b=await zip.read(am.entry); rep.flutter.manifest=JSON.parse(new TextDecoder('utf-8').decode(b)); }catch(err){} }
      var fm=fa.find(function(f){return /FontManifest\.json$/.test(f.path)});
      if(fm){ try{ var b2=await zip.read(fm.entry); rep.flutter.fontManifest=JSON.parse(new TextDecoder('utf-8').decode(b2)); }catch(err){} }
    }
    prog(1,'خلص');
    return rep;
  }

  async function readEntry(rep, path){
    var f=rep.files.find(function(x){return x.path===path});
    if(!f) throw new Error('مش موجود');
    var b=await rep.zipRef.read(f.entry);
    return b;
  }
  return {analyze:analyze, classify:classify, guessXmlKind:guessXmlKind, extOf:extOf, baseOf:baseOf, dirOf:dirOf, human:human, readEntry:readEntry, DESIGN_DIRS:DESIGN_DIRS};
})();
/* ================= DESIGN SPEC + CODE ================= */
var DLSpec = (function(){
  function normHex(v){
    if(!v||v[0]!=='#') return null;
    var h=v.slice(1).toUpperCase();
    if(h.length===8) return {argb:'#'+h, rgb:'#'+h.slice(2), alpha:parseInt(h.slice(0,2),16)/255};
    if(h.length===6) return {argb:'#FF'+h, rgb:'#'+h, alpha:1};
    if(h.length===3) return {argb:'#FF'+h[0]+h[0]+h[1]+h[1]+h[2]+h[2], rgb:'#'+h[0]+h[0]+h[1]+h[1]+h[2]+h[2], alpha:1};
    return null;
  }
  function hexToHsl(hex){
    var r=parseInt(hex.slice(1,3),16)/255,g=parseInt(hex.slice(3,5),16)/255,b=parseInt(hex.slice(5,7),16)/255;
    var mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn,s=0,h=0;
    if(d){ s=l>0.5?d/(2-mx-mn):d/(mx+mn);
      if(mx===r) h=((g-b)/d+(g<b?6:0)); else if(mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; }
    return {h:Math.round(h),s:Math.round(s*100),l:Math.round(l*100)};
  }
  function luminance(hex){
    var c=[1,3,5].map(function(i){var v=parseInt(hex.slice(i,i+2),16)/255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});
    return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];
  }
  function contrast(a,b){
    var l1=luminance(a), l2=luminance(b);
    return Math.round(((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05))*100)/100;
  }
  function num(v){ var m=/^(-?[\d.]+)/.exec(v||''); return m?parseFloat(m[1]):null; }

  var LIB_PREFIXES=['abc_','androidx_','design_','m3_','material_','mtrl_','exo_','browser_','cardview_','common_google','biometric_','rns_','btn_','expo','notification_','preference_','cast_','support_','appcompat','md_','tooltip_','placeholder_','navigation_','status_','widget_','snackbar_','bottom_','toolbar_','progress_','badge_','checkbox_','radio_','rating_','seek_','toggle_','autocomplete_','textinput_','floating_','switch_','chip_','slider_','dialog_','alert_','drawer_','search_','menu_','action_','item_','list_','grid_','default_','common_','ic_','about_','tts_','video_','audio_','camera_','location_','map_','login_','signin_','compat_','fastscroll_','aboutlibraries_','exoplayer_','glide_','okhttp_','firebase_','gms_','lifecycle_','recyclerview','coordinator','viewpager','swiperefresh','drawerlayout','vectordrawable','internal_','google_','onesignal_','sentry_','crashlytics_','lottie_','shimmer_','epoxy_','retrofit_','moshi_','sqlite_','room_','media3_','linear_indeterminate_','indeterminate_','circular_','m3expressive_','material3','md3_','expressive_','activity_','fab_','design_','widget_'];
  function isLib(name){
    if(!name) return false;
    var n=String(name).toLowerCase();
    for(var i=0;i<LIB_PREFIXES.length;i++){ if(n.indexOf(LIB_PREFIXES[i])===0) return true; }
    if(n.indexOf('/library/')>=0||n.indexOf('node_modules')>=0) return true;
    if(n.indexOf('material_')>=0||n.indexOf('androidx')>=0||n.indexOf('appcompat')>=0) return true;
    return false;
  }
  function build(rep){
    var spec={colors:[],radii:[],spacing:[],typeScale:[],animations:[],fonts:[],images:{count:0,bytes:0,byExt:{}},styles:[],dimens:[],texts:{},apps:{}};
    var colorUse={};
    function addColor(hex,src,name){
      var n=normHex(hex); if(!n) return;
      var k=n.rgb;
      if(!colorUse[k]) colorUse[k]={argb:n.argb,rgb:n.rgb,alpha:n.alpha,count:0,names:[],sources:{}};
      colorUse[k].count++;
      if(name&&colorUse[k].names.indexOf(name)<0&&colorUse[k].names.length<3) colorUse[k].names.push(name);
      colorUse[k].sources[src]=(colorUse[k].sources[src]||0)+1;
    }
    var radii={}, spaces={}, types={};
    function addNum(bag,val,src,unit){
      if(val===null||!isFinite(val)) return;
      var k=val+(unit||'');
      if(!bag[k]) bag[k]={value:val,unit:unit||'',count:0,sources:{}};
      bag[k].count++; bag[k].sources[src]=(bag[k].sources[src]||0)+1;
    }
    /* --- resource table --- */
    if(rep.table){
      rep.table.packages.forEach(function(pk){
        pk.entries.forEach(function(e){
          if(e.config!=='default') return;
          if(e.type==='color'){
            var n=normHex(e.value);
            if(n) addColor(e.value,'arsc',e.name);
            else if(e.value.indexOf('@ref')===0||/res\/color/.test(e.value)) spec.colors.push({ref:e.name,target:e.value});
          }
          if(e.type==='dimen'){
            var v=num(e.value), unit=e.value.replace(/^[-\d.]+/,'');
            if(v===null) return;
            spec.dimens.push({name:e.name,value:v,unit:unit});
            if(/radius|corner|round/i.test(e.name)) addNum(radii,v,'dimen:'+e.name,unit);
            if(/padding|margin|space|gap|inset|elevation/i.test(e.name)) addNum(spaces,v,'dimen:'+e.name,unit);
            if(/text|font|line/i.test(e.name)) addNum(types,v,'dimen:'+e.name,unit);
          }
          if(e.type==='style'&&e.complex&&/Theme|theme/.test(e.name)) spec.styles.push({name:e.name,parent:e.parent,attrs:(e.map||[]).length});
        });
      });
    }
    /* --- animation resources named by the table (truth), so we never count a file twice or invent one --- */
    var animMap={};
    if(rep.table){ rep.table.packages.forEach(function(pk){ pk.entries.forEach(function(e){
      if(e.config!=='default') return;
      if(e.type!=='anim'&&e.type!=='animator'&&e.type!=='interpolator') return;
      if(typeof e.value==='string'&&/^res\//.test(e.value)) animMap[e.value]=e.name;
    }); }); }
    var hasAnimMap=Object.keys(animMap).length>0;
    /* --- decoded xml files --- */
    rep.files.forEach(function(f){
      if(!f.text) return;
      var t=f.text, m;
      var reColor=/android:(?:textColor|background|backgroundTint|tint|color|colorAccent|colorPrimary|colorPrimaryDark|statusBarColor|navigationBarColor|strokeColor|fillColor|shadowColor|hintTextColor)="(#[0-9a-fA-F]{3,8})"/g;
      while((m=reColor.exec(t))) addColor(m[1],'xml',null);
      var reColor2=/<color\s+name="([^"]+)"[^>]*>\s*([^<]{4,12})\s*<\/color>/g;
      while((m=reColor2.exec(t))) addColor(m[2].trim(),'xml',m[1]);
      var reColor3=/<color[^>]*>([^<]{4,9})<\/color>/g;
      while((m=reColor3.exec(t))) addColor(m[1].trim(),'xml',null);
      /* colours written inline inside a <style> block: the style name + attribute is their real identifier */
      var reStyleBlk=/<style\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/style>/g, sb;
      while((sb=reStyleBlk.exec(t))){
        var sname=sb[1], body=sb[2], am2;
        var reSA=/(?:android:)?([A-Za-z0-9_]+)="(#[0-9a-fA-F]{3,8})"/g;
        while((am2=reSA.exec(body))) addColor(am2[2],'xml',sname+'.'+am2[1]);
      }
      /* dimens written in values XML, not only the resource table */
      var reDimen=/<dimen\s+name="([^"]+)"[^>]*>\s*([-\d.]+)\s*(dp|dip|sp|px|pt|in|mm)?\s*<\/dimen>/g, dm3;
      while((dm3=reDimen.exec(t))){
        var dv=parseFloat(dm3[2]); if(!isFinite(dv)) continue;
        var du=(dm3[3]||'dp').replace('dip','dp');
        spec.dimens.push({name:dm3[1],value:dv,unit:du});
        if(/radius|corner|round/i.test(dm3[1])) addNum(radii,dv,'dimen:'+dm3[1],du);
        if(/padding|margin|space|gap|inset|elevation/i.test(dm3[1])) addNum(spaces,dv,'dimen:'+dm3[1],du);
        if(/text|font|line/i.test(dm3[1])) addNum(types,dv,'dimen:'+dm3[1],du);
      }
      var reRad=/android:(?:radius|topLeftRadius|topRightRadius|bottomLeftRadius|bottomRightRadius)="([^"]+)"/g;
      while((m=reRad.exec(t))) addNum(radii,num(m[1]),'xml:'+DLApp.baseOf(f.path),m[1].replace(/^[-\d.]+/,''));
      var rePad=/android:(?:padding|paddingLeft|paddingRight|paddingTop|paddingBottom|paddingStart|paddingEnd|layout_margin\w*)="([^"]+)"/g;
      while((m=rePad.exec(t))) addNum(spaces,num(m[1]),'xml:'+DLApp.baseOf(f.path),m[1].replace(/^[-\d.]+/,''));
      var reTs=/android:textSize="([^"]+)"/g;
      while((m=reTs.exec(t))) addNum(types,num(m[1]),'xml',m[1].replace(/^[-\d.]+/,''));
      var animRootM=/^\s*(?:<\?xml[^>]*\?>\s*)?<([A-Za-z][\w:.-]*)/.exec(t);
      var animRoot=animRootM?animRootM[1]:'';
      var ANIM_ROOTS=['set','alpha','translate','scale','rotate','objectAnimator','valueAnimator','pathInterpolator','accelerateInterpolator','decelerateInterpolator','overshootInterpolator','anticipateInterpolator','bounceInterpolator','linearInterpolator','cycleInterpolator'];
      var isAnimFile = hasAnimMap ? !!animMap[f.path] : ((f.xmlKind==='anim'||f.xmlKind==='animator'||f.xmlKind==='interpolator')&&ANIM_ROOTS.indexOf(animRoot)>=0);
      if(isAnimFile){
        var durs=[], dm, reD=/android:duration="(\d+)"/g;
        while((dm=reD.exec(t))) durs.push(parseInt(dm[1],10));
        var interps=[], im, reI=/android:interpolator="([^"]+)"/g;
        /* android.R.interpolator ids (0x010c00xx). Anything we cannot name is dropped, not printed as hex. */
        var INTERP_IDS={0x010c0000:'accelerateDecelerate',0x010c0001:'accelerate',0x010c0002:'anticipate',0x010c0003:'anticipateOvershoot',0x010c0004:'bounce',0x010c0005:'cycle',0x010c0006:'decelerate',0x010c0007:'linear',0x010c0008:'overshoot'};
        while((im=reI.exec(t))){
          var iv=im[1].replace('@android:anim/','').replace('@android:interpolator/','');
          var idm=/^@ref\/0x([0-9a-fA-F]{8})$/.exec(iv);
          if(idm){ iv=INTERP_IDS[parseInt(idm[1],16)]||''; }
          if(/0x|^@|\?attr|\?\?/.test(iv)) iv='';
          if(iv&&interps.indexOf(iv)<0) interps.push(iv);
        }
        var kinds=[], km, reK=/<(alpha|translate|scale|rotate|set|objectAnimator|valueAnimator|pathInterpolator|decelerateInterpolator|accelerateInterpolator|overshootInterpolator|bounceInterpolator|anticipateInterpolator|linearInterpolator)/g;
        while((km=reK.exec(t))) if(kinds.indexOf(km[1])<0) kinds.push(km[1]);
        var pe=/<pathInterpolator[^>]*android:controlX1="([^"]+)"[^>]*android:controlY1="([^"]+)"[^>]*android:controlX2="([^"]+)"[^>]*android:controlY2="([^"]+)"/.exec(t);
        spec.animations.push({
          path:f.path,label:f.label,resName:animMap[f.path]||'',kind:f.xmlKind,durations:durs,interpolators:interps,types:kinds,
          cubic:pe?[pe[1],pe[2],pe[3],pe[4]]:null, size:f.size
        });
      }
    });
    /* --- fonts + images --- */
    rep.files.forEach(function(f){
      if(f.kind==='font') spec.fonts.push({path:f.path,size:f.size});
      if(f.kind==='image'){ spec.images.count++; spec.images.bytes+=f.size; spec.images.byExt[f.ext]=(spec.images.byExt[f.ext]||0)+1; }
    });
    /* --- react native bundle values: these are the app's own numbers --- */
    if(rep.bundle){
      rep.bundle.colors.slice(0,24).forEach(function(c){
        var k=c.hex;
        var existed=!!colorUse[k];
        if(!existed) colorUse[k]={argb:'#FF'+c.hex.slice(1),rgb:c.hex,alpha:1,count:0,names:[],sources:{},codeOnly:true};
        colorUse[k].count+=c.count;
        colorUse[k].sources.bundle=(colorUse[k].sources.bundle||0)+1;
        if(!colorUse[k].names.length){
          var kn=c.keys?Object.keys(c.keys).sort(function(a,b){return c.keys[b]-c.keys[a]})[0]:'';
          if(kn) colorUse[k].names.push('RN.'+kn);
        }
      });
      rep.bundle.numbers.forEach(function(n){
        if(/fontSize/.test(n.key)) addNum(types,n.value,'bundle:'+n.key,'sp');
        else if(/Radius/i.test(n.key)) addNum(radii,n.value,'bundle:'+n.key,'dp');
        else if(/padding|margin|gap|width|height/i.test(n.key)) addNum(spaces,n.value,'bundle:'+n.key,'dp');
      });
      spec.bundle=rep.bundle;
      spec.codeFonts=(rep.bundle.fonts||[]).map(function(f){return f.name});
    }
    spec.colors=Object.keys(colorUse).map(function(k){return colorUse[k]}).sort(function(a,b){return b.count-a.count}).slice(0,40);
    spec.colors.forEach(function(c){
      c.hsl=hexToHsl(c.rgb);
      var nm=(c.names&&c.names[0])||'';
      c.lib = nm?isLib(nm):false;
      if(c.sources&&c.sources.bundle) c.lib=false;
      /* a colour with no resource name that only exists in the JS bundle is a code string, not a design token */
      c.codeOnly = !!c.codeOnly || (!nm && !!(c.sources&&c.sources.bundle));
      var src=c.sources||{};
      c.prov = (src.arsc?'resource':(src.xml?'xml':(src.bundle?'code':'unknown')));
      /* very saturated pure primaries are the usual giveaway of debug/placeholder strings */
      var hsl=c.hsl;
      c.suspect = !!(c.codeOnly && hsl && hsl.s>=95 && (hsl.l<=12||hsl.l>=50) && (hsl.h<15||Math.abs(hsl.h-120)<25||Math.abs(hsl.h-240)<25||Math.abs(hsl.h-300)<25));
    });
    spec.appColors=spec.colors.filter(function(c){return !c.lib && !c.codeOnly});
    spec.codeColors=spec.colors.filter(function(c){return c.codeOnly});
    spec.libColors=spec.colors.filter(function(c){return c.lib});
    var okUnit=function(u){ return u==='dp'||u==='px'||u==='sp'||u===''; };
    spec.radii=Object.keys(radii).map(function(k){return radii[k]})
      .filter(function(r){return okUnit(r.unit)&&r.value>=1&&r.value<=80})
      .sort(function(a,b){return a.value-b.value});
    spec.spacing=Object.keys(spaces).map(function(k){return spaces[k]})
      .filter(function(r){return okUnit(r.unit)&&r.value>=0&&r.value<=120})
      .sort(function(a,b){return b.count-a.count||a.value-b.value});
    spec.typeScale=Object.keys(types).map(function(k){return types[k]})
      .filter(function(r){return r.unit==='sp'&&r.value>=6&&r.value<=72})
      .sort(function(a,b){return a.value-b.value});
    spec.dimens.forEach(function(d){ d.lib=isLib(d.name); });
    spec.dimens.sort(function(a,b){return a.value-b.value});
    spec.animations.forEach(function(a){ a.lib=isLib(a.resName||a.path.split('/').pop()); });
    spec.animations.sort(function(a,b){return a.path.localeCompare(b.path)});
    return spec;
  }

  function attrName(id){
    if(DLAxml.ATTRS[id]) return 'android:'+DLAxml.ATTRS[id];
    return 'attr_0x'+('00000000'+id.toString(16)).slice(-8);
  }
  function synthXml(rep, kind, filter){
    var lines=['<?xml version="1.0" encoding="utf-8"?>'];
    var rows=[];
    if(rep.table){
      var seenName={};
      rep.table.packages.forEach(function(pk){
        pk.entries.forEach(function(e){
          if(e.config!=='default') return;
          var keep=!filter||filter(e.name);
          if(!keep) return;
          /* a variant config mislabelled as default must not invent a value: first entry per name wins */
          var key=e.type+'/'+e.name;
          if(kind==='colors'||kind==='dimens'){ if(seenName[key]) return; seenName[key]=1; }
          if(kind==='colors'&&e.type==='color'&&/^#/.test(e.value)){
            var nn=normHex(e.value);
            if(nn) rows.push({name:e.name,body:'<color name="'+e.name+'">'+(nn.alpha<1?nn.argb:nn.rgb)+'</color>'});
          }
          if(kind==='dimens'&&e.type==='dimen'&&/^[-\d.]+(dp|sp|px|pt|in|mm)$/.test(e.value)) rows.push({name:e.name,body:'<dimen name="'+e.name+'">'+e.value+'</dimen>'});
          if(kind==='bools'&&e.type==='bool') rows.push({name:e.name,body:'<bool name="'+e.name+'">'+e.value+'</bool>'});
          if(kind==='integers'&&e.type==='integer') rows.push({name:e.name,body:'<integer name="'+e.name+'">'+e.value+'</integer>'});
          if(kind==='styles'&&e.type==='style'&&e.complex){
            var body='<style name="'+e.name+'"'+(e.parent?' parent="'+DLArsc.hex(e.parent)+'"':'')+'>';
            (e.map||[]).forEach(function(m){ body+='\n        <item name="'+attrName(m.name)+'">'+m.value+'</item>'; });
            body+='\n    </style>';
            rows.push({name:e.name,body:body});
          }
          if(kind==='strings'&&e.type==='string') rows.push({name:e.name,body:'<string name="'+e.name+'">'+String(e.value).replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</string>'});
        });
      });
    }
    rows.sort(function(a,b){return a.name.localeCompare(b.name)});
    var seen={}, out=[];
    rows.forEach(function(r){ if(seen[r.name]) return; seen[r.name]=1; out.push('    '+r.body); });
    lines.push('<!-- '+out.length+' عنصر — مفكوك من resources.arsc -->');
    lines.push('<resources>');
    out.forEach(function(l){ lines.push(l); });
    lines.push('</resources>');
    return lines.join('\n');
  }

  function dartColor(c){ return 'Color(0x'+c.argb.slice(1)+')'; }
  function safeName(s){ return String(s||'').replace(/[^A-Za-z0-9_]/g,'_').replace(/^(\d)/,'_$1'); }
  function flutterCode(spec, rep){
    var L=[];
    L.push('// عدسة التصميم — كود Flutter من تصميم '+(rep&&rep.type?rep.type.label:'التطبيق'));
    L.push('// الألوان والأبعاد دي مأخوذة من الملف نفسه (مش تقديرات).');
    L.push("import 'package:flutter/material.dart';");
    L.push('');
    L.push('class DesignTokens {');
    L.push('  DesignTokens._();');
    L.push('');
    spec.colors.slice(0,14).forEach(function(c,i){
      var nm=c.names&&c.names.length?safeName(c.names[0]):('color'+i);
      if(/^\d/.test(nm)) nm='c_'+nm;
      L.push('  static const Color '+nm+' = '+dartColor(c)+'; // '+(c.rgb)+' ×'+c.count);
    });
    L.push('');
    var rad=spec.radii.filter(function(r){return r.unit==='dp'||r.unit===''});
    if(rad.length){
      L.push('  // الحواف (dp)');
      rad.slice(0,8).forEach(function(r,i){ L.push('  static const double radius'+i+' = '+r.value+';'); });
      L.push('  static const BorderRadius cardRadius = BorderRadius.all(Radius.circular('+rad[Math.min(rad.length-1,Math.floor(rad.length/2))].value+'));');
      L.push('');
    }
    var sp=spec.spacing.filter(function(s){return s.unit==='dp'||s.unit===''}).slice(0,8);
    if(sp.length){
      L.push('  // المسافات والحشو (dp)');
      sp.forEach(function(s,i){ L.push('  static const double space'+i+' = '+s.value+';'); });
      L.push('  static const EdgeInsets pagePadding = EdgeInsets.all('+sp[0].value+');');
      L.push('');
    }
    var ts=spec.typeScale.filter(function(t){return t.unit==='sp'}).slice(0,10);
    if(ts.length){
      L.push('  // أحجام الخط (sp)');
      ts.forEach(function(t,i){ L.push('  static const double font'+i+' = '+t.value+';'); });
      L.push('');
    }
    L.push('  static ThemeData theme() {');
    L.push('    final base = ThemeData.dark(useMaterial3: true);');
    L.push('    return base.copyWith(');
    if(spec.colors.length) L.push('      scaffoldBackgroundColor: '+dartColor(spec.colors[0])+',');
    if(spec.colors.length>1) L.push('      primaryColor: '+dartColor(spec.colors[1])+',');
    L.push('      colorScheme: ColorScheme.fromSeed(');
    if(spec.colors.length) L.push('        seedColor: '+dartColor(spec.colors[0])+',');
    L.push('        brightness: Brightness.dark,');
    L.push('      ),');
    L.push('      textTheme: base.textTheme.apply(');
    if(spec.colors.length) L.push('        bodyColor: '+dartColor(spec.colors[0])+',');
    L.push('      ),');
    L.push('    );');
    L.push('  }');
    L.push('}');
    if(spec.animations.length){
      L.push('');
      L.push('// أنيميشن مقروء من ملفات anim/ — المدة والمنحنى من الملف نفسه');
      spec.animations.slice(0,6).forEach(function(a,i){
        var dur=a.durations.length?Math.max.apply(null,a.durations):300;
        var curve=curveFor(a.interpolators[0]||'');
        var nm=safeName((a.path.split('/').pop()||('anim'+i)).replace(/\.xml$/,''));
        L.push('class Anim_'+nm+' {');
        L.push('  static const Duration duration = Duration(milliseconds: '+dur+');');
        L.push('  static const Curve curve = '+curve+';');
        L.push('}');
      });
    }
    return L.join('\n');
  }
  function curveFor(name){
    var n=(name||'').toLowerCase();
    if(n.indexOf('decelerate')>=0) return 'Curves.decelerate';
    if(n.indexOf('accelerate')>=0&&n.indexOf('decelerate')<0) return 'Curves.easeIn';
    if(n.indexOf('overshoot')>=0) return 'Curves.easeOutBack';
    if(n.indexOf('bounce')>=0) return 'Curves.bounceOut';
    if(n.indexOf('anticipate')>=0) return 'Curves.easeInBack';
    if(n.indexOf('linear')>=0) return 'Curves.linear';
    if(n.indexOf('fast_out_slow_in')>=0||n.indexOf('fastoutslowin')>=0) return 'Curves.fastOutSlowIn';
    if(n.indexOf('ease_in_out')>=0) return 'Curves.easeInOut';
    if(n.indexOf('ease_out')>=0) return 'Curves.easeOut';
    if(n.indexOf('ease_in')>=0) return 'Curves.easeIn';
    return 'Curves.easeInOut';
  }
  function safeKey(i){ return 'c'+(i+1); }
  function cssTokens(spec){
    var L=[];
    L.push('/* عدسة التصميم — متغيرات CSS من تصميم التطبيق */');
    L.push(':root{');
    spec.colors.slice(0,16).forEach(function(c,i){
      L.push('  --'+safeKey(i)+': '+c.rgb+';'+(c.names&&c.names[0]?' /* '+c.names[0]+' */':''));
    });
    spec.radii.slice(0,8).forEach(function(r,i){ L.push('  --radius-'+(i+1)+': '+r.value+'px;'); });
    spec.spacing.slice(0,8).forEach(function(r,i){ L.push('  --space-'+(i+1)+': '+r.value+'px;'); });
    spec.typeScale.slice(0,10).forEach(function(t,i){ L.push('  --font-'+(i+1)+': '+t.value+'px;'); });
    L.push('}');
    L.push('');
    L.push('.card{');
    if(spec.colors.length>1) L.push('  background: var(--c2);');
    if(spec.radii.length) L.push('  border-radius: var(--radius-'+Math.min(spec.radii.length,Math.ceil(spec.radii.length/2))+');');
    if(spec.spacing.length) L.push('  padding: var(--space-1);');
    L.push('}');
    L.push('body{');
    if(spec.colors.length) L.push('  background: var(--c1);');
    L.push('  color: #FFFFFF;');
    if(spec.typeScale.length) L.push('  font-size: var(--font-'+Math.min(spec.typeScale.length,4)+');');
    L.push('}');
    return L.join('\n');
  }
  function rnStyles(spec, bundle){
    var L=[];
    L.push("// عدسة التصميم — React Native StyleSheet من تصميم التطبيق");
    L.push("import { StyleSheet } from 'react-native';");
    L.push('');
    L.push('export const colors = {');
    spec.colors.slice(0,16).forEach(function(c,i){
      var nm=(c.names&&c.names[0]?safeName(c.names[0].replace(/^RN\./,'rn_')):safeKey(i));
      L.push('  '+nm+": '"+c.rgb+"',");
    });
    L.push('};');
    L.push('');
    L.push('export const radius = {');
    spec.radii.slice(0,8).forEach(function(r,i){ L.push('  r'+(i+1)+': '+r.value+','); });
    L.push('};');
    L.push('');
    L.push('export const spacing = {');
    spec.spacing.slice(0,8).forEach(function(r,i){ L.push('  s'+(i+1)+': '+r.value+','); });
    L.push('};');
    L.push('');
    L.push('export const styles = StyleSheet.create({');
    L.push('  screen: {');
    if(spec.colors.length) L.push('    backgroundColor: colors.'+(spec.colors[0].names&&spec.colors[0].names[0]?safeName(spec.colors[0].names[0].replace(/^RN\./,'rn_')):safeKey(0))+',');
    L.push('    flex: 1,');
    L.push('  },');
    L.push('  card: {');
    if(spec.colors.length>1) L.push('    backgroundColor: colors.'+(spec.colors[1].names&&spec.colors[1].names[0]?safeName(spec.colors[1].names[0].replace(/^RN\./,'rn_')):safeKey(1))+',');
    if(spec.radii.length) L.push('    borderRadius: radius.r'+Math.min(spec.radii.length,Math.ceil(spec.radii.length/2))+',');
    if(spec.spacing.length) L.push('    padding: spacing.s1,');
    L.push('  },');
    L.push('  title: {');
    if(spec.typeScale.length) L.push('    fontSize: '+(spec.typeScale[spec.typeScale.length-1]||{}).value+',');
    L.push("    fontWeight: '700',");
    L.push('  },');
    L.push('  body: {');
    if(spec.typeScale.length) L.push('    fontSize: '+(spec.typeScale[Math.floor(spec.typeScale.length/2)]||{}).value+',');
    L.push('  },');
    L.push('});');
    return L.join('\n');
  }
  function manifest(spec, rep, files){
    var L=['عدسة التصميم — محتويات الحزمة',''];
    L.push('نوع التطبيق: '+(rep&&rep.type?rep.type.label:''));
    L.push('ملفات: '+files.length);
    L.push('');
    var byDir={};
    files.forEach(function(f){ var d=f.name.indexOf('/')>=0?f.name.split('/')[0]:'(الجذر)'; (byDir[d]=byDir[d]||[]).push(f); });
    Object.keys(byDir).sort().forEach(function(d){
      L.push('['+d+']  '+byDir[d].length+' ملف');
      byDir[d].slice(0,12).forEach(function(f){ L.push('  - '+f.name); });
      if(byDir[d].length>12) L.push('  … و'+(byDir[d].length-12)+' كمان');
      L.push('');
    });
    return L.join('\n');
  }
  return {build:build, synthXml:synthXml, isLib:isLib, flutterCode:flutterCode, cssTokens:cssTokens, rnStyles:rnStyles, manifest:manifest, normHex:normHex, hexToHsl:hexToHsl, contrast:contrast, curveFor:curveFor};
})();
