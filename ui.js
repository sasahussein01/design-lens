/* ================= UI ================= */
(function(){
  try{
    var __fw={};
    Promise.all([1,2,3,4].map(function(i){ return fetch('fw-res-'+i+'.json').then(function(r){ return r.ok?r.json():{}; }).catch(function(){ return {}; }); }))
      .then(function(parts){ parts.forEach(function(p){ for(var k in p) __fw[k]=p[k]; }); if(window.DLAxml&&DLAxml.setFwRes) DLAxml.setFwRes(__fw); })
      .catch(function(){});
  }catch(e){}
  if(typeof document==='undefined') return;
  window.addEventListener('error',function(e){
    try{
      var b=document.getElementById('jserr');
      if(!b){
        b=document.createElement('div'); b.id='jserr';
        b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:999;background:#7a1d1d;color:#fff;font:12px/1.4 monospace;padding:8px;direction:ltr;text-align:left';
        document.body.appendChild(b);
      }
      b.textContent='JS error: '+(e.message||'')+' @'+(e.lineno||'');
    }catch(_){}
  });
  var $=function(s){return document.querySelector(s)};
  var state={apk:null,spec:null,img:null,vid:null,lastCode:''};

  function el(tag,cls,html){ var e=document.createElement(tag); if(cls) e.className=cls; if(html!==undefined) e.innerHTML=html; return e; }
  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function copy(txt){
    if(navigator.clipboard&&navigator.clipboard.writeText) return navigator.clipboard.writeText(txt).catch(function(){fallback()});
    fallback();
    function fallback(){
      var t=document.createElement('textarea'); t.value=txt; document.body.appendChild(t); t.select();
      try{document.execCommand('copy')}catch(e){} document.body.removeChild(t);
    }
  }
  function download(name, blobOrText){
    var blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText],{type:'text/plain;charset=utf-8'});
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); },1500);
  }
  function sheet(title, code){
    $('#sheet-title').textContent=title;
    $('#sheet-code').textContent=code;
    $('#sheet').classList.add('on');
    $('#sheet-copy').onclick=function(){ copy(code); $('#sheet-copy').textContent='اتنسخ ✓'; setTimeout(function(){$('#sheet-copy').textContent='انسخ'},1200); };
  }
  $('#sheet-close').onclick=function(){ $('#sheet').classList.remove('on'); };
  $('#sheet').addEventListener('click',function(e){ if(e.target.id==='sheet') $('#sheet').classList.remove('on'); });

  /* ---------- tabs ---------- */
  document.querySelectorAll('.tabs button').forEach(function(b){
    b.onclick=function(){
      document.querySelectorAll('.tabs button').forEach(function(x){x.classList.remove('on')});
      b.classList.add('on');
      ['apk','img','vid'].forEach(function(t){ $('#pane-'+t).classList.toggle('hide', t!==b.dataset.tab); });
      $('#bar').classList.toggle('hide', b.dataset.tab!=='apk'||!state.spec);
    };
  });

  /* ---------- styled pickers ---------- */
  function humanSize(n){ return DLApp.human(n); }
  function wirePick(btn, input, meta, emptyText){
    var el=$(btn);
    if(el&&el.tagName!=='LABEL'){
      el.onclick=function(ev){ ev.preventDefault(); $(input).click(); };
    }
    $(input).addEventListener('change',function(e){
      var f=e.target.files&&e.target.files[0];
      if(!f){ $(meta).textContent=emptyText; $(meta).classList.add('none'); return; }
      $(meta).textContent=f.name+' · '+humanSize(f.size);
      $(meta).classList.remove('none');
    });
  }
  wirePick('#pick-apk','#f-apk','#pick-apk-meta','لسه مختارتش ملف');
  wirePick('#pick-img','#f-img','#pick-img-meta','لسه مختارتش صورة');
  wirePick('#pick-vid','#f-vid','#pick-vid-meta','لسه مختارتش فيديو');

  /* ================= APK ================= */
  var APK_STEPS=['بفتح الأرشيف…','بقرا المانيفست…','بفك جدول الموارد…','بفك ملفات XML…','بجمّع التصميم…'];
  $('#f-apk').onchange=function(e){ var f=e.target.files[0]; if(f) runApk(f); };
  async function runApk(file){
    if(file&&file.name){ $('#pick-apk-meta').textContent=file.name+' · '+DLApp.human(file.size); $('#pick-apk-meta').classList.remove('none'); }
    $('#apk-out').innerHTML='';
    $('#apk-progress').classList.remove('hide');
    $('#apk-bar').style.width='4%';
    $('#apk-stage').textContent='بقرا الملف ('+DLApp.human(file.size)+')…';
    try{
      var buf=await file.arrayBuffer();
      var t0=Date.now();
      var rep=await DLApp.analyze(buf,function(p,label){
        $('#apk-bar').style.width=Math.round(p*100)+'%';
        $('#apk-stage').textContent=label;
      });
      var spec=DLSpec.build(rep);
      state.apk=rep; state.spec=spec; state.apkName=file.name;
      state.lastCode=DLSpec.flutterCode(spec,rep);
      $('#apk-bar').style.width='100%';
      $('#apk-stage').textContent='خلص في '+((Date.now()-t0)/1000).toFixed(1)+' ثانية';
      setTimeout(function(){ $('#apk-progress').classList.add('hide'); },900);
      renderApk(rep,spec,file);
      window.__done=(window.__done||0)+1; window.__last={kind:'apk',colors:spec.colors.length,anims:spec.animations.length}; window.__spec=spec; window.__rep=rep;
      $('#bar').classList.remove('hide');
    }catch(err){
      $('#apk-progress').classList.add('hide');
      $('#apk-out').innerHTML='<div class="card"><div class="err">مش قادر أقرا الملف: '+esc(err.name?err.name+': ':'')+esc(err.message||err)+'</div></div>';
    }
  }

  function renderApk(rep,spec,file){
    var out=$('#apk-out'); out.innerHTML='';
    try{ var hr=document.querySelector('.hero'); if(hr) hr.classList.add('hide'); }catch(e){}
    try{
      document.documentElement.style.setProperty('--accent','#6ea8ff');
      document.documentElement.style.setProperty('--accent2','#b18cff');
      var cand=(spec.appColors||[]).filter(function(c){ return c.hsl && c.hsl.l>28 && c.hsl.l<72; });
      if(cand.length){
        document.documentElement.style.setProperty('--accent',cand[0].rgb);
        var second=cand.filter(function(c){return c.rgb!==cand[0].rgb})[0];
        if(second) document.documentElement.style.setProperty('--accent2',second.rgb);
      }
    }catch(e){}

    /* 0. lead: where the design actually lives */
    var WHERE={flutter:['Flutter','libapp.so — كود Dart مترجّم (AOT)'],'react-native':['React Native','assets/index.android.bundle — حزمة JavaScript مترجّمة'],unity:['Unity','assets/bin/Data و libunity.so — مشهد اللعبة جوه المحرك'],cordova:['Cordova / WebView','assets/www — صفحات HTML وCSS'],xamarin:['Xamarin','assemblies/*.dll — كود .NET']};
    var w=WHERE[rep.type.kind];
    if(w){
      var lead=el('div','card wide');
      lead.style.borderColor='rgba(255,184,77,.5)';
      lead.appendChild(el('h2',null,'اقرا ده الأول: التصميم مش في ملفات الموارد'));
      lead.appendChild(el('div','muted','التطبيق ده <b>'+esc(w[0])+'</b>، والواجهة والألوان بتتكتب كود وبتتجمّع في <span class="mono">'+esc(w[1])+'</span>. مفيش XML فيه ألوان التطبيق أو شاشاته.'));
      lead.appendChild(el('div','muted','يعني اللي تحت من ألوان وأبعاد وستايلات دي <b>قيم مكتبات أندرويد الافتراضية</b> (abc_ · androidx_ · mtrl_) — مش تصميم التطبيق.'));
      var own=rep.files.filter(function(f){
        return (f.kind==='image'&&/res\/(mipmap|drawable)/.test(f.path))||f.kind==='font'||(f.kind==='json'&&/flutter_assets/.test(f.path));
      });
      var icons=own.filter(function(f){return f.kind==='image'}).length;
      var fonts=own.filter(function(f){return f.kind==='font'}).length;
      var extra=[icons+' صورة/أيقونة'];
      if(fonts) extra.push(fonts+' ملف خط');
      var bundle=rep.files.filter(function(f){return /index\.android\.bundle$/.test(f.path)})[0];
      if(bundle) extra.push('حزمة JS '+DLApp.human(bundle.size));
      if(rep.flutter&&rep.flutter.assets.length) extra.push(rep.flutter.assets.length+' أصل Flutter');
      var spl=rep.files.filter(function(f){return /splash/i.test(f.path)}).length;
      if(spl) extra.push(spl+' ملف splash');
      lead.appendChild(el('div','ok','اللي اطلع من الملف وبيخص التطبيق فعلاً: '+esc(extra.join(' · '))+' — وتقدر تنزّلهم من شجرة الملفات تحت.'));
      out.appendChild(lead);
    }
    /* 0.4 in-apk cross check */
    (async function(){
      try{
        var chk=await DLCheck.run(rep,spec);
        if(!chk.checked) return;
        var cc=el('div','card wide');
        cc.appendChild(el('h2',null,'تحقق من داخل الملف نفسه'));
        cc.appendChild(el('div','muted','قارنت الألوان اللي طلعت بألوان أيقونة التطبيق وشاشة البداية (من نفس الـ APK).'));
        if(chk.icons.length){
          var ir=el('div','row'); ir.appendChild(el('span','tiny','أيقونة التطبيق:'));
          chk.icons.slice(0,4).forEach(function(c){ ir.appendChild(el('span','pill',c.hex+' '+Math.round(c.share*100)+'%')); });
          cc.appendChild(ir);
        }
        if(chk.match.length){
          cc.appendChild(el('div','ok','ألوان من الأيقونة موجودة في البالِت: '+chk.match.map(function(m){return m.icon}).join(' · ')));
        }
        if(chk.unmatched.length){
          cc.appendChild(el('div','err','ألوان في الأيقونة مش موجودة في البالِت اللي طلع: '+chk.unmatched.join(' · ')+' — يعني البالِت مش كامل، أو اللون ده مش من الموارد/الحزمة.'));
        }
        out.appendChild(cc);
      }catch(e){}
    })();

    /* 0.45 layouts: the app's own screens, decoded from res/layout */
    try{
      var built=DLLayout.build(rep);
      window.__screens=built;
      if(built.screens.length){
        var sc=el('div','card wide');
        var scTitle=el('h2');
        scTitle.innerHTML='الشاشات ('+built.screens.length+') <span class="n">layout مفكوك من الملف</span>';
        sc.appendChild(scTitle);
        sc.appendChild(el('div','muted','دي شاشات التطبيق نفسها من res/layout: نفس العناصر وترتيبها ومسافاتها ونصوصها الحقيقية. الرسم توضيحي بالحجم الحقيقي (dp) — الترتيب والمحتوى من الملف، مش من عندي.'));
        var chips=el('div','row'); chips.style.marginTop='10px'; chips.style.maxHeight='150px'; chips.style.overflow='auto';
        var frame=el('div','phonewrap');
        var screenBox=el('div','phone');
        frame.appendChild(screenBox);
        var xmlBtn=el('button','btn sm','XML الشاشة');
        var show=function(i){
          var s=built.screens[i];
          screenBox.innerHTML='';
          try{ screenBox.appendChild(DLLayout.render(s,built.index,{theme:built.theme,built:built,surface:built.surface})); }catch(e){ screenBox.textContent='مش قادر أرسم الشاشة دي'; }
          Array.prototype.forEach.call(chips.children,function(b,k){ b.className='btn sm'+(k===i?' pri':''); });
          xmlBtn.onclick=function(){ sheet(s.name+'.xml', (rep.texts&&rep.texts[s.path])||'—'); };
        };
        built.screens.slice(0,60).forEach(function(s,i){
          var b=el('button','btn sm',esc(s.name));
          b.onclick=function(){ show(i); };
          chips.appendChild(b);
        });
        sc.appendChild(chips);
        sc.appendChild(frame);
        var srow=el('div','row'); srow.style.marginTop='10px'; srow.appendChild(xmlBtn);
        srow.appendChild(el('span','tiny','· '+built.drawables.length+' drawable مفكوك'));
        sc.appendChild(srow);
        out.appendChild(sc);
        show(0);
      }
    }catch(e){}
    /* 0.5 react native bundle */
    if(rep.bundle){
      var bc=el('div','card');
      bc.appendChild(el('h2',null,'من حزمة JavaScript <span class="n">'+(rep.bundle.kind==='hermes'?'Hermes bytecode':'JS عادي')+' · '+DLApp.human(rep.bundle.bytes)+'</span>'));
      bc.appendChild(el('div','muted',rep.bundle.note));
      if(rep.bundle.header){
        var h=rep.bundle.header;
        bc.appendChild(el('div','tiny','Hermes v'+h.version+' · '+h.stringCount+' نص · '+h.functionCount+' دالة · '+DLApp.human(rep.bundle.bytes)));
      }
      if(rep.bundle.colors.length){
        bc.appendChild(el('div','sec','نصوص ألوان في حزمة الكود ('+rep.bundle.colors.length+') — مش كلها تصميم'));
        var bsw=el('div','sw');
        rep.bundle.colors.slice(0,18).forEach(function(c){
          var kn=c.keys?Object.keys(c.keys).sort(function(a,b){return c.keys[b]-c.keys[a]})[0]:'';
          var b=el('button');
          b.innerHTML='<div class="chip" style="background:'+esc(c.hex)+'"></div><div class="meta"><div class="hex">'+esc(c.hex)+'</div><div class="tiny">'+esc(kn||'')+'</div><div class="tiny">×'+c.count+'</div></div>';
          b.onclick=function(){ copy(c.hex); };
          bsw.appendChild(b);
        });
        bc.appendChild(bsw);
      }
      if(rep.bundle.numbers.length){
        bc.appendChild(el('div','sec','أرقام الستايل'));
        var groups={};
        rep.bundle.numbers.forEach(function(n){ (groups[n.key]=groups[n.key]||[]).push(n.value); });
        Object.keys(groups).slice(0,12).forEach(function(k){
          bc.appendChild(el('div','kv','<span class="mono">'+esc(k)+'</span><span>'+groups[k].slice(0,8).join(' · ')+'</span>'));
        });
      }
      if(rep.bundle.fonts.length){
        bc.appendChild(el('div','sec','خطوط مسمّاة في الكود بس ('+rep.bundle.fonts.length+') — مش ملفات خط'));
        bc.appendChild(el('div','muted','دي أسماء خطوط موجودة كنصوص جوه حزمة الكود. مفيش ملف خط جواها. أي ملف خط حقيقي في الـAPK محسوب لوحده في قسم الخطوط تحت.'));
        var fr=el('div','row');
        rep.bundle.fonts.forEach(function(f){ fr.appendChild(el('span','pill',esc(f.name))); });
        bc.appendChild(fr);
      }
      if(rep.bundle.keys.length){
        bc.appendChild(el('div','sec','مفاتيح الستايل الأكثر استخداماً'));
        var kr=el('div','row');
        rep.bundle.keys.slice(0,14).forEach(function(k){ kr.appendChild(el('span','pill',esc(k.key)+' ×'+k.count)); });
        bc.appendChild(kr);
      }
      if(rep.bundle.assets.length){
        bc.appendChild(el('div','sec','ملفات مصوّر إليها في الكود ('+rep.bundle.assets.length+')'));
        rep.bundle.assets.slice(0,8).forEach(function(a){ bc.appendChild(el('div','tiny','· '+esc(a.path))); });
      }
      out.appendChild(bc);
    }

    /* 1. type banner */
    var tb=el('div','card');
    var kindColor={native:'g',flutter:'w',unity:'w','react-native':'w',cordova:'w',xamarin:'w',unknown:'b'}[rep.type.kind]||'';
    tb.appendChild(el('h2',null,'نوع التطبيق: <span class="tag '+kindColor+'">'+esc(rep.type.label)+'</span>'));
    tb.appendChild(el('div','muted',esc(rep.type.why)));
    var ev=el('div','tiny'); ev.style.marginTop='6px';
    ev.textContent='الدليل: '+rep.type.evidence.join(' · ');
    tb.appendChild(ev);
    var manPkg='', manVer='';
    if(rep.manifest&&rep.manifest.root){
      rep.manifest.root.attrs.forEach(function(a){
        if(a.name==='package') manPkg=a.value;
        if(a.name==='versionName') manVer=a.value;
      });
    }
    var info=el('div','row'); info.style.marginTop='10px';
    info.appendChild(el('span','pill',esc(file.name)));
    if(manPkg) info.appendChild(el('span','pill',esc(manPkg)));
    if(manVer) info.appendChild(el('span','pill','v'+esc(manVer)));
    info.appendChild(el('span','pill',DLApp.human(file.size)));
    info.appendChild(el('span','pill',rep.counts.design+' ملف تصميم'));
    info.appendChild(el('span','pill','إجمالي <bdi>'+rep.counts.total+'</bdi> ملف'));
    tb.appendChild(info);
    out.appendChild(tb);

    if(rep.type.kind==='flutter'){
      var fn=el('div','card');
      fn.innerHTML='<h2>ليه مفيش XML للتصميم؟</h2><div class="muted">التطبيق ده Flutter: الواجهة والألوان مكتوبة بلغة Dart ومترجّمة جوه <span class="mono">libapp.so</span>، فمفيش layouts ولا colors.xml بالمعنى اللي في أندرويد. اللي بيتستخرج من الملف: الخطوط، الصور، الأيقونات، ملفات Lottie، وقائمة الأصول. مفيش أداة ترجّع كود Dart مترجّم لملفات تصميم — ده حد تقني مش تقصير في الأداة.</div>';
      if(rep.flutter){
        var fl=el('div','tiny'); fl.style.marginTop='8px';
        fl.textContent='أصول Flutter: '+rep.flutter.assets.length+' · خطوط: '+rep.flutter.fonts.length+' · صور: '+rep.flutter.images.length;
        fn.appendChild(fl);
        if(rep.flutter.fontManifest&&rep.flutter.fontManifest.length){
          var fam=rep.flutter.fontManifest.map(function(f){return f.family}).filter(Boolean);
          fn.appendChild(el('div','tiny','عائلات الخطوط: '+esc(fam.join(', '))));
        }
      }
      out.appendChild(fn);
    }

    /* 2. summary */
    var sum=el('div','card');
    sum.appendChild(el('h2',null,(w?'ألوان وأبعاد المكتبات <span class="n">مش تصميم التطبيق</span>':'خلاصة التصميم <span class="n">من الملف نفسه، مش تقديرات</span>')));
    if(spec.colors.length){
      sum.appendChild(el('div','sec','الألوان ('+(spec.appColors||[]).length+' للتطبيق'+(spec.libColors&&spec.libColors.length?' · '+spec.libColors.length+' مكتبة':''+')')));
      var sw=el('div','sw');
      var appC=(spec.appColors&&spec.appColors.length)?spec.appColors:spec.colors;
      appC.slice(0,18).forEach(function(c){
        var b=el('button');
        var pv=c.prov==='resource'?'مورد':(c.prov==='xml'?'XML':'كود');
        b.innerHTML='<div class="chip" style="background:'+c.rgb+'"></div><div class="meta"><div class="hex">'+c.rgb+'</div><div class="tiny">'+(c.names[0]?esc(c.names[0]):'')+'</div><div class="tiny">×'+c.count+' · '+pv+'</div></div>';
        b.onclick=function(){ copy(c.rgb); sheet('اللون '+c.rgb, c.rgb+'\nARGB: '+c.argb+'\nHSL: '+c.hsl.h+'°, '+c.hsl.s+'%, '+c.hsl.l+'%\nاستخدام: '+c.count+' مرة\n'+(c.names.join(', ')));
        };
        sw.appendChild(b);
      });
      sum.appendChild(sw);
      if(spec.codeColors&&spec.codeColors.length){
        var crow=el('div','row'); crow.style.marginTop='10px';
        var cb2=el('button','btn sm','ألوان ظهرت في الكود بس ('+spec.codeColors.length+') — اعرض');
        var cbox=el('div'); cbox.className='hide'; cbox.style.marginTop='10px';
        var csw=el('div','sw');
        spec.codeColors.forEach(function(c){
          var b3=el('button');
          b3.innerHTML='<div class="chip" style="background:'+c.rgb+'"></div><div class="meta"><div class="hex">'+c.rgb+'</div><div class="tiny">'+(c.suspect?'مشتبه فيه':'من الكود')+'</div><div class="tiny">×'+c.count+'</div></div>';
          b3.onclick=function(){ copy(c.rgb); };
          csw.appendChild(b3);
        });
        cbox.appendChild(csw);
        cb2.onclick=function(){ cbox.classList.toggle('hide'); cb2.textContent=(cbox.classList.contains('hide')?'اعرض':'اقفل')+' ألوان الكود ('+spec.codeColors.length+')'; };
        crow.appendChild(cb2); sum.appendChild(crow); sum.appendChild(cbox);
        sum.appendChild(el('div','tiny','دي hex موجود جوه كود التطبيق (حزمة JS) ومش مربوط بمورد ولا بستايل — ممكن تكون من التصميم وممكن تكون قيمة مؤقتة أو ديباج. اللي فوق هو تصميم التطبيق.'));
      }
      if(spec.libColors&&spec.libColors.length){
        var lrow=el('div','row'); lrow.style.marginTop='10px';
        var lb2=el('button','btn sm','ألوان المكتبات ('+spec.libColors.length+') — اعرض');
        var lbox=el('div'); lbox.className='hide'; lbox.style.marginTop='10px';
        var lsw=el('div','sw');
        spec.libColors.forEach(function(c){
          var b2=el('button');
          b2.innerHTML='<div class="chip" style="background:'+c.rgb+'"></div><div class="meta"><div class="hex">'+c.rgb+'</div><div class="tiny">'+esc((c.names&&c.names[0])||'')+'</div><div class="tiny">×'+c.count+'</div></div>';
          b2.onclick=function(){ copy(c.rgb); };
          lsw.appendChild(b2);
        });
        lbox.appendChild(lsw);
        lb2.onclick=function(){ lbox.classList.toggle('hide'); lb2.textContent=(lbox.classList.contains('hide')?'اعرض':'اقفل')+' ألوان المكتبات ('+spec.libColors.length+')'; };
        lrow.appendChild(lb2); sum.appendChild(lrow); sum.appendChild(lbox);
        sum.appendChild(el('div','tiny','ألوان المكتبات دي جاية من AndroidX/Material/React Native نفسهم — مش تصميم التطبيق.'));
      }
    }
    if(spec.typeScale.length){
      sum.appendChild(el('div','sec','سلّم الخطوط'));
      var t=el('div','row');
      spec.typeScale.forEach(function(s){ t.appendChild(el('span','pill',s.value+s.unit)); });
      sum.appendChild(t);
    }
    if(spec.radii.length){
      sum.appendChild(el('div','sec','الحواف (dp)'));
      var r=el('div','row');
      spec.radii.slice(0,14).forEach(function(s){ r.appendChild(el('span','pill',s.value+s.unit+' ×'+s.count)); });
      sum.appendChild(r);
    }
    if(spec.spacing.length){
      sum.appendChild(el('div','sec','المسافات والحشو'));
      var sp=el('div','row');
      spec.spacing.slice(0,12).forEach(function(s){ sp.appendChild(el('span','pill',s.value+s.unit+' ×'+s.count)); });
      sum.appendChild(sp);
    }
    if(spec.animations.length){
      sum.appendChild(el('div','sec','حركات ('+spec.animations.length+')'));
      sum.appendChild(el('div','tiny','الحركات دي موارد anim/animator/interpolator في جدول الموارد بأسمائها الحقيقية، ومددها من محتوى كل ملف.'));
      var animRow=function(a){
        var row=el('div','kv');
        row.style.display='block';
        var clean=(a.interpolators||[]).filter(function(x){return x&&!/0x|\?attr|\?\?|^@/.test(x)});
        var dur=(a.durations||[]).map(function(d){return d+'ms'}).join(' · ');
        var right=[dur].concat(clean).filter(function(x){return !!x}).join(' · ')||'—';
        var nm=a.resName||'';
        row.innerHTML='<div style="display:flex;justify-content:space-between;gap:8px;direction:ltr"><span class="mono" style="overflow-wrap:anywhere">'+esc(nm||a.path)+'</span>'+(nm?'<span class="tiny" style="flex:none;opacity:.7">'+esc(a.path.split('/').pop())+'</span>':'')+'</div><div class="tiny" style="margin-top:2px">'+esc(right)+'</div>';
        return row;
      };
      var appAn=spec.animations.filter(function(a){return !a.lib});
      var libAn=spec.animations.filter(function(a){return !!a.lib});
      appAn.slice(0,10).forEach(function(a){ sum.appendChild(animRow(a)); });
      if(!appAn.length) sum.appendChild(el('div','tiny','مفيش حركة خاصة بالتطبيق في الملف ده.'));
      if(libAn.length){
        var alrow=el('div','row'); alrow.style.marginTop='8px';
        var alb=el('button','btn sm','حركات المكتبات ('+libAn.length+') — اعرض');
        var albox=el('div'); albox.className='hide'; albox.style.marginTop='8px';
        libAn.forEach(function(a){ albox.appendChild(animRow(a)); });
        alb.onclick=function(){ albox.classList.toggle('hide'); alb.textContent=(albox.classList.contains('hide')?'اعرض':'اقفل')+' حركات المكتبات ('+libAn.length+')'; };
        alrow.appendChild(alb); sum.appendChild(alrow); sum.appendChild(albox);
        sum.appendChild(el('div','tiny','حركات المكتبات دي جاية من AndroidX/Material — مش تصميم التطبيق.'));
      }
    }
    if(spec.fonts.length){
      sum.appendChild(el('div','sec','الخطوط ('+spec.fonts.length+')'));
      spec.fonts.slice(0,6).forEach(function(f){ sum.appendChild(el('div','kv','<span class="mono">'+esc(f.path.split('/').pop())+'</span><span>'+DLApp.human(f.size)+'</span>')); });
    }
    var imgLine=el('div','sec','الصور');
    imgLine.textContent='الصور: '+spec.images.count+' ('+DLApp.human(spec.images.bytes)+')';
    sum.appendChild(imgLine);
    out.appendChild(sum);

    /* 3. reconstructed resource files */
    if(rep.table){
      var rv=el('div','card');
      rv.appendChild(el('h2',null,'موارد مفكوكة من resources.arsc'));
      rv.appendChild(el('div','muted','دي ملفات XML متولّدة من جدول الموارد، بأسماء الموارد الحقيقية وقيمها — جاهزة تنسخها أو تحفظها.'));
      var rows=[['colors','الألوان'],['dimens','الأبعاد'],['styles','الستايلات والثيمات'],['strings','النصوص'],['bools','قيم منطقية'],['integers','أرقام']];
      var typeMap={colors:'color',dimens:'dimen',styles:'style',strings:'string',bools:'bool',integers:'integer'};
      rows.forEach(function(pair){
        var tn=typeMap[pair[0]];
        var count=0;
        if(rep.table) rep.table.packages.forEach(function(pk){
          pk.entries.forEach(function(e){ if(e.config==='default'&&e.type===tn) count++; });
        });
        if(!count) return;
        var row=el('div','kv');
        row.innerHTML='<span>'+pair[1]+' <span class="tiny">('+count+')</span></span>';
        var btns=el('div','row');
        var v=el('button','btn sm','عرض');
        v.onclick=function(){ v.textContent='…'; var xml=DLSpec.synthXml(rep,pair[0]); v.textContent='عرض'; sheet(pair[1]+' — values/'+pair[0]+'.xml', xml); };
        var sv=el('button','btn sm','حفظ');
        sv.onclick=function(){ sv.textContent='…'; download(pair[0]+'.xml', DLSpec.synthXml(rep,pair[0])); sv.textContent='حفظ'; };
        btns.appendChild(v); btns.appendChild(sv);
        row.appendChild(btns);
        rv.appendChild(row);
      });
      out.appendChild(rv);
    }

    /* 4. file tree */
    var tree=el('div','card');
    tree.appendChild(el('h2',null,'شجرة الملفات <span class="n">'+rep.counts.total+' ملف · '+rep.counts.design+' تصميم</span>'));
    var groups={};
    rep.files.forEach(function(f){
      var d=DLApp.dirOf(f.path)||'(الجذر)';
      (groups[d]=groups[d]||[]).push(f);
    });
    function rank(d){
      if(d.indexOf('res/')===0) return 0;
      if(d==='res') return 1;
      if(d.indexOf('assets/')===0) return 2;
      if(d.indexOf('META-INF')===0) return 5;
      if(d.indexOf('lib/')===0) return 6;
      return 4;
    }
    var order=Object.keys(groups).sort(function(a,b){
      var ra=rank(a), rb=rank(b);
      if(ra!==rb) return ra-rb;
      return a.localeCompare(b);
    });
    order.forEach(function(d){
      var list=groups[d];
      var design=list.some(function(f){return f.design});
      var box=el('div'); box.style.marginBottom='6px';
      var head=el('button','btn sm',esc(d)+' <span class="tiny">('+list.length+')</span>');
      head.style.width='100%'; head.style.textAlign='right';
      var body=el('div'); body.className='hide'; body.style.marginTop='6px';
      var shown=0;
      function addMore(){
        var slice=list.slice(shown, shown+30);
        slice.forEach(function(f){
          var row=el('div','kv');
          var nm=DLApp.baseOf(f.path);
          var labelTxt=f.label||(f.kind==='image'?'صورة':f.kind==='font'?'خط':f.kind==='code'?'كود':'');
          var nameHtml='<span class="mono">'+esc(nm)+'</span>';
          if(f.obfuscated) nameHtml+=' <span class="tag">اسم مشفّر</span>';
          row.innerHTML='<span>'+nameHtml+'<div class="tiny">'+esc(labelTxt)+(labelTxt?' · ':'')+DLApp.human(f.size)+'</div></span>';
          var btns=el('div','row');
          if(f.text){
            var v=el('button','btn sm','عرض');
            v.onclick=function(){ sheet(nm+(f.label?' — '+f.label:''), f.text.length>120000?f.text.slice(0,120000)+'\n\n… (مقطوع للعرض)':f.text); };
            btns.appendChild(v);
            var sv=el('button','btn sm','حفظ');
            sv.onclick=function(){ download(nm.replace(/\.[^.]+$/,'')+'.xml', f.text); };
            btns.appendChild(sv);
          } else if(f.kind==='image'||f.kind==='font'||f.kind==='json'){
            var sv2=el('button','btn sm','حفظ');
            sv2.onclick=async function(){
              sv2.textContent='…';
              try{ var b=await DLApp.readEntry(rep,f.path); download(nm, new Blob([b])); }
              catch(err){ sv2.textContent='فشل'; }
              sv2.textContent='حفظ';
            };
            btns.appendChild(sv2);
          }
          row.appendChild(btns);
          body.appendChild(row);
        });
        shown+=slice.length;
        if(shown<list.length){
          var more=el('button','btn sm','عرض '+Math.min(30,list.length-shown)+' كمان');
          more.onclick=function(){ more.remove(); addMore(); };
          body.appendChild(more);
        }
      }
      head.onclick=function(){
        var isHidden=body.classList.contains('hide');
        if(isHidden&&!shown) addMore();
        body.classList.toggle('hide');
      };
      box.appendChild(head); box.appendChild(body);
      tree.appendChild(box);
    });
    out.appendChild(tree);

    /* 4.3 generated code files */
    var cg=el('div','card');
    cg.appendChild(el('h2',null,'ملفات كود جاهزة <span class="n">منسوخة أو محفوظة</span>'));
    cg.appendChild(el('div','muted','كل ملف بيتولّد من القيم المستخرجة. دوس "حفظ" ينزل عندك، أو "عرض" تشوفه وتنسخه.'));
    var codeFiles=[
      ['design_tokens.dart', function(){ return DLSpec.flutterCode(spec,rep); }, 'Flutter — ألوان وحواف وThemeData'],
      ['theme.css', function(){ return DLSpec.cssTokens(spec); }, 'CSS — متغيرات الألوان والمسافات'],
      ['rn_theme.js', function(){ return DLSpec.rnStyles(spec,rep.bundle); }, 'React Native — StyleSheet']
    ];
    codeFiles.forEach(function(cf){
      var row=el('div','kv');
      row.innerHTML='<span class="mono">'+esc(cf[0])+'<div class="tiny">'+esc(cf[2])+'</div></span>';
      var btns=el('div','row');
      var v=el('button','btn sm','عرض'); v.onclick=function(){ sheet(cf[0], cf[1]()); };
      var sv=el('button','btn sm','حفظ'); sv.onclick=function(){ download(cf[0], cf[1]()); };
      btns.appendChild(v); btns.appendChild(sv);
      row.appendChild(btns);
      cg.appendChild(row);
    });
    out.appendChild(cg);

    /* 4.4 share link */
    var sh=el('div','card');
    sh.appendChild(el('h2',null,'رابط المشاركة <span class="n">الافتراضي</span>'));
    sh.appendChild(el('div','muted','رابط فيه الخلاصة كلها مضغوطة جوه العنوان نفسه — مفيش سيرفر ومفيش رفع ملفات. اللي يفتحه يشوف نفس التصميم، وتقدر تبعته في الشات. الصور والخطوط مش جواه (عشان الرابط يفضل قصير).'));
    var lb=el('button','btn pri','اعمل رابط');
    lb.style.marginTop='10px';
    lb.onclick=async function(){ await makeLink(lb, sh); };
    sh.appendChild(lb);
    out.appendChild(sh);

    /* 4.5 export */
    var ex=el('div','card');
    ex.appendChild(el('h2',null,'تصدير كل حاجة (ZIP)'));
    ex.appendChild(el('div','muted','ملف واحد فيه: XML التصميم كله متفكوك، الألوان والأبعاد والستايلات، الأنيميشن بمدده، الخطوط والصور، كود Flutter، وتقرير يشرح كل فولدر وإيه اللي مستخرج من الملف وإيه اللي تقديري. اللينك مش بيشيل ملفات — الزيب هو التصدير الحقيقي.'));
    var zb=el('button','btn pri','تجهيز ZIP فيه كل حاجة');
    zb.style.marginTop='10px';
    zb.onclick=function(){ exportZip(zb, ex); };
    ex.appendChild(zb);
    var jb=el('button','btn sm','JSON للخلاصة بس');
    jb.style.marginTop='8px';
    jb.onclick=function(){ showJson(); };
    ex.appendChild(jb);
    out.appendChild(ex);

    /* 5. flutter code */
    var fc=el('div','card');
    fc.appendChild(el('h2',null,'كود Flutter من التصميم'));
    fc.appendChild(el('div','muted','ألوان + حواف + مسافات + سلّم خطوط + أنيميشن، جاهز تلزقه في مشروعك.'));
    var fbtn=el('button','btn pri','عرض الكود كامل');
    fbtn.style.marginTop='10px';
    fbtn.onclick=function(){ sheet('Flutter — design_tokens.dart', state.lastCode); };
    fc.appendChild(fbtn);
    out.appendChild(fc);
  }

  /* ================= IMAGE ================= */
  $('#f-img').onchange=function(e){ var f=e.target.files[0]; if(f) runImg(f); };
  function runImg(file){
    var out=$('#img-out'); out.innerHTML='<div class="card"><div class="muted">بقرا الصورة…</div></div>';
    var img=new Image();
    img.onload=function(){
      var cv=document.createElement('canvas');
      var maxW=1400;
      var sc=Math.min(1, maxW/img.naturalWidth);
      cv.width=Math.round(img.naturalWidth*sc); cv.height=Math.round(img.naturalHeight*sc);
      var ctx=cv.getContext('2d');
      ctx.drawImage(img,0,0,cv.width,cv.height);
      var data=ctx.getImageData(0,0,cv.width,cv.height);
      /* guess device scale */
      var guess=1, w0=img.naturalWidth;
      [3,2].forEach(function(k){ if(guess===1&&w0/k>=340&&w0/k<=450) guess=k; });
      state.img={cv:cv,ctx:ctx,data:data,img:img,scale:guess};
      renderImg();
      window.__done=(window.__done||0)+1;
    };
    img.onerror=function(){ out.innerHTML='<div class="card"><div class="err">الصورة مش مقروءة.</div></div>'; };
    img.src=URL.createObjectURL(file);
  };

  function renderImg(){
    var st=state.img, out=$('#img-out'); out.innerHTML='';
    var card=el('div','card');
    card.appendChild(el('h2',null,'الصورة <span class="n">اضغط على أي نقطة تقيس لونها</span>'));
    var wrap=el('div','imgwrap');
    var cv=st.cv; cv.style.width='100%'; cv.style.height='auto';
    wrap.appendChild(cv);
    card.appendChild(wrap);
    var probe=el('div','kv','<span>اللون المختار</span><span class="mono" id="probe-val">—</span>');
    card.appendChild(probe);
    var scaleRow=el('div','row'); scaleRow.style.marginTop='10px';
    scaleRow.appendChild(el('span','tiny','عرض الشاشة المنطقي:'));
    var sel=document.createElement('select');
    [['1','360'],[ '2','390'],['3','393'],['4','402'],['5','412'],['6','430']].forEach(function(p){});
    ['360','375','390','393','402','412','430'].forEach(function(w){
      var o=document.createElement('option'); o.value=w; o.textContent=w+'dp';
      if(+w===Math.round(st.img.naturalWidth/st.scale)) o.selected=true;
      sel.appendChild(o);
    });
    sel.onchange=function(){ st.scale=st.img.naturalWidth/ +sel.value; renderResults(); };
    scaleRow.appendChild(sel);
    card.appendChild(scaleRow);
    out.appendChild(card);
    var res=el('div'); res.id='img-res'; out.appendChild(res);
    cv.onclick=function(ev){
      var r=cv.getBoundingClientRect();
      var x=Math.round((ev.clientX-r.left)/r.width*cv.width), y=Math.round((ev.clientY-r.top)/r.height*cv.height);
      var d=st.data.data, i=(y*cv.width+x)*4;
      var hex=DLImg.hex(d[i],d[i+1],d[i+2]);
      document.getElementById('probe-val').textContent=hex+'  ('+d[i]+','+d[i+1]+','+d[i+2]+')';
      copy(hex);
    };
    renderResults();
    function renderResults(){
      var res=document.getElementById('img-res'); res.innerHTML='';
      var a=DLImg.analyze(st.data,{scale:st.scale});
      st.analysis=a;
      var c1=el('div','card');
      c1.appendChild(el('h2',null,'الألوان المستخرجة'));
      var sw=el('div','sw');
      a.palette.forEach(function(c){
        var b=el('button');
        b.innerHTML='<div class="chip" style="background:'+c.hex+'"></div><div class="meta"><div class="hex">'+c.hex+'</div><div class="tiny">'+c.share+'%</div></div>';
        b.onclick=function(){ copy(c.hex); };
        sw.appendChild(b);
      });
      c1.appendChild(sw);
      res.appendChild(c1);
      if(a.elements.length){
        var c2=el('div','card');
        c2.appendChild(el('h2',null,'العناصر المقاسة <span class="n">'+a.elements.length+'</span>'));
        a.elements.forEach(function(e,i){
          var row=el('div','kv');
          row.innerHTML='<span>عنصر '+(i+1)+'<div class="tiny">'+e.w+'×'+e.h+'px · '+e.fillColor+'</div></span><span>حواف '+e.radiusDp+'dp<div class="tiny">حشو '+e.paddingDp.join('/')+'dp</div></span>';
          c2.appendChild(row);
          if(e.shadow) c2.appendChild(el('div','tiny','ظل: blur '+e.shadow.blurDp+'dp · إزاحة '+e.shadow.offsetYDp+'dp · قوة '+Math.round(e.shadow.strength*100)+'%'));
        });
        res.appendChild(c2);
      }
      if(a.gaps.length){
        var c3=el('div','card');
        c3.appendChild(el('h2',null,'المسافات بين العناصر'));
        var r=el('div','row');
        a.gaps.forEach(function(g){ r.appendChild(el('span','pill',g.value+'dp ×'+g.count)); });
        c3.appendChild(r);
        res.appendChild(c3);
      }
      if(a.textLines.length){
        var c4=el('div','card');
        c4.appendChild(el('h2',null,'أحجام الخط (تقديري)'));
        c4.appendChild(el('div','muted','مقيسة من ارتفاع الحروف. حجم الخط الحقيقي مش موجود في البكسل — ده أقرب تقدير ±15%. عائلة الخط مش ممكن تتقاس من صورة خالص.'));
        var r2=el('div','row');
        a.textSizes.forEach(function(s){ r2.appendChild(el('span','pill',s+'sp≈')); });
        c4.appendChild(r2);
        res.appendChild(c4);
      }
      if(a.inkColors.length){
        var c5=el('div','card');
        c5.appendChild(el('h2',null,'تباين النص مع الخلفية'));
        a.inkColors.forEach(function(c){
          var ok=c.ratio>=4.5;
          c5.appendChild(el('div','kv','<span class="mono">'+c.hex+'</span><span class="tag '+(ok?'g':'w')+'">'+c.ratio+':1</span>'));
        });
        c5.appendChild(el('div','tiny','النسبة 4.5:1 أو أكتر = مقروء حسب WCAG AA.'));
        res.appendChild(c5);
      }
      var c6=el('div','card');
      c6.appendChild(el('h2',null,'كود Flutter للقياسات'));
      var code=[
        'class Measured {',
        '  static const double radius = '+(a.radii.length?a.radii[0]:0)+';',
        '  static const Color surface = Color(0xFF'+a.palette[0].hex.slice(1)+');',
        '  static const Color background = Color(0xFF'+(a.palette[1]?a.palette[1].hex.slice(1):a.palette[0].hex.slice(1))+');',
        '  static const EdgeInsets padding = EdgeInsets.all('+(a.elements[0]&&a.elements[0].paddingDp[0]||16)+');',
        '  static const List<BoxShadow> shadow = ['+(a.elements[0]&&a.elements[0].shadow?'BoxShadow(blurRadius: '+a.elements[0].shadow.blurDp+', offset: Offset(0, '+a.elements[0].shadow.offsetYDp+'), color: Colors.black.withValues(alpha: '+Math.round(a.elements[0].shadow.strength*100)/100+'))':'')+'];',
        '}'
      ].join('\n');
      var b=el('button','btn pri','عرض الكود');
      b.onclick=function(){ sheet('Flutter — measured.dart', code); };
      c6.appendChild(b);
      res.appendChild(c6);
    }
  }

  /* ================= VIDEO ================= */
  $('#f-vid').onchange=function(e){ var f=e.target.files[0]; if(f) runVid(f); };
  async function runVid(file){
    var out=$('#vid-out'); out.innerHTML='';
    $('#vid-progress').classList.remove('hide');
    $('#vid-stage').textContent='بفتح الفيديو…';
    var v=document.createElement('video');
    v.muted=true; v.playsInline=true; v.preload='auto';
    v.src=URL.createObjectURL(file);
    await new Promise(function(res,rej){ v.onloadedmetadata=res; v.onerror=rej; });
    var dur=Math.min(v.duration||0, 30);
    var w=Math.min(240, v.videoWidth||240);
    var h=Math.round(w*(v.videoHeight||v.videoWidth)/ (v.videoWidth||w));
    var fps=24;
    var count=Math.min(480, Math.max(8, Math.round(dur*fps)));
    var cv=document.createElement('canvas'); cv.width=w; cv.height=h;
    var ctx=cv.getContext('2d',{willReadFrequently:true});
    var frames=[];
    for(var i=0;i<count;i++){
      var t=(i/(count-1))*Math.max(0.001,dur-0.04);
      v.currentTime=t;
      await new Promise(function(res){ v.onseeked=res; });
      ctx.drawImage(v,0,0,w,h);
      var d=ctx.getImageData(0,0,w,h).data;
      var gray=new Float32Array(w*h);
      for(var p=0,p2=0;p<w*h;p++,p2+=4) gray[p]=0.2126*d[p2]+0.7152*d[p2+1]+0.0722*d[p2+2];
      frames.push({t:t*1000,gray:gray,w:w,h:h});
      if(i%4===0){
        $('#vid-bar').style.width=Math.round((i/count)*100)+'%';
        $('#vid-stage').textContent='بستخرج الفريمات… '+i+'/'+count;
      }
    }
    $('#vid-bar').style.width='100%';
    $('#vid-stage').textContent='بحسب الحركة…';
    var res=DLVid.analyze(frames,{});
    state.vid=res;
    setTimeout(function(){ $('#vid-progress').classList.add('hide'); },600);
    renderVid(res,dur);
    window.__done=(window.__done||0)+1;
  };

  function renderVid(res,dur){
    var out=$('#vid-out'); out.innerHTML='';
    var c=el('div','card');
    c.appendChild(el('h2',null,'الحركة <span class="n">'+res.segments.length+' حركة · '+res.frameCount+' فريم · '+res.fps+'fps</span>'));
    if(!res.segments.length){
      c.appendChild(el('div','muted','مفيش حركة واضحة في الفيديو. جرب تسجيل فيه انتقال بين شاشتين.'));
      out.appendChild(c); return;
    }
    c.appendChild(el('div','muted','كل حركة لوحدها: المدة، المسافة، المسار، وأقرب منحنى سرعة، وكود Flutter جاهز.'));
    out.appendChild(c);
    res.segments.forEach(function(s){
      var box=el('div','anim');
      var head=el('div','h');
      head.innerHTML='<b>حركة '+s.index+' · '+s.kind+'</b><span class="pill">'+s.durationMs+'ms</span>';
      box.appendChild(head);
      var tbl=el('div');
      tbl.innerHTML='<div class="kv"><span>المدة</span><span>'+s.durationMs+'ms</span></div>'+
        '<div class="kv"><span>المسافة</span><span>'+s.distancePx+'px'+(Math.abs(s.straightPx-s.distancePx)>2?' (مسار منحني)':'')+'</span></div>'+
        '<div class="kv"><span>الاتجاه</span><span>Δx '+s.dx+' · Δy '+s.dy+'</span></div>'+
        '<div class="kv"><span>المنحنى الأقرب</span><span>'+s.curveLabel+' <span class="tiny">(خطأ '+s.fitErrorPct+'%)</span></span></div>'+
        '<div class="kv"><span>البديل</span><span class="tiny">'+s.second.label+' ('+s.second.err+'%)</span></div>';
      box.appendChild(tbl);
      var btns=el('div','row'); btns.style.marginTop='8px';
      var b1=el('button','btn sm','كود الحركة'); b1.onclick=function(){ sheet('Motion '+s.index+' — '+s.durationMs+'ms', DLVid.flutterCode(s,1)); };
      var b2=el('button','btn sm','نسخ الأرقام'); b2.onclick=function(){ copy('duration: '+s.durationMs+'ms\ncurve: '+s.curve+'\ndistance: '+s.distancePx+'px (dx '+s.dx+', dy '+s.dy+')\nfit error: '+s.fitErrorPct+'%'); };
      btns.appendChild(b1); btns.appendChild(b2);
      box.appendChild(btns);
      out.appendChild(box);
    });
    var all=el('div','card');
    all.appendChild(el('h2',null,'كود كل الحركات'));
    var code=res.segments.map(function(s){return DLVid.flutterCode(s,1)}).join('\n\n');
    var b=el('button','btn pri','عرض الكل');
    b.onclick=function(){ sheet('motions.dart', code); };
    all.appendChild(b);
    out.appendChild(all);
  }

  function showTab(name){
    document.querySelectorAll('.tabs button').forEach(function(x){ x.classList.toggle('on', x.dataset.tab===name); });
    ['apk','img','vid'].forEach(function(t){ $('#pane-'+t).classList.toggle('hide', t!==name); });
    $('#bar').classList.toggle('hide', name!=='apk'||!state.spec);
  }
  /* ---------- shared link view ---------- */
  (async function(){
    if(!/[#&]s=/.test(location.hash||'')) return;
    try{
      var c=await DLShare.unpack(location.hash);
      if(!c) return;
      showTab('apk');
      var out=$('#apk-out'); out.innerHTML='';
      var card=el('div','card');
      card.appendChild(el('h2',null,'تصميم مشترك <span class="n">متفكوك من الرابط</span>'));
      card.appendChild(el('div','muted',esc((c.app.l||'')+(c.app.pkg?' · '+c.app.pkg:''))));
      var sw=el('div','sw'); sw.style.marginTop='10px';
      (c.c||[]).forEach(function(x){
        var b=el('button');
        b.innerHTML='<div class="chip" style="background:'+esc(x[0])+'"></div><div class="meta"><div class="hex">'+esc(x[0])+'</div><div class="tiny">'+esc(x[1]||'')+'</div><div class="tiny">×'+x[2]+'</div></div>';
        b.onclick=function(){ copy(x[0]); };
        sw.appendChild(b);
      });
      card.appendChild(sw);
      function pills(title, arr, fmt){
        if(!arr||!arr.length) return;
        card.appendChild(el('div','sec',title));
        var row=el('div','row');
        arr.forEach(function(x){ row.appendChild(el('span','pill',esc(fmt(x)))); });
        card.appendChild(row);
      }
      pills('الحواف', c.r, function(x){return x[0]+x[1]+' ×'+x[2]});
      pills('المسافات', c.s, function(x){return x[0]+x[1]+' ×'+x[2]});
      pills('الخطوط', c.t, function(x){return x[0]+x[1]});
      if(c.a&&c.a.length){
        card.appendChild(el('div','sec','الأنيميشن'));
        c.a.forEach(function(x){
          card.appendChild(el('div','kv','<span class="mono">'+esc(x[0])+'</span><span>'+x[1].map(function(d){return d+'ms'}).join(', ')+(x[2]&&x[2].length?' · '+esc(x[2].join(', ')):'')+'</span>'));
        });
      }
      if(c.m&&c.m.length){
        card.appendChild(el('div','sec','الحركة (فيديو)'));
        c.m.forEach(function(m){
          card.appendChild(el('div','kv','<span>حركة '+m.i+'</span><span>'+m.d+'ms · '+esc(m.c)+' · Δ'+m.x+','+m.y+'</span>'));
        });
      }
      var txt=el('div','card');
      txt.appendChild(el('h2',null,'النص الكامل'));
      var pre=el('pre',null,esc(DLShare.plain(c,c.m)));
      txt.appendChild(pre);
      var cb=el('button','btn pri','انسخ النص'); cb.onclick=function(){ copy(DLShare.plain(c,c.m)); };
      txt.appendChild(cb);
      out.appendChild(card); out.appendChild(txt);
    }catch(err){
      $('#apk-out').innerHTML='<div class="card"><div class="err">الرابط مش مقروء: '+esc(err.message||err)+'</div></div>';
    }
  })();

  /* ---------- demo mode: ?demo=apk|img|vid loads a sample from the same folder ---------- */
  (async function(){
    var m=/[?&]demo=(apk|img|vid)/.exec(location.search);
    if(!m) return;
    var kind=m[1];
    var url=kind==='apk'?'./demo.apk':kind==='img'?'./demo.png':'./demo.mp4';
    showTab(kind);
    try{
      var r=await fetch(url,{cache:'no-store'});
      if(!r.ok) throw new Error('demo fetch '+r.status);
      var blob=await r.blob();
      var f=new File([blob], url.split('/').pop(), {type:blob.type});
      if(kind==='apk') runApk(f); else if(kind==='img') runImg(f); else runVid(f);
    }catch(err){
      var box=kind==='apk'?'#apk-out':kind==='img'?'#img-out':'#vid-out';
      $(box).innerHTML='<div class="card"><div class="err">مش قادر أجيب الملف التجريبي: '+esc(err.message||err)+'</div></div>';
    }
  })();

  /* ---------- sticky bar ---------- */
  function on(sel, fn){ var e=$(sel); if(e) e.onclick=fn; }
  on('#btn-copy-all', function(){ if(state.lastCode) sheet('Flutter — design_tokens.dart', state.lastCode); });
  on('#btn-zip', function(){ exportZip($('#btn-zip'), $('#apk-out')); });
  on('#btn-link', function(){
    var cards=document.querySelectorAll('#apk-out .card'), target=null;
    for(var i=0;i<cards.length;i++){ if(cards[i].textContent.indexOf('رابط المشاركة')>=0) target=cards[i]; }
    if(!state.apk||!state.spec){
      var out=$('#apk-out');
      if(out) out.innerHTML='<div class="card"><div class="err">مفيش تحليل لسه — اختار ملف APK الأول، وبعدها الرابط والزيب يشتغلوا.</div></div>';
      return;
    }
    if(target){ target.scrollIntoView({behavior:'smooth',block:'center'}); var b=target.querySelector('button.pri'); if(b) makeLink(b,target); }
    else { makeLink($('#btn-link'), $('#apk-out')); }
  });
  async function makeLink(btn, host){
    if(!state.apk||!state.spec) return;
    var old=btn.textContent; btn.textContent='بجهز الرابط…';
    try{
      var motions=state.vid&&state.vid.segments?state.vid.segments:null;
      var r=await DLShare.pack(state.apk,state.spec,{motions:motions});
      var box=host.querySelector('.linkbox');
      if(box) box.remove();
      box=el('div','linkbox'); box.style.marginTop='10px';
      if(r.ok){
        var inp=document.createElement('input');
        inp.type='text'; inp.value=r.url; inp.readOnly=true;
        inp.style.cssText='width:100%;direction:ltr;text-align:left;font-family:ui-monospace,Menlo,monospace;font-size:11px;padding:9px;border-radius:10px;border:1px solid var(--line);background:#0f0f15;color:var(--txt)';
        box.appendChild(inp);
        box.appendChild(el('div','tiny','طول الرابط: '+r.length+' حرف · بعد الضغط: '+Math.round(r.gzBytes/1024*10)/10+'KB'));
        inp.onfocus=function(){ inp.select(); };
        var row=el('div','row'); row.style.marginTop='8px';
        var cb=el('button','btn sm pri','انسخ الرابط');
        cb.onclick=function(){ inp.focus(); inp.select(); copy(r.url); cb.textContent='اتنسخ ✓'; setTimeout(function(){cb.textContent='انسخ الرابط'},1800); };
        row.appendChild(cb);
        var op=el('a','btn sm','افتح الرابط');
        op.href=r.url; op.target='_blank'; op.rel='noopener';
        op.style.textDecoration='none';
        row.appendChild(op);
        box.appendChild(row);
        btn.textContent='الرابط جاهز ✓';
      }else{
        box.appendChild(el('div','err','الرابط طوله '+r.length+' حرف — أطول من 8000 فممكن يتقطع في الشات. استخدم النص تحت، أو ZIP لو على واي فاي.'));
        var ta=document.createElement('textarea');
        ta.value=DLShare.plain(r.compact, motions); ta.readOnly=true; ta.rows=10;
        ta.style.cssText='width:100%;margin-top:8px;font-family:inherit;font-size:12.5px;padding:10px;border-radius:10px;border:1px solid var(--line);background:#0f0f15;color:var(--txt)';
        box.appendChild(ta);
        var cb2=el('button','btn sm','انسخ النص'); cb2.onclick=function(){ ta.select(); copy(ta.value); cb2.textContent='اتنسخ ✓'; };
        box.appendChild(cb2);
        btn.textContent='الرابط طويل';
      }
      host.appendChild(box);
    }catch(err){ btn.textContent='فشل: '+(err.message||err); }
  }
  function exportZip(btn, host){
    if(!btn) return;
    if(!state.apk||!state.spec){
      if(host) host.insertAdjacentHTML('afterbegin','<div class="card"><div class="err">مفيش تحليل لسه — اختار ملف APK الأول.</div></div>');
      return;
    }
    if(typeof DLExport==='undefined'){ btn.textContent='مكتبة الزيب مش محمّلة'; return; }
    var old=btn.textContent; btn.textContent='بجهز الملف…';
    (async function(){
      try{
        var motions=state.vid&&state.vid.segments?state.vid.segments:null;
        var raw=[], appA=[], budget=8*1024*1024;
        var picks=state.apk.files.filter(function(f){return (f.kind==='image'||f.kind==='font')&&f.size<2000000;});
        for(var i=0;i<picks.length;i++){
          if(budget<=0) break;
          try{
            var b=await DLApp.readEntry(state.apk,picks[i].path);
            raw.push({name:picks[i].path,data:b}); budget-=b.length;
            var nm=picks[i].path.split('/').pop();
            if(!DLSpec.isLib(nm) && !/\/(abc|androidx|mtrl|design_)/i.test(picks[i].path)) appA.push({name:picks[i].path,data:b});
          }catch(e){}
        }
        var bytes=DLExport.build(state.apk,state.spec,{motions:motions,rawFiles:raw,appAssets:appA});
        var base=(state.apkName||'design').replace(/\.apk$/i,'');
        var blob=new Blob([bytes],{type:'application/zip'});
        if(!bytes||!bytes.length) throw new Error('الملف فاضي');
        var url=URL.createObjectURL(blob);
        var a=document.createElement('a'); a.href=url; a.download=base+'-design.zip';
        document.body.appendChild(a); a.click(); a.remove();
        if(host){
          var box=host.querySelector('.zipbox'); if(box) box.remove();
          box=el('div','zipbox card');
          box.innerHTML='<h2>ملف الزيب جاهز</h2><div class="muted">'+Math.round(bytes.length/1024)+' كيلو · '+base+'-design.zip</div>'+
            '<div class="tiny" style="margin-top:6px">لو التحميل مبدأش لوحده (بيحصل في بعض متصفحات أندرويد)، دوس على اللينك ده:</div>';
          var link=document.createElement('a');
          link.href=url; link.download=base+'-design.zip'; link.textContent='تنزيل الزيب';
          link.className='btn pri'; link.style.cssText='display:inline-block;margin-top:8px;text-decoration:none;text-align:center';
          box.appendChild(link);
          host.insertBefore(box, host.firstChild);
          box.scrollIntoView({behavior:'smooth',block:'center'});
        }
        btn.textContent='اتنزّل ✓';
      }catch(err){ btn.textContent='فشل: '+(err.message||err); }
      setTimeout(function(){ btn.textContent=old; },2200);
    })();
  }
  function showJson(){
    var payload={type:state.apk?state.apk.type:null,counts:state.apk?state.apk.counts:null,
      colors:state.spec?state.spec.colors.map(function(c){return {hex:c.rgb,names:c.names,count:c.count}}):[],
      radii:state.spec?state.spec.radii:[],spacing:state.spec?state.spec.spacing:[],
      typeScale:state.spec?state.spec.typeScale:[],
      animations:state.spec?state.spec.animations.map(function(a){return {path:a.path,durations:a.durations,interpolators:a.interpolators}}):[]
    };
    sheet('design.json', JSON.stringify(payload,null,2));
  }
})();
