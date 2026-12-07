function mountAdmin(page) {
  const notice = page.querySelector('#notice');
  const panel = page.querySelector('#administration');
  const preview = page.querySelector('#material-preview');
  const imageArea = page.querySelector('#material-image');
  let previewRequest = 0;
  preview.querySelector('button').addEventListener('click', () => preview.close());
  preview.addEventListener('close', () => {
    previewRequest++;
    imageArea.replaceChildren();
  });
  const roles = { admin: '管理员', member: '成员', reader: '只读' };

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function failed(problem) {
    notice.textContent = problem.message;
    if (problem.status === 401 || problem.status === 403) panel.hidden = true;
  }

  async function previewMaterial(row, title, owner) {
    const request = ++previewRequest;
    const status = page.querySelector('#material-status');
    page.querySelector('#material-title').textContent = title;
    page.querySelector('#material-owner').textContent = owner;
    page.querySelector('#material-note').textContent = row.note;
    imageArea.replaceChildren();
    status.textContent = '正在加载图片…';
    preview.showModal();
    try {
      const result = await guildRequest('submission/' + row.submission);
      const image = new Image();
      image.alt = `${row.name}交付「${title}」的图片`;
      image.src = result.image;
      await image.decode();
      if (request !== previewRequest || !preview.open) return;
      imageArea.append(image);
      status.textContent = '';
    } catch (problem) {
      if (request !== previewRequest || !preview.open) return;
      if (problem.status === 401 || problem.status === 403) {
        preview.close();
        failed(problem);
      } else status.textContent = '图片加载失败，请关闭后重新预览。';
    }
  }

  const deliveriesToggle = page.querySelector('#toggle-deliveries');
  function showDeliveries(expanded) {
    const others = page.querySelectorAll('#deliveries article:not(:first-child)');
    expanded = expanded && others.length > 0;
    for (const card of others) card.hidden = !expanded;
    deliveriesToggle.hidden = !others.length;
    deliveriesToggle.setAttribute('aria-expanded', String(expanded));
    deliveriesToggle.textContent = expanded ? '收起' : `展开其余 ${others.length} 条`;
  }
  deliveriesToggle.addEventListener('click', () => showDeliveries(deliveriesToggle.getAttribute('aria-expanded') !== 'true'));

  function deliveryStatus(row) {
    if (row.status === 'done') return '已完成';
    if (row.status === 'submitted') return '待审核';
    return row.review_status === 'rejected' ? '已退回' : '已领取';
  }

  function reviewForm(row) {
    const form = document.createElement('form');
    const label = element('label', '审核备注（退回时必填）');
    const note = document.createElement('textarea');
    note.maxLength = 300;
    note.required = true;
    label.append(note);
    const approve = element('button', '通过并发放铜币');
    approve.value = 'approve';
    approve.formNoValidate = true;
    const reject = element('button', '退回');
    reject.value = 'reject';
    form.append(label, approve, reject);
    bind(form, 'review', event => ({
      id: row.submission, submitted_at: row.submitted_at, decision: event.submitter?.value, note: note.value
    }), '审核结果已保存');
    return form;
  }

  function renderDeliveries(state) {
    const list = page.querySelector('#deliveries');
    list.replaceChildren();
    const titles = new Map(state.quests.map(q => [q.id, q.name]));
    const deliveries = state.progress.filter(row => row.submission || row.status === 'done');
    if (!deliveries.length) list.append(element('p', '还没有已交付的任务。'));
    for (const row of deliveries) {
      const card = document.createElement('article');
      const title = titles.get(row.quest);
      const owner = `${row.name} · ${deliveryStatus(row)} · ${new Date((row.submitted_at || row.updated) * 1000).toLocaleString('zh-CN')}`;
      card.append(element('h3', title), element('p', owner));
      if (row.submission) {
        const open = element('button', '预览交付图片');
        open.setAttribute('aria-haspopup', 'dialog');
        open.addEventListener('click', () => previewMaterial(row, title, owner));
        card.append(element('p', '完成备注：' + row.note), open);
        if (row.review_note) card.append(element('p', '审核备注：' + row.review_note));
        if (!integratedGuild && row.status === 'submitted') card.append(reviewForm(row));
      } else card.append(element('p', '历史交付，无附件记录'));
      list.append(card);
    }
    showDeliveries(deliveriesToggle.getAttribute('aria-expanded') === 'true');
  }

  const refreshNotices = mountNoticeAdmin(page.querySelector('[data-notice-admin]'), body => guildRequest('admin/announcements', body));
  async function refresh() {
    const state = await guildRequest('admin');
    panel.hidden = false;
    void refreshNotices();
    renderDeliveries(state);
    const records = page.querySelector('#records');
    records.replaceChildren();
    if (!state.quests.length) records.append(element('p', '尚未发布任务。'));
    for (const quest of state.quests) {
      const rows = state.progress.filter(row => row.quest === quest.id);
      const done = rows.filter(row => row.status === 'done').length;
      records.append(element('h3', quest.name), element('p', `进行中 ${rows.length - done} 人 · 已完成 ${done} 人`));
      const limits = document.createElement('form');
      const label = element('label', '最多领取人数');
      const input = document.createElement('input');
      input.type = 'number';
      input.min = Math.max(1, rows.length);
      input.value = quest.capacity;
      input.required = true;
      label.append(input);
      limits.append(label, element('button', '保存人数上限'));
      bind(limits, 'capacity', () => ({id: quest.id, capacity: Number(input.value)}), '人数上限已更新');
      records.append(limits);
      for (const row of rows) {
        records.append(element('p', `${row.name} · ${deliveryStatus(row)} · ${new Date(row.updated * 1000).toLocaleString('zh-CN')}`));
      }
    }
    const users = page.querySelector('#users');
    users.replaceChildren();
    for (const user of state.users) {
      const row = document.createElement('form');
      const label = element('label', user.name);
      const select = document.createElement('select');
      for (const [value, title] of Object.entries(roles)) select.add(new Option(title, value));
      select.value = user.role;
      label.append(select);
      row.append(label, element('button', '保存权限'));
      bind(row, 'role', () => ({ name: user.name, role: select.value }), '权限已更新');
      users.append(row);
    }
  }

  function bind(form, path, values, success) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.inert) return;
      form.inert = true;
      try {
        await guildRequest(path, values(event));
        form.reset();
        notice.textContent = success;
        await refresh();
      } catch (problem) { failed(problem); }
      finally { form.inert = false; }
    });
  }

  const publish = page.querySelector('#publish');
  bind(publish, 'publish', () => {
    const data = Object.fromEntries(new FormData(publish));
    return { ...data, coins: Number(data.coins), capacity: Number(data.capacity) };
  }, '任务已发布');
  const create = page.querySelector('#create');
  bind(create, 'create-user', () => Object.fromEntries(new FormData(create)), '账号已创建');
  page.querySelector('#refresh').addEventListener('click', () => refresh().catch(failed));
  refresh().then(() => { if (page.isConnected) startGuildMusic(); }).catch(failed);
}

function mountNoticeAdmin(panel, request) {
  const form = panel.querySelector('form');
  const submit = form.querySelector('[type="submit"]');
  const cancel = form.querySelector('[data-cancel-edit]');
  const feedback = panel.querySelector('[role="status"]');
  const list = panel.querySelector('[data-notice-list]');
  let editing = null;
  let revision = 0;

  function clearEditor() {
    editing = null;
    form.reset();
    submit.textContent = '发布公告';
    cancel.hidden = true;
  }
  cancel.addEventListener('click', clearEditor);

  async function refresh() {
    const current = ++revision;
    try {
      const {items} = await request();
      if (current !== revision) return;
      list.textContent = items.length ? '' : '暂无酒馆公告';
      for (const item of items) {
        const row = document.createElement('article');
        const heading = document.createElement('h3');
        const date = document.createElement('small');
        const content = document.createElement('p');
        heading.textContent = item.title;
        date.textContent = new Date(item.published * 1000).toLocaleDateString('zh-CN') + (item.withdrawn ? ' · 已撤下' : '');
        content.textContent = item.content;
        row.append(heading, date, content);
        if (!item.withdrawn) {
          const edit = document.createElement('button');
          edit.type = 'button';
          edit.className = 'btn';
          edit.textContent = '修改';
          edit.onclick = () => {
            editing = item.id;
            form.elements.title.value = item.title;
            form.elements.content.value = item.content;
            cancel.hidden = false;
            submit.textContent = '保存修改';
            form.elements.title.focus();
          };
          const withdraw = document.createElement('button');
          withdraw.type = 'button';
          withdraw.className = 'btn';
          withdraw.textContent = '撤下';
          withdraw.onclick = async () => {
            withdraw.disabled = true;
            try {
              await request({action: 'withdraw', id: item.id});
              if (editing === item.id) clearEditor();
              feedback.textContent = '公告已撤下';
              await refresh();
            } catch (error) { feedback.textContent = error.message; }
            finally { withdraw.disabled = false; }
          };
          row.append(edit, withdraw);
        }
        list.append(row);
      }
    } catch (error) { feedback.textContent = error.message; }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.inert) return;
    form.inert = true;
    try {
      const action = editing === null ? 'publish' : 'edit';
      await request({action, id: editing, title: form.elements.title.value, content: form.elements.content.value});
      clearEditor();
      feedback.textContent = action === 'publish' ? '公告已发布' : '修改已保存';
      await refresh();
    } catch (error) { feedback.textContent = error.message; }
    finally { form.inert = false; }
  });
  return refresh;
}
