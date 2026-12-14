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
  return {decode:decode,toXml:toXml,isBinary:isBinary,ATTRS:ATTRS,FW_ATTRS:FW_ATTRS,ANDROID_NS:ANDROID_NS,setFwRes:setFwRes};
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
/* ================= STILL IMAGE ANALYSIS ================= */
var DLImg = (function(){
  function dist(a,b){ var dr=a[0]-b[0],dg=a[1]-b[1],db=a[2]-b[2]; return Math.sqrt(dr*dr+dg*dg+db*db); }
  function hex(r,g,b){ return '#'+[r,g,b].map(function(v){return Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')}).join('').toUpperCase(); }
  function lum(r,g,b){ return 0.2126*r+0.7152*g+0.0722*b; }
  function downscale(img, maxW){
    var w=img.width,h=img.height;
    if(w<=maxW) return {data:img.data,width:w,height:h,f:1};
    var f=w/maxW, nw=Math.round(w/f), nh=Math.round(h/f);
    var out=new Uint8ClampedArray(nw*nh*4);
    for(var y=0;y<nh;y++){
      for(var x=0;x<nw;x++){
        var sx=Math.min(w-1,Math.round(x*f)), sy=Math.min(h-1,Math.round(y*f));
        var si=(sy*w+sx)*4, di=(y*nw+x)*4;
        out[di]=img.data[si]; out[di+1]=img.data[si+1]; out[di+2]=img.data[si+2]; out[di+3]=255;
      }
    }
    return {data:out,width:nw,height:nh,f:f};
  }
  function palette(img,k){
    k=k||10;
    var d=img.data,w=img.width,h=img.height;
    var step=Math.max(1,Math.floor(Math.sqrt(w*h/50000)));
    var buckets={};
    for(var y=0;y<h;y+=step) for(var x=0;x<w;x+=step){
      var i=(y*w+x)*4, a=d[i+3]; if(a<40) continue;
      var key=((d[i]>>3)<<10)|((d[i+1]>>3)<<5)|(d[i+2]>>3);
      var b=buckets[key];
      if(!b){ b={n:0,r:0,g:0,b:0}; buckets[key]=b; }
      b.n++; b.r+=d[i]; b.g+=d[i+1]; b.b+=d[i+2];
    }
    var arr=Object.keys(buckets).map(function(key){
      var b=buckets[key]; return {n:b.n,r:b.r/b.n,g:b.g/b.n,b:b.b/b.n};
    }).sort(function(a,b){return b.n-a.n});
    if(!arr.length) return [];
    var total=arr.reduce(function(s,c){return s+c.n},0);
    var boxes=[arr];
    while(boxes.length<k){
      var bi=-1,best=-1;
      boxes.forEach(function(bx,i){
        if(bx.length<2) return;
        var mn=[255,255,255],mx=[0,0,0];
        bx.forEach(function(c){ mn[0]=Math.min(mn[0],c.r);mx[0]=Math.max(mx[0],c.r);mn[1]=Math.min(mn[1],c.g);mx[1]=Math.max(mx[1],c.g);mn[2]=Math.min(mn[2],c.b);mx[2]=Math.max(mx[2],c.b); });
        var range=Math.max(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])*Math.log(bx.reduce(function(s,c){return s+c.n},0)+1);
        if(range>best){best=range;bi=i;}
      });
      if(bi<0) break;
      var box=boxes.splice(bi,1)[0];
      var ch=0, mn=[255,255,255],mx=[0,0,0];
      box.forEach(function(c){ mn[0]=Math.min(mn[0],c.r);mx[0]=Math.max(mx[0],c.r);mn[1]=Math.min(mn[1],c.g);mx[1]=Math.max(mx[1],c.g);mn[2]=Math.min(mn[2],c.b);mx[2]=Math.max(mx[2],c.b); });
      var rr=[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]];
      ch=rr[0]>=rr[1]&&rr[0]>=rr[2]?0:(rr[1]>=rr[2]?1:2);
      box.sort(function(a,b){return (ch===0?a.r:a.g)-(ch===0?b.r:b.g)});
      var half=0, sum=box.reduce(function(s,c){return s+c.n},0)/2, acc=0, cut=0;
      for(var i=0;i<box.length;i++){ acc+=box[i].n; if(acc>=sum){cut=i+1;break;} }
      cut=Math.max(1,Math.min(box.length-1,cut));
      boxes.push(box.slice(0,cut)); boxes.push(box.slice(cut));
    }
    var out=boxes.filter(function(b){return b.length}).map(function(bx){
      var n=0,r=0,g=0,bl=0;
      bx.forEach(function(c){n+=c.n;r+=c.r*c.n;g+=c.g*c.n;bl+=c.b*c.n;});
      return {n:n,share:n/total,rgb:[Math.round(r/n),Math.round(g/n),Math.round(bl/n)]};
    }).sort(function(a,b){return b.n-a.n});
    out.forEach(function(c){ c.hex=hex(c.rgb[0],c.rgb[1],c.rgb[2]); });
    return out;
  }
  function maskFor(small,palIdx,pal,tol){
    var w=small.width,h=small.height,d=small.data;
    var m=new Uint8Array(w*h);
    var target=pal[palIdx].rgb;
    for(var i=0,p=0;i<w*h;i++,p+=4){
      var c=[d[p],d[p+1],d[p+2]];
      m[i]= dist(c,target)<=tol?1:0;
    }
    return m;
  }
  function closeMask(m,w,h,r){
    var out=new Uint8Array(m), tmp=new Uint8Array(m.length);
    function dil(src,dst){
      for(var y=0;y<h;y++)for(var x=0;x<w;x++){
        var v=0;
        for(var dy=-r;dy<=r&&!v;dy++)for(var dx=-r;dx<=r;dx++){
          var yy=y+dy, xx=x+dx;
          if(yy<0||xx<0||yy>=h||xx>=w) continue;
          if(src[yy*w+xx]){v=1;break;}
        }
        dst[y*w+x]=v;
      }
    }
    function ero(src,dst){
      for(var y=0;y<h;y++)for(var x=0;x<w;x++){
        var v=1;
        for(var dy=-r;dy<=r&&v;dy++)for(var dx=-r;dx<=r;dx++){
          var yy=y+dy, xx=x+dx;
          if(yy<0||xx<0||yy>=h||xx>=w){ v=0; break; }
          if(!src[yy*w+xx]){v=0;break;}
        }
        dst[y*w+x]=v;
      }
    }
    dil(out,tmp); ero(tmp,out);
    return out;
  }
  function components(m,w,h,minArea){
    var seen=new Uint8Array(w*h), comps=[];
    for(var i=0;i<w*h;i++){
      if(!m[i]||seen[i]) continue;
      var stack=[i], area=0, x0=1e9,y0=1e9,x1=-1,y1=-1;
      seen[i]=1;
      while(stack.length){
        var p=stack.pop(), py=Math.floor(p/w), px=p-py*w;
        area++;
        if(px<x0)x0=px; if(px>x1)x1=px; if(py<y0)y0=py; if(py>y1)y1=py;
        var nb=[p-1,p+1,p-w,p+w];
        for(var k=0;k<4;k++){
          var q=nb[k];
          if(q<0||q>=w*h) continue;
          if(k<2 && Math.abs(Math.floor(q/w)-py)>0) continue;
          if(m[q]&&!seen[q]){ seen[q]=1; stack.push(q); }
        }
      }
      if(area>=minArea) comps.push({x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,area:area});
    }
    return comps.sort(function(a,b){return b.area-a.area});
  }
  function radiusAt(m,w,h,box,cx,cy,dx,dy){
    var maxT=Math.min(box.w,box.h)/2;
    for(var t=0;t<maxT;t++){
      var x=cx+dx*t, y=cy+dy*t;
      if(x<0||y<0||x>=w||y>=h) break;
      var hit=false;
      for(var oy=-1;oy<=1&&!hit;oy++)for(var ox=-1;ox<=1;ox++){
        var xx=x+ox, yy=y+oy;
        if(xx>=0&&yy>=0&&xx<w&&yy<h&&m[yy*w+xx]){hit=true;break;}
      }
      if(hit) return t*3.414;
    }
    return 0;
  }
  function analyze(img,opts){
    opts=opts||{};
    var scale=opts.scale||1;              /* image px per logical dp */
    var small=downscale(img, opts.maxW||420);
    var f=small.f;                        /* small px per image px */
    var pal=palette(small,12);
    var bg=pal[0];
    var sd0=small.data;
    var elements=[];
    /* --- element detector: one palette colour at a time, closed to bridge text holes --- */
    var minArea=Math.round(small.width*small.height*0.006);
    pal.slice(1,7).forEach(function(c,ci){
      ci=ci+1;
      if(c.share<0.012) return;
      var m=maskFor(small,ci,pal,22);
      m=closeMask(m,small.width,small.height,8);
      var comps=components(m,small.width,small.height,minArea).slice(0,3);
      comps.forEach(function(bx){
        var bw=bx.w, bh=bx.h;
        var fill=bx.area/(bw*bh);
        if(fill<0.42||bw<small.width*0.25||bh<18) return;
        /* touching three or more edges = it is the page background, not an element */
        var touch=(bx.x<=1?1:0)+(bx.y<=1?1:0)+(bx.x+bw>=small.width-1?1:0)+(bx.y+bh>=small.height-1?1:0);
        if(touch>=3) return;
        var rTL=radiusAt(m,small.width,small.height,bx,bx.x,bx.y,1,1);
        var rTR=radiusAt(m,small.width,small.height,bx,bx.x+bw-1,bx.y,-1,1);
        var rBL=radiusAt(m,small.width,small.height,bx,bx.x,bx.y+bh-1,1,-1);
        var rBR=radiusAt(m,small.width,small.height,bx,bx.x+bw-1,bx.y+bh-1,-1,-1);
        var rads=[rTL,rTR,rBL,rBR].filter(function(v){return v>0}).sort(function(a2,b2){return a2-b2});
        var radius=rads.length?rads[Math.floor(rads.length/2)]:0;
        function toDp(v){ return Math.round((v*f)/scale*10)/10; }
        elements.push({
          x:Math.round(bx.x*f),y:Math.round(bx.y*f),
          w:Math.round(bw*f),h:Math.round(bh*f),
          fill:Math.round(fill*100)/100,
          fillColor:c.hex,
          radiusDp:toDp(radius),
          radiusPx:Math.round(radius*f),
          isPill: radius>0 && Math.abs(radius-bh/2)<3
        });
      });
    });
    /* dedupe overlapping elements, keep biggest */
    elements.sort(function(a,b){return b.w*b.h-a.w*a.h});
    var kept=[];
    elements.forEach(function(e){
      var over=kept.some(function(k){
        var x0=Math.max(e.x,k.x), y0=Math.max(e.y,k.y), x1=Math.min(e.x+e.w,k.x+k.w), y1=Math.min(e.y+e.h,k.y+k.h);
        if(x1<=x0||y1<=y0) return false;
        var inter=(x1-x0)*(y1-y0);
        return inter>0.6*Math.min(e.w*e.h,k.w*k.h);
      });
      if(!over) kept.push(e);
    });
    kept=kept.slice(0,8);
    /* padding: inside each element, distance to first non-fill pixel */
    var d=img.data, W=img.width, H=img.height;
    kept.forEach(function(e){
      var c=pal.filter(function(p){return p.hex===e.fillColor})[0]||bg;
      function isFill(x,y){ var i=((y*W+x)*4); return dist([d[i],d[i+1],d[i+2]],c.rgb)<38; }
      var pad=[0,0,0,0], lim=Math.min(60,Math.floor(Math.min(e.w,e.h)/2));
      for(var k=0;k<lim;k++){ if(!isFill(e.x+k, e.y+Math.floor(e.h/2))){ pad[3]=k; break; } }
      for(var k2=0;k2<lim;k2++){ if(!isFill(e.x+Math.floor(e.w/2), e.y+k2)){ pad[0]=k2; break; } }
      for(var k3=0;k3<lim;k3++){ if(!isFill(e.x+e.w-1-k3, e.y+Math.floor(e.h/2))){ pad[2]=k3; break; } }
      for(var k4=0;k4<lim;k4++){ if(!isFill(e.x+Math.floor(e.w/2), e.y+e.h-1-k4)){ pad[1]=k4; break; } }
      e.paddingDp=pad.map(function(v){return Math.round(v/scale)});
      /* shadow profile outside the element */
      var prof={t:0,r:0,b:0,l:0,peak:0};
      var bgL=lum(bg.rgb[0],bg.rgb[1],bg.rgb[2]);
      ['t','r','b','l'].forEach(function(side){
        var extent=0, peak=0;
        for(var q=1;q<=48;q++){
          var x,y;
          if(side==='t'){ x=e.x+Math.floor(e.w/2); y=e.y-q; }
          else if(side==='b'){ x=e.x+Math.floor(e.w/2); y=e.y+e.h-1+q; }
          else if(side==='l'){ x=e.x-q; y=e.y+Math.floor(e.h/2); }
          else { x=e.x+e.w-1+q; y=e.y+Math.floor(e.h/2); }
          if(x<0||y<0||x>=W||y>=H) break;
          var i2=(y*W+x)*4, L=lum(d[i2],d[i2+1],d[i2+2]);
          var delta=bgL-L;
          if(Math.abs(delta)>3){ extent=q; peak=Math.max(peak,Math.abs(delta)); }
        }
        prof[side]=Math.round(extent/scale);
        prof.peak=Math.max(prof.peak,peak);
      });
      var spread=Math.max(prof.t,prof.b,prof.r,prof.l);
      e.shadow=spread>2?{
        blurDp:Math.round(spread*0.7),
        offsetYDp:Math.round((prof.b-prof.t)/2),
        strength:Math.round(prof.peak)/255
      }:null;
    });
    /* text lines: rows with many ink transitions */
    var lines=[], sw=small.width, sh=small.height, sd=small.data;
    var bgc=bg.rgb;
    var rowInfo=[];
    for(var y=0;y<sh;y++){
      var ink=0, runs=0, prev=0, inkPix=[];
      for(var x=0;x<sw;x++){
        var p2=(y*sw+x)*4;
        var isInk=dist([sd[p2],sd[p2+1],sd[p2+2]],bgc)>70;
        if(isInk){ ink++; if(!prev) runs++; prev=1; inkPix.push(x); }
        else prev=0;
      }
      rowInfo.push({ink:ink,runs:runs,ratio:ink/sw});
    }
    var cur=null;
    for(var yy=0;yy<sh;yy++){
      var ri=rowInfo[yy];
      var isText=ri.ink>2 && ri.runs>=4 && ri.ratio<0.72;
      if(isText){
        if(!cur) cur={y0:yy,y1:yy,maxInk:0};
        cur.y1=yy; cur.maxInk=Math.max(cur.maxInk,ri.ink);
      }else if(cur){
        if(cur.y1-cur.y0>=2){ lines.push(cur); }
        cur=null;
      }
    }
    if(cur&&cur.y1-cur.y0>=2) lines.push(cur);
    var textLines=lines.slice(0,24).map(function(l){
      var hpx=(l.y1-l.y0+1)/f;
      var sizeDp=Math.round((hpx/0.72)/scale*10)/10;
      return {y:Math.round(l.y0/f),heightPx:Math.round(hpx),sizeDp:sizeDp};
    });
    /* spacing: vertical gaps between kept elements */
    var gaps=[];
    var sorted=kept.slice().sort(function(a,b){return a.y-b.y});
    for(var i=0;i<sorted.length-1;i++){
      var a=sorted[i], b=sorted[i+1];
      var gap=b.y-(a.y+a.h);
      if(gap>0&&gap<220) gaps.push(Math.round(gap/scale));
    }
    var counts={}; gaps.forEach(function(g){ if(g>=2) counts[g]=(counts[g]||0)+1; });
    var gapList=Object.keys(counts).map(function(k){return {value:+k,count:counts[k]}}).sort(function(a,b){return b.count-a.count||a.value-b.value}).slice(0,8);
    /* contrast pairs: text color vs background */
    var inkColors={};
    for(var y3=0;y3<sh;y3++){
      for(var x3=0;x3<sw;x3++){
        var p3=(y3*sw+x3)*4;
        if(dist([sd[p3],sd[p3+1],sd[p3+2]],bgc)>70){
          var hx=hex(sd[p3],sd[p3+1],sd[p3+2]);
          inkColors[hx]=(inkColors[hx]||0)+1;
        }
      }
    }
    var inkTop=Object.keys(inkColors).sort(function(a,b){return inkColors[b]-inkColors[a]}).slice(0,4).map(function(h){
      function L(hh){ var r=parseInt(hh.slice(1,3),16)/255,g=parseInt(hh.slice(3,5),16)/255,b=parseInt(hh.slice(5,7),16)/255; return 0.2126*r+0.7152*g+0.0722*b; }
      var l1=L(h), l2=L(bg.hex);
      return {hex:h, ratio:Math.round(((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05))*100)/100};
    });
    return {
      width:img.width,height:img.height,scale:scale,
      palette:pal.slice(0,10).map(function(c){return {hex:c.hex,share:Math.round(c.share*1000)/10,rgb:c.rgb}}),
      background:bg.hex,
      elements:kept,
      radii:kept.map(function(e){return e.radiusDp}).filter(function(v){return v>0}),
      gaps:gapList,
      textLines:textLines,
      textSizes:Array.from(new Set(textLines.map(function(l){return l.sizeDp}))).sort(function(a,b){return a-b}),
      inkColors:inkTop,
      small:{data:small.data,width:sw,height:sh}
    };
  }
  function measureAt(img, x, y, opts){
    opts=opts||{};
    var scale=opts.scale||1;
    var d=img.data, W=img.width, H=img.height;
    var i0=(y*W+x)*4;
    var seed=[d[i0],d[i0+1],d[i0+2]];
    var tol=opts.tol||26;
    var seen=new Uint8Array(W*H), stack=[y*W+x], area=0;
    var x0=x,y0=y,x1=x,y1=y;
    var maxArea=Math.min(W*H*0.6, 4e6);
    while(stack.length&&area<maxArea){
      var p=stack.pop();
      if(seen[p]) continue;
      seen[p]=1;
      var py=Math.floor(p/W), px=p-py*W;
      var q=p*4;
      if(dist([d[q],d[q+1],d[q+2]],seed)>tol) continue;
      area++;
      if(px<x0)x0=px; if(px>x1)x1=px; if(py<y0)y0=py; if(py>y1)y1=py;
      if(px>0) stack.push(p-1);
      if(px<W-1) stack.push(p+1);
      if(py>0) stack.push(p-W);
      if(py<H-1) stack.push(p+W);
    }
    if(area<40) return null;
    if(area>W*H*0.45) return {background:true,x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,fillColor:hex(seed[0],seed[1],seed[2])};
    var bw=x1-x0+1, bh=y1-y0+1;
    /* radius from the fill mask at the four corners */
    function rad(cx,cy,dx,dy){
      var maxT=Math.min(bw,bh)/2;
      for(var t=0;t<maxT;t++){
        var xx=cx+dx*t, yy=cy+dy*t;
        if(xx<0||yy<0||xx>=W||yy>=H) break;
        if(seen[yy*W+xx]) return t*3.414;
      }
      return 0;
    }
    var rs=[rad(x0,y0,1,1),rad(x1,y0,-1,1),rad(x0,y1,1,-1),rad(x1,y1,-1,-1)].filter(function(v){return v>0}).sort(function(a,b){return a-b});
    var radius=rs.length?rs[Math.floor(rs.length/2)]:0;
    /* padding: distance from each edge to the first pixel that is not the fill colour */
    function isFill(px,py){ var q=(py*W+px)*4; return dist([d[q],d[q+1],d[q+2]],seed)<=tol; }
    var pad=[0,0,0,0], lim=Math.min(80,Math.floor(Math.min(bw,bh)/2));
    for(var k=0;k<lim;k++){ if(!isFill(x0+Math.floor(bw/2), y0+k)){ pad[0]=k; break; } }
    for(var k2=0;k2<lim;k2++){ if(!isFill(x0+Math.floor(bw/2), y1-k2)){ pad[2]=k2; break; } }
    for(var k3=0;k3<lim;k3++){ if(!isFill(x0+k3, y0+Math.floor(bh/2))){ pad[1]=k3; break; } }
    for(var k4=0;k4<lim;k4++){ if(!isFill(x1-k4, y0+Math.floor(bh/2))){ pad[3]=k4; break; } }
    var res={
      x:x0,y:y0,w:bw,h:bh,area:area,
      fillColor:hex(seed[0],seed[1],seed[2]),
      radiusPx:Math.round(radius),
      radiusDp:Math.round(radius/scale*10)/10,
      isPill: radius>0 && Math.abs(radius-bh/2)<3,
      paddingPx:pad.slice(),
      paddingDp:pad.map(function(v){return Math.round(v/scale*10)/10})
    };
    /* shadow profile around the measured box */
    var bgIdx=0;
    var prof={t:0,r:0,b:0,l:0,peak:0};
    ['t','r','b','l'].forEach(function(side){
      var extent=0, peak=0;
      for(var q2=1;q2<=60;q2++){
        var px2,py2;
        if(side==='t'){ px2=x0+Math.floor(bw/2); py2=y0-q2; }
        else if(side==='b'){ px2=x0+Math.floor(bw/2); py2=y1+q2; }
        else if(side==='l'){ px2=x0-q2; py2=y0+Math.floor(bh/2); }
        else { px2=x1+q2; py2=y0+Math.floor(bh/2); }
        if(px2<0||py2<0||px2>=W||py2>=H) break;
        var q3=(py2*W+px2)*4;
        var L=lum(d[q3],d[q3+1],d[q3+2]);
        if(!isFill(px2,py2) && dist([d[q3],d[q3+1],d[q3+2]],seed)>tol){
          extent=q2; peak=Math.max(peak,Math.abs(lum(seed[0],seed[1],seed[2])-L));
        }
      }
      prof[side]=Math.round(extent/scale);
      prof.peak=Math.max(prof.peak,peak);
    });
    var spread=Math.max(prof.t,prof.b,prof.r,prof.l);
    res.shadow=spread>2?{blurDp:Math.round(spread*0.7),offsetYDp:Math.round((prof.b-prof.t)/2),strength:Math.round(prof.peak)/255}:null;
    return res;
  }
  return {analyze:analyze, measureAt:measureAt, palette:palette, hex:hex, dist:dist, downscale:downscale};
})();
/* ================= VIDEO / MOTION ================= */
var DLVid = (function(){
  function bezier(x1,y1,x2,y2){
    function cx(t){ return 3*(1-t)*(1-t)*t*x1 + 3*(1-t)*t*t*x2 + t*t*t; }
    function cy(t){ return 3*(1-t)*(1-t)*t*y1 + 3*(1-t)*t*t*y2 + t*t*t; }
    return function(x){
      if(x<=0) return 0; if(x>=1) return 1;
      var lo=0,hi=1,t=x;
      for(var i=0;i<24;i++){ t=(lo+hi)/2; var v=cx(t); if(v<x) lo=t; else hi=t; }
      return cy(t);
    };
  }
  var CURVES=[
    {name:'Curves.linear',label:'خطي',fn:function(t){return t}},
    {name:'Curves.easeOutQuad',label:'easeOutQuad',fn:function(t){return 1-(1-t)*(1-t)}},
    {name:'Curves.easeOutCubic',label:'easeOutCubic',fn:function(t){return 1-Math.pow(1-t,3)}},
    {name:'Curves.easeOutQuart',label:'easeOutQuart',fn:function(t){return 1-Math.pow(1-t,4)}},
    {name:'Curves.easeOutQuint',label:'easeOutQuint',fn:function(t){return 1-Math.pow(1-t,5)}},
    {name:'Curves.easeInQuad',label:'easeInQuad',fn:function(t){return t*t}},
    {name:'Curves.easeInCubic',label:'easeInCubic',fn:function(t){return t*t*t}},
    {name:'Curves.easeInOutQuad',label:'easeInOutQuad',fn:function(t){return t<0.5?2*t*t:1-Math.pow(-2*t+2,2)/2}},
    {name:'Curves.easeInOutCubic',label:'easeInOutCubic',fn:function(t){return t<0.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2}},
    {name:'Curves.fastOutSlowIn',label:'fastOutSlowIn',fn:bezier(0.4,0,0.2,1)},
    {name:'Curves.decelerate',label:'decelerate',fn:bezier(0,0,0,1)},
    {name:'Curves.easeOutBack',label:'easeOutBack',fn:function(t){var c=1.70158;return 1+c*Math.pow(t-1,3)+c*Math.pow(t-1,2)}},
    {name:'Curves.easeOutCirc',label:'easeOutCirc',fn:function(t){return Math.sqrt(1-Math.pow(t-1,2))}},
    {name:'Curves.easeOutExpo',label:'easeOutExpo',fn:function(t){return t>=1?1:1-Math.pow(2,-10*t)}}
  ];
  function median(a){ if(!a.length) return 0; var b=a.slice().sort(function(x,y){return x-y}); return b[Math.floor(b.length/2)]; }

  /* frames: [{t, gray:Float32Array, w, h}] sorted by t */
  function analyze(frames, opts){
    opts=opts||{};
    var n=frames.length;
    if(n<3) return {segments:[],fps:0,note:'محتاج فيديو أطول من كده'};
    var diffs=[], cents=[], boxes=[];
    for(var i=1;i<n;i++){
      var a=frames[i-1], b=frames[i], g1=a.gray, g2=b.gray;
      var sum=0, wx=0, wy=0, mass=0, x0=1e9,y0=1e9,x1=-1,y1=-1, cnt=0;
      var w=b.w, h=b.h;
      for(var p=0;p<g1.length;p++){
        var dv=Math.abs(g2[p]-g1[p]);
        sum+=dv;
        if(dv>10){
          mass+=dv;
          var py=Math.floor(p/w), px=p-py*w;
          wx+=px*dv; wy+=py*dv; cnt++;
          if(px<x0)x0=px; if(px>x1)x1=px; if(py<y0)y0=py; if(py>y1)y1=py;
        }
      }
      diffs.push(cnt/(g1.length)*100);
      cents.push(mass>0?{x:wx/mass,y:wy/mass,mass:mass}:null);
      boxes.push(cnt?{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,area:cnt}:null);
    }
    var sorted=diffs.slice().sort(function(a,b){return a-b});
    var noise=sorted[Math.floor(sorted.length*0.3)]||0;
    var med=median(diffs);
    var thr=Math.max(0.25, noise*3+0.15);
    var moving=diffs.map(function(d){return d>thr});
    /* segments with 1-frame tolerance */
    var segs=[], i0=-1;
    for(var k=0;k<moving.length;k++){
      if(moving[k]&&i0<0) i0=k;
      if(!moving[k]&&i0>=0){
        var end=k-1;
        var hasMotion=false;
        for(var q=i0;q<=end;q++) if(moving[q]) hasMotion=true;
        if(hasMotion&&end-i0>=1) segs.push([i0,end]);
        i0=-1;
      }
    }
    if(i0>=0&&moving.length-1-i0>=1) segs.push([i0,moving.length-1]);
    /* merge segments separated by a single quiet frame */
    var merged=[];
    segs.forEach(function(s){
      var last=merged[merged.length-1];
      if(last && s[0]-last[1]<=2){ last[1]=s[1]; } else merged.push([s[0],s[1]]);
    });
    var dt=(frames[n-1].t-frames[0].t)/(n-1)||16;
    var out=merged.map(function(s,idx){
      var a=s[0], b=s[1];
      var pts=[];
      for(var q=a;q<=b;q++){
        var c=cents[q];
        if(c) pts.push({t:frames[q+1].t, x:c.x, y:c.y, mass:c.mass, box:boxes[q]});
      }
      if(!pts.length) return null;
      /* path length + displacement */
      var dist=0;
      for(var q2=1;q2<pts.length;q2++){
        dist+=Math.hypot(pts[q2].x-pts[q2-1].x, pts[q2].y-pts[q2-1].y);
      }
      var first=pts[0], lastP=pts[pts.length-1];
      var dx=lastP.x-first.x, dy=lastP.y-first.y;
      var straight=Math.hypot(dx,dy);
      /* progress curve from cumulative distance */
      var cum=[0], acc=0;
      for(var q3=1;q3<pts.length;q3++){ acc+=Math.hypot(pts[q3].x-pts[q3-1].x, pts[q3].y-pts[q3-1].y); cum.push(acc); }
      var totalDist=cum[cum.length-1]||1;
      var t0=pts[0].t, t1=lastP.t, dur=Math.max(1,t1-t0);
      var samples=[];
      for(var q4=0;q4<pts.length;q4++){
        samples.push({t:(pts[q4].t-t0)/dur, p:cum[q4]/totalDist});
      }
      /* fit curves */
      var fits=CURVES.map(function(c){
        var err=0, wsum=0;
        samples.forEach(function(sm){
          var e=c.fn(Math.min(1,Math.max(0,sm.t)))-sm.p;
          err+=e*e; wsum++;
        });
        return {name:c.name,label:c.label,rmse:Math.sqrt(err/Math.max(1,wsum))};
      }).sort(function(a,b){return a.rmse-b.rmse});
      var best=fits[0];
      var boxArea=(boxes[b]&&boxes[b].area)||0;
      var kind= Math.abs(dx)>4||Math.abs(dy)>4 ? (Math.abs(dy)>Math.abs(dx)*1.6?'انتقال رأسي':'انتقال أفقي') : (boxArea>0?'تغيير محتوى':'حركة');
      var areaGrow=0;
      var bFirst=boxes[a], bLast=boxes[b];
      if(bFirst&&bLast) areaGrow=(bLast.w*bLast.h)/(bFirst.w*bFirst.h);
      if(areaGrow>1.35) kind='ظهور / توسّع';
      if(areaGrow<0.72) kind='اختفاء / انكماش';
      return {
        index:idx+1,
        startMs:Math.round(frames[a].t),
        endMs:Math.round(frames[b+1].t),
        durationMs:Math.round(frames[b+1].t-frames[a].t),
        delayMs:Math.round(frames[a].t-frames[0].t),
        frames:b-a+1,
        distancePx:Math.round(dist*10)/10,
        straightPx:Math.round(straight*10)/10,
        dx:Math.round(dx*10)/10, dy:Math.round(dy*10)/10,
        curve:best.name, curveLabel:best.label,
        fitErrorPct:Math.round(best.rmse*1000)/10,
        second:fits[1]?{name:fits[1].name,label:fits[1].label,err:Math.round(fits[1].rmse*1000)/10}:null,
        kind:kind,
        path:pts.map(function(p){return {x:Math.round(p.x*10)/10,y:Math.round(p.y*10)/10}}),
        samples:samples,
        peakDiff:Math.round(Math.max.apply(null,diffs.slice(a,b+1))*100)/100
      };
    }).filter(Boolean);
    return {segments:out, fps:Math.round(1000/dt*10)/10, frameCount:n, threshold:Math.round(thr*100)/100, diffs:diffs.map(function(d){return Math.round(d*100)/100})};
  }

  function flutterCode(seg, scale){
    var s=scale||1;
    var L=[];
    L.push('// حركة '+(seg.index)+' — '+seg.durationMs+'ms، مسافة '+seg.distancePx+'px، '+seg.curveLabel);
    L.push('class Motion'+seg.index+' extends StatefulWidget {');
    L.push('  const Motion'+seg.index+'({super.key});');
    L.push('  @override');
    L.push('  State<Motion'+seg.index+'> createState() => _Motion'+seg.index+'State();');
    L.push('}');
    L.push('');
    L.push('class _Motion'+seg.index+'State extends State<Motion'+seg.index+'> with SingleTickerProviderStateMixin {');
    L.push('  late final AnimationController _c = AnimationController(');
    L.push('    vsync: this,');
    L.push('    duration: const Duration(milliseconds: '+seg.durationMs+'),');
    L.push('  )..forward();');
    L.push('  late final Animation<double> _a = CurvedAnimation(parent: _c, curve: '+seg.curve+');');
    L.push('');
    L.push('  @override');
    L.push('  Widget build(BuildContext context) {');
    if(Math.abs(seg.dx)>Math.abs(seg.dy)){
      L.push('    return AnimatedBuilder(');
      L.push('      animation: _a,');
      L.push('      builder: (_, child) => Transform.translate(');
      L.push('        offset: Offset('+(-Math.round(seg.dx/s*10)/10)+' * (1 - _a.value), 0),');
      L.push('        child: child,');
      L.push('      ),');
      L.push('      child: const YourWidget(),');
      L.push('    );');
    }else{
      L.push('    return AnimatedBuilder(');
      L.push('      animation: _a,');
      L.push('      builder: (_, child) => Transform.translate(');
      L.push('        offset: Offset(0, '+(-Math.round(seg.dy/s*10)/10)+' * (1 - _a.value)),');
      L.push('        child: child,');
      L.push('      ),');
      L.push('      child: const YourWidget(),');
      L.push('    );');
    }
    L.push('  }');
    L.push('');
    L.push('  @override');
    L.push('  void dispose() { _c.dispose(); super.dispose(); }');
    L.push('}');
    return L.join('\n');
  }
  return {analyze:analyze, flutterCode:flutterCode, CURVES:CURVES};
})();
/* ================= ZIP EXPORT ================= */
var DLExport = (function(){
  var CRC_TABLE=(function(){
    var t=new Uint32Array(256);
    for(var n=0;n<256;n++){
      var c=n;
      for(var k=0;k<8;k++) c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);
      t[n]=c>>>0;
    }
    return t;
  })();
  function crc32(u8){
    var c=0xFFFFFFFF;
    for(var i=0;i<u8.length;i++) c=CRC_TABLE[(c^u8[i])&0xFF]^(c>>>8);
    return (c^0xFFFFFFFF)>>>0;
  }
  function utf8(s){ return new TextEncoder().encode(s); }
  function zip(files){                       /* files: [{name, data:Uint8Array}] store-only */
    var chunks=[], central=[], offset=0;
    function u16(v){ return [v&0xFF,(v>>8)&0xFF]; }
    function u32(v){ return [v&0xFF,(v>>8)&0xFF,(v>>16)&0xFF,(v>>24)&0xFF]; }
    files.forEach(function(f){
      var name=utf8(f.name), data=f.data, crc=crc32(data);
      var lh=[].concat([0x50,0x4b,0x03,0x04],u16(20),u16(0x0800),u16(0),u16(0),u16(0),
        u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0));
      chunks.push(new Uint8Array(lh), name, data);
      central.push({name:name, crc:crc, size:data.length, offset:offset});
      offset+=lh.length+name.length+data.length;
    });
    var cdStart=offset, cdSize=0;
    central.forEach(function(c){
      var h=[].concat([0x50,0x4b,0x01,0x02],u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0),
        u32(c.crc),u32(c.size),u32(c.size),u16(c.name.length),u16(0),u16(0),u16(0),u16(0),
        u32(0),u32(c.offset));
      chunks.push(new Uint8Array(h), c.name);
      cdSize+=h.length+c.name.length;
    });
    var eocd=[].concat([0x50,0x4b,0x05,0x06],u16(0),u16(0),u16(central.length),u16(central.length),
      u32(cdSize),u32(cdStart),u16(0));
    chunks.push(new Uint8Array(eocd));
    var total=chunks.reduce(function(s,c){return s+c.length},0);
    var out=new Uint8Array(total), p=0;
    chunks.forEach(function(c){ out.set(c,p); p+=c.length; });
    return out;
  }

  function report(rep, spec, extra){
    var t=rep.type;
    var L=[];
    L.push('# تقرير استخراج التصميم — عدسة التصميم');
    L.push('');
    L.push('**التطبيق:** '+(rep.manifest&&rep.manifest.root?(rep.manifest.root.attrs.filter(function(a){return a.name==='package'})[0]||{}).value||'':'')+
      '  ·  **النوع:** '+t.label+'  ·  **الدليل:** '+t.evidence.join(', '));
    L.push('');
    L.push('## إيه اللي جوه الفولدرات');
    L.push('');
    L.push('| فولدر | إيه اللي فيه |');
    L.push('| --- | --- |');
    L.push('| `design/` | الألوان والأبعاد والستايلات والنصوص مفكوكة من `resources.arsc` كملفات XML بأسماء الموارد الحقيقية وقيمها. |');
    L.push('| `design/tokens.json` | نفس القيم بشكل JSON منظّم (ألوان، حواف، مسافات، سلّم خطوط، أنيميشن). |');
    L.push('| `design/design_tokens.dart` | كود Flutter جاهز (ألوان + حواف + مسافات + ThemeData). |');
    L.push('| `xml/` | كل ملف XML ثنائي في التطبيق بعد فكّه لـ XML مقروء، بنفس مساره الأصلي. |');
    L.push('| `res-raw/` | الصور والخطوط كما هي من الملف (لو حجمها معقول). |');
    L.push('| `anim/` | ملفات الأنيميشن المتفككة + `animations.json` بكل مدة و interpolator. |');
    L.push('| `motion/` | قياسات الحركة من تاب الفيديو (لو استخدمته) + كود Flutter لكل حركة. |');
    L.push('');
    L.push('## من الملف نفسه (مش تقديرات)');
    L.push('');
    L.push('- الألوان: '+spec.colors.length+' لون فريد بأسماء مواردها وعدد استخدامها.');
    L.push('- الأبعاد: '+spec.dimens.length+' قيمة dimen بالـ dp/sp.');
    L.push('- الستايلات/الثيمات: '+(spec.styles?spec.styles.length:0)+'.');
    L.push('- الأنيميشن: '+spec.animations.length+' ملف، بمدد ms و interpolator بأسمائه.');
    L.push('- الخطوط: '+spec.fonts.length+' ملف خط، الصور: '+spec.images.count+' صورة (اللي حجمه معقول اتحط في `res-raw/`).');
    if(extra&&extra._layoutCounts){
      L.push('- الشاشات: '+extra._layoutCounts.screens+' layout مفكوك في `layout/` كملفات XML، و'+extra._layoutCounts.drawables+' drawable في `drawable/`، وشجرة كل شاشة في `screens.json`.');
    }
    L.push('- ملفات التصميم المتفككة: '+rep.files.filter(function(f){return !!f.text}).length+' ملف XML.');
    L.push('- تقسيم الألوان: '+(spec.appColors||[]).length+' لون تابع للتطبيق · '+(spec.codeColors||[]).length+' نص لون في الكود بس · '+(spec.libColors||[]).length+' لون مكتبة (افتراضي).');
    if(spec.codeColors&&spec.codeColors.length){
      L.push('- نصوص ألوان في الكود بس (مش tokens مؤكدة، مش في `design/app/`): '+spec.codeColors.map(function(c){return '`'+c.rgb+'`'}).join(' · '));
    }
    if(spec.codeFonts&&spec.codeFonts.length){
      L.push('- أسماء خطوط في الكود بس ('+spec.codeFonts.length+'، أسماء مش ملفات): '+spec.codeFonts.map(function(f){return '`'+f+'`'}).join(' · '));
    }
    L.push('');
    L.push('## تقديرات (لو استخدمت الصور أو الفيديو)');
    L.push('');
    L.push('- حجم الخط من صورة: تقديري ±15%. عائلة الخط مستحيل تتقرأ من البكسل.');
    L.push('- المسافات والحواف من صورة: مقاسة بالبكسل ومقسومة على معامل الشاشة اللي اخترته.');
    L.push('- مدة الحركة من فيديو: بتفرق فريم واحد (±40ms عند 24 إطار/ثانية)، والمسافة تقديرية ±10%.');
    L.push('- منحنى السرعة: أقرب منحنى من قائمة منحنيات Flutter، مش بالضرورة المنحنى الأصلي بالظبط.');
    L.push('');
    if(t.kind!=='native'){
      L.push('## تحذير عن نوع التطبيق');
      L.push('');
      L.push(t.why);
      L.push('');
    }
    if(extra&&extra.motions&&extra.motions.length){
      L.push('## الحركة');
      L.push('');
      extra.motions.forEach(function(m){
        L.push('- حركة '+m.index+': '+m.durationMs+'ms، مسافة '+m.distancePx+'px، '+m.curve+'، خطأ '+m.fitErrorPct+'%.');
      });
      L.push('');
    }
    L.push('_اتولّد بـ عدسة التصميم — https://sasahussein01.github.io/design-lens/_');
    return L.join('\n');
  }

  function build(rep, spec, extra){
    extra=extra||{};
    var files=[];
    function add(name, data){
      if(typeof data==='string') data=utf8(data);
      files.push({name:name, data:data});
    }
    add('report.md', report(rep, spec, extra));
    /* screens + drawables decoded from the APK */
    try{
      var built=(extra&&extra.layouts)||DLLayout.build(rep);
      var used={};
      built.screens.forEach(function(sn){
        var x=rep.texts&&rep.texts[sn.path]; if(!x) return;
        var nm='layout/'+sn.name+'.xml'; if(used[nm]) return; used[nm]=1;
        add(nm, x);
      });
      built.drawables.forEach(function(d){
        if(!d.text) return;
        var nm='drawable/'+String(d.name).replace(/\//g,'_')+'.xml';
        if(used[nm]) return; used[nm]=1;
        add(nm, d.text);
      });
      add('screens.json', JSON.stringify(DLLayout.screensJson(rep, built), null, 2));
      if(extra) extra._layoutCounts={screens:built.screens.length, drawables:built.drawables.length};
    }catch(e){}

    add('design/app/colors.xml', DLSpec.synthXml(rep,'colors',function(n){return !DLSpec.isLib(n)}));
    add('design/app/dimens.xml', DLSpec.synthXml(rep,'dimens',function(n){return !DLSpec.isLib(n)}));
    add('design/app/styles.xml', DLSpec.synthXml(rep,'styles',function(n){return !DLSpec.isLib(n)}));
    add('design/app/strings.xml', DLSpec.synthXml(rep,'strings',function(n){return !DLSpec.isLib(n)}));
    add('design/library/colors.xml', DLSpec.synthXml(rep,'colors',DLSpec.isLib));
    add('design/library/dimens.xml', DLSpec.synthXml(rep,'dimens',DLSpec.isLib));
    add('design/library/styles.xml', DLSpec.synthXml(rep,'styles',DLSpec.isLib));
    add('design/colors.xml', DLSpec.synthXml(rep,'colors'));
    add('design/dimens.xml', DLSpec.synthXml(rep,'dimens'));
    add('design/styles.xml', DLSpec.synthXml(rep,'styles'));
    add('design/strings.xml', DLSpec.synthXml(rep,'strings'));
    add('design/bools.xml', DLSpec.synthXml(rep,'bools'));
    add('design/integers.xml', DLSpec.synthXml(rep,'integers'));
    add('design/app/tokens.json', JSON.stringify({
      type:rep.type, counts:rep.counts,
      appColors:(spec.appColors||[]).map(function(c){return {hex:c.rgb,names:c.names,count:c.count}}),
      libraryColorCount:(spec.libColors||[]).length
    },null,2));
    add('design/tokens.json', JSON.stringify({
      type:rep.type, counts:rep.counts,
      colors:spec.colors.map(function(c){return {hex:c.rgb,argb:c.argb,names:c.names,count:c.count}}),
      radii:spec.radii, spacing:spec.spacing, typeScale:spec.typeScale,
      fonts:spec.fonts, images:spec.images,
      animations:spec.animations.map(function(a){return {path:a.path,durations:a.durations,interpolators:a.interpolators,types:a.types}})
    },null,2));
    add('design/design_tokens.dart', DLSpec.flutterCode(spec,rep));
    add('code/theme.css', DLSpec.cssTokens(spec));
    add('code/rn_theme.js', DLSpec.rnStyles(spec, rep.bundle));
    add('code/theme_usage.dart', '// طريقة الاستخدام في Flutter\n// MaterialApp(theme: DesignTokens.theme())\n// Card(shape: RoundedRectangleBorder(borderRadius: DesignTokens.cardRadius))\n');
    add('design/animations.json', JSON.stringify(spec.animations,null,2));

    rep.files.forEach(function(f){
      if(!f.text) return;
      var name=f.path.replace(/^\/+/,'');
      add('xml/'+name, f.text);
    });
    spec.animations.forEach(function(a){
      var f=rep.files.filter(function(x){return x.path===a.path})[0];
      if(f&&f.text) add('anim/'+a.path.split('/').pop(), f.text);
    });
    if(extra.motions&&extra.motions.length){
      add('motion/motions.json', JSON.stringify(extra.motions,null,2));
      extra.motions.forEach(function(m){ add('motion/motion_'+m.index+'.dart', DLVid.flutterCode(m,1)); });
    }
    add('MANIFEST.txt', DLSpec.manifest(spec, rep, files.slice()));
    if(extra.appAssets&&extra.appAssets.length){
      extra.appAssets.forEach(function(rf){ add('app-assets/'+rf.name.replace(/^res\//,''), rf.data); });
    }
    if(extra.rawFiles&&extra.rawFiles.length){
      extra.rawFiles.forEach(function(rf){ add('res-raw/'+rf.name, rf.data); });
    }
    add('README-اقرا-الأول.md', report(rep, spec, extra));
    DLExport.lastFiles=files;
    return zip(files);
  }
  return {zip:zip, build:build, crc32:crc32};
})();
/* ================= SHARE LINK ================= */
var DLShare = (function(){
  var LIMIT=8000;
  function b64url(bytes){
    var s=''; var CH=0x8000;
    for(var i=0;i<bytes.length;i+=CH) s+=String.fromCharCode.apply(null, bytes.subarray(i,i+CH));
    return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function unb64url(str){
    var s=str.replace(/-/g,'+').replace(/_/g,'/');
    while(s.length%4) s+='=';
    var bin=atob(s), out=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) out[i]=bin.charCodeAt(i);
    return out;
  }
  async function gzip(bytes){
    var cs=new CompressionStream('gzip');
    var st=new Blob([bytes]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(st).arrayBuffer());
  }
  async function gunzip(bytes){
    var ds=new DecompressionStream('gzip');
    var st=new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(st).arrayBuffer());
  }
  function compact(rep, spec, extras){
    extras=extras||{};
    var man='';
    if(rep&&rep.manifest&&rep.manifest.root){
      rep.manifest.root.attrs.forEach(function(a){ if(a.name==='package') man=a.value; });
    }
    var o={
      v:1,
      app:{k:rep?rep.type.kind:'',l:rep?rep.type.label:'',pkg:man},
      c:(function(){
        var order=[].concat(spec.appColors||[],spec.codeColors||[]);
        var seen={}, out=[];
        order.forEach(function(c){ if(!seen[c.rgb]){ seen[c.rgb]=1; out.push(c); } });
        return out.slice(0,24).map(function(c){return [c.rgb,(c.names&&c.names[0])||'',c.count,(c.codeOnly?1:0)]});
      })(),
      lc:(spec.libColors||[]).length,
      cc:(spec.codeColors||[]).length,
      r:spec.radii.slice(0,10).map(function(x){return [x.value,x.unit,x.count]}),
      s:spec.spacing.slice(0,10).map(function(x){return [x.value,x.unit,x.count]}),
      t:spec.typeScale.slice(0,10).map(function(x){return [x.value,x.unit]}),
      a:(spec.appAnimations||spec.animations.filter(function(a){return !a.lib})).filter(function(a){return a.durations.length||a.interpolators.length}).slice(0,16).map(function(a){return [a.path.split('/').pop(),a.durations.slice(0,3),a.interpolators.slice(0,3)]}),
      al:(spec.animations||[]).filter(function(a){return a.lib}).length,
      d:(spec.dimens||[]).filter(function(x){return !x.lib}).sort(function(a,b){return a.value-b.value}).slice(0,24).map(function(x){return [x.name,x.value,x.unit]}),
      dl:(spec.dimens||[]).filter(function(x){return !!x.lib}).length,
      m:(extras.motions||[]).map(function(m){return {i:m.index,d:m.durationMs,x:m.dx,y:m.dy,c:m.curve,e:m.fitErrorPct}}),
      f:spec.fonts.slice(0,8).map(function(f){return f.path.split('/').pop()}),
      n:spec.images.count
    };
    return o;
  }
  async function pack(rep, spec, extras, baseUrl){
    var c=compact(rep,spec,extras);
    var json=new TextEncoder().encode(JSON.stringify(c));
    var gz=await gzip(json);
    var code=b64url(gz);
    var url=(baseUrl||(location.origin+location.pathname))+'#s='+code;
    return {url:url, length:url.length, ok:url.length<=LIMIT, compact:c, rawBytes:json.length, gzBytes:gz.length};
  }
  async function unpack(hash){
    var m=/#?s=([A-Za-z0-9\-_]+)/.exec(hash||'');
    if(!m) return null;
    var gz=unb64url(m[1]);
    var json=await gunzip(gz);
    return JSON.parse(new TextDecoder().decode(json));
  }
  function plain(c, motions){
    var L=[];
    L.push('تصميم مستخرج — '+(c.app.l||'')+(c.app.pkg?' ('+c.app.pkg+')':''));
    L.push('الألوان: '+c.c.map(function(x){return x[0]+(x[1]?' '+x[1]:'')}).join(' · '));
    if(c.r.length) L.push('الحواف: '+c.r.map(function(x){return x[0]+x[1]}).join(' · '));
    if(c.s.length) L.push('المسافات: '+c.s.map(function(x){return x[0]+x[1]}).join(' · '));
    if(c.t.length) L.push('الخطوط: '+c.t.map(function(x){return x[0]+x[1]}).join(' · '));
    if(c.d&&c.d.length) L.push('المقاسات: '+c.d.map(function(x){return x[0]+'='+x[1]+x[2]}).join(' · '));
    if(c.a.length) L.push('الأنيميشن: '+c.a.map(function(x){return x[0]+' '+x[1].join('/')+'ms '+(x[2]||[]).join('/')}).join(' | '));
    if(c.al) L.push('أنيميشن مكتبات (مش تصميم التطبيق): '+c.al);
    if(c.lc) L.push('ألوان مكتبات (مش تصميم التطبيق): '+c.lc);
    if(c.dl) L.push('مقاسات مكتبات: '+c.dl);
    if(c.m&&c.m.length) L.push('الحركة: '+c.m.map(function(m){return m.d+'ms '+m.c+' Δ'+m.x+','+m.y}).join(' | '));
    if(c.f&&c.f.length) L.push('الخطوط (ملفات): '+c.f.join(', '));
    L.push('الصور: '+c.n);
    return L.join('\n');
  }
  return {pack:pack, unpack:unpack, plain:plain, compact:compact, LIMIT:LIMIT};
})();
/* ================= JS / HERMES BUNDLE EXTRACTION ================= */
var DLBundle = (function(){
  var KEYWORDS=['fontSize','fontWeight','fontFamily','lineHeight','letterSpacing','borderRadius','borderTopLeftRadius','borderTopRightRadius','borderBottomLeftRadius','borderBottomRightRadius','borderWidth','padding','paddingHorizontal','paddingVertical','paddingTop','paddingBottom','paddingLeft','paddingRight','margin','marginTop','marginBottom','marginHorizontal','marginVertical','gap','width','height','minHeight','maxHeight','minWidth','maxWidth','elevation','shadowRadius','shadowOpacity','shadowOffset','backgroundColor','color','borderColor','tintColor','opacity'];
  var NUMKEYS=['fontSize','borderRadius','borderTopLeftRadius','borderTopRightRadius','borderBottomLeftRadius','borderBottomRightRadius','padding','paddingHorizontal','paddingVertical','paddingTop','paddingBottom','paddingLeft','paddingRight','margin','marginTop','marginBottom','marginHorizontal','marginVertical','gap','letterSpacing','lineHeight','width','height','minHeight','minWidth','maxWidth','borderWidth','elevation'];

  function normHex(h){
    h=h.toUpperCase();
    if(h.length===3) return '#'+h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    if(h.length===4) return '#'+h[1]+h[1]+h[2]+h[2]+h[3]+h[3];
    if(h.length===6||h.length===8) return '#'+h.slice(0,6);
    return null;
  }
  function rgbHex(r,g,b){ return '#'+[r,g,b].map(function(v){var s=Math.max(0,Math.min(255,parseInt(v,10))).toString(16).toUpperCase();return s.length<2?'0'+s:s}).join(''); }

  function isHermes(u8){
    return u8.length>8 && u8[0]===0xC6 && u8[1]===0x1F && u8[2]===0xBC && u8[3]===0x03;
  }
  /* pull printable strings out of a Hermes bytecode blob (string table is plain UTF-8/UTF-16 runs) */
  function fromCodes(arr){
    var s='';
    for(var i=0;i<arr.length;i+=4096) s+=String.fromCharCode.apply(null, arr.slice(i,i+4096));
    return s;
  }
  function stringsFromHermes(u8){
    var out=[], cur=[], i=0;
    for(i=0;i<u8.length;i++){
      var b=u8[i];
      if(b>=32&&b<127){ cur.push(b); }
      else{
        if(cur.length>=4&&cur.length<=4000) out.push(fromCodes(cur));
        cur=[];
      }
      if(out.length>200000) break;
    }
    if(cur.length>=4&&cur.length<=4000) out.push(fromCodes(cur));
    /* utf-16le runs (common for colour/style strings) */
    var cur2=[], j=0;
    for(j=0;j+1<u8.length;j+=2){
      var c=u8[j]|(u8[j+1]<<8);
      if(c>=32&&c<0xFFFF&&u8[j+1]===0){ cur2.push(c); }
      else{
        if(cur2.length>=4&&cur2.length<=4000) out.push(fromCodes(cur2));
        cur2=[];
      }
      if(out.length>400000) break;
    }
    if(cur2.length>=4&&cur2.length<=4000) out.push(fromCodes(cur2));
    return out;
  }

  function scanText(text){
    var colors={}, numbers={}, keys={}, fonts={}, assets={};
    var m;
    /* key: "#hex"  (style objects) */
    var reKeyColor=/([A-Za-z_$][\w$]{2,30})\s*:\s*["'](#[0-9a-fA-F]{3,8})["']/g;
    while((m=reKeyColor.exec(text))){
      var h=normHex(m[2]); if(!h) continue;
      if(!colors[h]) colors[h]={hex:h,count:0,keys:{}};
      colors[h].count++; colors[h].keys[m[1]]=(colors[h].keys[m[1]]||0)+1;
    }
    /* bare hex strings */
    var reHex=/["'](#[0-9a-fA-F]{3,8})["']/g;
    while((m=reHex.exec(text))){
      var h2=normHex(m[1]); if(!h2) continue;
      if(!colors[h2]) colors[h2]={hex:h2,count:0,keys:{}};
      colors[h2].count++;
    }
    /* rgba()/rgb() */
    var reRgb=/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/g;
    while((m=reRgb.exec(text))){
      var h3=rgbHex(m[1],m[2],m[3]);
      if(!colors[h3]) colors[h3]={hex:h3,count:0,keys:{}};
      colors[h3].count++;
    }
    /* numeric style values */
    NUMKEYS.forEach(function(k){
      var re=new RegExp(k+'\\s*:\\s*(\\d{1,4}(?:\\.\\d+)?)','g');
      var mm;
      while((mm=re.exec(text))){
        var v=parseFloat(mm[1]);
        if(!isFinite(v)||v<=0||v>400) continue;
        var id=k+'='+v;
        if(!numbers[id]) numbers[id]={key:k,value:v,count:0};
        numbers[id].count++;
        keys[k]=(keys[k]||0)+1;
      }
    });
    /* font families */
    var reFont=/fontFamily\s*:\s*["']([^"']{2,60})["']/g;
    while((m=reFont.exec(text))){ fonts[m[1]]=(fonts[m[1]]||0)+1; }
    /* asset paths */
    var reAsset=/["']([\w./@-]{3,120}\.(?:png|jpg|jpeg|svg|webp|gif|ttf|otf|json))["']/g;
    while((m=reAsset.exec(text))){
      var p=m[1];
      if(p.indexOf('node_modules')>=0) continue;
      assets[p]=(assets[p]||0)+1;
    }
    return {colors:colors,numbers:numbers,keys:keys,fonts:fonts,assets:assets};
  }

  function top(o,n){ return Object.keys(o).map(function(k){return o[k]}).sort(function(a,b){return (b.count||b.n||0)-(a.count||a.n||0)}).slice(0,n); }

  /* Hermes keeps string literals in a packed table: colours, keys and asset paths are there as bytes.
     Numbers live in the bytecode constant pool, not as text, so they mostly cannot be read back. */
  function scanHermes(u8){
    var text=new TextDecoder('latin1').decode(u8);
    var colors={}, keys={}, assets={}, fonts={};
    var m;
    var reC=/#([0-9a-fA-F]{6})(?![0-9a-fA-F])/g;
    while((m=reC.exec(text))){
      var h='#'+m[1].toUpperCase();
      if(!colors[h]) colors[h]={hex:h,count:0,keys:{}};
      colors[h].count++;
    }
    var reC3=/#([0-9a-fA-F]{3})(?![0-9a-fA-F])/g;
    while((m=reC3.exec(text))){
      var h3='#'+m[1][0]+m[1][0]+m[1][1]+m[1][1]+m[1][2]+m[1][2];
      h3=h3.toUpperCase();
      if(!colors[h3]) colors[h3]={hex:h3,count:0,keys:{}};
      colors[h3].count++;
    }
    KEYWORDS.forEach(function(k){
      var re=new RegExp('\\b'+k+'\\b','g');
      var c=(text.match(re)||[]).length;
      if(c) keys[k]=c;
    });
    var reA=/[a-z0-9_./@-]{3,80}\.(?:png|jpg|jpeg|svg|webp|gif|ttf|otf)/g;
    while((m=reA.exec(text))){
      var p=m[0];
      if(p.length>70) continue;
      if(/[A-Z]/.test(p)) continue;
      assets[p]=(assets[p]||0)+1;
    }
    var reF=/fontFamily[^A-Za-z0-9]{1,4}([A-Za-z][A-Za-z0-9 _-]{2,40})/g;
    while((m=reF.exec(text))){ fonts[m[1].trim()]=(fonts[m[1].trim()]||0)+1; }
    return {colors:colors,numbers:{},keys:keys,fonts:fonts,assets:assets};
  }


  /* a font name is a family name, not a JS token or a sentence that happens to sit near "font" */
  var FONT_STOP=/^(return|void|void 0|this|let|let h|var|const|function|undefined|null|true|false|new|typeof|name|of|of name|slice|font|fontWeight|fontFamily|backgroundColor|color|width|height|padding|margin|opacity|border|text|value|style|flex|position|string|number|object)$/i;
  var FONT_WORDS=/\b(can|be|used|for|the|provided|options|source|and|or|to|is|are|with|from|that|not|you|your|its|it|in|on|at|by|as|has|have|will|would|should|must|may|this|these|those|there|when|where|which|while|if|then|else)\b/i;
  function goodFont(s){
    if(!s) return false;
    s=(''+s).trim();
    if(s.length<3||s.length>40) return false;
    if(FONT_STOP.test(s)) return false;
    if(FONT_WORDS.test(s)) return false;
    if(!/^[A-Za-z][A-Za-z0-9 ._-]*$/.test(s)) return false;
    var words=s.split(/[ ._-]+/).filter(function(w){return !!w});
    if(words.length>3) return false;
    if(!/^[A-Z]/.test(s)&&!/^(sans-serif|serif|monospace|system)$/i.test(s)) return false;
    return true;
  }
  /* a path in the string table can be a merge of two adjacent strings: demand a real directory and no MIME fragment */
  function goodAsset(p){
    if(!p) return false;
    if(p.indexOf('/')<0) return false;
    if(/(application|image|text|video|audio)\//.test(p)) return false;
    if(/util\.inspect|\.custom\b|node_modules/.test(p)) return false;
    if(!/\.(png|jpg|jpeg|svg|webp|gif|ttf|otf|json)$/i.test(p)) return false;
    return true;
  }
  function parseHeader(u8){
    var dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    if(!isHermes(u8)) return null;
    var g=function(o){ return dv.getUint32(o,true); };
    return {
      version:g(8), fileLength:g(0x20), functionCount:g(0x28),
      stringCount:g(0x34), stringStorageSize:g(0x3c),
      objKeyBufferSize:g(0x54), objValueBufferSize:g(0x58)
    };
  }
  /* the string storage is one large printable blob: find it, then read every literal out of it */
  function findStorage(u8,size){
    if(!size||size>u8.length) return -1;
    var step=Math.max(1,Math.floor(size/400));
    for(var off=0;off+size<=u8.length;off+=step){
      var printable=0, checked=0;
      for(var i=0;i<size;i+=Math.max(1,Math.floor(size/200))){
        var b=u8[off+i]; checked++;
        if(b===9||b===10||b===13||(b>=32&&b<127)||b>=0xC0) printable++;
      }
      if(printable/checked>0.88){
        /* confirm with a full read of the first 200k bytes */
        var ok=0,tot=0;
        for(var j=0;j<Math.min(size,200000);j+=97){ var c=u8[off+j]; tot++; if(c===9||c===10||c===13||(c>=32&&c<127)||c>=0xC0) ok++; }
        if(ok/tot>0.88) return off;
      }
    }
    return -1;
  }
  function stringsFromStorage(u8,off,size){
    var out=[], cur=[], end=off+size;
    for(var i=off;i<end;i++){
      var b=u8[i];
      if(b===9||b===10||b===13||(b>=32&&b<127)||b>=0xC0){ cur.push(b); }
      else{
        if(cur.length>=2&&cur.length<=200) out.push(new TextDecoder('utf-8').decode(new Uint8Array(cur)));
        cur=[];
      }
    }
    if(cur.length>=2) out.push(new TextDecoder('utf-8').decode(new Uint8Array(cur)));
    return out;
  }
  /* numeric vocabulary: doubles that look like design numbers (0..400, halves) */
  function numberVocab(u8){
    var dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    var counts={};
    for(var o=0;o+8<=u8.length;o+=4){
      var v=dv.getFloat64(o,true);
      if(!(v>0&&v<=400)) continue;
      if(!isFinite(v)) continue;
      if(Math.abs(v*2-Math.round(v*2))>1e-9) continue;
      var k=Math.round(v*2)/2;
      counts[k]=(counts[k]||0)+1;
    }
    return Object.keys(counts).map(function(k){return {value:parseFloat(k),count:counts[k]}})
      .filter(function(x){return x.count>=2})
      .sort(function(a,b){return b.count-a.count}).slice(0,30);
  }

  function extract(u8){
    var hermes=isHermes(u8);
    var text, kind, note;
    var header=null, numbers=[];
    if(hermes){
      kind='hermes';
      header=parseHeader(u8);
      note='حزمة Hermes (bytecode) — قرأت الهيدر وجدول النصوص: الألوان ومفاتيح الستايل وأسماء الملفات من النصوص نفسها. الأرقام مش مربوطة بمفاتيحها (دي محتاجة فك بايت كود كامل)، فبعرضها كقِيَم شائعة في الحزمة.';
      text=null;
    }else{
      kind='js';
      note='حزمة JavaScript عادية — النصوص والأرقام مقروءة زي ما هي.';
      var dec=new TextDecoder('utf-8',{fatal:false});
      text=dec.decode(u8);
    }
    var s;
    if(hermes){
      var hdr=header||parseHeader(u8);
      var stOff=-1, storeStrings=null;
      if(hdr&&hdr.stringStorageSize){
        stOff=findStorage(u8,hdr.stringStorageSize);
        if(stOff>=0) storeStrings=stringsFromStorage(u8,stOff,hdr.stringStorageSize);
      }
      s=scanHermes(u8);
      if(storeStrings&&storeStrings.length){
        /* rebuild the lists from the clean string storage */
        var colors2={}, keys2={}, assets2={}, fonts2={};
        storeStrings.forEach(function(str){
          var mh=/^#([0-9a-fA-F]{6})$/.exec(str)||/^#([0-9a-fA-F]{3})$/.exec(str);
          if(mh){
            var hx=normHex('#'+mh[1]); if(hx){ if(!colors2[hx]) colors2[hx]={hex:hx,count:0,keys:{}}; colors2[hx].count++; }
            return;
          }
          var lk=str.toLowerCase();
          if(KEYWORDS.indexOf(str)>=0){ keys2[str]=(keys2[str]||0)+1; return; }
          if(/^[A-Za-z][A-Za-z0-9 _-]{2,40}$/.test(str)&&/font/i.test(str)){ fonts2[str]=(fonts2[str]||0)+1; }
          if(/^[a-z0-9_./@-]{3,80}\.(png|jpg|jpeg|svg|webp|gif|ttf|otf)$/.test(str)) assets2[str]=(assets2[str]||0)+1;
        });
        if(Object.keys(colors2).length) s.colors=colors2;
        if(Object.keys(keys2).length) s.keys=keys2;
        if(Object.keys(assets2).length) s.assets=assets2;
        if(Object.keys(fonts2).length) s.fonts=fonts2;
      }
      numbers=numberVocab(u8);
    } else { s=scanText(text); }
    var colors=Object.keys(s.colors).map(function(k){return s.colors[k]}).sort(function(a,b){return b.count-a.count}).slice(0,40);
    var numbers=Object.keys(s.numbers).map(function(k){return s.numbers[k]}).sort(function(a,b){return b.count-a.count}).slice(0,80);
    if(hermes&&!numbers.length) numbers=[];
    var keys=Object.keys(s.keys).map(function(k){return {key:k,count:s.keys[k]}}).sort(function(a,b){return b.count-a.count}).slice(0,30);
    var fonts=Object.keys(s.fonts).filter(goodFont).map(function(k){return {name:k,count:s.fonts[k]}}).sort(function(a,b){return b.count-a.count}).slice(0,12);
    var assets=Object.keys(s.assets).filter(goodAsset).map(function(k){return {path:k,count:s.assets[k]}}).sort(function(a,b){return b.count-a.count}).slice(0,40);
    return {kind:kind,note:note,bytes:u8.length,header:header,colors:colors,numbers:numbers,keys:keys,fonts:fonts,assets:assets,vocab:numbers};
  }
  return {extract:extract, isHermes:isHermes, scanText:scanText};
})();
/* ================= IN-APK CROSS CHECK ================= */
var DLCheck = (function(){
  function normHex(v){ return DLSpec.normHex(v); }
  function dist(a,b){ var ar=parseInt(a.slice(1,3),16),ag=parseInt(a.slice(3,5),16),ab=parseInt(a.slice(5,7),16);
    var br=parseInt(b.slice(1,3),16),bg=parseInt(b.slice(3,5),16),bb=parseInt(b.slice(5,7),16);
    return Math.sqrt((ar-br)*(ar-br)+(ag-bg)*(ag-bg)+(ab-bb)*(ab-bb)); }
  /* dominant colours of an image entry, using the browser's own decoder */
  async function dominant(rep, path, maxW){
    maxW=maxW||96;
    var bytes=await DLApp.readEntry(rep,path);
    var blob=new Blob([bytes]);
    var bmp=await createImageBitmap(blob);
    var scale=Math.min(1, maxW/Math.max(bmp.width,bmp.height));
    var cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(bmp.width*scale)); cv.height=Math.max(1,Math.round(bmp.height*scale));
    var ctx=cv.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bmp,0,0,cv.width,cv.height);
    var d=ctx.getImageData(0,0,cv.width,cv.height).data;
    var counts={}, total=0;
    for(var i=0;i<d.length;i+=4){
      if(d[i+3]<200) continue;
      var key=(d[i]<<16)|(d[i+1]<<8)|d[i+2];
      counts[key]=(counts[key]||0)+1; total++;
    }
    var arr=Object.keys(counts).map(function(k){
      var v=parseInt(k,10);
      return {hex:'#'+((v>>16)&255).toString(16).padStart(2,'0').toUpperCase()+((v>>8)&255).toString(16).padStart(2,'0').toUpperCase()+(v&255).toString(16).padStart(2,'0').toUpperCase(),
              share:counts[k]/Math.max(1,total)};
    }).sort(function(a,b){return b.share-a.share});
    return arr.slice(0,6);
  }
  async function run(rep, spec){
    var icons=rep.files.filter(function(f){return f.kind==='image'&&/res\/mipmap[^/]*\/.*launcher.*\.(png|webp)$/i.test(f.path)});
    var splash=rep.files.filter(function(f){return f.kind==='image'&&/res\/drawable[^/]*\/.*(splash|launch).*\.(png|webp)$/i.test(f.path)});
    var out={icons:[],splash:[],match:[],unmatched:[],checked:false};
    try{
      if(icons.length){ out.icons=await dominant(rep, icons.sort(function(a,b){return b.size-a.size})[0].path); out.checked=true; }
      if(splash.length){ out.splash=await dominant(rep, splash.sort(function(a,b){return b.size-a.size})[0].path); out.checked=true; }
    }catch(err){ out.error=String(err); }
    if(out.checked){
      var pal=spec.colors.map(function(c){return c.rgb});
      var brand=out.icons.concat(out.splash).filter(function(c){return c.share>0.02});
      brand.forEach(function(c){
        var hit=pal.filter(function(p){return dist(p,c.hex)<=18})[0];
        if(hit) out.match.push({icon:c.hex, palette:hit});
        else out.unmatched.push(c.hex);
      });
    }
    return out;
  }
  return {run:run, dist:dist};
})();
/* ================= LAYOUT LAYER: decode layouts + drawables, rebuild screens ================= */
var DLLayout = (function(){

  /* ---------- resource index: id -> entry ---------- */
  function buildIndex(rep){
    var byId={}, byName={};
    if(rep && rep.table){
      rep.table.packages.forEach(function(pk){
        pk.entries.forEach(function(e){
          if(e.config!=='default') return;
          byId['0x'+('00000000'+e.id.toString(16)).slice(-8)]=e;
          byName[e.type+'/'+e.name]=e;
        });
      });
    }
    return {byId:byId, byName:byName};
  }

  function hex8(id){ return '0x'+('00000000'+(id>>>0).toString(16)).slice(-8); }

  /* ---------- value resolution ---------- */
  /* returns {kind, text, value, name} where text is what a human should read */
  function resolve(raw, idx){
    if(raw===undefined||raw===null) return null;
    var s=String(raw).trim();
    if(!s) return null;
    var m;
    /* @ref/0x7f0a0012 or @0x7f0a0012 */
    if((m=/^@?ref\/0x([0-9a-fA-F]{8})$/.exec(s))||(m=/^@0x([0-9a-fA-F]{8})$/.exec(s))){
      var e=idx.byId['0x'+m[1].toLowerCase()];
      if(!e) return {kind:'ref',text:'',name:'',value:s};
      return fromEntry(e, idx);
    }
    /* @string/foo, @color/foo, @dimen/foo, @drawable/foo, @id/foo */
    if((m=/^@(string|color|dimen|drawable|mipmap|layout|style|id|bool|integer|anim|font)\/(.+)$/.exec(s))){
      var e2=idx.byName[m[1]+'/'+m[2]];
      if(e2) return fromEntry(e2, idx);
      return {kind:m[1],text:m[2],name:m[2],value:s};
    }
    /* ?attr/0x... : theme attribute, we do not guess it */
    if(/^\?/.test(s)) return {kind:'attr',text:'',name:'',value:s};
    /* literal */
    if(/^#[0-9a-fA-F]{3,8}$/.test(s)) return {kind:'color',text:s.toUpperCase(),name:'',value:s};
    if(/^-?[\d.]+(dp|dip|sp|px|pt|in|mm)$/.test(s)) return {kind:'dimen',text:s.replace('dip','dp'),name:'',value:s};
    if(/^(match_parent|fill_parent|wrap_content|true|false|-?\d+)$/.test(s)) return {kind:'literal',text:s,name:'',value:s};
    return {kind:'literal',text:s,name:'',value:s};
  }

  function fromEntry(e, idx){
    var v=e.value;
    var t=e.type;
    if(t==='color'){ var n=DLSpec.normHex(v); return {kind:'color',text:(n?(n.alpha<1?n.argb:n.rgb):v),name:e.name,value:v}; }
    if(t==='dimen') return {kind:'dimen',text:String(v).replace('dip','dp'),name:e.name,value:v};
    if(t==='string') return {kind:'string',text:String(v),name:e.name,value:v};
    if(t==='bool') return {kind:'literal',text:String(v),name:e.name,value:v};
    if(t==='integer') return {kind:'literal',text:String(v),name:e.name,value:v};
    if(t==='drawable'||t==='mipmap'||t==='layout'||t==='font') return {kind:t,text:e.name,name:e.name,value:v,path:String(v)};
    if(t==='style') return {kind:'style',text:e.name,name:e.name,value:v};
    return {kind:t,text:String(v),name:e.name,value:v};
  }

  /* ---------- tiny XML parser over the decoded text ---------- */
  function parseXml(text){
    var i=0, n=text.length, root=null, stack=[];
    function skipTo(ch){ var j=text.indexOf(ch,i); if(j<0) j=n; i=j; }
    while(i<n){
      var lt=text.indexOf('<', i);
      if(lt<0) break;
      i=lt;
      if(text.substr(i,4)==='<!--'){ var ce=text.indexOf('-->',i); i=ce<0?n:ce+3; continue; }
      if(text.substr(i,2)==='<?'){ var pe=text.indexOf('?>',i); i=pe<0?n:pe+2; continue; }
      if(text.substr(i,2)==='<!'){ var de=text.indexOf('>',i); i=de<0?n:de+1; continue; }
      var close=/^<\/([A-Za-z0-9_.:-]+)\s*>/.exec(text.slice(i,i+120));
      if(close){ i+=close[0].length; stack.pop(); continue; }
      var openM=/^<([A-Za-z0-9_.:-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/.exec(text.slice(i,i+20000));
      if(!openM){ i++; continue; }
      i+=openM[0].length;
      var tag=openM[1], attrStr=openM[2]||'';
      var selfClose=/\/\s*$/.test(attrStr);
      var node={tag:tag, attrs:{}, children:[]};
      var re=/([A-Za-z0-9_.:-]+)\s*=\s*"([^"]*)"/g, am;
      while((am=re.exec(attrStr))) node.attrs[am[1]]=am[2];
      if(stack.length) stack[stack.length-1].children.push(node);
      else if(!root) root=node;
      if(!selfClose) stack.push(node);
      /* text content of the element (for <string>, <item> etc.) */
      if(selfClose) continue;
      var nextLt=text.indexOf('<', i);
      if(nextLt<0) nextLt=n;
      var inner=text.slice(i, nextLt).trim();
      if(inner) node.text=inner;
    }
    return root;
  }

  /* ---------- attribute helpers ---------- */
  /* ---- styles + theme ---- */
  function idKey(v){
    var m=/^@?ref\/0x([0-9a-fA-F]{8})$/.exec(String(v||'').trim());
    if(m) return '0x'+m[1].toLowerCase();
    m=/^0x([0-9a-fA-F]{8})$/.exec(String(v||'').trim());
    if(m) return '0x'+m[1].toLowerCase();
    return null;
  }
  function attrNameOf(idKeyStr){
    var id=parseInt(idKeyStr,16);
    return DLAxml.ATTRS[id]||DLAxml.FW_ATTRS[id]||'';
  }
  function styleChain(idx, idk){
    var out={}, seen={}, guard=0, cur=idk;
    while(cur && !seen[cur] && guard++<12){
      seen[cur]=1;
      var e=idx.byId[cur]; if(!e) break;
      (e.map||[]).forEach(function(it){
        var nm=attrNameOf('0x'+('00000000'+(it.name>>>0).toString(16)).slice(-8));
        if(nm && out[nm]===undefined) out[nm]=it.value;
      });
      cur=e.parent?('0x'+('00000000'+(e.parent>>>0).toString(16)).slice(-8)):null;
    }
    return out;
  }
  function themeAttrs(idx, rep){
    var idk=null;
    try{
      (rep.manifest.root.attrs||[]).forEach(function(a){ if(a.name==='theme') idk=idKey(a.value); });
    }catch(e){}
    if(!idk){
      var best=null;
      Object.keys(idx.byId).forEach(function(k){
        var e=idx.byId[k];
        if(e.type!=='style') return;
        if(!/^Theme\./.test(e.name)) return;
        if(!best || (e.map||[]).length>(best.map||[]).length) best=e;
      });
      if(best) idk='0x'+('00000000'+(best.id>>>0).toString(16)).slice(-8);
    }
    return idk?styleChain(idx, idk):{};
  }
  function attr(node, name){
    if(node.attrs[name]!==undefined) return node.attrs[name];
    if(node.attrs['android:'+name]!==undefined) return node.attrs['android:'+name];
    return undefined;
  }
  function eff(node, name, idx, st, theme){
    var raw=attr(node,name);
    if(raw===undefined && st) raw=st[name];
    if(raw===undefined) return undefined;
    var m=/^\?attr\/0x([0-9a-fA-F]{8})$/.exec(String(raw).trim());
    if(m && theme){
      var nm=attrNameOf('0x'+m[1].toLowerCase());
      var tv=nm?theme[nm]:undefined;
      if(tv!==undefined) return tv;
      return undefined;
    }
    if(/^\?/.test(String(raw).trim())) return undefined;
    return raw;
  }
  /* resolve a ?attr/0x... value through the theme, returning the raw value behind it */
  function derefAttr(raw, theme){
    if(raw===undefined||raw===null) return raw;
    var s=String(raw).trim();
    var m=/^\?(?:attr\/)?0x([0-9a-fA-F]{8})$/.exec(s);
    if(m){
      if(!theme) return raw;
      var nm=attrNameOf('0x'+m[1].toLowerCase());
      var tv=nm?theme[nm]:undefined;
      return tv===undefined?raw:tv;
    }
    return raw;
  }
  /* android:textAppearance -> the style it points at, merged with that style's parents.
     Text attributes come from here when the view does not set them itself. */
  function textAppearanceStyle(node, idx, st, theme){
    var raw=attr(node,'textAppearance');
    if(raw===undefined && st) raw=st['textAppearance'];
    if(raw===undefined) return {};
    raw=derefAttr(raw, theme);
    var k=idKey(raw);
    if(!k) return {};
    return styleChain(idx, k);
  }
  function px(v){
    if(v===undefined||v===null) return null;
    var s=String(v).trim();
    if(s==='match_parent'||s==='fill_parent'||s==='-1') return '100%';
    if(s==='wrap_content'||s==='-2') return 'auto';
    var m=/^(-?[\d.]+)(dp|dip|sp|px|pt|in|mm)$/.exec(s);
    if(m){
      var val=parseFloat(m[1]), u=m[2]==='dip'?'dp':m[2];
      if(u==='sp'||u==='dp'||u==='px') return val+'px';
      if(u==='pt') return (val*1.333).toFixed(1)+'px';
      if(u==='in') return (val*96).toFixed(1)+'px';
      if(u==='mm') return (val*3.78).toFixed(1)+'px';
    }
    if(/^-?[\d.]+$/.test(s)) return parseFloat(s)+'px';
    return null;
  }
  function isContainer(tag){
    return /(Layout|ScrollView|ViewPager|RecyclerView|ListView|GridView|Toolbar|CardView|LinearLayoutCompat|CoordinatorLayout|DrawerLayout|ViewSwitcher|ViewFlipper|include|merge|NavigationView|BottomNavigationView|TabLayout|AppBarLayout|CollapsingToolbarLayout|SwipeRefreshLayout|ConstraintLayout|FlowLayout|ChipGroup|RadioGroup)$/.test(tag) || /^(include|merge|View|Space|androidx\..*Layout)$/.test(tag);
  }

  /* ---------- build screens ---------- */
  function build(rep){
    var idx=buildIndex(rep);
    var layoutNames={};
    if(rep && rep.table){
      rep.table.packages.forEach(function(pk){
        pk.entries.forEach(function(e){
          if(e.config!=='default') return;
          if(e.type==='layout'&&typeof e.value==='string') layoutNames[e.value]=e.name;
        });
      });
    }
    var screens=[];
    var byPathFile={};
    (rep.files||[]).forEach(function(f){ byPathFile[f.path]=f; });
    var layouts=[];
    Object.keys(layoutNames).forEach(function(pth){
      var f=byPathFile[pth];
      if(f&&f.text) layouts.push({path:pth, name:layoutNames[pth], text:f.text, size:f.size||0});
    });
    if(!layouts.length){
      /* no layout resources in the table (rare): fall back to decoded files that look like layouts */
      (rep.files||[]).forEach(function(f){
        if(f.xmlKind!=='layout'||!f.text) return;
        layouts.push({path:f.path, name:DLApp.baseOf(f.path).replace(/\.xml$/,''), text:f.text, size:f.size||0});
      });
    }
    layouts.forEach(function(f){
      var tree=null;
      try{ tree=parseXml(f.text); }catch(e){ tree=null; }
      if(!tree) return;
      screens.push({name:f.name, path:f.path, tree:tree, size:f.size||0});
    });
    /* de-dupe by name, keep the largest (default config usually) */
    var byName={};
    screens.forEach(function(s){ var c=byName[s.name]; if(!c||s.size>c.size) byName[s.name]=s; });
    function nodes(n){ var c=1; (n.children||[]).forEach(function(k){ c+=nodes(k); }); return c; }
    screens=Object.keys(byName).map(function(k){ return byName[k]; });
    screens.forEach(function(s){ s.nodes=nodes(s.tree); s.lib=DLSpec.isLib(s.name); });
    screens.sort(function(a,b){
      if(a.lib!==b.lib) return a.lib?1:-1;
      if(b.nodes!==a.nodes) return b.nodes-a.nodes;
      return a.name.localeCompare(b.name);
    });
    /* drawables: every drawable/mipmap resource in the table, plus the decoded file behind it */
    var drawNames={};
    if(rep && rep.table){
      rep.table.packages.forEach(function(pk){
        pk.entries.forEach(function(e){
          if(e.config!=='default') return;
          if(e.type!=='drawable'&&e.type!=='mipmap') return;
          if(typeof e.value==='string') drawNames[e.value]=e.type+'/'+e.name;
        });
      });
    }
    var byPath={};
    (rep.files||[]).forEach(function(f){ byPath[f.path]=f; });
    var drawables=Object.keys(drawNames).map(function(pth){
      var f=byPath[pth];
      return {path:pth, name:drawNames[pth], kind:f?f.xmlKind:'binary', text:f?f.text:null, size:f?f.size:0};
    }).sort(function(a,b){ return a.name.localeCompare(b.name); });
    var imgByPath={};
    (rep.files||[]).forEach(function(f){
      if(f.kind!=='image') return;
      imgByPath[f.path]=f;
    });
    var theme=themeAttrs(idx, rep);
    function themeColor(names){
      for(var i=0;i<names.length;i++){
        var v=theme[names[i]];
        if(!v) continue;
        var r=resolve(v, idx);
        if(r&&r.kind==='color') return r.text;
        if(/^#[0-9a-fA-F]{3,8}$/.test(String(v))) return String(v);
      }
      return null;
    }
    function lum(hex){
      var h=String(hex||'').replace('#','');
      if(h.length===8) h=h.slice(2);
      if(h.length!==6) return null;
      var r=parseInt(h.slice(0,2),16), g=parseInt(h.slice(2,4),16), b=parseInt(h.slice(4,6),16);
      return (0.299*r+0.587*g+0.114*b)/255;
    }
    var surfaceBg=themeColor(['windowBackground','colorBackground','background']);
    var surfaceText=themeColor(['textColorPrimary','colorOnBackground','textColor']);
    var sl=lum(surfaceBg);
    if(sl!==null){
      /* the theme's text colour can come from another variant: keep it only if it reads on this surface */
      var tl=lum(surfaceText);
      if(tl===null || Math.abs(tl-sl)<0.35) surfaceText=(sl>0.5?'#1b1b1b':'#ececf1');
    }
    var surface={ bg:surfaceBg, text:surfaceText };
    var drawByPath={}, drawByName={};
    drawables.forEach(function(d){
      if(!d.text) return;
      drawByPath[d.path]=d; drawByName[d.name]=d;
      var plain=String(d.name).replace(/^(drawable|mipmap)\//,'');
      if(!drawByName[plain]) drawByName[plain]=d;
    });
    return {screens:screens, index:idx, drawables:drawables, layoutCount:layouts.length, theme:theme, surface:surface, drawByPath:drawByPath, drawByName:drawByName, imgByPath:imgByPath, rep:rep};
  }

  var IMG_CACHE={}, SVG_CACHE={};
  function vectorSvg(draw, idx){
    if(!draw||!draw.text) return null;
    if(SVG_CACHE[draw.name]) return SVG_CACHE[draw.name];
    var t=draw.text;
    if(!/<vector/i.test(t)) return null;
    var vw=/android:viewportWidth="([\d.]+)"/.exec(t), vh=/android:viewportHeight="([\d.]+)"/.exec(t);
    var aw=/android:width="([^"]+)"/.exec(t), ah=/android:height="([^"]+)"/.exec(t);
    var paths=[];
    var re=/<path\b([^>]*)\/?>/g, m;
    while((m=re.exec(t))){
      var a=m[1];
      var pd=/android:pathData="([^"]+)"/.exec(a); if(!pd) continue;
      var fc=/android:fillColor="([^"]+)"/.exec(a);
      var sc=/android:strokeColor="([^"]+)"/.exec(a);
      var sw=/android:strokeWidth="([^"]+)"/.exec(a);
      var fill='none', stroke='none', swv=0;
      if(fc){ var r=resolve(fc[1], idx); if(r&&r.kind==='color') fill=r.text; else if(/^#[0-9a-fA-F]{3,8}$/.test(fc[1])) fill=fc[1]; }
      if(sc){ var r2=resolve(sc[1], idx); if(r2&&r2.kind==='color') stroke=r2.text; }
      if(sw) swv=parseFloat(sw[1])||1;
      paths.push('<path d="'+pd[1]+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+swv+'"/>');
    }
    if(!paths.length) return null;
    var svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+(vw?vw[1]:'24')+' '+(vh?vh[1]:'24')+'" width="'+(aw?px(aw[1]):'24px')+'" height="'+(ah?px(ah[1]):'24px')+'">'+paths.join('')+'</svg>';
    var url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    SVG_CACHE[draw.name]=url;
    return url;
  }
  function mimeOf(p){
    var e=String(p).split('.').pop().toLowerCase();
    if(e==='png') return 'image/png';
    if(e==='jpg'||e==='jpeg') return 'image/jpeg';
    if(e==='webp') return 'image/webp';
    if(e==='gif') return 'image/gif';
    if(e==='svg') return 'image/svg+xml';
    return 'application/octet-stream';
  }
  async function imageUrl(built, path){
    if(!built||!built.rep||!built.rep.zipRef) return null;
    var f=built.imgByPath&&built.imgByPath[path];
    if(!f||!f.entry) return null;
    if(IMG_CACHE[path]) return IMG_CACHE[path];
    try{
      var bytes=await built.rep.zipRef.read(f.entry);
      var url=URL.createObjectURL(new Blob([bytes],{type:mimeOf(path)}));
      IMG_CACHE[path]=url;
      return url;
    }catch(e){ return null; }
  }

  /* ---------- list item layouts ---------- */
  function itemLayoutFor(node, built, screenName){
    if(!built||!built.screens) return null;
    var raw=(node.attrs||{})['tools:listitem']||(node.attrs||{})['app:listitem']||(node.attrs||{})['tools:itemLayout'];
    if(raw){
      var r=resolve(raw, built.index);
      var nm=r&&(r.name||r.text);
      if(nm){
        var hit=built.screens.filter(function(s){ return s.name===nm||s.name===String(nm).replace(/^(layout)\//,''); })[0];
        if(hit) return hit;
      }
    }
    var toks=String(screenName||'').toLowerCase().split(/[^a-z0-9]+/).filter(function(t){ return t.length>3 && !/^(fragment|activity|view|layout|screen)$/.test(t); });
    var cands=built.screens.filter(function(s){ return /(^|_)(item|row|cell|entry)(_|$)/i.test(s.name); });
    if(!cands.length) return null;
    var best=null,bestScore=-1;
    cands.forEach(function(c){
      var n=c.name.toLowerCase(), score=0;
      toks.forEach(function(t){ if(n.indexOf(t)>=0) score+=2; });
      score+=c.nodes/100;
      if(score>bestScore){ bestScore=score; best=c; }
    });
    return best;
  }

  /* ---------- preview renderer (structure + content, not pixel-perfect) ---------- */
  function render(screen, idx, opts){
    opts=opts||{};
    var box=document.createElement('div');
    box.className='scr';
    var node=screen.tree;
    if(opts.surface){
      if(opts.surface.bg) box.style.background=opts.surface.bg;
      if(opts.surface.text) box.style.color=opts.surface.text;
    }
    var wrap=document.createElement('div');
    wrap.className='scr-inner';
    box.appendChild(wrap);
    renderNode(node, idx, wrap, 0, {theme:opts.theme||null, built:opts.built||null, screenName:screen.name, surfaceText:(opts.surface&&opts.surface.text)||null, noItems:false});
    return box;
  }

  function textOf(node, idx, st, theme){
    var t=eff(node,'text',idx,st,theme);
    if(t!==undefined){
      var r=resolve(t, idx);
      if(r && r.kind==='string') return r.text;
      if(r && r.text) return r.text;
      if(r && r.name) return r.name;
    }
    var h=eff(node,'hint',idx,st,theme);
    if(h!==undefined){ var rh=resolve(h, idx); if(rh&&(rh.text||rh.name)) return rh.text||rh.name; }
    return '';
  }

  function colorOf(node, idx, st, theme){
    var c=eff(node,'textColor',idx,st,theme);
    if(c!==undefined){ var r=resolve(c, idx); if(r&&r.kind==='color') return r.text; }
    return null;
  }

  function bgOf(node, idx, st, theme){
    var b=eff(node,'background',idx,st,theme);
    if(b===undefined) b=eff(node,'src',idx,st,theme);
    if(b===undefined) return {color:null, drawable:null};
    var r=resolve(b, idx);
    if(!r) return {color:null, drawable:null};
    if(r.kind==='color') return {color:r.text, drawable:null};
    if(r.kind==='drawable'||r.kind==='mipmap') return {color:null, drawable:r.name||r.text};
    return {color:null, drawable:null};
  }

  /* corner radii, fill and stroke live in shape drawables */
  function shapeStyle(draw, idx, built, depth){
    if(!draw || !draw.text || (depth||0)>3) return null;
    var t=draw.text;
    var out={};
    if(/<selector/i.test(t)){
      var items=t.match(/<item[^>]*>[\s\S]*?<\/item>/g)||[];
      for(var i=0;i<items.length;i++){
        if(/<shape/i.test(items[i])){
          var cr=/<corners([^>]*)>/.exec(items[i]);
          if(cr){
            var rr=/android:radius="([^"]+)"/.exec(cr[1]);
            if(rr) out.radius=px(rr[1]);
            var tl0=/android:topLeftRadius="([^"]+)"/.exec(cr[1]); if(tl0) out.rTL=px(tl0[1]);
            var tr0=/android:topRightRadius="([^"]+)"/.exec(cr[1]); if(tr0) out.rTR=px(tr0[1]);
            var bl0=/android:bottomLeftRadius="([^"]+)"/.exec(cr[1]); if(bl0) out.rBL=px(bl0[1]);
            var br0=/android:bottomRightRadius="([^"]+)"/.exec(cr[1]); if(br0) out.rBR=px(br0[1]);
          }
          var so0=/<solid[^>]*android:color="([^"]+)"/.exec(items[i]);
          if(so0){ var rs0=resolve(so0[1], idx); if(rs0&&rs0.kind==='color') out.fill=rs0.text; }
          var st0=/<stroke[^>]*android:width="([^"]+)"[^>]*android:color="([^"]+)"/.exec(items[i]);
          if(st0){ var sc0=resolve(st0[2], idx); if(sc0&&sc0.kind==='color'){ out.strokeW=px(st0[1]); out.strokeC=sc0.text; } }
          if(out.radius||out.rTL||out.fill) return out;
        }
        var m=/android:drawable="([^"]+)"/.exec(items[i]);
        if(m){ var r=resolve(m[1], idx); var nm=r&&(r.name||r.text); var d2=nm&&built.drawByName[nm]; var sh=d2?shapeStyle(d2, idx, built, (depth||0)+1):null; if(sh) return sh; }
        var c=/android:color="([^"]+)"/.exec(items[i]);
        if(c){ var rc=resolve(c[1], idx); if(rc&&rc.kind==='color'){ out.fill=rc.text; return out; } }
      }
      return Object.keys(out).length?out:null;
    }
    var corners=/<corners([^>]*)>/.exec(t);
    if(corners){
      var rad=/android:radius="([^"]+)"/.exec(corners[1]);
      if(rad) out.radius=px(rad[1]);
      var tl=/android:topLeftRadius="([^"]+)"/.exec(corners[1]); if(tl) out.rTL=px(tl[1]);
      var tr=/android:topRightRadius="([^"]+)"/.exec(corners[1]); if(tr) out.rTR=px(tr[1]);
      var bl=/android:bottomLeftRadius="([^"]+)"/.exec(corners[1]); if(bl) out.rBL=px(bl[1]);
      var br=/android:bottomRightRadius="([^"]+)"/.exec(corners[1]); if(br) out.rBR=px(br[1]);
    }
    var solid=/<solid[^>]*android:color="([^"]+)"/.exec(t);
    if(solid){ var rs=resolve(solid[1], idx); if(rs&&rs.kind==='color') out.fill=rs.text; else if(rs&&rs.kind==='dimen') out.fill=null; }
    var grad=/<gradient[^>]*android:startColor="([^"]+)"[^>]*android:endColor="([^"]+)"/.exec(t);
    if(grad){
      var a=resolve(grad[1], idx), b=resolve(grad[2], idx);
      if(a&&b&&a.kind==='color'&&b.kind==='color') out.gradient='linear-gradient(180deg,'+a.text+','+b.text+')';
    }
    var stroke=/<stroke[^>]*android:width="([^"]+)"[^>]*android:color="([^"]+)"/.exec(t);
    if(stroke){ var sc=resolve(stroke[2], idx); if(sc&&sc.kind==='color'){ out.strokeW=px(stroke[1]); out.strokeC=sc.text; } }
    var pad=/<padding([^>]*)>/.exec(t);
    if(pad){
      var pa=/android:(left|top|right|bottom)="([^"]+)"/g, am;
      while((am=pa.exec(pad[1]))) out['pad_'+am[1]]=px(am[2]);
    }
    return Object.keys(out).length?out:null;
  }

  function A2(child, name){
    var v=attr(child,name);
    if(v!==undefined) return v;
    var st=styleChain(child, idKey(attr(child,'style')));
    return st[name];
  }

  function renderNode(node, idx, parent, depth, ctx){
    if(!node) return;
    ctx=ctx||{};
    var theme=ctx.theme||null;
    var st=styleChain(idx, idKey(derefAttr(A('style'), theme)));
    var taSt=textAppearanceStyle(node, idx, st, theme);
    function A(n){
      var v=eff(node, n, idx, st, theme);
      if(v===undefined && taSt && taSt[n]!==undefined) v=taSt[n];
      if(v!==undefined) v=derefAttr(v, theme);
      return v;
    }
    var tag=String(node.tag||'').split('.').pop();
    var el;
    var pad=A('padding'), pl=A('paddingLeft')||A('paddingStart'), pt=A('paddingTop');
    var w=px(A('layout_width')), h=px(A('layout_height'));
    var lp=px(A('layout_marginLeft')||A('layout_marginStart')||A('layout_margin'));
    var tp=px(A('layout_marginTop')||A('layout_margin'));
    var bg=bgOf(node, idx, st, theme);
    var shape=null;
    try{
      if(bg.drawable && ctx.built){
        var dd=ctx.built.drawByName[bg.drawable]||ctx.built.drawByPath[bg.drawable]||ctx.built.drawByName[String(bg.drawable).replace(/^(drawable|mipmap)\//,'')];
        shape=shapeStyle(dd, idx, ctx.built, 0);
      }
    }catch(e){ shape=null; }
    var orient=A('orientation');
    var grav=A('gravity')||'';
    var weight=A('layout_weight');

    function base(tagName){
      var d=document.createElement(tagName);
      d.className='ln ln-'+tag.toLowerCase().replace(/[^a-z0-9]/g,'');
      if(w) d.style.width=w;
      if(h==='100%'){ d.style.flex='1 1 auto'; d.style.minHeight='0'; }
      else if(h) d.style.height=h;
      if(pad) d.style.padding=px(pad);
      if(pl) d.style.paddingLeft=px(pl);
      if(pt) d.style.paddingTop=px(pt);
      if(lp) d.style.marginLeft=lp;
      if(tp) d.style.marginTop=tp;
      if(bg.color) d.style.background=bg.color;
      /* Material components carry radius/fill/stroke as their own attributes */
      var mRad=A('cardCornerRadius')||A('cornerRadius');
      var mFill=A('cardBackgroundColor')||A('backgroundTint');
      var mSW=A('strokeWidth'), mSC=A('strokeColor');
      var mElev=A('cardElevation')||A('elevation');
      if(mFill){ var rf=resolve(mFill, idx); if(rf&&rf.kind==='color') d.style.background=rf.text; }
      if(mRad){ d.style.borderRadius=px(mRad); }
      if(mSW&&mSC){ var rs2=resolve(mSC, idx); if(rs2&&rs2.kind==='color') d.style.border=px(mSW)+' solid '+rs2.text; }
      if(mElev){ var ev2=parseFloat(String(mElev))||0; if(ev2>0) d.style.boxShadow='0 '+Math.min(12,ev2)+'px '+Math.min(24,ev2*2)+'px rgba(0,0,0,.35)'; }
      if(shape){
        if(shape.gradient) d.style.background=shape.gradient;
        else if(shape.fill) d.style.background=shape.fill;
        if(shape.radius){ d.style.borderRadius=shape.radius; }
        else if(shape.rTL||shape.rTR||shape.rBL||shape.rBR){
          d.style.borderRadius=(shape.rTL||'0')+' '+(shape.rTR||'0')+' '+(shape.rBR||'0')+' '+(shape.rBL||'0');
        }
        if(shape.strokeW&&shape.strokeC){ d.style.border=shape.strokeW+' solid '+shape.strokeC; }
        if(shape.pad_left) d.style.paddingLeft=shape.pad_left;
        if(shape.pad_top) d.style.paddingTop=shape.pad_top;
        if(shape.pad_right) d.style.paddingRight=shape.pad_right;
        if(shape.pad_bottom) d.style.paddingBottom=shape.pad_bottom;
      }
      if(weight) d.style.flexGrow=String(Math.min(20, parseFloat(weight)||1));
      if(grav){
        if(/center_horizontal|center$/.test(grav)) d.style.alignItems='center';
        if(/center_vertical|center$/.test(grav)) d.style.justifyContent='center';
        if(/right|end/.test(grav)) d.style.textAlign='right';
        if(/left|start/.test(grav)) d.style.textAlign='left';
      }
      d.setAttribute('data-tag', tag);
      if(A('id')){ var rid=resolve(A('id'), idx); d.setAttribute('data-id', (rid&&(rid.name||rid.text))||''); }
      return d;
    }

    if(/^(include|merge)$/i.test(tag)){
      (node.children||[]).forEach(function(c){ renderNode(c, idx, parent, depth, ctx); });
      return;
    }
    if(/(LinearLayout|RadioGroup|ChipGroup|FlowLayout|LinearLayoutCompat)$/.test(tag)){
      el=base('div');
      el.style.display='flex';
      el.style.flexDirection=(String(orient||'').toLowerCase()==='horizontal')?'row':'column';
      if(String(orient||'').toLowerCase()==='horizontal') el.style.alignItems='center';
      el.style.gap='2px';
    } else if(/^RelativeLayout$/.test(tag)){
      el=base('div');
      el.style.position='relative';
      el.style.display='block';
      el.setAttribute('data-rel','1');
      var minH=0;
      (node.children||[]).forEach(function(c){
        var cw=A2(c,'layout_width'), chh=A2(c,'layout_height');
        var hpx=px(chh); if(hpx&&hpx!=='100%'&&hpx!=='auto') minH=Math.max(minH, parseFloat(hpx)||0);
      });
      if(minH) el.style.minHeight=minH+'px';
    } else if(/(FrameLayout|ConstraintLayout|CoordinatorLayout|DrawerLayout|ScrollView|NestedScrollView|CardView|AppBarLayout|CollapsingToolbarLayout|SwipeRefreshLayout|Toolbar|NavigationView|BottomNavigationView|TabLayout|ViewPager|ViewPager2|RecyclerView|ListView|GridView|GridLayout|ViewSwitcher|ViewFlipper)$/.test(tag)){
      el=base('div');
      el.style.display='flex';
      el.style.flexDirection='column';
      if(/CardView/.test(tag)){ el.style.overflow='hidden'; }
      if(/ScrollView|RecyclerView|ListView|GridView/.test(tag)){
        el.style.overflow='hidden';
        var item=itemLayoutFor(node, ctx.built, ctx.screenName);
        if(item && !ctx.noItems && depth<12){
          var copies=6;
          for(var ci=0; ci<copies; ci++){
            var wrap2=document.createElement('div');
            wrap2.className='ln-item';
            if(ci) wrap2.style.borderTop='1px solid rgba(255,255,255,.07)';
            renderNode(item.tree, idx, wrap2, depth+1, {theme:theme, built:ctx.built, screenName:item.name, noItems:true, surfaceText:ctx.surfaceText});
            el.appendChild(wrap2);
          }
        }
      }
    } else if(/^TextView$/.test(tag)){
      el=base('div');
      var t=textOf(node, idx, st, theme);
      el.textContent=t||'';
      el.style.fontSize=px(A('textSize'))||'14px';
      var col=colorOf(node, idx, st, theme);
      if(col) el.style.color=col;
      else if(ctx.surfaceText) el.style.color=ctx.surfaceText;
      el.style.whiteSpace='pre-wrap';
      if(/true/.test(String(A('singleLine')||''))||A('maxLines')) el.style.whiteSpace='nowrap';
      if(!t) el.style.minHeight='10px';
      var tst=A('textStyle');
      if(tst){
        if(/bold/i.test(tst)) el.style.fontWeight='700';
        if(/italic/i.test(tst)) el.style.fontStyle='italic';
      }
      var ls=A('letterSpacing');
      if(ls){ var lsv=parseFloat(ls); if(isFinite(lsv)) el.style.letterSpacing=(lsv)+'px'; }
      var lh=A('lineSpacingMultiplier');
      if(lh){ var lhv=parseFloat(lh); if(isFinite(lhv)&&lhv>0) el.style.lineHeight=lhv.toFixed(2); }
      if(!el.style.width&&!el.style.height) el.style.width='auto';
    } else if(/^(EditText|TextInputEditText|TextInputLayout|AutoCompleteTextView)$/.test(tag)){
      el=base('div');
      var t2=textOf(node, idx, st, theme);
      var hint=A('hint'); var rh=hint?resolve(hint, idx):null;
      el.textContent=t2||(rh&&(rh.text||rh.name))||'';
      el.style.fontSize=px(A('textSize'))||'14px';
      el.style.color='#8a8a94';
      el.style.borderBottom='1px solid rgba(255,255,255,.25)';
      el.style.minHeight='24px';
      el.style.paddingBottom='4px';
    } else if(/^(ImageView|ImageButton|FloatingActionButton|CircularImageView|ShapeableImageView|AppCompatImageView)$/.test(tag)){
      el=base('div');
      el.style.display='grid';
      el.style.placeItems='center';
      el.style.minWidth='20px';
      el.style.minHeight='20px';
      el.style.background=bg.color||'rgba(255,255,255,.08)';
      if(/FloatingActionButton/.test(tag)){ el.style.width=el.style.width==='auto'?'48px':el.style.width; el.style.height=el.style.height==='auto'?'48px':el.style.height; }
      var imgPath=bg.path||((ctx.built&&ctx.built.drawByName[bg.drawable]||{}).path)||null;
      if(bg.drawable){
        var lbl=document.createElement('span'); lbl.className='ln-draw'; lbl.textContent=bg.drawable; el.appendChild(lbl);
        var drw=ctx.built&&ctx.built.drawByName[bg.drawable];
        var svgUrl=drw?vectorSvg(drw, idx):null;
        if(svgUrl){
          var si=document.createElement('img'); si.className='ln-img'; si.src=svgUrl; si.alt=bg.drawable;
          el.appendChild(si); lbl.style.display='none';
        } else if(imgPath&&ctx.built&&ctx.built.imgByPath&&ctx.built.imgByPath[imgPath]){
          var img=document.createElement('img');
          img.className='ln-img';
          img.alt=bg.drawable;
          el.appendChild(img);
          imageUrl(ctx.built, imgPath).then(function(u){ if(u){ img.src=u; lbl.style.display='none'; } });
        }
      }
    } else if(/^(View|Space|Divider|ViewStub)$/.test(tag)){
      el=base('div');
      el.style.minHeight=el.style.height==='auto'?'1px':el.style.minHeight;
      if(!bg.color) el.style.background='rgba(255,255,255,.06)';
    } else if(/^(CheckBox|RadioButton|Switch|SwitchCompat|CheckableImageView)$/.test(tag)){
      el=base('div');
      el.style.display='flex'; el.style.alignItems='center'; el.style.gap='6px';
      var dot=document.createElement('span'); dot.className='ln-dot'; el.appendChild(dot);
      var tx=document.createElement('span'); tx.textContent=textOf(node, idx, st, theme); tx.style.fontSize=px(A('textSize'))||'14px'; el.appendChild(tx);
    } else if(/^(ProgressBar|CircularProgressIndicator|LinearProgressIndicator)$/.test(tag)){
      el=base('div');
      el.style.height=el.style.height==='auto'?'4px':el.style.height;
      el.style.background='rgba(255,255,255,.14)';
      el.style.borderRadius='99px';
    } else if(/^(Button|MaterialButton|AppCompatButton)$/.test(tag)){
      el=base('div');
      el.textContent=textOf(node, idx, st, theme)||'زر';
      el.style.fontSize=px(A('textSize'))||'14px';
      el.style.padding=el.style.padding||'10px 14px';
      el.style.borderRadius='10px';
      el.style.textAlign='center';
      if(!bg.color) el.style.background='rgba(255,255,255,.10)';
    } else if(/^(Chip|ChipDrawable)$/.test(tag)){
      el=base('div');
      el.textContent=textOf(node, idx, st, theme);
      el.style.padding='4px 10px'; el.style.borderRadius='99px';
      el.style.background=bg.color||'rgba(255,255,255,.10)';
      el.style.fontSize=px(A('textSize'))||'12px';
    } else {
      el=base('div');
      el.style.display='flex';
      el.style.flexDirection='column';
    }
    parent.appendChild(el);
    var relParent=parent.getAttribute&&parent.getAttribute('data-rel');
    if(relParent){
      var al=A('layout_alignParentLeft')||A('layout_alignParentStart');
      var ar=A('layout_alignParentRight')||A('layout_alignParentEnd');
      var at=A('layout_alignParentTop'), ab=A('layout_alignParentBottom');
      var cv=A('layout_centerVertical'), ch2=A('layout_centerHorizontal'), cip=A('layout_centerInParent');
      var rtl=A('layout_toRightOf')||A('layout_toEndOf'), blw=A('layout_below');
      el.style.position='absolute';
      if(al||cip||ch2) el.style.left='0';
      if(ar||cip) el.style.right='0';
      if(at||cip) el.style.top='0';
      if(ab) el.style.bottom='0';
      if(cv||cip) el.style.top='50%';
      if(blw) el.style.top='56px';
      if(rtl) el.style.left='72px';
      if(cip&&!ch2) el.style.right='auto';
      if(!at&&!ab&&!cip&&!cv&&!blw) el.style.top='0';
      if(!al&&!ar&&!cip&&!ch2&&!rtl) el.style.left='0';
      if(ch2&&!cip){ el.style.left='50%'; }
      if(cv&&!cip){ el.style.transform='translateY(-50%)'; }
    }
    (node.children||[]).forEach(function(c){ renderNode(c, idx, el, depth+1, ctx); });
    return el;
  }

  /* ---------- screens.json ---------- */
  function screensJson(rep, built){
    function plain(node, idx, depth){
      if(!node||depth>40) return null;
      var tag=String(node.tag||'').split('.').pop();
      var o={t:tag};
      var keep=['id','text','hint','layout_width','layout_height','textSize','textColor','background','padding','layout_margin','orientation','gravity','src','layout_weight','maxLines','singleLine','textStyle','visibility','contentDescription'];
      var at={};
      keep.forEach(function(k){
        var v=attr(node,k);
        if(v===undefined) return;
        var r=resolve(v, idx);
        at[k]=(r&&(r.text||r.name))||String(v);
      });
      if(Object.keys(at).length) o.a=at;
      if(node.children&&node.children.length) o.c=node.children.map(function(c){ return plain(c, idx, depth+1); }).filter(Boolean);
      return o;
    }
    return {
      app:{package:(rep.manifest&&rep.manifest.pkg)||'', type:(rep.type&&rep.type.kind)||''},
      screens:built.screens.map(function(s){
        return {name:s.name, path:s.path, tree:plain(s.tree, built.index, 0)};
      })
    };
  }

  return {build:build, render:render, screensJson:screensJson, parseXml:parseXml, resolve:resolve, buildIndex:buildIndex, px:px, imageUrl:imageUrl};
})();
