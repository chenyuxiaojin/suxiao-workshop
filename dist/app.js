(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const STORAGE_KEY = 'suxiao.weekly-report.draft.v1';
  const fields = ['title', 'startDate', 'endDate', 'completed', 'achievements', 'issues', 'nextWeek'];
  const sections = [['completed', '本周完成事项'], ['achievements', '工作成果'], ['issues', '遇到的问题'], ['nextWeek', '下周计划']];
  const localDate = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  const isDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00');
    return !Number.isNaN(date.getTime()) && localDate(date) === value;
  };
  function thisWeek() {
    const monday = new Date();
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);
    return { startDate: localDate(monday), endDate: localDate(sunday) };
  }
  const defaults = () => ({ title: '工作周报', ...thisWeek(), completed: '', achievements: '', issues: '', nextWeek: '' });
  const freshState = () => ({ version: 1, form: defaults(), output: '', generatedOutput: '', generatedFrom: null, hasGenerated: false, savedAt: null });
  const lines = value => value.split(/\r\n|\n|\r/).map(line => line.trim()).filter(Boolean);
  const fingerprint = form => JSON.stringify(fields.map(id => form[id]));
  let state = freshState();
  let dirty = false;
  let saveTimer, toastTimer, copyTimer;
  let confirmPending = false;
  let copying = false;
  let recoveryBlocked = false;

  function notify(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
  }
  function storageWarning(message) {
    $('storageWarning').textContent = message;
    $('storageWarning').hidden = false;
    $('saveText').textContent = '草稿尚未保存';
  }
  function updateSaveLabel(prefix = '已保存') {
    if (!state.savedAt) return;
    const time = new Date(state.savedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    $('saveText').textContent = prefix + ' · ' + time;
  }
  function restore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) return;
      const data = JSON.parse(raw);
      if (!data || data.version !== 1 || !data.form || !fields.every(id => typeof data.form[id] === 'string') ||
          typeof data.output !== 'string' || typeof data.generatedOutput !== 'string' || typeof data.hasGenerated !== 'boolean' ||
          !(data.generatedFrom === null || typeof data.generatedFrom === 'string') ||
          !(data.savedAt === null || (typeof data.savedAt === 'string' && !Number.isNaN(Date.parse(data.savedAt))))) throw new Error('Unrecognized draft');
      state = { ...freshState(), form: Object.fromEntries(fields.map(id => [id, data.form[id]])),
        output: data.output, generatedOutput: data.generatedOutput, hasGenerated: data.hasGenerated,
        generatedFrom: data.generatedFrom, savedAt: data.savedAt };
      updateSaveLabel('已恢复草稿');
    } catch (error) {
      // Preserve the original entry until the user explicitly replaces it.
      recoveryBlocked = true;
      storageWarning('无法读取原有草稿，原记录已保留。你仍可填写并复制周报；如需重新启用保存，请点击“清空重填”并确认。');
    }
  }
  function saveNow() {
    clearTimeout(saveTimer);
    if (!dirty || recoveryBlocked) return false;
    try {
      const savedAt = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, savedAt }));
      state.savedAt = savedAt;
      dirty = false;
      $('storageWarning').hidden = true;
      updateSaveLabel();
      return true;
    } catch (error) {
      storageWarning('暂时无法保存草稿，当前内容仍在页面中。请先复制周报保存，避免刷新或关闭页面后丢失。');
      return false;
    }
  }
  function queueSave() {
    dirty = true;
    clearTimeout(saveTimer);
    if (recoveryBlocked) return;
    $('saveText').textContent = '正在保存…';
    saveTimer = setTimeout(saveNow, 220);
  }
  function resizeOutput() {
    if ($('reportOutput').hidden) return;
    $('reportOutput').style.height = 'auto';
    $('reportOutput').style.height = $('reportOutput').scrollHeight + 'px';
  }
  function clearCopyFeedback() {
    clearTimeout(copyTimer);
    $('copyError').hidden = true;
    $('copyButtonLabel').textContent = '复制周报';
  }
  function renderCounts() {
    sections.forEach(([id]) => { $(id + 'Count').textContent = lines(state.form[id]).length + ' 条'; });
  }
  function updatePreviewStatus() {
    const edited = state.hasGenerated && state.output !== state.generatedOutput;
    const stale = state.hasGenerated && fingerprint(state.form) !== state.generatedFrom;
    const badge = $('previewBadge');
    $('copyButton').disabled = !state.output.trim() || copying;
    $('wordCount').textContent = Array.from(state.output.replace(/\s/g, '')).length + ' 字';
    $('generateButton').firstChild.textContent = state.hasGenerated ? '重新整理' : '整理周报';
    badge.dataset.state = stale ? 'changed' : (state.hasGenerated ? 'ready' : 'empty');
    badge.textContent = stale ? '待重新整理' : (edited ? '已手动修改' : (state.hasGenerated ? '可编辑' : '等待整理'));
    $('previewHint').textContent = stale ? '工作要点已更新，重新整理后更新成稿' : (state.hasGenerated ? '点击文稿即可修改，修改后自动保存' : '整理后可以在这里直接修改文稿');
    $('reportState').textContent = stale ? '要点有更新，当前显示上次成稿' : (edited ? '将复制你修改后的成稿' : (state.hasGenerated ? '检查无误，就可以复制了' : '填写完成后，整理成稿'));
  }
  function render() {
    fields.forEach(id => { $(id).value = state.form[id]; });
    $('reportOutput').value = state.output;
    $('reportOutput').hidden = !state.hasGenerated;
    $('emptyPreview').hidden = state.hasGenerated;
    renderCounts();
    updatePreviewStatus();
    resizeOutput();
  }
  function clearErrors() {
    $('completedError').hidden = true;
    $('dateError').hidden = true;
    ['completed', 'startDate', 'endDate'].forEach(id => $(id).removeAttribute('aria-invalid'));
  }
  function validate() {
    clearErrors();
    let focusId = null;
    if (!isDate(state.form.startDate) || !isDate(state.form.endDate) || state.form.startDate > state.form.endDate) {
      $('dateError').textContent = (!isDate(state.form.startDate) || !isDate(state.form.endDate)) ? '请选择完整、有效的开始和结束日期。' : '结束日期不能早于开始日期。';
      $('dateError').hidden = false;
      $('startDate').setAttribute('aria-invalid', 'true');
      $('endDate').setAttribute('aria-invalid', 'true');
      focusId = 'startDate';
    }
    if (!lines(state.form.completed).length) {
      $('completedError').hidden = false;
      $('completed').setAttribute('aria-invalid', 'true');
      focusId = focusId || 'completed';
    }
    if (focusId) $(focusId).focus();
    return focusId === null;
  }
  function askConfirm(title, description, action) {
    if (confirmPending) return Promise.resolve(false);
    confirmPending = true;
    const dialog = $('confirmDialog');
    const previousFocus = document.activeElement;
    $('confirmTitle').textContent = title;
    $('confirmDescription').textContent = description;
    $('acceptConfirm').textContent = action;
    dialog.returnValue = '';
    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        confirmPending = false;
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
        resolve(dialog.returnValue === 'accept');
      }, { once: true });
      dialog.showModal();
      $('cancelConfirm').focus();
    });
  }
  function buildReport(form) {
    const header = (form.title.trim() || '工作周报') + '\n' + form.startDate.replaceAll('-', '.') + ' — ' + form.endDate.replaceAll('-', '.');
    const parts = [header];
    let sectionNumber = 0;
    sections.forEach(([id, heading]) => {
      const items = lines(form[id]);
      if (!items.length) return;
      sectionNumber += 1;
      const numeral = ['一', '二', '三', '四'][sectionNumber - 1];
      parts.push(numeral + '、' + heading + '\n' + items.map(line => '• ' + line).join('\n'));
    });
    return parts.join('\n\n');
  }
  async function generate() {
    if (!validate()) return { ok: false, reason: '请检查必填事项和日期。' };
    if (state.hasGenerated && state.output !== state.generatedOutput) {
      if (!await askConfirm('替换手动修改的成稿？', '你已经修改过右侧文稿。重新整理会按当前工作要点生成周报，覆盖这些修改。', '确认重新整理')) return { ok: false, reason: '已取消，成稿保持不变。' };
    }
    state.output = buildReport(state.form);
    state.generatedOutput = state.output;
    state.generatedFrom = fingerprint(state.form);
    state.hasGenerated = true;
    clearCopyFeedback();
    render();
    queueSave();
    saveNow();
    notify('周报已整理，可以检查和修改了');
    if (window.matchMedia('(max-width: 800px)').matches) $('previewHeading').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    return { ok: true, report: state.output };
  }
  function hasContent() {
    const initial = defaults();
    return recoveryBlocked || state.hasGenerated || fields.some(id => state.form[id] !== initial[id]);
  }
  async function loadExample() {
    if (hasContent() && !await askConfirm('用示例替换当前内容？', '当前工作要点和成稿将被一组虚构办公示例替换。需要保留的内容，请先取消并复制保存。', '载入示例')) return;
    state = freshState();
    state.form = { ...state.form,
      completed: '整理本月客户反馈，完成问题分类\n更新项目进度表，并与同事核对交付时间\n完成新同事入职资料的整理',
      achievements: '汇总 32 条反馈，归纳出 3 类常见问题\n补齐 5 份项目记录，统一了填写格式',
      issues: '2 个项目的交付时间待确认，需要相关同事协助核对',
      nextWeek: '跟进待确认项目，更新进度表\n根据反馈整理一版常见问题说明' };
    state.output = buildReport(state.form);
    state.generatedOutput = state.output;
    state.generatedFrom = fingerprint(state.form);
    state.hasGenerated = true;
    recoveryBlocked = false;
    clearErrors();
    clearCopyFeedback();
    render();
    queueSave();
    saveNow();
    notify('已载入虚构示例，可以修改后重新整理');
  }
  async function reset() {
    if (!await askConfirm('清空当前草稿？', '将清空工作要点、成稿和本机保存的草稿，标题与日期恢复默认。此操作无法撤销。', '确认清空')) return;
    clearTimeout(saveTimer);
    state = freshState();
    dirty = false;
    recoveryBlocked = false;
    clearErrors();
    clearCopyFeedback();
    render();
    try {
      localStorage.removeItem(STORAGE_KEY);
      $('storageWarning').hidden = true;
      $('saveText').textContent = '已清空 · 填写后自动保存';
      notify('草稿已清空，可以开始新的一周');
    } catch (error) {
      storageWarning('页面内容已清空，但无法删除浏览器中的旧草稿。刷新后旧内容可能恢复，请检查浏览器存储设置。');
    }
    $('completed').focus();
  }
  function fallbackCopy(text) {
    const buffer = document.createElement('textarea');
    buffer.value = text;
    buffer.setAttribute('aria-label', '待复制周报');
    buffer.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;';
    document.body.appendChild(buffer);
    buffer.focus();
    buffer.select();
    let success = false;
    try { success = document.execCommand('copy'); } catch (error) { /* manual path below */ }
    buffer.remove();
    return success;
  }
  async function copyReport() {
    if (!state.output.trim() || copying) return;
    const text = state.output;
    copying = true;
    clearCopyFeedback();
    updatePreviewStatus();
    $('copyButtonLabel').textContent = '正在复制…';
    let success = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); success = true; }
    } catch (error) { /* some local-file contexts require a fallback */ }
    if (!success) success = fallbackCopy(text);
    copying = false;
    updatePreviewStatus();
    if (success) {
      $('copyButtonLabel').textContent = '已复制';
      $('copyButton').focus({ preventScroll: true });
      notify('已复制周报，可以粘贴到聊天或文档中');
      copyTimer = setTimeout(() => { $('copyButtonLabel').textContent = '复制周报'; }, 2400);
    } else {
      $('copyButtonLabel').textContent = '重试复制';
      $('copyError').hidden = false;
      $('reportOutput').focus();
      $('reportOutput').select();
    }
  }

  fields.forEach(id => {
    $(id).addEventListener('input', () => {
      state.form[id] = $(id).value;
      if (id === 'completed' && lines(state.form.completed).length) { $('completedError').hidden = true; $('completed').removeAttribute('aria-invalid'); }
      if (id === 'startDate' || id === 'endDate') { $('dateError').hidden = true; $('startDate').removeAttribute('aria-invalid'); $('endDate').removeAttribute('aria-invalid'); }
      renderCounts();
      updatePreviewStatus();
      clearCopyFeedback();
      queueSave();
    });
  });
  $('reportOutput').addEventListener('input', () => { state.output = $('reportOutput').value; updatePreviewStatus(); clearCopyFeedback(); resizeOutput(); queueSave(); });
  $('reportForm').addEventListener('submit', event => { event.preventDefault(); void generate(); });
  $('exampleButton').addEventListener('click', loadExample);
  $('emptyExampleButton').addEventListener('click', loadExample);
  $('resetButton').addEventListener('click', reset);
  $('copyButton').addEventListener('click', copyReport);
  $('thisWeekButton').addEventListener('click', () => { Object.assign(state.form, thisWeek()); ['startDate', 'endDate'].forEach(id => { $(id).value = state.form[id]; }); clearErrors(); updatePreviewStatus(); queueSave(); });
  $('cancelConfirm').addEventListener('click', () => $('confirmDialog').close('cancel'));
  $('acceptConfirm').addEventListener('click', () => $('confirmDialog').close('accept'));
  $('helpButton').addEventListener('click', () => $('helpDialog').showModal());
  $('closeHelp').addEventListener('click', () => $('helpDialog').close());
  window.addEventListener('pagehide', saveNow);
  window.addEventListener('beforeunload', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  window.addEventListener('resize', resizeOutput);
  $('copyShortcut').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ C' : 'Ctrl + C';
  restore();
  render();

  // Optional page-scoped agent interface; unsupported browsers need no extra code.
  const context = document.modelContext;
  if (context?.registerTool) {
    const lifecycle = new AbortController();
    const noArguments = input => { if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length) throw new Error('此操作不接受参数。'); };
    const toolDefinitions = [
      { name: 'read_weekly_report', title: '读取当前周报', description: '读取当前周报成稿和修改状态，不更改草稿。', annotations: { readOnlyHint: true, untrustedContentHint: true },
        execute(input) { noArguments(input); return { hasGenerated: state.hasGenerated, report: state.output, manuallyEdited: state.hasGenerated && state.output !== state.generatedOutput, needsRegeneration: state.hasGenerated && fingerprint(state.form) !== state.generatedFrom }; } },
      { name: 'organize_weekly_report', title: '整理当前工作要点', description: '按页面中已填写的工作要点整理周报并保存；存在手动修改时显示确认框，用户确认后才覆盖。', annotations: { readOnlyHint: false, untrustedContentHint: true },
        async execute(input) { noArguments(input); return generate(); } }
    ];
    toolDefinitions.forEach(tool => {
      try { Promise.resolve(context.registerTool({ ...tool, inputSchema: { type: 'object', properties: {}, additionalProperties: false } }, { signal: lifecycle.signal })).catch(() => {}); }
      catch (error) { /* The optional interface does not affect the visible tools. */ }
    });
    window.addEventListener('pagehide', event => { if (!event.persisted) lifecycle.abort(); }, { once: true });
  }
})();
