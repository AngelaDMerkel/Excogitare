/* Refine edits the active map through the same snapshot path as repair. */
(() => {
  const rules = window.V3ExistingRules;
  const geometry = rules.refineGeometry;
  const root = $('refine-panel');
  document.body.dataset.refineUi = 'generate';

  function element(tag, css = '', text = '') {
    const node = document.createElement(tag);
    node.className = css;
    node.textContent = text;
    return node;
  }
  const button = (label, css) => element('button', css, label);
  // Retain the file input and shared map hooks from the base workspace.
  const legacy = element('div');
  legacy.hidden = true;
  legacy.append(...root.childNodes);
  root.append(legacy);
  const toolbar = element('div', 'rf-toolbar');
  const importButton = $('import-map');
  importButton.textContent = 'Import';
  importButton.setAttribute('aria-label', 'Import .Civ5Map');
  const undo = button('Undo', 'rf-history-button'), redo = button('Redo', 'rf-history-button');
  undo.setAttribute('aria-label', 'Undo edit');
  redo.setAttribute('aria-label', 'Redo edit');
  toolbar.append(importButton, undo, redo);
  const rows = element('div', 'studio-rows');
  const fields = {};
  const layerNames = ['Terrain', 'Relief', 'Vegetation', 'Water', 'Resources'];
  const regionKinds = {
    'Terrain region': 'terrain', Landmass: 'landmass', Woodland: 'woodland',
    Highlands: 'highlands', 'Mountain range': 'range', 'River system': 'river', 'Water body': 'water',
  };
  for (const [name, choices] of Object.entries(rules.refineChoices)) {
    const label = element('label', 'rf-field'), select = element('select');
    select.id = 'refine-' + name.toLowerCase();
    select.dataset.refineMenu = '';
    select.setAttribute('aria-label', name);
    select.onchange = () => changeField(name, select.value);
    fields[name] = select;
    setChoices(name, choices);
    label.append(element('span', '', name), select);
    rows.append(label);
  }

  function setChoices(name, choices) {
    const select = fields[name];
    select.replaceChildren(...choices.map(value => new Option(value, value)));
    if (name === 'Preset') {
      const custom = new Option('Custom', 'Custom');
      custom.disabled = true;
      select.append(custom);
    } else if (name !== 'Selection') {
      select.prepend(new Option('Automatic', 'Automatic'));
    }
  }

  const checks = element('section', 'rf-section'), checkHead = element('div', 'rf-check-head');
  const checkButton = button('Check map', 'rf-check-button');
  const checkResult = element('p', 'rf-check-result', 'Not checked'), issueList = element('div');
  checkHead.append(element('h3', '', 'Check & repair'), checkButton);
  checkResult.setAttribute('role', 'status');
  checks.append(checkHead, checkResult, issueList);
  root.append(toolbar, rows, checks);

  const footer = element('div', 'refine-footer'), ready = element('div', 'rf-ready');
  const summary = element('div', 'rf-summary'), note = element('small'), clear = $('clear-area');
  note.setAttribute('role', 'status');
  clear.textContent = 'Deselect';
  const action = button('Regenerate', 'primary');
  action.id = 'refine-action';
  summary.append(note, clear);
  ready.append(summary, action);

  // Only corrections need the original/proposed review and confirmation step.
  const review = $('preview-bar'), copy = review.querySelector('.preview-copy');
  const detail = $('preview-detail'), compare = $('compare'), accept = $('accept'), discard = $('discard');
  const original = button('Original'), proposed = button('Proposed');
  const comparison = element('div', 'rf-compare'), reviewTop = element('div', 'rf-review-top');
  const reviewActions = element('div', 'rf-review-actions');
  compare.hidden = true;
  accept.textContent = 'Apply';
  detail.setAttribute('role', 'status');
  original.onclick = () => { if (!showOriginal) compare.click(); };
  proposed.onclick = () => { if (showOriginal) compare.click(); };
  comparison.append(original, proposed);
  reviewTop.append(copy, comparison);
  reviewActions.append(discard, accept);
  review.className = 'refine-review';
  review.replaceChildren(reviewTop, detail, reviewActions, compare);
  footer.append(ready, review);
  document.querySelector('.panel').append(footer);

  let restoring = false, pointer = null, boundary = [];
  let repairing = false, findings = [], picked = new Set();
  const undoStack = [], redoStack = [];
  const busy = () => historyBusy || generationPending || restoring;
  const locked = () => !!preview || busy();
  const canSelect = () => mode === 'refine' && !mobileMedia.matches && !locked();

  // One source per selection and settings. A new selection or an explicit
  // setting change starts a fresh series from the current map.
  function beginEdit(cells = [], kind = 'Click or drag', method = 'Click or drag', preset = 'Adaptive', overrides = {}) {
    const source = current.map;
    const values = rules.resolveRefinement(source, cells, kind, preset, overrides);
    return { source, cells, kind, method, preset, overrides, values, attempt: 0, changed: 0, variants: new WeakSet() };
  }
  let edit = beginEdit();

  function displaySettings() {
    fields.Selection.value = edit.method;
    const adaptive = edit.preset === 'Adaptive';
    fields.Preset.value = !adaptive && layerNames.some(key => key in edit.overrides) ? 'Custom' : edit.preset;
    fields.Preset.toggleAttribute('data-reselect', adaptive && Object.keys(edit.overrides).length > 0);
    for (const [key, value] of Object.entries(edit.values)) {
      const select = fields[key], pinned = adaptive && key in edit.overrides;
      select.options[0].disabled = !pinned;
      select.value = value;
      select.toggleAttribute('data-reselect', adaptive && !pinned);
      select.closest('.rf-field').toggleAttribute('data-pinned', pinned);
      if (pinned) select.setAttribute('aria-description', 'Pinned. Choose Automatic to follow the selection.');
      else select.removeAttribute('aria-description');
    }
    document.dispatchEvent(new Event('v3:controls-change'));
  }

  function leaveRepair() {
    repairing = false;
    highlight = [];
  }

  function selectCells(cells, kind, method = edit.method) {
    pointer = null;
    boundary = [];
    leaveRepair();
    selection = [...new Set(cells)].sort((a,b) => a-b);
    edit = beginEdit(selection, kind, method, edit.preset, edit.overrides);
    displaySettings();
    updateSelection();
  }

  function changeField(name, value) {
    if (locked()) return;
    if (name === 'Selection') {
      const cells = value === 'Whole map' ? current.map.tiles.map((_, i) => i) : [];
      selectCells(cells, value, value);
      return;
    }
    leaveRepair();
    const preset = name === 'Preset' ? value : edit.preset;
    const overrides = name === 'Preset' ? {} : { ...edit.overrides };
    if (name !== 'Preset') {
      if (value === 'Automatic') delete overrides[name];
      else overrides[name] = value;
    }
    edit = beginEdit(edit.cells, edit.kind, edit.method, preset, overrides);
    displaySettings();
    sync();
    renderMap();
  }

  clear.onclick = () => {
    const method = edit.method === 'Whole map' ? 'Click or drag' : edit.method;
    selectCells([], method, method);
  };

  function sync() {
    const disabled = locked();
    undo.disabled = disabled || !undoStack.length;
    redo.disabled = disabled || !redoStack.length;
    importButton.disabled = checkButton.disabled = disabled;
    rows.inert = issueList.inert = disabled;
    for (const field of Object.values(fields)) {
      if (field.disabled !== disabled) field.disabled = disabled;
    }
    ready.hidden = !!preview;
    review.hidden = !preview;
    original.disabled = proposed.disabled = busy();
    original.setAttribute('aria-pressed', String(showOriginal));
    proposed.setAttribute('aria-pressed', String(!showOriginal));
    accept.disabled = discard.disabled = busy() || !preview;
    clear.hidden = repairing || !selection.length;
    clear.disabled = disabled;
    const n = selection.length;
    let enabled;
    if (boundary.length) {
      note.textContent = `${boundary.length} points · Enter to finish · Esc to cancel`;
      action.textContent = 'Finish boundary';
      enabled = boundary.length >= 3;
    } else if (repairing) {
      note.textContent = `${picked.size} corrections · whole map`;
      action.textContent = 'Preview corrections';
      enabled = picked.size > 0;
    } else {
      const values = layerNames.map(k => edit.values[k]);
      const direct = values.some(v => v !== 'Keep') && !values.includes('Regenerate');
      action.textContent = direct ? 'Apply edits' : 'Regenerate';
      note.textContent = n ? `${n} selected${edit.changed ? ' · ' + edit.changed + ' changed' : ''}` : selectionHint();
      enabled = n > 0 && values.some(v => v !== 'Keep');
    }
    action.disabled = disabled || !!pointer || !enabled;
    document.body.dataset.selectionTool = canSelect() && edit.method !== 'Whole map' ? 'select' : 'none';
  }

  function selectionHint() {
    switch (edit.method) {
      case 'Click or drag': return 'Click a region or drag an area';
      case 'Rectangle': return 'Drag an area on the map';
      case 'Custom boundary': return 'Trace a boundary or click its corners';
      case 'Single tile': return 'Click a tile on the map';
      default: return 'Click a region on the map';
    }
  }

  async function roll() {
    // An undone variation is still a version the user has already seen.
    // Look it up in retained history without keeping evicted maps alive.
    const prior = history.filter(world => edit.variants.has(world.map)).map(world => world.map);
    const attempt = edit.attempt + 1;
    const result = rules.rollRefinement(edit.source, edit.cells, edit.kind, edit.preset, edit.overrides,
      attempt, current.map, prior);
    if (!result.changed.length) {
      // Try fresh seeds next time without adding an undo step. Failed writes
      // below still retry the same candidate.
      edit = { ...edit, attempt };
      toast(result.effect || 'No suitable changes here. Try a larger selection.');
      return;
    }
    const next = { ...edit, attempt, changed: result.changed.length };
    const title = action.textContent === 'Regenerate' ? 'Regenerated region' : 'Edited region';
    if (!await commitRefinement(result.map, title, next)) return;
    const notices = [];
    if (result.removedFeatures || result.removedResources) {
      const removals = [[result.removedFeatures,'feature'], [result.removedResources,'deposit']]
        .filter(([n]) => n).map(([n,label]) => n + ' ' + label + (n===1?'':'s'));
      notices.push('Removed ' + removals.join(' and ') + '. Undo restores the previous map.');
    }
    // A requested correction may have been skipped even if another layer changed.
    if (result.effect && (edit.preset !== 'Adaptive' || layerNames.some(key => key in edit.overrides))) notices.push(result.effect);
    if (notices.length) toast(notices.join(' '));
  }

  action.onclick = async () => {
    if (!canSelect() || pointer) return;
    if (boundary.length) return finishBoundary();
    if (repairing) return previewCorrections();
    if (!edit.cells.length) return;
    try { await roll(); } catch (error) { toast(error.message); }
  };

  function remember(stack, world, state) {
    stack.push({ world, edit:state });
    if (stack.length >= HISTORY_LIMIT) stack.shift();
  }

  function accepted(before, world, next) {
    remember(undoStack, before, edit);
    redoStack.length = 0;
    if (next) next.variants.add(world.map);
    edit = next ?? beginEdit(edit.cells, edit.kind, edit.method, edit.preset, edit.overrides);
    displaySettings();
    sync();
  }

  async function restore(from, to, reason) {
    if (locked() || !from.length) return;
    const entry = from.at(-1);
    let world = entry.world, retained = history.includes(world);
    restoring = true;
    busyHistory(true);
    try {
      if (retained && historyStore && world.historyId) retained = await historyStore.select(world.historyId);
      if (!retained) {
        // A bookmarked map or many later rolls may have evicted an undo target.
        world = { ...world, uid:++serial, change:'Restored ' + (world.change || 'map') };
        busyHistory(false);
        if (!await addSnapshot(world)) return;
      }
      from.pop();
      remember(to, current, edit);
      edit = entry.edit;
      selection = edit.cells;
      setCurrent(world, { reason, keepSelection:true, keepView:true, remember:false });
      displaySettings();
    } catch {
      toast('Could not restore this edit. The accepted map is unchanged.');
    } finally {
      restoring = false;
      busyHistory(false);
    }
  }
  undo.onclick = () => restore(undoStack,redoStack,'undo');
  redo.onclick = () => restore(redoStack,undoStack,'redo');

  function worldChanged(before, world, options={}) {
    pointer = null;
    boundary = [];
    leaveRepair();
    findings = [];
    picked.clear();
    issueList.replaceChildren();
    checkResult.textContent = 'Not checked';
    checkResult.classList.remove('has-issues');
    if (!['refine','undo','redo'].includes(options.reason)) {
      undoStack.length = redoStack.length = 0;
      setChoices('Resources', rules.refineResources(world.map));
      edit = beginEdit();
      displaySettings();
    }
    sync();
  }

  // Corrections always operate on the explicit set of ticked findings, never
  // on a stale local selection. Any new selection leaves correction mode.
  function checkRefine() {
    if (guardPreview()) return;
    cancelPointer();
    boundary = [];
    findings = rules.inspect(current.map);
    picked = new Set(findings.slice(0,100).map(f => f.id));
    repairing = findings.length > 0;
    issueList.replaceChildren();
    checkResult.textContent = findings.length > 100 ? `${findings.length} findings · first 100 shown` :
      findings.length ? `${findings.length} findings across the map` : 'No supported placement issues';
    checkResult.classList.toggle('has-issues', repairing);
    const groups = { relief:'Terrain', feature:'Features', resource:'Resources', wonder:'Wonders' };
    for (const [key, label] of Object.entries(groups)) {
      const group = findings.slice(0,100).filter(f => f.id.startsWith(key + '-'));
      if (!group.length) continue;
      const details = element('details','rf-issue-group'), heading = element('summary');
      heading.append(element('span','',label),element('span','issue-total',group.length),element('span','disclosure-mark'));
      details.append(heading);
      for (const issue of group) {
        const row = element('div','rf-issue'), input = element('input'), locate = button('');
        input.type = 'checkbox';
        input.checked = true;
        input.setAttribute('aria-label', 'Correct ' + issue.title);
        input.onchange = () => {
          repairing = true;
          if (input.checked) picked.add(issue.id);
          else picked.delete(issue.id);
          highlight = findings.filter(f => picked.has(f.id)).map(f => f.index);
          renderMap();
          sync();
        };
        const x = issue.index % current.map.width, y = Math.floor(issue.index / current.map.width);
        locate.append(element('span','',issue.detail),element('small','',`${x}, ${y} · ${issue.action}`));
        locate.onclick = () => { highlight = [issue.index]; renderMap(); };
        row.append(input, locate);
        details.append(row);
      }
      issueList.append(details);
    }
    highlight = findings.map(f => f.index);
    sync();
    checks.scrollIntoView({block:'nearest'});
    renderMap();
  }
  checkButton.onclick = checkRefine;

  function previewCorrections() {
    if (!picked.size) return;
    const ids = [...picked];
    const map = rules.repair(current.map, ids);
    const cells = [...new Set(findings.filter(f => picked.has(f.id)).map(f => f.index))];
    const removed = ids.filter(id => !id.startsWith('relief-')).length;
    startPreview(map, 'Terrain corrections', removed + ' removals', 'repair', rules.reviewEdit(current.map, map, cells));
  }

  function mapPoint(event) {
    const r = canvas.getBoundingClientRect();
    return { x:(event.clientX-r.left-view.x)/view.zoom, y:(event.clientY-r.top-view.y)/view.zoom };
  }
  const hitTest = event => geometry.tileAtPoint(current.map, mapPoint(event));

  function finishBoundary() {
    const cells = geometry.polygon(current.map, boundary);
    if (!cells.length) { toast('Draw around at least one tile centre.'); return; }
    selectCells(cells, 'Custom boundary');
  }

  // Capture selection gestures before the workspace starts panning. A
  // middle-button drag or a drag starting off the map still pans the view.
  function startSelection(event) {
    if (!canSelect() || event.button !== 0 || edit.method === 'Whole map') return false;
    if (pointer) return true;
    const index = hitTest(event);
    if (index === null) return false;
    window.V3Layers?.hideInspector();
    canvas.setPointerCapture(event.pointerId);
    pointer = { id:event.pointerId, index, x:event.clientX, y:event.clientY, moved:false,
      points:edit.method === 'Custom boundary' ? [mapPoint(event)] : null };
    sync();
    return true;
  }

  canvas.addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!pointer.moved && Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y) < 4) return;
    pointer.moved = true;
    if (pointer.points) {
      const p = mapPoint(event), last = pointer.points.at(-1);
      if (Math.hypot(p.x-last.x,p.y-last.y)*view.zoom < 2) return;
      pointer.points.push(p);
    } else if (edit.method === 'Click or drag' || edit.method === 'Rectangle') {
      const end = hitTest(event);
      if (end === null || pointer.last === end) return;
      pointer.last = end;
      selection = geometry.rectangle(current.map, pointer.index, end);
    } else return;
    renderMap();
  });

  function cancelPointer() {
    if (!pointer) return;
    pointer = null;
    selection = edit.cells;
    sync();
    renderMap();
  }
  canvas.addEventListener('pointercancel', cancelPointer);
  canvas.addEventListener('lostpointercapture', cancelPointer);
  canvas.addEventListener('pointerup', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!canSelect()) { cancelPointer(); return; }
    const { index, moved, points:trace, last } = pointer;
    const end = hitTest(event) ?? last ?? index;
    pointer = null;
    selection = edit.cells;
    if (trace) {
      leaveRepair();
      if (moved) {
        const cells = geometry.polygon(current.map, [...trace,mapPoint(event)]);
        if (cells.length) { selectCells(cells,'Custom boundary'); return; }
        toast('Trace around at least one tile centre.');
      } else boundary.push(mapPoint(event));
      sync();
      renderMap();
      return;
    }
    let cells, kind = edit.method;
    const map = current.map;
    if (kind === 'Rectangle' || (kind === 'Click or drag' && moved)) {
      cells = geometry.rectangle(map,index,end);
      kind = 'Rectangle';
    } else if (kind === 'Single tile') cells = [end];
    else if (kind === 'Click or drag') ({ kind, cells } = geometry.automaticRegion(map,index));
    else cells = geometry.connected(map,index,regionKinds[kind]);
    if (!cells.length) {
      toast('Choose a matching region on the map.');
      sync();
      return;
    }
    if (kind !== 'Single tile' && (event.shiftKey || event.altKey)) {
      const combined = new Set(edit.cells);
      for (const i of cells) {
        if (event.shiftKey) combined.add(i);
        else combined.delete(i);
      }
      if (combined.size === edit.cells.length) {
        sync();
        renderMap();
        return;
      }
      cells = [...combined];
      // A modified automatic selection need not match the last region clicked.
      if (edit.cells.length) kind = edit.method;
    }
    selectCells(cells,kind);
  });
  canvas.addEventListener('keydown', event => {
    if (!boundary.length || !canSelect()) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (boundary.length >= 3) finishBoundary();
      return;
    }
    if (!['Escape','Backspace'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') boundary = [];
    else boundary.pop();
    sync();
    renderMap();
  });

  function drawSelection(context,map) {
    if (preview || mobileMedia.matches || mode !== 'refine' || !selection.length) return;
    const selected = new Set(selection);
    context.fillStyle = '#d9b67832';
    context.strokeStyle = '#6c7050';
    context.lineWidth = 1.5/view.zoom;
    for (const index of selected) {
      const point = center(map,index);
      hex(context,point.x,point.y);
      context.fill();
      context.beginPath();
      for (let edge=0;edge<6;edge++) {
        if (selected.has(geometry.neighbor(map,index,edge))) continue;
        const a=points[edge], b=points[(edge+1)%6];
        context.moveTo(point.x+a[0],point.y+a[1]);
        context.lineTo(point.x+b[0],point.y+b[1]);
      }
      context.stroke();
    }
  }
  function drawBoundary(context) {
    const path = pointer?.points || boundary;
    if (mode!=='refine' || mobileMedia.matches || preview || !path.length) return;
    context.save();
    context.strokeStyle='#252c40';
    context.lineWidth=1.5/view.zoom;
    context.setLineDash([4/view.zoom,3/view.zoom]);
    context.beginPath();
    for (const p of path) context.lineTo(p.x,p.y);
    if (path.length>2) context.closePath();
    context.stroke();
    context.setLineDash([]);
    if (!pointer) for (const p of boundary) {
      context.beginPath();
      context.arc(p.x,p.y,3/view.zoom,0,Math.PI*2);
      context.fillStyle='#fffdf9';
      context.fill();
      context.stroke();
    }
    context.restore();
  }
  function resumeSelection() {
    pointer = null;
    boundary = [];
    selection = mode==='refine' && !mobileMedia.matches ? edit.cells : [];
  }
  document.addEventListener('v3-workspace-change',()=>{
    resumeSelection();
    sync();
    renderMap();
  });
  window.V3Refine = { sync, worldChanged, accepted, selectionChanged:sync, resumeSelection, startSelection, selectCells,
    drawSelection, drawBoundary, hitTest, check:checkRefine };
  setChoices('Resources',rules.refineResources(current.map));
  displaySettings();
  document.dispatchEvent(new Event('v3:refine-ready'));
  sync();
})();
