export function mountLayers(root, editor, amend, loadLayer) {
  const find = s => root.querySelector(s);
  const list = find(".layer-list"), grid = find(".layer-grid"), cells = find(".layer-cells");
  const note = find(".layer-note"), load = find(".layer-load");
  const fields = [...root.querySelectorAll("[data-layer]")];
  let selected = -1;
  const frame = () => editor.selectedPart().frame;
  const current = () => frame().layers?.[selected];
  function tracks() {
    const parts = editor.segments;
    const count = Math.max(...parts.map(p => p.frame.layers?.length || 0));
    const total = parts.reduce((n,p) => n + (p.end-p.start),0);
    root.querySelectorAll(".layer-row,.layer-label").forEach(el => el.remove());
    const rows = "24px 33px " + (count ? "repeat("+count+",23px) " : "") + "22px 25px";
    find(".timeline-content").style.gridTemplateRows = rows;
    find(".timeline-labels").style.gridTemplateRows = rows;
    for (let n=count-1;n>=0;n--) {
      const label = document.createElement("span"), row = document.createElement("div");
      label.className = "layer-label";
      label.textContent = "Слой " + (n+1);
      row.className = "layer-row";
      parts.forEach((p,i) => {
        const layer = p.frame.layers?.[n];
        const block = document.createElement(layer ? "button" : "span");
        block.style.width = (p.end-p.start)/total*100+"%";
        if (layer) {
          block.type = "button";
          block.textContent = (layer.name || "Исходник") + " · " + (layer.cell+1)+"/"+layer.grid;
          block.setAttribute("aria-pressed",String(i===editor.selectedIndex() && n===selected));
          block.onclick = () => {
            selected = n;
            editor.selectLayerPart(i);
            find('[data-editor-panel="frame"]').click();
          };
        }
        row.append(block);
      });
      find(".timeline-labels").children[1].after(label);
      find(".montage-track").after(row);
    }
  }
  find('[data-editor-panel="frame"]').addEventListener("click",()=>requestAnimationFrame(videoRefresh));
  const videoRefresh=()=>root.dispatchEvent(new Event("layerrefresh"));
  const crop = find(".layer-crop");
  let drag;
  crop.onpointermove = e => {
    if (!drag) return;
    const rect=crop.getBoundingClientRect();
    const scale=Math.min(rect.width/crop.width,rect.height/crop.height);
    const pen=crop.getContext("2d");
    videoRefresh();
    pen.lineWidth=2;
    pen.strokeStyle="#fff";
    pen.strokeRect((drag.x-rect.left-(rect.width-crop.width*scale)/2)/scale,
      (drag.y-rect.top-(rect.height-crop.height*scale)/2)/scale,
      (e.clientX-drag.x)/scale,(e.clientY-drag.y)/scale);
  };
  crop.onpointerdown = e => {
    crop.setPointerCapture(e.pointerId);
    drag = { x:e.clientX, y:e.clientY };
  };
  crop.onpointercancel = () => {drag=null;};
  crop.onpointerup = e => {
    if (!drag) return;
    const rect=crop.getBoundingClientRect();
    const scale=Math.min(rect.width/crop.width,rect.height/crop.height);
    const w=crop.width*scale,h=crop.height*scale;
    const layer=current();
    const pct=n=>Math.max(0,Math.min(100,Math.round(1000*n)/10));
    const dx=Math.abs(e.clientX-drag.x),dy=Math.abs(e.clientY-drag.y);
    const x=pct(((e.clientX+drag.x)/2-rect.left-(rect.width-w)/2)/w);
    const y=pct(((e.clientY+drag.y)/2-rect.top-(rect.height-h)/2)/h);
    drag=null;
    amend(()=>{
      layer.x=x; layer.y=y;
      if (dx>5 && dy>5) {
        const stage=find(".editor-stage");
        const cols=layer.grid<=3?1:2;
        const ratio=stage.clientWidth/stage.clientHeight*layer.grid/(cols*cols);
        layer.zoom=Math.min(1200,Math.max(100,Math.round(100*Math.min(w,h*ratio)/Math.max(dx,dy*ratio))));
      }
    });
  };
  function paint() {
    const layers = frame().layers || [];
    if (selected >= layers.length) selected = -1;
    list.replaceChildren(new Option("Фон", "-1"), ...layers.map((v,i)=>new Option("Слой "+(i+1),i)));
    list.value = selected;
    find(".layer-add").disabled = layers.length >= 8;
    find(".layer-back input").checked = !!frame().black;
    const layer = current();
    crop.layer=layer;
    find(".layer-settings").hidden = !layer;
    find(".layer-back").hidden = !!layer;
    find(".base-controls").hidden = !!layer || !!frame().black;
    tracks();
    if (!layer) return;
    fields.forEach(el=>el.value=layer[el.dataset.layer]);
    find(".layer-offset").hidden = !layer.asset;
    find(".layer-name").textContent = (layer.name || "Исходное видео") + " · без звука";
    grid.value = layer.grid;
    cells.style.gridTemplateColumns = layer.grid <= 3 ? "1fr" : "1fr 1fr";
    cells.replaceChildren(...Array.from({length:layer.grid}, (_,i)=>{
      const button = document.createElement("button");
      button.type="button";
      button.textContent=i+1;
      button.setAttribute("aria-pressed",String(i===layer.cell));
      button.onclick=()=>amend(()=>layer.cell=i);
      return button;
    }));
  }
  list.onchange = () => {selected=Number(list.value);editor.revealSelected();paint();videoRefresh();};
  find(".layer-back input").onchange = e => amend(f=>f.black=e.target.checked);
  find(".layer-add").onclick = () => amend(f=>{
    const layers = f.layers ||= [];
    selected=layers.length;
    layers.push({grid:3,cell:selected%3,x:50,y:50,zoom:100,asset:"",name:"",offset:0});
  });
  grid.onchange = ()=>amend(()=>{
    const layer=current();
    layer.grid=Number(grid.value);
    layer.cell=Math.min(layer.cell,layer.grid-1);
  });
  fields.forEach(el=>el.onchange=()=>{
    if (!el.checkValidity() || !el.value) return paint();
    amend(()=>current()[el.dataset.layer]=Number(el.value));
  });
  find(".layer-delete").onclick=()=>amend(f=>{f.layers.splice(selected,1);selected=-1;});
  find(".layer-reset").onclick=()=>amend(()=>Object.assign(current(),{asset:"",name:"",offset:0}));
  find(".layer-copy").onclick=()=>amend(f=>{
    const original = editor.selectedPart();
    for (const part of editor.segments) {
      if (part===original) continue;
      part.frame.layers=structuredClone(f.layers);
      part.frame.black=!!f.black;
      for (const layer of part.frame.layers) {
        if (layer.asset) layer.offset=Math.max(0,layer.offset+Number(part.start)-Number(original.start));
      }
    }
    note.textContent="Слои применены ко всем отрезкам.";
  });
  load.onclick=async()=>{
    const layer=current();
    try {
      const path=await window.chooseVideoportVideo();
      if (!path) return;
      load.disabled=true;
      note.textContent="Копируем видео в проект. Для несовместимых форматов создаём MP4…";
      const result=await loadLayer(path);
      if (root.isConnected && editor.segments.some(p=>p.frame.layers?.includes(layer))) {
        amend(()=>Object.assign(layer,result));
      }
      note.textContent="";
    } catch (e) { note.textContent=e.message; }
    finally { load.disabled=false; }
  };
  return paint;
}

export function overlayPlayer(video, source, refresh) {
  const crop=video.closest(".clip-editor").querySelector(".layer-crop");
  const canvas=document.createElement("canvas");
  canvas.className="layer-preview";
  video.after(canvas);
  const ctx=canvas.getContext("2d");
  const files=new Map();
  function clear() {
    for (const v of files.values()) { v.pause();v.removeAttribute("src");v.load(); }
    files.clear();
  }
  function paint(view, time, playing) {
    const layers=view.layers || [];
    canvas.hidden=!layers.length;
    video.style.opacity=view.black ? "0" : "1";
    for (const [key,v] of files) if (!layers.includes(key) || key.asset!==v.dataset.asset) {
      v.pause();files.delete(key);
    }
    if (!layers.length) return;
    const w=canvas.clientWidth*2,h=canvas.clientHeight*2;
    if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
    ctx.clearRect(0,0,w,h);
    for (const layer of layers) {
      let v=video;
      if (layer.asset) {
        if (!files.has(layer)) {
          const media=document.createElement("video");
          media.muted=true;
          media.dataset.asset=layer.asset;
          media.src=source.replace("/clip-source/","/clip-layer/")+"/"+layer.asset;
          media.onloadeddata=media.onseeked=()=>{ if (files.has(layer)) refresh(); };
          files.set(layer,media);
        }
        v=files.get(layer);
        const target=Math.max(0,time+layer.offset);
        if (!v.readyState || target>=v.duration) {v.pause();continue;}
        if (!v.seeking && Math.abs(v.currentTime-target)>(playing ? .13 : .035)) v.currentTime=target;
        if (playing && v.paused) v.play().catch(()=>{});
        if (!playing) v.pause();
      }
      if (v.readyState<2) continue;
      const cols=layer.grid<=3?1:2,rows=layer.grid/cols;
      const a=w/cols,b=h/rows;
      const scale=Math.max(a/v.videoWidth,b/v.videoHeight)*Math.max(100,layer.zoom)/100;
      const sw=a/scale,sh=b/scale;
      const left=Math.min(v.videoWidth-sw,Math.max(0,v.videoWidth*layer.x/100-sw/2));
      const top=Math.min(v.videoHeight-sh,Math.max(0,v.videoHeight*layer.y/100-sh/2));
      if (layer===crop.layer && crop.clientWidth) {
        const pen=crop.getContext("2d");
        crop.height=Math.round(crop.width*v.videoHeight/v.videoWidth);
        pen.drawImage(v,0,0,crop.width,crop.height);
        const k=crop.width/v.videoWidth;
        pen.strokeStyle="#ff914e";
        pen.lineWidth=3;
        pen.strokeRect(left*k,top*k,sw*k,sh*k);
      }
      const dw=a*Math.min(1,layer.zoom/100), dh=b*Math.min(1,layer.zoom/100);
      ctx.drawImage(v,left,top,sw,sh,layer.cell%cols*a+(a-dw)/2,Math.floor(layer.cell/cols)*b+(b-dh)/2,dw,dh);
    }
  }
  return {paint,clear,pause:()=>files.forEach(v=>v.pause())};
}
